# e-tailan: хөтөч дотор Python орчин бэлтгэх (Pyodide). Wheel-үүдийг задалж, engine-ийг /app руу тавина.
import io, json, os, sys, types, zipfile, site

SP = site.getsitepackages()[0]
JOB = None


def install(blobs):
    """blobs: {нэр: bytes}. *.whl → site-packages, engine.zip → /app, rates.csv → албан ханш."""
    for name, data in blobs.items():
        if name == 'rates.csv':
            continue
        z = zipfile.ZipFile(io.BytesIO(bytes(data)))
        z.extractall('/app' if name == 'engine.zip' else SP)
    if 'rates.csv' in blobs:
        os.makedirs('/app/engine/rates', exist_ok=True)
        with open('/app/engine/rates/mongolbank.csv', 'wb') as f:
            f.write(bytes(blobs['rates.csv']))
    if '/app' not in sys.path:
        sys.path.insert(0, '/app')
    # pdfminer нь шифрлэгдсэн PDF-д cryptography-г ашигладаг; хөтөчид хэрэггүй тул хоосон модуль
    if 'cryptography' not in sys.modules:
        def mod(n, **kw):
            m = types.ModuleType(n)
            m.__dict__.update(kw)
            sys.modules[n] = m
            return m

        class _Na:
            def __init__(self, *a, **k):
                raise RuntimeError('Нууц үгтэй PDF-ийг уншиж чадахгүй. Нууц үггүй хувилбарыг оруулна уу')
        mod('cryptography'); mod('cryptography.hazmat'); mod('cryptography.hazmat.backends', default_backend=lambda: None)
        mod('cryptography.hazmat.primitives'); mod('cryptography.hazmat.primitives.ciphers', Cipher=_Na,
                                                   algorithms=types.SimpleNamespace(AES=_Na, ARC4=_Na),
                                                   modes=types.SimpleNamespace(CBC=_Na, ECB=_Na))
    import importlib
    importlib.invalidate_caches()
    import engine.webrun                      # noqa: F401  — эхний файл хурдан уншигдахын тулд урьдчилж ачаална
    return True


def _clean(o):
    if isinstance(o, dict):
        return {str(k): _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, set)):
        return [_clean(v) for v in o]
    if isinstance(o, (int, float, str, bool)) or o is None:
        return o
    return str(o)


def _files(paths):
    return [(p, os.path.basename(p)) for p in paths]


def scan(paths):
    from engine import webrun
    return json.dumps(_clean(webrun.scan(_files(paths))), ensure_ascii=False)


def compute(paths, answers_json='{}', workdir='/work/out', say=None):
    """1-р алхам: журнал, тайлангийн дүн, асуулт. Excel-ийг excel()-ээр тусад нь бичнэ."""
    global JOB
    from engine import webrun
    JOB = webrun.Job(_files(paths), workdir, json.loads(answers_json or '{}'), log=say or (lambda m: None))
    return json.dumps(_clean(JOB.compute()), ensure_ascii=False)


def excel():
    return json.dumps(_clean(JOB.excel()), ensure_ascii=False)


def search(q):
    return json.dumps(_clean(JOB.search(q) if JOB else []), ensure_ascii=False)


def process(paths, answers_json='{}', workdir='/work/out'):
    """Хоёр алхмыг нэг дор (тест, хуучин дуудлага)."""
    from engine import webrun
    return json.dumps(_clean(webrun.run(_files(paths), workdir, json.loads(answers_json or '{}'), log=lambda m: None)), ensure_ascii=False)
