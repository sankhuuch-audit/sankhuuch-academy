/* e-tailan: төлбөр → материал → боловсруулалт → асуулт → тайлан. Нэг дэлгэцэд нэг алхам. Тооцоог worker.js (Python) хийнэ, файл хөтчөөс гарахгүй. */
const VER = new URL(document.currentScript.src).searchParams.get('v') || '0';        // хувилбарыг зөвхөн index.html-д өөрчилнө
const $ = s => document.querySelector(s);
const esc = s => (s ?? '').toString().replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US', {maximumFractionDigits: 0});
const acct = n => { const v = Math.round(Number(n || 0)); return v === 0 ? '-' : v < 0 ? `(${fmt(-v)})` : fmt(v); };      // сөрөг дүн хаалтад
const MAXF = 50, MAXMB = 30;
// материал: [нэр, файлын төрөл, тайлбар]
const NEED = [['Өмнөх оны санхүүгийн тайлан', ['prior_fs']], ['Дансны хуулга', ['bank']], ['Борлуулалтын и-баримт', ['ebarimt_sales']],
  ['Худалдан авалтын и-баримт', ['ebarimt_purchase']], ['Татвар төлөлтийн түүх', ['tax_history']],
  ['Татварын үлдэгдлийн тооцоо', ['tax_balance'], 'etax.mta.mn-ээс, оны эцсийнх'], ['НДШ-ийн тайлангууд', ['nd8'], 'НД-7, НД-8, сар бүрийнх']];
const MAYBE = [['Зээлийн дансны хуулга', ['loan'], 'зээлтэй бол'], ['Өмнөх оны гүйлгээ баланс', ['prior_tb'], 'байгаа бол'],
  ['Бусад', ['vat_return', 'inventory', 'fixed_assets', 'payroll', 'hhoat', 'customs', 'invoice', 'ref'], 'НӨАТ-ын тайлан, тооллого, үндсэн хөрөнгө, цалин, гаалийн мэдүүлэг']];
const span = L => { const r = []; for (const m of L){ const z = r[r.length - 1]; if (z && z[1] === m - 1) z[1] = m; else r.push([m, m]); } return r.map(([a, b]) => a === b ? a : `${a}–${b}`).join(', '); };

// ---------------------------------------------------------------- алхам
const STEP = {pay: 1, mat: 2, prog: 2, ask: 3, rep: 4}, VIEW = {pay: '#s-pay', mat: '#s-mat', prog: '#prog', ask: '#s-ask', rep: '#out'};
let view = 'pay', paid = false;
function show(v){
  view = v; for (const k in VIEW) $(VIEW[k]).hidden = k !== v;
  const n = STEP[v], can = [false, files.length > 0, !!result && !demo, false];
  $('#steps').innerHTML = ['Төлбөр', 'Материал', 'Ярилцах', 'Тайлан'].map((t, i) => { const c = i + 1 === n ? 'on' : i + 1 < n ? 'done' : '';
    return `<li class="${c}"${c === 'on' ? ' aria-current="step"' : ''}>${c === 'done' && can[i] && !busy ? `<button data-st="${i}">${t}</button>` : t}</li>`; }).join('');
  scrollTo(0, 0);
}
$('#steps').onclick = ev => { const b = ev.target.closest('[data-st]'); if (!b || busy) return; if (b.dataset.st === '1'){ show('mat'); render(); } else if (step){ show('ask'); paint(); } else chatGo('after'); };
const HOME = ['zaavar', 'material', 'asuult', 'holboo'];
function route(){
  const h = location.hash.slice(1), app = h === 'tailan';
  document.body.className = app ? 'app' : 'home';
  $('#v-home').hidden = app; $('#v-tailan').hidden = !app;
  if (app){ show(view); post({type: 'warm'}); } else if (HOME.includes(h)) document.getElementById(h).scrollIntoView(); else scrollTo(0, 0);
}
addEventListener('hashchange', route);
document.addEventListener('click', ev => { const a = ev.target.closest('a[href="#tailan"]'); if (a && demo){ clearAll(); view = paid ? 'mat' : 'pay'; if (location.hash === '#tailan') show(view); } });

// 1. төлбөр. QPay холбогдмогц энд нэхэмжлэх, QR, төлөлтийн шалгалт орно; одоогоор туршилтын горим, мөнгө авахгүй
$('#payok').onchange = e => $('#pay').disabled = !e.target.checked;
$('#pay').onclick = () => { paid = true; show('mat'); render(); };

// ---------------------------------------------------------------- нүүр: бэлтгэх материалын жагсаалт
const PREP = [['Өмнөх оны санхүүгийн тайлан', 'e-balance-ээс PDF-ээр, эсвэл өмнөх оны жилийн эцсийн гүйлгээ баланс', 1], ['Бүх харилцах дансны хуулга', 'Банкнаас бүтэн жилээр, Excel эсвэл PDF. Валютын данс ч орно', 1],
  ['Борлуулалтын и-баримт', 'ebarimt.mn-ээс бүтэн жилээр, Excel', 1], ['Худалдан авалтын и-баримт', 'ebarimt.mn-ээс бүтэн жилээр, Excel', 1], ['Татвар төлөлтийн түүх', 'Татварын цахим системээс, Excel', 1],
  ['Татварын үлдэгдлийн тооцоо', 'etax.mta.mn-ээс, 12-р сарын НӨАТ-ын тайлан туссан байх. НӨАТ-ын үлдэгдлийг үүнтэй зөрүүгүй болгоно', 1],
  ['НДШ-ийн тайлангууд (НД-8)', 'Сар бүрийнх, PDF. Цалин, НДШ, ХХОАТ-ыг үүгээр бүртгэнэ. Хүүхдээ асарч байгаа ажилтны тайлан ч орно', 1],
  ['Зээлийн дансны хуулга', 'Зээлтэй бол. Банк, ББСБ, зээлийн аппынх. Оруулахгүй бол төлсөн хүүг асууна'], ['Өмнөх оны гүйлгээ баланс', 'Данс бүрийн эхний үлдэгдлийг нарийн авна'], ['НӨАТ-ын тайлан (ТТ-03а)', 'НӨАТ төлөгч бол сар бүрийн PDF. Оруулахгүй бол хойшлуулсан, хасагдахгүй НӨАТ-ын дүнг асууна'],
  ['Бараа материалын жилийн эцсийн тооллого', 'Авсан үнээрээ. Өртөг, ашгийг хамгийн их өөрчилдөг материал'], ['Үндсэн хөрөнгийн бүртгэл', 'Хөрөнгө бүрээр: нэр, огноо, өртөг'], ['Цалингийн хүснэгт', 'НД-8 дутуу сарыг үүгээр нөхнө'], ['Гаалийн мэдүүлэг', 'Импорт хийсэн бол']];
let got = new Set(); try { got = new Set(JSON.parse(localStorage.getItem('beldsen2') || '[]')); } catch (e) { /* хадгалалтгүй */ }
[1, 0].forEach((must, n) => $('#ck' + (n + 1)).innerHTML = PREP.map(([t, w, m], i) => !!m === !!must ? `<li><label for="pk${i}"><input type="checkbox" id="pk${i}" data-pk="${i}" ${got.has(i) ? 'checked' : ''}><span><b>${esc(t)}</b><span>${esc(w)}</span></span></label></li>` : '').join(''));
$('#material').addEventListener('change', ev => { const i = +ev.target.dataset.pk; if (ev.target.checked) got.add(i); else got.delete(i); try { localStorage.setItem('beldsen2', JSON.stringify([...got])); } catch (e) { /* хадгалалтгүй */ } });
$('#copy').onclick = async () => {
  const L = m => PREP.filter(p => !!p[2] === m).map(p => `- ${p[0]}: ${p[1]}`).join('\n'), t = `Санхүүгийн тайланд хэрэгтэй материал\n\nЗаавал:\n${L(true)}\n\nБайгаа бол:\n${L(false)}`;
  try { await navigator.clipboard.writeText(t); toast('Жагсаалтыг хууллаа'); }
  catch (e) { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? 'Жагсаалтыг хууллаа' : 'Хуулж чадсангүй. Жагсаалтаа сонгоод хуулна уу.'); }
};


// ---------------------------------------------------------------- тооцоо (worker)
let worker = null, runN = 0, loaded = 0, busy = false, waiting = false;
var files = [];
let fid = 0, check = null, demo = false;
let answers = {}, skipped = new Set(), seen = {}, seenD = {}, result = null, out = null, tab = 'st', accepted = false, want = '';
const openD = new Set();

function post(m, tr){
  if (!worker){
    worker = new Worker('worker.js?v=' + VER);
    worker.onmessage = ev => on(ev.data);
    worker.onerror = e => { worker = null; loaded = 0; fail('Тооцооны хэрэгсэл ачаалж чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.', e.message); };
  }
  worker.postMessage(m, tr || []);
}
function on(d){
  if (d.type === 'load'){ loaded = d.pct; $('#pbar').style.width = Math.max(4, d.pct) + '%'; if (busy && d.pct < 100) $('#ptitle').textContent = 'Бэлтгэж байна'; }
  else if (d.type === 'log'){ if (busy && view === 'prog') plog(d.msg); }
  else if (d.type === 'scan'){ const f = files.find(x => x.id === d.id); if (f){ f.scan = d.res.files[0]; f.bad = f.scan.kind === 'other'; } render(); if (files.every(x => x.scan || x.err)) post({type: 'check'}); }
  else if (d.type === 'check'){ check = d.res; render(); if (waiting){ waiting = false; run(); } }
  else if (d.type === 'result' && d.n === runN) onResult(d.res);
  else if (d.type === 'found'){ const f = finds[d.k]; delete finds[d.k]; if (f) f(d.res); }
  else if (d.type === 'xlsx' && d.n === runN){
    out = d.error ? {error: d.error} : {name: d.name, xlsx: new Blob([d.data], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), pdf: d.pdf ? new Blob([d.pdf], {type: 'application/pdf'}) : null, note: d.pdfError};
    drawDl(); if (want){ const w = want; want = ''; save(w); }
  }
  else if (d.type === 'error'){
    if (d.of === 'add'){ const f = files.find(x => x.id === d.id); if (f){ f.err = true; f.bad = true; } render(); return; }
    if (d.of === 'search') return;
    if (waitR){ const w = waitR; waitR = null; w.no(d.msg); return; }
    if (!d.n || d.n === runN) fail('Тайлан гаргахад алдаа гарлаа.', d.msg);
  }
}
function plog(m){          // явцыг мөр мөрөөр: уншсан файл, журналын тоо
  if (!/ мөр|НД-8|байна$/.test(m) || m.length > 110) return;
  $('#ptitle').textContent = 'Боловсруулж байна'; const u = $('#plog'), li = document.createElement('li'); li.textContent = m; u.append(li); while (u.children.length > 5) u.firstChild.remove();
}
function toast(t){ document.querySelectorAll('.toast').forEach(e => e.remove()); const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; document.body.append(e); setTimeout(() => e.remove(), 2600); }

// ---------------------------------------------------------------- 2. материал
function render(){
  $('#s-mat').classList.toggle('has', files.length > 0);
  // төрлөөр нь нэгтгэнэ: 12 сарын НД-8 нэг мөр болно, дарж задлаад файлыг хасаж болно
  const G = new Map(), wait = files.filter(f => !f.scan && !f.bad).length, x = f => `<button class="x" aria-label="${esc(f.name)} хасах" data-del="${f.id}">×</button>`;
  for (const f of files) if (f.bad || f.scan){ const k = f.bad ? '!' + f.id : f.scan.label; if (!G.has(k)) G.set(k, []); G.get(k).push(f); }
  $('#flist').innerHTML = (wait ? `<li class="wait"><span class="fn">${files.length - wait} / ${files.length} файл уншсан<span class="bar"><i style="width:${(files.length - wait) / files.length * 100}%"></i></span></span></li>` : '')
    + [...G].sort((a, b) => (b[0][0] === '!') - (a[0][0] === '!')).map(([k, L]) => { const f = L[0], rows = L.reduce((n, q) => n + (q.scan && q.scan.rows || 0), 0);
      if (k[0] === '!') return `<li class="bad"><span class="fn">${esc(f.name)}<small>${esc(f.scan && f.scan.error ? f.scan.error : 'Ямар баримт болохыг тогтоож чадсангүй. Энэ файлгүйгээр үргэлжилнэ.')}</small></span>${x(f)}</li>`;
      if (L.length === 1) return `<li><span class="fn"><b>${esc(k)}</b><small>${esc(f.name)}${rows ? `, ${fmt(rows)} мөр` : ''}</small></span>${x(f)}</li>`;
      return `<li class="grp"><details data-g="${esc(k)}" ${openD.has('g:' + k) ? 'open' : ''}><summary><b>${esc(k)}</b><small>${L.length} файл${rows ? `, ${fmt(rows)} мөр` : ''}</small></summary><ul>${L.map(q => `<li><span>${esc(q.name)}</span>${x(q)}</li>`).join('')}</ul></details></li>`; }).join('');
  const kinds = new Set(files.filter(f => f.scan && !f.bad).map(f => f.scan.kind)), all = files.length && files.every(f => f.scan || f.err);
  const done = check && all, hint = {nd8: done && check.nd_gap.length ? `НД-8: ${span(check.nd_gap)}-р сарынх алга` : kinds.has('nd7') && done && !kinds.has('nd8') ? 'НД-8-ыг ч оруулна уу' : '', loan: done && check.loan_seen ? 'хуулгад зээлийн гүйлгээ байна, оруулна уу' : '', prior_fs: kinds.has('prior_tb') && !kinds.has('prior_fs') ? 'гүйлгээ балансаар орлуулна' : ''};
  const row = ([t, ks, d]) => { const h = hint[ks[0]], ok = ks.some(k => kinds.has(k)); return `<li class="${ok ? 'have' : ''}"><span>${t.replace('и-баримт', '<span class="nw">и-баримт</span>')}${h ? `<small class="hot">${esc(h)}</small>` : d ? `<small>${esc(d)}</small>` : ''}</span></li>`; };
  $('#need').innerHTML = NEED.map(row).join(''); $('#maybe').innerHTML = MAYBE.map(row).join('');
  $('#warn').innerHTML = done ? check.warnings.map(w => `<li>${esc(w)}</li>`).join('') : '';
  $('#ftab').textContent = check && check.year ? `${check.year} он` : 'Материал';
  $('#go').disabled = !files.length || busy;
  $('#gohint').textContent = !files.length ? '' : !all ? 'Уншиж дуустал хүлээнэ үү. Одоо дарвал уншиж дуусмагц эхэлнэ.' : `${files.length} файл${check && check.year ? `, ${check.year} он` : ''}`;
  if (!files.length) $('#miss').innerHTML = '';
}
$('#flist').addEventListener('toggle', ev => { const k = 'g:' + ev.target.dataset.g; if (ev.target.open) openD.add(k); else openD.delete(k); }, true);
$('#flist').onclick = ev => { const b = ev.target.closest('[data-del]'); if (!b) return; const id = +b.dataset.del; files = files.filter(f => f.id !== id); post({type: 'remove', id}); check = null; $('#miss').innerHTML = ''; if (files.length && files.every(f => f.scan || f.err)) post({type: 'check'}); render(); };
async function add(list, errs = [], skip = 0){
  const fresh = [];
  for (const f of list){
    if (files.length >= MAXF){ errs.push(`Файлын дээд тоо ${MAXF}.`); break; }
    if (!/\.(pdf|xlsx?|csv)$/i.test(f.name)){ errs.push(`${f.name}: зөвхөн PDF, Excel, CSV уншина.`); continue; }
    if (f.size > MAXMB * 1048576){ errs.push(`${f.name}: ${MAXMB} МБ-аас том байна.`); continue; }
    if (files.some(x => x.name === f.name && x.size === f.size)) continue;
    const x = {id: ++fid, name: f.name, size: f.size, file: f}; files.push(x); fresh.push(x);
  }
  $('#uerr').innerHTML = errs.map(e => `<div class="alert bad">${esc(e)}</div>`).join('') + (skip ? `<p class="small">PDF, Excel, CSV биш ${skip} файлыг алгаслаа.</p>` : '');
  $('#miss').innerHTML = ''; check = null; render();
  for (const x of fresh){ const data = await x.file.arrayBuffer(); post({type: 'add', id: x.id, name: x.name, data}, [data]); }
}
const drop = $('#drop'), fi = $('#fi');
drop.onclick = () => fi.click();
fi.onclick = e => e.stopPropagation();
drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); fi.click(); } };
const hasFiles = ev => [...(ev.dataTransfer ? ev.dataTransfer.types : [])].includes('Files'), canDrop = () => document.body.className === 'app' && view === 'mat' && !busy;
let dragT = 0;
addEventListener('dragover', ev => { if (!hasFiles(ev)) return; ev.preventDefault(); if (!canDrop()) return; $('#dropall').hidden = false; clearTimeout(dragT); dragT = setTimeout(() => $('#dropall').hidden = true, 220); });
addEventListener('drop', async ev => {
  if (!hasFiles(ev)) return; ev.preventDefault(); $('#dropall').hidden = true; if (!canDrop()) return;
  const ents = [...(ev.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), plain = [...ev.dataTransfer.files];
  if (!ents.some(e => e.isDirectory)) return take(plain);
  const all = [], walk = async e => {
    if (e.isFile) return all.push(await new Promise((ok, no) => e.file(ok, no)));
    const rd = e.createReader(); for (;;){ const L = await new Promise((ok, no) => rd.readEntries(ok, no)); if (!L.length) break; for (const x of L) await walk(x); }
  };
  try { for (const e of ents) await walk(e); } catch (e) { /* уншигдаагүйг алгасна */ }
  take(all, true);
});
fi.onchange = () => { take([...fi.files]); fi.value = ''; };
$('#dir').onclick = () => $('#fd').click();
$('#fd').onchange = ev => { take([...ev.target.files], true); ev.target.value = ''; };
// ZIP, хавтас: доторх PDF, Excel, CSV-г л авна, бусдыг нэг мөрөөр хэлнэ
const GOOD = /\.(pdf|xlsx?|csv)$/i, JUNK = /(^|\/)(~\$|\.|__MACOSX|Thumbs\.db|desktop\.ini)/i;
async function unzip(file){
  const b = await file.arrayBuffer(), v = new DataView(b), u = new Uint8Array(b), out = [];
  let e = b.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('ZIP биш');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--){
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP эвдэрсэн');
    const fl = v.getUint16(p + 8, true), m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), nb = u.subarray(p + 46, p + 46 + nl);
    let name; try { name = new TextDecoder('utf-8', {fatal: true}).decode(nb); } catch (x) { name = new TextDecoder('ibm866').decode(nb); }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (name.endsWith('/') || JUNK.test(name)) continue;
    if (fl & 1) throw new Error('Нууц үгтэй ZIP');
    if (!GOOD.test(name)){ out.push(new File([], name.split('/').pop())); continue; }
    const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u.subarray(s, s + cs);
    const data = m === 0 ? raw : m === 8 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : null;
    if (data) out.push(new File([data], name.split('/').pop()));
  }
  return out;
}
async function take(list, folder){
  if (demo){ clearAll(); show('mat'); }                     // жишээний файл, төлөв өөрийн материалд үлдэхгүй
  let all = [], errs = [], skip = 0;
  for (const f of list){
    if (/\.zip$/i.test(f.name)){ try { all.push(...await unzip(f)); folder = true; } catch (e) { errs.push(`${f.name}: ${/Нууц/.test(e.message) ? 'нууц үгтэй ZIP-ийг нээж чадахгүй.' : 'ZIP-ийг нээж чадсангүй. Файлуудаа шууд оруулна уу.'}`); } }
    else if (/\.(rar|7z)$/i.test(f.name)) errs.push(`${f.name}: RAR, 7z нээхгүй. ZIP болгох эсвэл файлуудаа шууд оруулна уу.`);
    else if (!JUNK.test(f.name)) all.push(f);
    else skip += 0;
  }
  if (folder){ const n = all.length; all = all.filter(f => GOOD.test(f.name)); skip = n - all.length; }
  await add(all, errs, skip);
}
function clearAll(){ files.forEach(f => post({type: 'remove', id: f.id})); files = []; check = null; demo = false; answers = {}; skipped = new Set(); seen = {}; seenD = {}; result = null; out = null; accepted = false; chatReset(); tab = 'st'; openD.clear(); runN++; busy = false; waiting = false; $('#out').innerHTML = ''; $('#uerr').innerHTML = ''; render(); }
$('#demo').onclick = async () => {
  clearAll(); demo = true; view = 'prog'; busyOn(); location.hash = 'tailan';
  try {
    const names = ['jishee-e-balance-2025.pdf', 'jishee-bank-huulga-2026.xlsx', 'jishee-ebarimt-borluulalt-2026.xlsx', 'jishee-ebarimt-hudaldan-avalt-2026.xlsx', 'jishee-tatvar-tololt-2026.xlsx', 'jishee-nd8-2026.xlsx'];
    const got = await Promise.all(names.map(async n => { const r = await fetch('demo/' + n); if (!r.ok) throw new Error(n); return new File([await r.blob()], n); }));
    waiting = true; await add(got);
  } catch (e) { clearAll(); location.hash = ''; toast('Жишээг ачаалж чадсангүй. Дахин оролдоно уу.'); }
};
$('#go').onclick = () => start();                 // файл дутуу ч зогсоохгүй, алдаа гэж харуулахгүй: чатад энгийнээр дурдана
function start(){ $('#miss').innerHTML = ''; waitR = null; typing = false; live = ''; result = null;      // чатын дуусаагүй тооцоог орхино, эс бөгөөс үр дүн нь түүнд очиж дэлгэц гацна
  if (files.every(f => f.scan || f.err) && check) run(); else { waiting = true; busyOn(); } }

// ---------------------------------------------------------------- боловсруулалт
function busyOn(){
  busy = true;
  if (view === 'rep' && result){ $('#out').classList.add('busy'); return; }
  $('#ptitle').textContent = loaded < 100 ? 'Бэлтгэж байна' : 'Боловсруулж байна'; $('#pbar').style.width = Math.max(4, loaded) + '%'; $('#plog').innerHTML = ''; show('prog');
}
function run(){ busyOn(); out = null; const n = ++runN; setTimeout(() => post({type: 'run', n, ids: files.filter(f => !f.err).map(f => f.id), answers, quiet: !demo && view !== 'rep'}), 30); }
window.run = run;
function fail(msg, det){
  busy = false; waiting = false; $('#out').classList.remove('busy'); result = null; if (demo) clearAll(); show('mat'); render();
  $('#miss').innerHTML = `<div class="alert bad" role="alert"><b>${esc(msg)}</b> Дахин «Боловсруулж эхлэх» дарж үзнэ үү. Давтагдвал доорх бичвэрийг ganzoganzo1004@gmail.com руу илгээнэ үү.<p class="small">${esc(det || '')}</p></div>`;
}
function keepQ(res){ result = res; (res.questions || []).forEach(q => seen[q.id] = q); (res.decisions || []).forEach(q => { if (!seen[q.id]) seenD[q.id] = q; }); }
function onResult(res){
  if (waitR){ const w = waitR; waitR = null; if (res.error) return w.no(res.error); keepQ(res); return w.ok(res); }        // чат дундуур дахин бодсон
  if (res.error){ fail('Тайлан гаргахад алдаа гарлаа.', res.error); return; }
  const again = view === 'rep' && !!result; busy = false; keepQ(res); $('#out').classList.remove('busy');
  try { if (again || demo){ draw(); if (again) toast('Тайлан шинэчлэгдлээ'); else show('rep'); return; }
    chatStart(); } catch (e) { fail('Тайлан гаргахад алдаа гарлаа.', String(e && e.message || e)); }      // хэзээ ч чимээгүй гацахгүй
}

const TEXTY = ['part', 'amount', 'text'];               // сонголт нь дүн шаарддаг
// 3. асуулт хариулт: chat.js

// ---------------------------------------------------------------- 4. тайлан
const listD = () => Object.values(seenD).filter(q => !seen[q.id] && (result.decisions.some(x => x.id === q.id) || answers[q.id] !== undefined)).sort((a, b) => (b.amount || 0) - (a.amount || 0));
function dHtml(q){
  const a = answers[q.id], cur = a === undefined ? q.recommended : typeof a === 'object' ? a.choice : a, id = esc(q.id), fa = q.id.startsWith('asset:');
  return `<div class="dec${a !== undefined ? ' mine' : ''}"><div>${esc(q.short || q.text)}</div>
    <div class="dc"><select data-dec="${id}" aria-label="${esc(q.short || q.text)}">${q.options.map(([k, l]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    ${TEXTY.includes(cur) ? `<input type="text" id="d_${id}" data-dect="${id}" aria-label="Дүн" placeholder="Дүн, ₮" value="${esc(typeof a === 'object' ? a.text || '' : '')}">` : ''}</div></div>`;
}
const quick = () => (result.seconds || 0) < 8;                       // бага материалд солилт бүрийн дараа шууд шинэчилнэ
function answered(){ if (quick()) run(); else draw(); }
function citRows(c){                                     // ашгаас ногдсон татвар хүртэл мөр мөрөөр
  const R = [], add = (t, v, k) => { if (k || Math.abs(v) >= 1) R.push(`<tr class="${k === 2 ? 'tot' : k ? 'k' : ''}"><td>${t}</td><td>${acct(v)}</td></tr>`); };
  if (c.simplified) add('Орлогын нийт дүн', c.annual, 1);
  else { add('Татварын өмнөх ашиг', c.pbt, 1); add('Татвараас хасагдахгүй зардал', c.nondeduct); add('Баримтгүй, хязгаараас хэтэрсэн зардал', (c.over || []).reduce((n, o) => n + o.add, 0)); add('Чөлөөлөгдөх, тусдаа татвартай орлого', -((c.exempt || 0) + (c.sep || 0))); add('Ханшийн бодит бус зөрүү', -(c.temp || 0));
    add('Өмнөх оны алдагдал', -(c.loss_used || 0)); add('Татвар ногдуулах орлого', c.taxable, 1); }
  add(`Ногдсон ААНОАТ, ${c.simplified || c.regime === '1%' ? '1%' : c.taxable <= c.params.brackets[0][0] ? '10%' : '10%, 25%'}`, c.tax, 2); if (c.refund){ add('Үүнээс буцаан авах 90%', -c.refund); add('Буцаалтын дараах татварын зардал', c.tax - c.refund, 1); }
  return `<table class="bk">${R.join('')}</table>`;
}
function citCard(k, rc){
  const row = x => `<li><b>${esc(x.label)}</b>: ${fmt(x.amount)}₮${x.law ? ` (хууль ${esc(x.law)})` : ''}<span class="muted">${esc(x.how)}</span></li>`;
  const no = k.lines.filter(x => x.st === 'Хасаагүй'), ck = k.lines.filter(x => x.st !== 'Хасаагүй');
  return `<div id="citcard">${citRows(result.cit)}<p>${esc(k.how)}</p>
    ${no.length ? `<h3>Татвараас хасаагүй зардал</h3><ul class="li">${no.map(row).join('')}</ul>` : ''}
    ${ck.length ? `<h3>Та өөрөө шалгах зүйл</h3><ul class="li">${ck.map(row).join('')}</ul>` : ''}
    ${k.steps.length > 1 ? `<h3>90%-ийн буцаалт авахын тулд</h3><ol class="li num">${k.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : k.steps.map(t => `<p>${esc(t)}</p>`).join('')}
    ${rc ? `<h3>Зардал баримттайгаа таарч байна уу</h3><p>Татварын алба тайлангийн зардлыг и-баримтын дүнтэй тулгадаг. ${esc(rc.text)}</p>
    <details><summary>Зардал бүрийг юугаар нотлох вэ (${rc.rows.length})</summary><ul class="li">${rc.rows.map(x => `<li><b>${esc(x.label)}</b>: ${fmt(x.amount)}₮${x.st === 'Нотлогдсон' ? '' : ` <b class="neg">${esc(x.st)}</b>`}<span class="muted">${esc(x.doc)}</span></li>`).join('')}</ul></details>` : ''}
    <p class="muted">${esc(k.edit)}</p></div>`;
}
// ---- өртгийн карт: яаж тооцсон, өөр хувь эсвэл тооллогоор бол яах вэ, нэмэлт тохиолдол
let sim = {rate: '', count: ''}, adjSel = '';
const pnum = v => { const n = parseFloat(String(v || '').replace(/[^\d.]/g, '')); return isNaN(n) ? null : n; };
const adjs = () => Array.isArray(answers.inv_adj) ? answers.inv_adj : [];
function simCost(){
  const k = result.cost.calc, r = pnum(sim.rate), c = pnum(sim.count), top = k.avail + k.fg;
  if (c !== null) return {goods: Math.max(0, top - c), closing: c, over: c > top};
  if (r === null || r <= 0) return null;
  let g = k.sales / (1 + r / 100) - (k.act === 'production' ? k.other : 0);
  const need = g - top; g = Math.min(top, Math.max(0, g));
  return {goods: g, closing: top - g, short: need > 1 ? need : 0};
}
window.simSet = (f, v) => { sim[f] = v; if (v.trim()) sim[f === 'rate' ? 'count' : 'rate'] = ''; const o = document.getElementById(f === 'rate' ? 's_count' : 's_rate'); if (o && v.trim()) o.value = ''; simOut(); };
function simOut(){
  const el = document.getElementById('simout'); if (!el) return;
  const k = result.cost.calc, x = simCost(), b = document.getElementById('simgo');
  b.disabled = !x || x.over;
  if (!x){ el.innerHTML = '<span class="muted">Аль нэгийг нь бичмэгц өртөг, үлдэгдэл, цэвэр ашиг, ААНОАТ энд гарна.</span>'; return; }
  if (x.over){ el.innerHTML = `<b>Энэ дүн байсан бараанаас их байна.</b> <span class="muted">Хамгийн ихдээ ${fmt(k.avail + k.fg)}₮ үлдэх боломжтой. Худалдан авалтын и-баримтаа шалгана уу.</span>`; return; }
  el.innerHTML = whatIf(x.goods, x.closing) + (x.short ? `<p class="muted">Бараа ${fmt(x.short)}₮-өөр хүрэлцэхгүй тул байгаа хэмжээгээр хязгаарлана. Дутуу и-баримт байгаа эсэхээ шалгана уу.</p>` : '');
}
window.simGo = () => { const c = pnum(sim.count), r = pnum(sim.rate); if (c === null && r === null) return;
  answers.inv_rate = c !== null ? {choice: 'count', text: String(c)} : {choice: 'rate', text: String(r)}; if (answers.talk) setTalk(noGap(answers.talk)); sim = {rate: '', count: ''}; run(); };
window.adjPick = v => { adjSel = v; const a = result.cost.adj.find(x => x.k === v), h = document.getElementById('adjhow'); if (h) h.textContent = a ? a.how + '.' : ''; };
window.adjAdd = () => { const a = pnum(document.getElementById('adjamt').value), t = document.getElementById('adjnote').value.trim(); if (!adjSel || !a) return;
  answers.inv_adj = [...adjs(), {k: adjSel, amount: a, note: t}]; adjSel = ''; draw();  };
window.adjDel = i => { answers.inv_adj = adjs().filter((_, j) => j !== i); if (!answers.inv_adj.length) delete answers.inv_adj; draw(); };
window.wageSet = v => { const n = pnum(v); if (n) answers.cost_wage = String(Math.min(100, n)); else delete answers.cost_wage; const b = document.getElementById('costgo'); if (b) b.disabled = false; };
function costCard(k){
  const sg = {'+': '', '−': '−', '=': ''}, last = x => x.s === '=';
  const A = adjs(), nm = x => (k.adj.find(a => a.k === x.k) || {}).label || x.k;
  return `<div id="costcard"><p>${esc(k.how)}${k.margin ? ' ' + esc(k.margin) : ''}</p>
    ${k.rows.length > 1 ? `<table class="ctab">${k.rows.filter(x => x.k !== 'goods' || k.rows.some(y => y.k === 'dir')).map(x => `<tr${last(x) ? ' class="sum"' : ''}><td>${esc(x.label)}</td><td>${sg[x.s]}${fmt(x.amount)}</td></tr>`).join('')}</table>` : ''}
    ${k.calc ? `<div class="sim"><b>Өөр хувь эсвэл тооллогын дүнгээр тооцвол</b>
      <div class="row"><label>Нэмэгдлийн хувь<input type="text" inputmode="decimal" id="s_rate" value="${esc(sim.rate)}" placeholder="жишээ: 25" oninput="simSet('rate', this.value)"></label>
      <label>эсвэл тооллого, авсан үнээр (₮)<input type="text" inputmode="numeric" id="s_count" value="${esc(sim.count)}" placeholder="жишээ: 12,500,000" oninput="simSet('count', this.value)"></label>
      <button class="btn" id="simgo" onclick="simGo()" disabled>Тайланд тусгах</button></div><div id="simout" class="out"></div></div>` : ''}
    ${k.check.length ? `<h3>Та өөрөө шалгах зүйл</h3><ul class="li">${k.check.map(x => `<li><b>${esc(x.label)}</b>${x.amount ? ': ' + fmt(x.amount) + '₮' : ''}<span class="muted">${esc(x.how)}</span></li>`).join('')}</ul>` : ''}
    ${k.adj.length || k.wage ? `<details ${A.length ? 'open' : ''}><summary>Нэмэлт тохиолдол: ${k.calc ? 'муудсан, дутсан, өөрөө хэрэглэсэн бараа' + (k.activity === 'production' ? ', зарагдаагүй бүтээгдэхүүн' : '') : 'дуусаагүй ажил, ажилчдын цалин'}</summary>
      ${A.length ? `<ul class="li">${A.map((x, i) => `<li>${esc(nm(x))}: <b>${fmt(x.amount)}₮</b> ${esc(x.note || '')} <button class="btn ghost" onclick="adjDel(${i})">Хасах</button></li>`).join('')}</ul>` : ''}
      ${k.adj.length ? `<div class="adj"><label>Юу болсон бэ<select id="adjk" onchange="adjPick(this.value)"><option value="">Сонгоно уу</option>${k.adj.map(a => `<option value="${a.k}" ${adjSel === a.k ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}</select></label>
        <label>Дүн, авсан үнээр (₮)<input type="text" inputmode="numeric" id="adjamt"></label><label>Тайлбар (заавал биш)<input type="text" id="adjnote"></label><button class="btn ghost" onclick="adjAdd()">Нэмэх</button></div>
        <p class="muted" id="adjhow">${adjSel ? esc((k.adj.find(a => a.k === adjSel) || {}).how || '') : ''}</p>` : ''}
      ${k.wage && k.activity !== 'trade' ? `<div class="adj"><label>Цалин, НДШ ${fmt(k.wage.amount)}₮-ийн хэдэн хувь нь үйлдвэрлэл, үйлчилгээний ажилчдынх вэ<input type="text" inputmode="decimal" placeholder="жишээ: 70" value="${esc(answers.cost_wage || (k.wage.pct || ''))}" oninput="wageSet(this.value)"></label></div>
        <p class="muted">Бичвэл энэ хэсгийг өртөгт шилжүүлнэ. Ашиг, татвар өөрчлөгдөхгүй.</p>` : ''}
      <p><button class="btn" id="costgo" onclick="run()" ${A.length || answers.cost_wage ? '' : 'disabled'}>Тайланг шинэчлэх</button></p></details>` : ''}
    <p class="muted">Excel-ийн «Өртгийн тооцоо» хуудсанд энэ тооцоо томьёотойгоо, өөр хувилбарууд, гараар бичих бэлэн бичилтийн хамт бий.</p></div>`;
}


const tidy = t => t === t.toUpperCase() && t.length > 6 ? t[0] + t.slice(1).toLowerCase() : t;          // «НИЙТ ХӨРӨНГӨ» → «Нийт хөрөнгө»
function table(rows, title, y, co, tot){
  const c = v => `<td class="${Math.round(v || 0) < 0 ? 'neg' : ''}">${acct(v)}</td>`;
  return `<table class="st-t"><caption>${title}</caption><thead><tr><th>${esc(co)}, ₮</th><th>${y - 1} он</th><th>${y} он</th></tr></thead><tbody>${rows.map(([n, t, a, b, s]) => `<tr class="${s ? 'sum' : ''}${tot.includes(n) ? ' tot' : ''}"><td>${esc(tidy(t))}</td>${c(a)}${c(b)}</tr>`).join('')}</tbody></table>`;
}
// ороогүй файл бол алдаа биш: нэг мөрөөр, энгийнээр дурдана
const LACK = {prior: ['өмнөх оны тайлан', 'эхний үлдэгдлийг бусад баримтаас тооцсон'], bank: ['дансны хуулга', 'төлбөрүүдийг бэлнээр хийсэн гэж үзсэн'], ebarimt_sales: ['борлуулалтын и-баримт', 'борлуулалтыг дансны орлогоос тооцсон'],
  ebarimt_purchase: ['худалдан авалтын и-баримт', 'өртөг, зардал дутуу, ашиг бодитоос их гарсан байж болно'], tax_history: ['татвар төлөлтийн түүх', 'татварын төлөлтийг хуулгаар тооцсон'], tax_balance: ['татварын үлдэгдлийн тооцоо', 'НӨАТ-ын үлдэгдлийг и-баримтаар тооцсон'], nd8: ['НДШ-ийн тайлан', 'цалин, НДШ-ийг оруулаагүй']};
const lackL = () => ((result.materials || {}).lack || []).map(k => LACK[k]).filter(Boolean);
const soft = t => /ороогүй|ирээгүй/.test(t.slice(0, 160)) && /файл|тайлан|хуулга|НД-8|и-баримт/i.test(t.slice(0, 160));
const iss = i => ({t: Array.isArray(i) ? i[0] : i.text || String(i), l: Array.isArray(i) ? i[3] : i.level});
const fold = (id, t, h) => `<details class="fold" data-od="${id}" ${openD.has(id) ? 'open' : ''}><summary>${t}</summary>${h}</details>`;
function panel(r, k){
  const co = (r.company || {}).name || 'Компани';
  if (k === 'st') return `<section class="pg flat">${table(r.statements.sbt.filter(x => x[2] || x[3] || x[0] === '1.3' || x[0] === '2.4'), 'Санхүүгийн байдлын тайлан', r.year, co, ['1.3', '2.4'])}</section><section class="pg flat">${table(r.statements.odt, 'Орлогын дэлгэрэнгүй тайлан', r.year, co, ['22'])}</section>`;
  if (k === 'q') return `<section class="pg"><h2>Систем ингэж шийдсэн</h2><p class="muted">Журналд бичигдсэн. Буруу бол солиорой, тайлан өөрөө шинэчлэгдэнэ.</p>${listD().map(dHtml).join('')}</section>${quick() ? '' : '<button class="btn" onclick="run()">Өөрчлөлтөөр шинэчлэх</button>'}`;
  const L = r.issues.map(iss).filter(x => !x.t.startsWith('Систем шийдсэн:')).map(x => soft(x.t) ? {...x, l: 'Бага'} : x), hi = L.filter(x => x.l === 'Өндөр'), mid = L.filter(x => x.l === 'Дунд'), lo = L.filter(x => x.l !== 'Өндөр' && x.l !== 'Дунд'), bad = (r.acceptance || []).filter(a => !a.ok), m = r.materials || {missing: [], warnings: []};
  const own = x => /ингэж тооцсон:|^НӨАТ-ыг хасаж болохгүй 6/.test(x.t), all_ = [...hi, ...mid], order = all_.filter(x => !own(x)), top = order.slice(0, 5), rest = [...order.slice(5), ...all_.filter(own), ...lo];      // тусдаа тайлбартайг давтахгүй
  const nil = x => x.doc === null || x.doc === undefined, cl = r.closing || [], mk = x => nil(x) ? ['no', 'Баримт алга'] : Math.abs(x.book - x.doc) <= Math.max(1, Math.abs(x.doc) * .001) ? ['ok', 'Таарсан'] : ['bad', 'Зөрүү ' + fmt(x.book - x.doc)];
  const lk = lackL(), first = [...bad.map(a => ['hi', `${a.name}: ${a.detail}`]), ...m.warnings.map(x => ['mid', x]), ...top.map(x => [x.l === 'Өндөр' ? 'hi' : 'mid', x.t]), ...(lk.length ? [['mid', `Энэ файлгүйгээр гаргасан: ${lk.map(x => `${x[0]} (${x[1]})`).join('; ')}. Нэмж оруулбал дүн нарийсна.`]] : [])];
  return `<section class="pg"><h2>${first.length ? 'Та үүнийг нягтлаарай' : 'Заавал шалгах зүйл алга'}</h2>${first.length ? `<ul class="iss">${first.map(([c, t]) => `<li class="${c}">${esc(t)}</li>`).join('')}</ul>` : ''}
    ${cl.length ? `<h3>Оны эцсийн үлдэгдэл</h3><div class="tw"><table class="ctab clos"><thead><tr><th>Данс</th><th>Тайланд</th><th>Баримтаар</th></tr></thead>${cl.map(x => { const [c, t] = mk(x); return `<tr><td>${esc(x.t)}</td><td>${acct(x.book)}</td><td>${nil(x) ? '' : acct(x.doc) + '<br>'}<span class="stt ${c}">${t}</span></td></tr>`; }).join('')}</table></div>` : ''}
    ${r.cost ? fold('cost', 'Өртгийг яаж тооцсон бэ', costCard(r.cost)) : ''}${r.cit && r.cit.card ? fold('cit', 'Орлогын татварыг яаж тооцсон бэ', citCard(r.cit.card, r.cit.recon)) : ''}
    ${rest.length ? fold('rest', `Бусад ${rest.length} тэмдэглэл`, `<ul class="iss">${rest.map(x => `<li>${esc(x.t)}</li>`).join('')}</ul>`) : ''}</section>`;
}
function draw(){
  const r = result; if (!r) return;
  const c = r.company || {}, S = k => (r.statements.odt.find(x => x[0] === k) || [])[3], assets = (r.statements.sbt.find(x => x[0] === '1.3') || [])[3];
  const ni = r.issues.filter(i => iss(i).l === 'Өндөр' && !soft(iss(i).t)).length, T = [['st', 'Тайлан'], ...(listD().length ? [['q', 'Системийн шийдвэр']] : []), ['iss', 'Нягтлах', ni]];
  if (!T.some(t => t[0] === tab)) tab = 'st';
  const num = (t, v) => `<div><span>${t}</span><b class="${v < 0 ? 'neg' : ''}">${acct(v)}${Math.round(v) ? '₮' : ''}</b></div>`, est = !demo && r.questions.some(q => q.id === 'inv_rate') && r.cost && r.cost.calc;
  $('#out').innerHTML = `<div class="rep">
  <h1>Тайлан бэлэн боллоо</h1><p class="co">${esc(c.name || 'Компани')}, ${esc(r.year)} он${demo ? '. Зохиомол жишээ' : ''}</p>
  <div class="nums">${num('Борлуулалт', S('1'))}<div><span>Цэвэр ${S('22') < 0 ? 'алдагдал' : 'ашиг'}</span><b class="${S('22') < 0 ? 'neg' : ''}">${acct(S('22'))}${Math.round(S('22')) ? '₮' : ''}</b>${S('1') > 0 ? demo ? `<small>${pc(margin())}%</small>` : `<button class="txt" id="margin">${pc(margin())}%, өөрчлөх</button>` : ''}</div>${num('Нийт хөрөнгө', assets)}<div><span>Ногдсон ААНОАТ</span><b>${acct(r.cit ? r.cit.tax : 0)}${r.cit && Math.round(r.cit.tax) ? '₮' : ''}</b>${demo || !r.cit ? '' : '<button class="txt" id="taxsee">Яаж бодсон бэ</button>'}</div></div>
  ${est ? `<div class="alert est"><b>Өртөг, ашиг таамаг дүн.</b> Оны эцсийн барааны үлдэгдлээ бичээгүй байна.${S('18') < 0 ? ' Алдагдал нь үүнээс болсон байж болно.' : ''} <button class="txt" id="now">Одоо бичих</button></div>` : ''}
  ${demo ? '' : '<p class="more"><button class="btn ghost" id="talkmore">Чатаар засвар хийх</button></p>'}
  <section class="get" id="get"><p class="warn-t">Энэхүү санхүүгийн тайланг зөвхөн таны оруулсан баримт, материал, өгсөн тайлбарт үндэслэн боловсруулсан. Мэдээллийн бүрэн бүтэн байдал, ААНОАТ-ын ногдуулалт, татварын тохируулга, онцгой ажил гүйлгээг нягталж баталгаажуулна уу. Санхүүгийн тайлангийн үнэн зөвийг эцсийн байдлаар байгууллагын удирдлага, ерөнхий нягтлан бодогч хариуцах тул e-balance системд оруулахаас өмнө сайтар нягтална уу.</p>
    <label class="agree"><input type="checkbox" id="acc" ${accepted ? 'checked' : ''}><span>Анхааруулгыг уншиж, зөвшөөрч байна</span></label>
    <div class="pair"><button class="btn huge" id="dlp" data-dl="pdf">PDF татах</button><button class="btn huge" id="dl" data-dl="xlsx">Excel татах</button></div><p class="muted small" id="dlh" role="status"></p></section>
  <div class="tabs" role="tablist">${T.map(([k, t, n]) => `<button role="tab" id="tb_${k}" aria-controls="panel" aria-selected="${k === tab}" data-tab="${k}">${t}${n ? `<i>${n}</i>` : ''}</button>`).join('')}</div>
  <div id="panel" role="tabpanel" aria-labelledby="tb_${tab}">${panel(r, tab)}</div>
  <p class="after"><button class="btn ghost" id="again">${demo ? 'Өөрийн тайлангаа гаргах' : 'Файл нэмж, дахин гаргах'}</button></p></div>`;
  if ($('#simout')) simOut();
  if ($('#now')) $('#now').onclick = () => chatGo('stock');
  if ($('#talkmore')) $('#talkmore').onclick = () => chatGo('after');
  if ($('#margin')) $('#margin').onclick = () => chatGo('profit');
  if ($('#taxsee')) $('#taxsee').onclick = () => { tab = 'iss'; openD.add('cit'); draw(); const e = document.querySelector('[data-od="cit"]'); if (e) e.scrollIntoView({block: 'start'}); };
  $('#acc').onchange = e => { accepted = e.target.checked; drawDl(); };
  $('#again').onclick = () => { if (demo){ clearAll(); show(paid ? 'mat' : 'pay'); } else { show('mat'); render(); } };
  drawDl();
}
function drawDl(){
  if (!$('#dl')) return;
  const err = out && out.error;
  for (const b of document.querySelectorAll('[data-dl]')){ const k = b.dataset.dl; b.disabled = !accepted || !!err || !!want || (out && k === 'pdf' && !out.pdf); b.textContent = want === k ? 'Бэлтгэж байна…' : k === 'pdf' ? 'PDF татах' : 'Excel татах'; }
  $('#dlh').textContent = err ? 'Файл үүсгэхэд алдаа гарлаа: ' + err : out && !out.pdf ? 'PDF гарсангүй. Excel-ээ нээгээд PDF болгож хадгална уу.' : want ? (result && result.journal_rows > 8000 ? `Гүйлгээ олон (${fmt(result.journal_rows)} мөр) тул хэдэн минут болно. Хуудсаа хаахгүй хүлээнэ үү, бэлэн болмогц татагдана.` : 'Бэлэн болмогц татагдана.') : '';
}
$('#out').addEventListener('click', ev => {
  const d = ev.target.closest('[data-dl]'); if (d){ if (out && !out.error) save(d.dataset.dl); else { want = d.dataset.dl; drawDl(); } return; }
  const t = ev.target.closest('[data-tab]'); if (t){ tab = t.dataset.tab; const y = scrollY; draw(); scrollTo(0, y); $(`[data-tab="${tab}"]`).focus({preventScroll: true}); }
});
$('#out').addEventListener('toggle', ev => { const k = ev.target.dataset && ev.target.dataset.od; if (k){ if (ev.target.open) openD.add(k); else openD.delete(k); } }, true);
$('#out').addEventListener('change', ev => {
  const s = ev.target.closest('[data-dec]'), t = ev.target.closest('[data-dect]');
  if (s){ const id = s.dataset.dec; if (TEXTY.includes(s.value)){ answers[id] = {choice: s.value, text: ''}; draw(); document.getElementById('d_' + id).focus(); return; } answers[id] = s.value; answered(); }
  else if (t){ const id = t.dataset.dect, a = answers[id], c = a === undefined ? seenD[id].recommended : typeof a === 'object' ? a.choice : a; answers[id] = {choice: c, text: t.value.trim()}; answered(); }
});
// claude.ai дотор нээгдсэн үед татах зөвшөөрлийг нь ашиглана, ердийн сайтад шууд татна
const host = window.claude && window.claude.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
async function save(k){
  if (!out || !out[k]) return drawDl();
  const name = out.name.replace(/\.xlsx$/, '.' + k), d = await host;
  if (d){ try { await d.save({filename: name, data: out[k]}); } catch (e) { drawDl(); $('#dlh').textContent = 'Татаагүй байна. Дахин дарж зөвшөөрнө үү.'; return; } drawDl(); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(out[k]); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); drawDl();
}
render(); route();
