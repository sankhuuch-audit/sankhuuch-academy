/* e-tailan: тайлан бодох Python (Pyodide) — вэб воркер. Файл хэрэглэгчийн компьютероос гарахгүй.
   Мессеж: add {id,name,data} · remove {id} · run {ids,answers,quiet} · excel · search {k,q} → scan · result · xlsx · log · error */
const VER = new URL(self.location.href).searchParams.get('v') || '0';
const LOCAL = new URL('py/pyodide/', self.location.href).href;                       // өөрийн хуулбар (байвал)
const CDN = 'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/';
const PKGS = ['et_xmlfile-2.0.0-py3-none-any.whl', 'openpyxl-3.1.5-py2.py3-none-any.whl',
  'charset_normalizer-3.5.3-py3-none-any.whl', 'pdfminer_six-20260107-py3-none-any.whl',
  'pdfplumber-0.11.11-py3-none-any.whl', 'xlrd-2.0.2-py2.py3-none-any.whl', 'engine.zip', 'rates.csv'];
let py = null, boot = null, ready = null, latest = 0;
const files = new Map();                     // id → замын нэр
const say = msg => postMessage({type: 'log', msg});
const load = pct => postMessage({type: 'load', pct});

async function init() {
  load(3);
  let base = CDN;
  try { importScripts(LOCAL + 'pyodide.js'); base = LOCAL; } catch (e) { importScripts(CDN + 'pyodide.js'); }
  load(10);
  py = await loadPyodide({indexURL: base});
  load(55);
  let i = 0;
  const got = await Promise.all(PKGS.map(async f => {
    const r = await fetch('py/' + f + '?v=' + VER);
    if (!r.ok) throw new Error(f + ' ачаалж чадсангүй');
    const b = new Uint8Array(await r.arrayBuffer());
    load(55 + Math.round(30 * ++i / PKGS.length));
    return [f, b];
  }));
  py.FS.writeFile('/boot.py', await (await fetch('py/boot.py?v=' + VER)).text());
  py.runPython("import sys; sys.path.insert(0, '/')");
  boot = py.pyimport('boot');
  boot.install(py.toPy(Object.fromEntries(got)));
  load(100);
}
const paths = ids => py.toPy((ids || [...files.keys()]).map(i => files.get(i)).filter(Boolean));
const tick = () => new Promise(r => setTimeout(r, 0));

async function handle(d) {
  if (!ready) ready = init();
  await ready;
  if (d.type === 'add') {
    const dir = '/work/f/' + d.id;
    py.FS.mkdirTree(dir);
    const p = dir + '/' + d.name.replace(/[\/\\]/g, '_');
    py.FS.writeFile(p, new Uint8Array(d.data));
    files.set(d.id, p);
    postMessage({type: 'scan', id: d.id, res: JSON.parse(boot.scan(py.toPy([p])))});
  } else if (d.type === 'remove') {
    files.delete(d.id);
  } else if (d.type === 'check') {
    postMessage({type: 'check', res: JSON.parse(boot.scan(paths()))});
  } else if (d.type === 'search') {
    postMessage({type: 'found', k: d.k, res: JSON.parse(boot.search(d.q))});
  } else if (d.type === 'run') {
    if (d.n !== latest) return;              // шинэ хүсэлт ирсэн бол хуучныг алгасна
    const res = JSON.parse(boot.compute(paths(d.ids), JSON.stringify(d.answers || {}), '/work/r' + d.n, say));
    postMessage({type: 'result', n: d.n, res});
    if (res.error || d.quiet) return;        // чат үргэлжилж байхад Excel, PDF бэлтгэж хүлээлгэхгүй
    await makeFiles(d.n, 900);
  } else if (d.type === 'excel') await makeFiles(d.n, 0);
}
// Excel, PDF: яриа дууссаны дараа эсвэл тайлан дээр өөрчлөлт хийхэд
async function makeFiles(n, wait) {
    if (n !== latest) return;
    if (wait) await new Promise(r => setTimeout(r, 900));          // хэрэглэгч дараалан сольж байвал Excel, PDF-ийг дэмий бэлтгэхгүй
    if (n !== latest) return;
    const x = JSON.parse(boot.excel());
    if (x.error) { postMessage({type: 'xlsx', n: n, error: x.error}); return; }
    const take = p => { const b = py.FS.readFile(p); try { py.FS.unlink(p); } catch (e) { /* үлдсэн файл саад болохгүй */ } return b; };
    const data = take(x.xlsx), pdf = x.pdf ? take(x.pdf) : null;
    postMessage({type: 'xlsx', n: n, name: x.xlsx.split('/').pop(), data, pdf, pdfError: x.pdf_error || ''}, pdf ? [data.buffer, pdf.buffer] : [data.buffer]);
}
let chain = Promise.resolve();
onmessage = ev => {
  const d = ev.data;
  if (d.type === 'run') latest = d.n;
  if (d.type === 'warm') { if (!ready) ready = init(); ready.catch(e => postMessage({type: 'error', msg: String(e && e.message || e)})); return; }
  chain = chain.then(() => handle(d)).catch(e => postMessage({type: 'error', of: d.type, id: d.id, n: d.n, msg: String(e && e.message || e).slice(0, 1500)}));
};
