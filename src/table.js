// Вкладка «Таблиця» — власна електронна таблиця 911Helper (вигляд OpenOffice Calc), дані зберігаються локально
(() => {
const $ = s => document.querySelector(s), E = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
let G = [], V = null, CUR = { c: {}, upd: 0 }, MONTHS = [], ST = null, Y, M, edit = false, draft = null, undo = [], redo = [], sel = { r: 2, c: 1, r2: 2, c2: 1 }, cells = [], ed = null, scanning = false, sheet = 'report', HALL = false;
const METHOD = { uia: 'Windows UI Automation', ocr: 'Локальне OCR', mixed: 'Комбіноване розпізнавання' };
const nowD = () => new Date(), dim = (y, m) => new Date(y, m, 0).getDate(), key = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const LH = 22, RN = 46, DEF = { A: 230, B: 130, D: 96, P: 70, R: 24 };
const letter = i => { let s = ''; i++; while (i > 0) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; };
const parseMoney = t => { t = String(t).replace(/[\s\u00a0]/g, '').replace(',', '.'); if (t === '') return null; const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(t); if (!m) return NaN; return (m[1] ? -1 : 1) * (parseInt(m[2], 10) * 100 + parseInt(((m[3] || '') + '00').slice(0, 2), 10)); };
const fmt = c => c == null ? '' : (c / 100).toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rawOf = c => c == null ? '' : (c / 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
const clone = o => JSON.parse(JSON.stringify(o));
const blankView = () => ({ zoom: 100, colW: {}, rowH: {}, marks: true, grid: true });
const cur = () => edit ? draft : CUR;
const p2 = n => String(n).padStart(2, '0'), fmtDate = ts => { const d = new Date(ts); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`; }, fmtTime = ts => { const d = new Date(ts); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const fullDT = ts => `${fmtDate(ts)} о ${fmtTime(ts)}`, shortDT = ts => `${fmtDate(ts)} ${fmtTime(ts)}:${p2(new Date(ts).getSeconds())}`;
const rel = ts => { const d = new Date(ts), n = new Date(), y = new Date(n); y.setDate(n.getDate() - 1); return d.toDateString() === n.toDateString() ? `сьогодні о ${fmtTime(ts)}` : d.toDateString() === y.toDateString() ? `вчора о ${fmtTime(ts)}` : fullDT(ts); };
const N = () => dim(Y, M), LASTC = () => 2 * N() + 1;
// кожна дата = дві суміжні підколонки: «Продано аптекою» (парна) і «% виконання» (непарна). У базі лишається: стовпець 1 = план, стовпець (день+1) = накопичені продажі.
const isPct = c => c >= 2 && c % 2 === 1, isSold = c => c >= 2 && c % 2 === 0, dayOf = c => c >> 1, sc = c => c < 2 ? c : dayOf(c) + 1, soldCol = d => 2 * d, defW = c => c === 0 ? DEF.A : c === 1 ? DEF.B : isPct(c) ? DEF.P : DEF.D;
const pctOf = (sold, plan) => sold == null || !plan ? null : Math.round(sold * 10000 / plan) / 100, pctStr = p => p == null ? '' : p.toFixed(2) + '%';
let pickDay = null, GREEN = new Set(), GREENK = '', quickPlan = false;
const targetDay = () => pickDay || nowD().getDate();
let saveT; const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { api.dbView(V).catch(() => {}); }, 350); }; // лише параметри вигляду; дані таблиці пишуться транзакціями в SQLite
const tst = t => { if (typeof toast === 'function') toast(t); };

// ---------- обчислення (цілі копійки — без похибок округлення) ----------
// Рядки аркуша: 0–1 двоповерхова шапка, далі групи (їх кількість довільна — нові групи додаються зі сканування), останній рядок — «Разом по аптеці».
// У базі клітинка = «номер групи:стовпець» (стовпець 1 — план, день+1 — накопичені продажі).
const HR = 2, NR = () => G.length + 3, isG = r => r >= HR && r <= G.length + 1, isT = r => r === G.length + 2, gid = r => r - 1, sk = (r, c) => gid(r) + ':' + sc(c);
const rowH = r => V.rowH[r] || (r === 1 ? 40 : DEF.R), gv = (g, col) => { const x = cur().c[g + ':' + col]; return x && x.v != null ? x.v : null; };
const val = (r, c) => gv(gid(r), sc(c));
function calc() { const n = N(); let P = 0; const T = Array(n + 2).fill(0);
  for (let g = 1; g <= G.length; g++) { const p = gv(g, 1); if (p != null) P += p; for (let d = 1; d <= n; d++) { const v = gv(g, d + 1); if (v != null) T[d] += v; } }
  return { P, T }; }
function textOf(r, c, k) { // що показувати в клітинці
  if (r === 0) return c >= 2 && isSold(c) ? p2(dayOf(c)) : '';
  if (r === 1) return c === 0 ? 'Група' : c === 1 ? 'План на місяць' : isSold(c) ? 'Продано аптекою, грн' : 'Виконання плану, %';
  if (c === 0) return isT(r) ? 'Разом по аптеці' : G[gid(r) - 1];
  if (isT(r)) return c === 1 ? fmt(k.P) : isSold(c) ? (k.T[dayOf(c)] ? fmt(k.T[dayOf(c)]) : '') : (k.T[dayOf(c)] ? pctStr(pctOf(k.T[dayOf(c)], k.P)) : '');
  if (isPct(c)) return pctStr(pctOf(val(r, c - 1), val(r, 1)));
  return fmt(val(r, c));
}
function rawText(r, c, k) { // що показувати в рядку формул
  if (r < 2 || c === 0) return textOf(r, c, k);
  if (isT(r)) return c === 1 || isSold(c) ? `=SUM(${letter(c)}3:${letter(c)}${G.length + 2})` : `=IF($B${r + 1}>0;${letter(c - 1)}${r + 1}/$B${r + 1};"")`;
  if (isPct(c)) return `=IF($B${r + 1}>0;${letter(c - 1)}${r + 1}/$B${r + 1};"")`;
  return rawOf(val(r, c));
}
const editable = (r, c) => isG(r) && (c === 1 || (isSold(c) && c <= 2 * N()));

// ---------- побудова сітки ----------
function build() {
  const n = N(), L = LASTC(), g = $('#sh-grid'); cells = [];
  
  let h = `<colgroup><col style="width:calc(var(--rn)*var(--z)*1px)">${Array.from({ length: L + 1 }, (_, c) => `<col style="width:calc(var(--cw${c})*var(--z)*1px)">`).join('')}</colgroup><thead><tr class="ltr"><th class="corner"></th>`;
  for (let c = 0; c <= L; c++) h += `<th class="ch c${c}" data-c="${c}">${letter(c)}<i class="rz" data-c="${c}"></i></th>`;
  h += '</tr></thead><tbody>';
  for (let r = 0; r < NR(); r++) { h += `<tr class="r${r}${r < 2 ? ' hrow h' + r : ''}${isT(r) ? ' trow' : ''}" style="height:calc(var(--rh${r})*var(--z)*1px)"><th class="rh" data-r="${r}">${r + 1}<i class="rzr" data-r="${r}"></i></th>`;
    for (let c = 0; c <= L; c++) h += `<td data-r="${r}" data-c="${c}"${r === 0 && isSold(c) ? ' colspan="2"' : ''}${r === 0 && isPct(c) ? ' style="display:none"' : ''} class="${r < 2 ? 'hd ' : ''}${c === 0 ? 'nm ' : 'num '}${c === 0 ? 'fz0' : c === 1 ? 'fz1' : ''}"></td>`;
    h += '</tr>'; }
  g.innerHTML = h + '</tbody>';
  g.querySelectorAll('td').forEach(td => { const r = +td.dataset.r; (cells[r] = cells[r] || [])[+td.dataset.c] = td; });
  vars(); refresh();
}
function vars() {
  const w = $('#sh-wrap'), L = LASTC(), s = w.style; let tw = RN;
  s.setProperty('--z', V.zoom / 100); s.setProperty('--rn', RN); s.setProperty('--lh', LH);
  for (let c = 0; c <= L; c++) { const v = V.colW[c] || defW(c); s.setProperty('--cw' + c, v); tw += v; }
  s.setProperty('--wA', V.colW[0] || DEF.A);
  for (let r = 0; r < NR(); r++) s.setProperty('--rh' + r, rowH(r));
  $('#sh-grid').style.width = `calc(${tw}px*var(--z))`; $('#sh-zv').textContent = V.zoom + '%';
  w.classList.toggle('nogrid', !V.grid); w.classList.toggle('editing', edit);
}
function refresh() {
  const k = calc(), L = LASTC(), isNow = Y === nowD().getFullYear() && M === nowD().getMonth() + 1, c0 = cur().c, gk = key(Y, M) === GREENK, td0 = targetDay();
  for (let r = 0; r < NR(); r++) for (let c = 0; c <= L; c++) { const td = cells[r][c]; if (!td || (ed && ed.td === td)) continue;
    td.textContent = textOf(r, c, k); td.classList.remove('man', 'today', 'pick', 'plk', 'okrow'); td.classList.toggle('pct', isPct(c) && r > 0);
    if (editable(r, c)) { const x = c0[sk(r, c)]; if (x && x.l && V.marks) { td.classList.add('man'); td.title = 'Змінено вручну — автоматичне сканування цю клітинку не перезапише'; } else if (td.title) td.removeAttribute('title');
      if (c === 1 && x && x.v != null) { td.classList.add('plk'); if (!td.title) td.title = 'План заблоковано від автоматичного перезапису. Двічі клацніть, щоб виправити'; } }
    if (r < 2 && c >= 2) { const d = dayOf(c); if (isNow && d === nowD().getDate()) td.classList.add('today'); if (isNow && pickDay && d === pickDay) td.classList.add('pick'); if (r === 0) td.title = 'Клацніть, щоб записувати дані за це число'; }
    if (gk && isG(r) && GREEN.has(gid(r))) td.classList.add('okrow'); }
  const pd = $('#sh-pickd'); if (pd) { pd.innerHTML = isNow ? `Дата запису: <b>${p2(td0)}.${p2(M)}</b>${pickDay ? ' <button id="sh-pd0" title="Повернути поточну дату">сьогодні</button>' : ''}` : ''; const b0 = $('#sh-pd0'); if (b0) b0.onclick = () => { pickDay = null; refresh(); }; }
  paint(); tabs(); $('#sh-f').value = rawText(sel.r, sel.c, k);
}
function paint() {
  const a = Math.min(sel.r, sel.r2), b = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2), L = LASTC();
  for (let r = 0; r < NR(); r++) for (let c = 0; c <= L; c++) { const td = cells[r][c]; if (!td) continue; const inR = r >= a && r <= b && c >= c1 && c <= c2;
    td.classList.toggle('rng', inR && !(r === sel.r && c === sel.c)); td.classList.toggle('act', r === sel.r && c === sel.c); }
  document.querySelectorAll('#sh-grid .ch').forEach(t => t.classList.toggle('on', +t.dataset.c >= c1 && +t.dataset.c <= c2));
  document.querySelectorAll('#sh-grid .rh').forEach(t => t.classList.toggle('on', +t.dataset.r >= a && +t.dataset.r <= b));
  $('#sh-addr').value = letter(sel.c) + (sel.r + 1) + (a !== b || c1 !== c2 ? `:${letter(c2)}${b + 1}` : '');
  $('#sh-f').readOnly = !(edit && editable(sel.r, sel.c)); $('#sh-f').value = rawText(sel.r, sel.c, calc());
}
function tabs() {
  const set = new Set(MONTHS); set.add(M); if (Y === nowD().getFullYear()) set.add(nowD().getMonth() + 1);
  $('#sh-tabs').innerHTML = [...set].sort((a, b) => a - b).map(m => `<button class="tab${m === M ? ' on' : ''}" data-m="${m}">${MN[m - 1]} ${Y}</button>`).join('');
  $('#sh-tabs').querySelectorAll('.tab').forEach(b => b.onclick = () => gotoMonth(Y, +b.dataset.m));
}
async function loadMonth() { const r = await api.dbMonth({ y: Y, m: M }); if (!r.ok) { tst('Не вдалося прочитати базу: ' + r.error); return; } CUR = { c: r.c, upd: r.upd }; G = r.groups || G; MONTHS = r.months || []; if (r.note) tst(r.note); }
const updSt = () => { $('#sh-st').textContent = CUR.upd ? 'Оновлено ' + new Date(CUR.upd).toLocaleString('uk-UA') : 'Дані за цей місяць ще не заповнено'; };
async function gotoMonth(y, m) {
  if (edit) return tst('Спочатку збережіть або скасуйте редагування');
  Y = y; M = m; pickDay = null; sel = { r: 2, c: 1, r2: 2, c2: 1 }; $('#sh-m').value = M; $('#sh-y').value = Y; await loadMonth(); build(); updSt(); await refreshState(); if (sheet === 'history') renderHistory();
}

// ---------- виділення, навігація ----------
function select(r, c, ext) { const L = LASTC(); r = Math.max(0, Math.min(NR() - 1, r)); c = Math.max(0, Math.min(L, c));
  if (ext) { sel.r2 = r; sel.c2 = c; } else sel = { r, c, r2: r, c2: c }; paint(); reveal(cells[r][c]); }
function reveal(td) { const w = $('#sh-wrap'), z = V.zoom / 100, a = td.getBoundingClientRect(), b = w.getBoundingClientRect();
  const topS = (LH + rowH(0) + rowH(1)) * z, leftS = (RN + (V.colW[0] || DEF.A) + (V.colW[1] || DEF.B)) * z, botS = rowH(NR() - 1) * z;
  const r = +td.dataset.r, c = +td.dataset.c;
  if (r > 1 && !isT(r)) { if (a.top < b.top + topS) w.scrollTop -= b.top + topS - a.top; else if (a.bottom > b.bottom - botS - 14) w.scrollTop += a.bottom - (b.bottom - botS - 14); }
  if (c > 1) { if (a.left < b.left + leftS) w.scrollLeft -= b.left + leftS - a.left; else if (a.right > b.right - 14) w.scrollLeft += a.right - (b.right - 14); } }
const active = () => $('#sheet').classList.contains('on') && sheet === 'report';
document.addEventListener('keydown', e => {
  if (!active() || scanning || !$('#sh-modal').hidden) return;
  const t = e.target; if (ed) return; if (t.tagName === 'INPUT' && t.id !== 'sh-f' || t.tagName === 'SELECT') return; if (t.id === 'sh-f') return;
  const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k.toLowerCase() === 'c') { e.preventDefault(); return copy(); }
  if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); sel = { r: HR, c: 1, r2: G.length + 1, c2: LASTC() }; return paint(); }
  if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); return doUndo(false); }
  if (ctrl && k.toLowerCase() === 'y') { e.preventDefault(); return doUndo(true); }
  if (ctrl) return;
  const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
  if (mv) { e.preventDefault(); const b = e.shiftKey ? { r: sel.r2, c: sel.c2 } : sel; return select(b.r + mv[0], b.c + mv[1], e.shiftKey); }
  if (k === 'Tab') { e.preventDefault(); return select(sel.r, sel.c + (e.shiftKey ? -1 : 1)); }
  if (k === 'Enter' || k === 'F2') { e.preventDefault(); if (edit && editable(sel.r, sel.c)) return startEdit(sel.r, sel.c); return select(sel.r + (e.shiftKey ? -1 : 1), sel.c); }
  if (k === 'Delete' || k === 'Backspace') { if (edit) { e.preventDefault(); clearRange(); } return; }
  if (k === 'PageDown') { e.preventDefault(); return select(sel.r + 10, sel.c); } if (k === 'PageUp') { e.preventDefault(); return select(sel.r - 10, sel.c); }
  if (k === 'Home') { e.preventDefault(); return select(sel.r, 0); } if (k === 'End') { e.preventDefault(); return select(sel.r, LASTC()); }
  if (edit && k.length === 1 && editable(sel.r, sel.c)) { e.preventDefault(); startEdit(sel.r, sel.c, k); }
});
$('#sh-grid').addEventListener('mousedown', e => { const td = e.target.closest('td'), ch = e.target.closest('th.ch'), rh = e.target.closest('th.rh');
  if (e.target.classList.contains('rz') || e.target.classList.contains('rzr')) return;
  if (ed) { if (td === ed.td) return; ed.commit(); }
  if (td && +td.dataset.r <= 1 && +td.dataset.c >= 2 && !edit && !scanning && Y === nowD().getFullYear() && M === nowD().getMonth() + 1) { const d = dayOf(+td.dataset.c); pickDay = d === nowD().getDate() ? null : d; refresh(); tst(`Дані записуватимуться в колонки за ${p2(d)} число`); }
  if (td) { select(+td.dataset.r, +td.dataset.c, e.shiftKey); const mv = ev => { const t = ev.target.closest && ev.target.closest('td'); if (t) { sel.r2 = +t.dataset.r; sel.c2 = +t.dataset.c; paint(); } };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); }
  else if (ch) { sel = { r: 0, c: +ch.dataset.c, r2: NR() - 1, c2: +ch.dataset.c }; paint(); } else if (rh) { sel = { r: +rh.dataset.r, c: 0, r2: +rh.dataset.r, c2: LASTC() }; paint(); }
  $('#sh-wrap').focus({ preventScroll: true }); });
$('#sh-grid').addEventListener('dblclick', e => { const td = e.target.closest('td'); if (!td) return; const r = +td.dataset.r, c = +td.dataset.c; if (!edit) { if (c === 1 && isG(r) && !scanning) { setEdit(true); quickPlan = true; select(r, c); startEdit(r, c); return; } return tst('Щоб змінювати значення, натисніть значок олівця (план можна виправити подвійним клацанням)'); } if (editable(r, c)) startEdit(r, c); });

// ---------- зміна розмірів ----------
$('#sh-grid').addEventListener('mousedown', e => { const t = e.target; if (!(t.classList.contains('rz') || t.classList.contains('rzr'))) return; e.preventDefault(); e.stopPropagation();
  const isC = t.classList.contains('rz'), id = +(isC ? t.dataset.c : t.dataset.r), z = V.zoom / 100, L = LASTC(), x0 = e.clientX, y0 = e.clientY;
  const base = isC ? (V.colW[id] || defW(id)) : rowH(id);
  const mv = ev => { const v = Math.max(isC ? 30 : 16, Math.round(base + (isC ? ev.clientX - x0 : ev.clientY - y0) / z)); (isC ? V.colW : V.rowH)[id] = v; vars(); };
  const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); persist(); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); }, true);

// ---------- масштаб (Ctrl + колесо) ----------
function setZoom(z, ax, ay) { const w = $('#sh-wrap'), old = V.zoom / 100; z = Math.max(50, Math.min(200, Math.round(z / 5) * 5)); if (z === V.zoom) return;
  const b = w.getBoundingClientRect(), px = (ax ?? b.left + b.width / 2) - b.left, py = (ay ?? b.top + b.height / 2) - b.top, ux = (w.scrollLeft + px) / old, uy = (w.scrollTop + py) / old;
  V.zoom = z; vars(); w.scrollLeft = ux * (z / 100) - px; w.scrollTop = uy * (z / 100) - py; persist(); }
$('#sh-wrap').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(V.zoom + (e.deltaY < 0 ? 10 : -10), e.clientX, e.clientY); }, { passive: false });
$('#sh-zp').onclick = () => setZoom(V.zoom + 10); $('#sh-zm').onclick = () => setZoom(V.zoom - 10); $('#sh-z0').onclick = () => setZoom(100);

// ---------- редагування ----------
function startEdit(r, c, init) { if (!edit || !editable(r, c)) return; const td = cells[r][c], inp = document.createElement('input'); inp.className = 'ce'; inp.value = init != null ? init : rawOf(val(r, c)); td.textContent = ''; td.appendChild(inp);
  let done = false; const finish = (ok, mvr, mvc) => { if (done) return; done = true; const v = inp.value; ed = null; td.textContent = ''; if (ok) commit(r, c, v); refresh(); if (mvr || mvc) select(sel.r + mvr, sel.c + mvc); $('#sh-wrap').focus({ preventScroll: true }); if (quickPlan) { quickPlan = false; $('#sh-save').onclick(); } };
  ed = { td, commit: () => finish(true, 0, 0) };
  inp.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); finish(true, 1, 0); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false, 0, 0); } else if (ev.key === 'Tab') { ev.preventDefault(); finish(true, 0, ev.shiftKey ? -1 : 1); } });
  inp.addEventListener('blur', () => finish(true, 0, 0)); inp.focus(); if (init == null) inp.select(); else inp.setSelectionRange(inp.value.length, inp.value.length); }
const snap = () => { undo.push(clone(draft.c)); if (undo.length > 80) undo.shift(); redo = []; };
function setCell(r, c, v) { const k = sk(r, c), old = draft.c[k], ov = old && old.v != null ? old.v : null; if (ov === v) return false; draft.c[k] = { v, s: 'm', l: 1, t: Date.now() }; return true; }
function commit(r, c, text) { const v = parseMoney(text); if (Number.isNaN(v)) return tst('Некоректне число. Приклад: 1250,50'); const before = clone(draft.c); if (setCell(r, c, v)) { undo.push(before); redo = []; } }
function clearRange() { const a = Math.min(sel.r, sel.r2), b = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2), before = clone(draft.c); let ch = 0;
  for (let r = a; r <= b; r++) for (let c = c1; c <= c2; c++) if (editable(r, c) && setCell(r, c, null)) ch++; if (ch) { undo.push(before); redo = []; } refresh(); }
function doUndo(re) { if (!edit) return tst('Скасування доступне в режимі редагування'); const from = re ? redo : undo, to = re ? undo : redo; if (!from.length) return; to.push(clone(draft.c)); draft.c = from.pop(); refresh(); }
function copy() { const a = Math.min(sel.r, sel.r2), b = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2), k = calc(), out = [];
  for (let r = a; r <= b; r++) { const row = []; for (let c = c1; c <= c2; c++) row.push(r < 2 || c === 0 || isPct(c) || isT(r) ? (isT(r) && !isPct(c) && c > 0 ? rawOf(c === 1 ? k.P : k.T[dayOf(c)]) : textOf(r, c, k)) : rawOf(val(r, c))); out.push(row.join('\t')); }
  api.clip(out.join('\n')); tst('Скопійовано'); }
document.addEventListener('paste', e => { if (!active() || !edit || ed || !$('#sh-modal').hidden) return; const t = e.clipboardData.getData('text'); if (!t) return; e.preventDefault();
  const before = clone(draft.c); let bad = 0, put = 0; t.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, i) => line.split('\t').forEach((x, j) => { const r = sel.r + i, c = sel.c + j; if (!editable(r, c)) return; const v = parseMoney(x); if (Number.isNaN(v)) { bad++; return; } if (setCell(r, c, v)) put++; }));
  if (put) { undo.push(before); redo = []; } refresh(); tst(bad ? `Вставлено ${put}, пропущено некоректних: ${bad}` : `Вставлено клітинок: ${put}`); });
$('#sh-f').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('#sh-f').readOnly) { e.preventDefault(); commit(sel.r, sel.c, $('#sh-f').value); refresh(); $('#sh-wrap').focus(); } else if (e.key === 'Escape') { $('#sh-f').value = rawText(sel.r, sel.c, calc()); $('#sh-wrap').focus(); } e.stopPropagation(); });
function setEdit(on) { edit = on; draft = on ? clone(CUR) : null; undo = []; redo = []; $('#sh-editbtns').hidden = !on; $('#sh-pen').classList.toggle('on', on); vars(); refresh(); }
$('#sh-pen').onclick = () => { if (scanning) return; if (edit) return tst('Натисніть «Зберегти зміни» або «Скасувати»'); setEdit(true); tst('Режим редагування увімкнено'); };
$('#sh-cancel').onclick = () => setEdit(false);
$('#sh-save').onclick = async () => { if (ed) ed.commit(); if (!diffCount(CUR.c, draft.c)) { setEdit(false); return tst('Змін немає'); }
  const r = await api.dbManual({ y: Y, m: M, cells: draft.c });
  if (!r.ok) return tst(r.save ? 'Помилка збереження даних — зміни НЕ збережено, їх можна зберегти ще раз' : 'Не вдалося зберегти: ' + r.error);
  CUR = { c: r.month.c, upd: r.month.upd }; setEdit(false); updSt(); refreshState(); tst('Дані успішно збережено'); };
const diffCount = (a, b) => { let n = 0; new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => { const x = a[k], y = b[k]; if (((x && x.v) ?? null) !== ((y && y.v) ?? null) || !!(x && x.l) !== !!(y && y.l)) n++; }); return n; };

// ---------- модальні вікна ----------
const modal = (html, wire) => { $('#sh-mbox').innerHTML = html; $('#sh-modal').hidden = false; wire && wire($('#sh-mbox')); };
const closeM = () => { $('#sh-modal').hidden = true; $('#sh-mbox').innerHTML = ''; };
const ask = (text, ok = 'Так', extra = '') => new Promise(res => modal(`<h3>${E(text)}</h3>${extra}<div class="mb"><button class="pri" id="m-ok">${E(ok)}</button><button id="m-no">Скасувати</button></div>`, b => { b.querySelector('#m-ok').onclick = () => { closeM(); res(true); }; b.querySelector('#m-no').onclick = () => { closeM(); res(false); }; }));
const info = (title, html) => modal(`<h3>${E(title)}</h3>${html}<div class="mb"><button id="m-no">Закрити</button></div>`, b => b.querySelector('#m-no').onclick = closeM);

// ---------- індикатор актуальності ----------
async function refreshState() { const r = await api.dbStatus({ y: Y, m: M }); ST = r.ok ? r : null; renderState(); }
function renderState() {
  const el = $('#sh-state'); if (!ST) { el.innerHTML = ''; el.className = 'stbox'; return; }
  const s = ST.state, title = ['', 'Дані актуальні', 'Потрібно оновити дані', 'Останнє сканування неповне', 'Помилка збереження даних'][s];
  const sub = s === 1 ? (ST.lastScanTs ? `Останнє сканування: ${fullDT(ST.lastScanTs)}` : '') : s === 2 ? (ST.lastScanTs ? `Останнє повне сканування: ${fullDT(ST.lastScanTs)}. ${ST.reason}` : ST.reason)
    : s === 3 ? `Причина: ${ST.reason}` : `${ST.reason}. Результат збережено в тимчасовій сесії — можна повторити збереження без нового сканування`;
  const btns = [];
  if ((s === 2 || s === 3) && ST.isCurrent) btns.push('<button class="pri" id="st-scan">Повне сканування</button>');
  if (s === 3 && ST.opId) btns.push('<button id="st-err">Переглянути помилки</button>');
  if (s === 4) btns.push('<button class="pri" id="st-retry">Повторити збереження</button><button id="st-disc">Відхилити результат</button>');
  el.className = 'stbox s' + s;
  el.innerHTML = `<div class="stl"><i class="dot"></i><b>${title}</b><span class="sts">${E(sub)}</span><span class="sp"></span>${btns.join('')}</div>
   <div class="stl2">${MN[M - 1]} ${Y} | ${ST.upd ? 'Оновлено ' + rel(ST.upd) : 'Ще не оновлювалось'} | Метод: ${ST.method ? METHOD[ST.method] || E(ST.method) : '—'} | ${title}</div>`;
  const q = i => el.querySelector(i);
  if (q('#st-scan')) q('#st-scan').onclick = () => scan('sales');
  if (q('#st-err')) q('#st-err').onclick = () => openOp(ST.opId);
  if (q('#st-retry')) q('#st-retry').onclick = retrySave;
  if (q('#st-disc')) q('#st-disc').onclick = async () => { if (!(await ask('Відхилити незбережений результат сканування?', 'Відхилити'))) return; await api.dbDiscard(); refreshState(); tst('Незбережений результат відхилено'); };
}
setInterval(() => { if ($('#sheet').classList.contains('on') && !scanning && $('#sh-modal').hidden) refreshState(); }, 60000);

// ---------- аркуші «Звіт» / «Історія» ----------
function switchSheet(s) {
  if (edit && s !== 'report') return tst('Спочатку збережіть або скасуйте редагування');
  sheet = s; document.querySelector('#sheet .shell').classList.toggle('hist', s === 'history');
  document.querySelectorAll('#sh-sheets .stab').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  if (s === 'history') renderHistory(); else { vars(); refresh(); }
}
document.querySelectorAll('#sh-sheets .stab').forEach(b => b.onclick = () => switchSheet(b.dataset.s));
const stCls = st => st === 'Успішно' ? 'ok' : st === 'З попередженнями' ? 'rv' : st === 'Неповне' || st === 'Помилка' || st === 'Скасовано' ? 'bad' : '';
const dash = v => v == null || v === '' ? '—' : v;
async function renderHistory() {
  const hv = $('#sh-hv'), r = await api.dbOps({ y: Y, m: M, all: HALL });
  if (!r.ok) { hv.innerHTML = `<p class="wr">Не вдалося прочитати історію: ${E(r.error)}</p>`; return; }
  const dt = ts => `${p2(new Date(ts).getDate())}.${p2(new Date(ts).getMonth() + 1)}.${new Date(ts).getFullYear()} ${fmtTime(ts)}`;
  hv.innerHTML = `<div class="hvh"><h3>Історія операцій</h3><label class="ck"><input type="checkbox" id="hv-all" ${HALL ? 'checked' : ''}>Усі місяці</label><span class="dim">${HALL ? '' : MN[M - 1] + ' ' + Y + ' · '}натисніть на рядок, щоб побачити подробиці та відновити попередній стан</span></div>
   <div class="hvt"><table class="ht"><thead><tr><th>ID</th><th>Дата</th><th>Час</th><th>Місяць</th><th>Тип операції</th><th>Метод</th><th>Рядків</th><th>Макрогруп</th><th>Помилок</th><th>Оновлено</th><th>Статус</th><th>Результат</th></tr></thead><tbody>${
    r.ops.length ? r.ops.map(o => { const [yy, mm] = o.mk.split('-'); return `<tr class="op" data-id="${E(o.id)}"><td>${E(o.id)}</td><td>${fmtDate(o.ts)}</td><td>${fmtTime(o.ts)}:${p2(new Date(o.ts).getSeconds())}</td><td>${MN[+mm - 1]} ${yy}</td><td>${E(o.type)}</td><td>${o.method ? METHOD[o.method] : '—'}</td><td>${o.rows}</td><td>${o.grp}</td><td>${o.errors}</td><td>${o.upd}</td><td><span class="st ${stCls(o.status)}">${E(o.status)}</span></td><td>${E(dash(o.descr))}</td></tr>`; }).join('') : '<tr><td colspan="12" class="dim">Операцій ще не було</td></tr>'}</tbody></table></div>
   <h3>Історія змін значень</h3><div class="hvt"><table class="ht"><thead><tr><th>Дата і час</th><th>Група</th><th>День</th><th class="n">Попереднє значення</th><th class="n">Нове значення</th></tr></thead><tbody>${
    r.changes.length ? r.changes.map(c => `<tr class="op" data-id="${E(c.op)}"><td>${dt(c.ts)}</td><td>${E(c.group)}</td><td>${E(c.day)}</td><td class="n">${c.prev == null ? '—' : fmt(c.prev)}</td><td class="n">${c.next == null ? '—' : fmt(c.next)}</td></tr>`).join('') : '<tr><td colspan="5" class="dim">Змін значень ще не було</td></tr>'}</tbody></table></div>`;
  $('#hv-all').onchange = e => { HALL = e.target.checked; renderHistory(); };
  hv.querySelectorAll('tr.op').forEach(tr => tr.onclick = () => openOp(tr.dataset.id));
}
const names = a => a && a.length ? E(a.join(', ')) : '<span class="dim">—</span>';
async function openOp(id) {
  const r = await api.dbOp(id); if (!r.ok) return tst(r.error); const o = r.op, d = o.detail || {}, [yy, mm] = o.mk.split('-');
  const sec = (t, n, body, open) => `<details ${open ? 'open' : ''}><summary>${t} (${n})</summary><div class="dbody">${body}</div></details>`;
  const errs = [...(d.reasons || []), ...(d.errorLog || [])];
  modal(`<h3>${E(o.type)}</h3><div class="kv"><span>ID операції</span><b>${E(o.id)}</b><span>Коли виконано</span><b>${shortDT(o.ts)}</b><span>Звіт за місяць</span><b>${MN[+mm - 1]} ${yy}</b><span>Метод отримання даних</span><b>${o.method ? METHOD[o.method] : '—'}</b><span>Статус</span><b>${E(o.status)}${o.reason ? ' — ' + E(o.reason) : ''}</b><span>Оброблено рядків / макрогруп</span><b>${o.rows} / ${o.grp}</b><span>Помилок розпізнавання</span><b>${o.errors}</b><span>Результат</span><b>${E(dash(o.descr))}</b></div>
   ${d.legacy ? '<p class="dim">Запис імпортовано зі старої версії — детальних даних немає.</p>' : ''}
   ${d.recognized ? sec('Розпізнані групи', d.recognized.length, names(d.recognized)) : ''}
   ${d.notFound ? sec('Групи, яких не знайдено в 1С', d.notFound.length, names(d.notFound), d.notFound.length > 0) : ''}
   ${d.unrecognizedRows ? sec('Рядки, які не вдалося віднести до групи', d.unrecognizedRows.length, names(d.unrecognizedRows), d.unrecognizedRows.length > 0) : ''}
   ${sec('Оновлені значення', o.changes.length, o.changes.length ? `<table class="ht"><thead><tr><th>Група</th><th>День</th><th class="n">Було</th><th class="n">Стало</th></tr></thead><tbody>${o.changes.map(c => `<tr><td>${E(c.group)}</td><td>${E(c.day)}</td><td class="n">${c.prev == null ? '—' : fmt(c.prev)}</td><td class="n">${c.next == null ? '—' : fmt(c.next)}</td></tr>`).join('')}</tbody></table>` : '<span class="dim">Значення не змінювались</span>', o.changes.length > 0)}
   ${d.unchanged ? sec('Значення без змін', d.unchanged.length, names(d.unchanged)) : ''}
   ${d.locked ? sec('Захищені вручну клітинки (пропущено)', d.locked.length, d.locked.length ? d.locked.map(x => `${E(x.group)} (${E(x.day)}): лишилось ${fmt(x.value)}`).join('<br>') : '<span class="dim">Немає</span>', d.locked.length > 0) : ''}
   ${d.lockedSkipped ? sec('Захищені клітинки, пропущені під час відновлення', d.lockedSkipped.length, d.lockedSkipped.map(x => `${E(x.group)} (${E(x.day)})`).join('<br>') || '—', d.lockedSkipped.length > 0) : ''}
   ${errs.length ? sec('Помилки та попередження', errs.length, errs.map(x => `<div>${E(x)}</div>`).join(''), true) : ''}
   <div class="mb">${o.changes.length ? '<button class="pri" id="m-rs">Відновити попередній стан</button>' : ''}<button id="m-no">Закрити</button></div>`, b => { b.querySelector('#m-no').onclick = closeM; const rs = b.querySelector('#m-rs'); if (rs) rs.onclick = () => startRestore(o.id); });
}
async function startRestore(id) {
  if (edit) { closeM(); return tst('Спочатку збережіть або скасуйте редагування'); }
  const r = await api.dbRestorePreview(id); if (!r.ok) return tst(r.error); const o = r.op, [yy, mm] = o.mk.split('-');
  if (!r.items.length) return info('Відновлення', `<p>Клітинки цієї операції вже мають значення, які були до неї${r.same ? ` (збігається: ${r.same})` : ''}. Відновлювати нічого.</p>`);
  modal(`<h3>Відновити попередній стан</h3><p class="dim">Операція «${E(o.type)}» · ${E(o.id)} · ${shortDT(o.ts)} · ${MN[+mm - 1]} ${yy}. Буде змінено лише клітинки, які змінила ця операція (${r.items.length}); решта місяця не чіпається.</p>
   <div class="pvw"><table class="ht"><thead><tr><th>Група</th><th>День</th><th class="n">До операції</th><th class="n">Після операції</th><th class="n">Зараз</th><th class="n">Стане</th><th></th></tr></thead><tbody>${r.items.map(i => `<tr><td>${E(i.group)}</td><td>${E(i.day)}</td><td class="n">${i.before == null ? '—' : fmt(i.before)}</td><td class="n">${i.after == null ? '—' : fmt(i.after)}</td><td class="n">${i.now == null ? '—' : fmt(i.now)}</td><td class="n"><b>${i.restoreTo == null ? '—' : fmt(i.restoreTo)}</b></td><td>${i.lockedNow ? '<span class="st rv">змінено вручну</span>' : i.changedLater ? '<span class="st no">змінювалось пізніше</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
   ${r.lockedCount ? `<p class="wr">⚠ Клітинок, змінених вручну і захищених від автоматичних змін: ${r.lockedCount}. За замовчуванням вони залишаться без змін.</p><label class="ck"><input type="checkbox" id="r-lock">Перезаписати також клітинки, змінені вручну</label>` : ''}
   <p class="dim">Історія не видаляється — саме відновлення теж буде записано, і його можна скасувати.</p>
   <div class="mb"><button class="pri" id="m-ok">Відновити</button><button id="m-no">Скасувати</button></div>`, b => {
    b.querySelector('#m-no').onclick = closeM;
    b.querySelector('#m-ok').onclick = async () => { const ow = !!(b.querySelector('#r-lock') && b.querySelector('#r-lock').checked);
      const res = await api.dbRestore(id, ow); closeM();
      if (!res.ok) return info('Не вдалося відновити', `<p class="wr">${E(res.error)}</p>${res.save ? '<p>Дані не змінено.</p>' : ''}`);
      const [ry, rm] = res.mk.split('-').map(Number); if (ry !== Y || rm !== M) { await gotoMonth(ry, rm); } else { CUR = { c: res.month.c, upd: res.month.upd }; refresh(); updSt(); }
      await refreshState(); if (sheet === 'history') renderHistory();
      tst(`Відновлено значень: ${res.upd}` + (res.skipped.length ? ` · захищених пропущено: ${res.skipped.length}` : '')); }; });
}

// ---------- очищення та параметри ----------
$('#sh-clear').onclick = async () => { if (edit || scanning) return tst('Спочатку завершіть поточну дію'); const lk = Object.values(CUR.c).filter(x => x.l).length;
  if (!(await ask(`Ви впевнені, що хочете очистити таблицю за ${MN[M - 1].toLowerCase()} ${Y} року?`, 'Так, очистити', lk ? `<p class="wr">⚠ У таблиці є клітинки, змінені вручну: ${lk}. Вони теж будуть очищені (відновити можна в «Історії»).</p>` : '<p class="dim">Відновити можна в «Історії».</p>'))) return;
  const r = await api.dbClear({ y: Y, m: M }); if (!r.ok) return tst(r.save ? 'Помилка збереження даних — таблицю НЕ очищено' : 'Не вдалося очистити: ' + r.error);
  CUR = { c: r.month.c, upd: r.month.upd }; refresh(); updSt(); refreshState(); tst('Таблицю за місяць очищено. Відновити можна на аркуші «Історія»'); };
$('#sh-set').onclick = () => modal(`<h3>Параметри відображення</h3><label class="ck"><input type="checkbox" id="o-marks" ${V.marks ? 'checked' : ''}>Позначати клітинки, змінені вручну</label><label class="ck"><input type="checkbox" id="o-grid" ${V.grid ? 'checked' : ''}>Показувати сітку</label>
  <div class="mb"><button id="o-reset">Скинути розміри стовпців і рядків</button><button id="o-unl">Зняти захист з виділених клітинок</button><button id="m-no">Закрити</button></div>`, b => {
  b.querySelector('#o-marks').onchange = e => { V.marks = e.target.checked; refresh(); persist(); }; b.querySelector('#o-grid').onchange = e => { V.grid = e.target.checked; vars(); persist(); };
  b.querySelector('#o-reset').onclick = () => { V.colW = {}; V.rowH = {}; vars(); persist(); tst('Розміри скинуто'); };
  b.querySelector('#o-unl').onclick = async () => { if (edit) { closeM(); return tst('Спочатку збережіть зміни'); } const a = Math.min(sel.r, sel.r2), z = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2), d = clone(CUR.c); let n = 0;
    for (let r = Math.max(a, HR); r <= Math.min(z, G.length + 1); r++) for (let c = c1; c <= c2; c++) { if (c === 0 || isPct(c)) continue; const x = d[sk(r, c)]; if (x && x.l) { x.l = 0; x.s = 'o'; n++; } }
    if (!n) { closeM(); return tst('У виділеному немає захищених клітинок'); }
    const res = await api.dbManual({ y: Y, m: M, cells: d }); closeM(); if (!res.ok) return tst('Помилка збереження даних — захист не знято');
    CUR = { c: res.month.c, upd: res.month.upd }; refresh(); updSt(); refreshState(); tst(`Захист знято з клітинок: ${n}`); };
  b.querySelector('#m-no').onclick = closeM; });

// ---------- сканування Pc_ekka ----------
const STAGES = { prepare: 'Підготовка до сканування', page: 'Сканування сторінки', read: 'Читання даних сторінки', dedupe: 'Перевірка дублікатів', process: 'Обробка результатів', save: 'Збереження таблиці' };
api.onScan(o => { const e = $('#sh-prog'); if (!e) return; e.textContent = (STAGES[o.stage] || '') + (o.page && (o.stage === 'page' || o.stage === 'read') ? ' ' + o.page : '') + (o.pct != null ? ` — ${Math.round(o.pct)}%` : '') + (o.method ? ` · ${METHOD[o.method]}` : ''); const b = $('#sh-bar'); if (b && o.pct != null) b.style.width = o.pct + '%'; });
async function scan(mode) {
  if (scanning) return; if (edit) return tst('Спочатку збережіть або скасуйте редагування'); if (typeof go === 'function') go('sheet'); if (sheet !== 'report') switchSheet('report');
  const t = nowD();
  if (mode === 'sales') { if (Y !== t.getFullYear() || M !== t.getMonth() + 1) await gotoMonth(t.getFullYear(), t.getMonth() + 1); SCANDAY = targetDay(); }
  else if (Object.keys(CUR.c).some(k => k.endsWith(':1') && CUR.c[k].v != null)) { if (!(await ask('План вже заповнено. Перезаписати?', 'Так', '<p class="dim">Клітинки плану, змінені вручну, залишаться без змін.</p>'))) return; }
  scanning = true; const name = await winName();
  modal(`<h3>${mode === 'plan' ? 'Заповнити план' : 'Повне сканування'}</h3><p id="sh-prog">Підготовка до сканування</p><div class="bar"><i id="sh-bar"></i></div><p class="dim">Вікно 911Helper згорнеться, а програма сама прокрутить таблицю «План за симптомами» в Pc_ekka (спочатку пробує прочитати її напряму через Windows UI Automation, за потреби підключає локальне OCR). Не рухайте мишею. Щоб скасувати — натисніть Esc.</p><div class="mb"><button id="m-cx">Скасувати сканування</button></div>`, b => b.querySelector('#m-cx').onclick = () => api.scanCancel());
  let r; try { r = await api.scanStart(name, { mode, y: Y, m: M }); } catch (e) { r = { error: e.message }; } scanning = false; closeM(); refreshState();
  if (r.error) return modal(`<h3>Не вдалося виконати сканування</h3><p>${E(r.error)}</p><div class="mb"><button id="m-no">Закрити</button></div>`, b => b.querySelector('#m-no').onclick = closeM);
  if (r.cancelled) return tst(r.partial ? 'Сканування скасовано. Часткові дані не записано в таблицю' : 'Сканування скасовано');
  // «Автоматично все заповнити»: якщо скан повний і сумнівів немає — записуємо без вікна підтвердження
  const cfg = await api.getCfg(), R = r.result;
  if (R && cfg.autoSave !== false && r.complete && r.review === 0 && !(r.newGroups && r.newGroups.length && r.method !== 'uia')) {
    const items = R.groups.map(g => g.n ? { name: g.name, plan: g.plan, sales: mode === 'plan' ? undefined : g.sales } : { name: g.name }).filter(x => x.plan !== undefined || x.sales !== undefined);
    return apply(mode, items, R, r); }
  preview(mode, r);
}
let SCANDAY = 1;
const winName = async () => { const c = await api.getCfg(); return c.windowName && c.windowName !== 'Discord' ? c.windowName : 'Pc_ekka'; };
const errCount = R => R.groups.reduce((a, g) => a + g.notes.length, 0) + R.unknown.length;
function scanMeta(R, r) {
  const s = R.stats; return { method: r.method, complete: r.complete, reasons: r.reasons, rows: s.rows, found: s.found, errors: errCount(R), review: r.review, warn: R.warnings.length > 0 || r.review > 0, pages: s.pages, dup: s.dup,
    recognized: R.groups.filter(g => g.n).map(g => g.name), notFound: R.groups.filter(g => !g.n).map(g => g.name), unknown: R.unknown.map(u => u.name),
    errorLog: [...R.warnings, ...R.groups.flatMap(g => g.notes.map(n => `${g.name}: ${n}`)), ...R.unknown.map(u => `Не віднесено до групи: ${u.name}`)] };
}
function preview(mode, r) {
  const R = r.result; if (!R) return tst('Не вдалося отримати дані');
  const day = SCANDAY, s = R.stats, errs = errCount(R), plan0 = g => { const i = G.indexOf(g.name); return i < 0 ? null : (CUR.c[(i + 1) + ':1'] || {}).v ?? null; };
  const nw = R.groups.filter(g => g.isNew), isPlan = mode === 'plan';
  const row = (g, i) => { const st = g.n === 0 ? '<span class="st no">Не знайдено в 1С</span>' : g.review ? `<span class="st rv" title="${E(g.notes.join('\n'))}">Потрібна перевірка</span>` : g.isNew ? '<span class="st nw">Нова група</span>' : '<span class="st ok">OK</span>';
    const inp = f => `<input class="pv" data-i="${i}" data-f="${f}" value="${g[f] == null ? '' : rawOf(g[f])}" ${g.n === 0 ? 'placeholder="—"' : ''}>`;
    return `<tr><td>${E(g.name)}${g.n > 1 ? ` <small class="dim">(${g.n} підрядків)</small>` : ''}</td><td>${g.src ? `<span class="mt">${g.src === 'uia' ? 'UIA' : g.src === 'ocr' ? 'OCR' : 'UIA+OCR'}</span>` : ''}</td><td>${inp('plan')}</td>${isPlan ? '' : `<td>${inp('sales')}</td><td class="pc" data-i="${i}"></td>`}<td>${st}</td></tr>`; };
  modal(`<h3>${isPlan ? 'Перевірка плану перед записом' : `Перевірка продажів за ${day} ${MN[M - 1].toLowerCase()}`}</h3>
   <p class="mtd">Метод: <b>${METHOD[r.method]}</b></p>
   <p class="dim">Успішно отримано макрогруп: <b>${r.obtained}</b> · потребують перевірки: <b>${r.review}</b>${r.notFound ? ` · не знайдено в 1С: <b>${r.notFound}</b>` : ''} · унікальних рядків: ${s.rows} · сторінок: ${s.pages} · дублікатів прибрано: ${s.dup} · пропущено рядків: ${s.skipped}</p>
   ${nw.length ? `<p class="wr">➕ Нових макрогруп буде додано до таблиці: ${nw.length} (${E(nw.map(g => g.name).join(', '))})</p>` : ''}
   ${r.method !== 'uia' && r.info && r.info.notes && r.info.notes.length ? `<p class="dim">UI Automation: ${E([...new Set(r.info.notes)].join('; '))}</p>` : ''}
   ${!r.complete ? `<p class="wr">⚠ Сканування неповне: ${E(r.reasons.join('; '))}. Дані можна записати, але звіт не буде позначено актуальним — виконайте повне сканування ще раз.</p>` : ''}${R.ok ? '<p class="okk">✓ Сума рядків збігається з «Разом» у 1С</p>' : ''}${R.warnings.map(w => `<p class="wr">⚠ ${E(w)}</p>`).join('')}
   <div class="pvw"><table><thead><tr><th>Макрогрупа</th><th>Джерело</th><th>План, грн</th>${isPlan ? '' : '<th>Продано аптекою, грн</th><th>Виконання, %</th>'}<th>Статус</th></tr></thead><tbody>${R.groups.map(row).join('')}</tbody></table></div>
   ${errs ? `<details><summary>Журнал помилок розпізнавання (${errs})</summary>${R.groups.flatMap(g => g.notes.filter(n => !n.startsWith('Нова група')).map(n => `<p>${E(g.name)}: ${E(n)}</p>`)).join('')}${R.unknown.map(u => `<p>Не віднесено до групи: ${E(u.name)}</p>`).join('')}</details>` : ''}
   <p class="dim">${isPlan ? 'Буде записано план кожної групи (сума її підпунктів). Клітинки, змінені вручну, не перезаписуються.' : 'Буде записано суму «Продано аптекою» за вибрану дату (% рахується автоматично від плану). План записується лише там, де клітинка плану порожня. Порожні поля не записуються, клітинки, змінені вручну, не перезаписуються.'} Значення можна виправити вручну.</p>
   <div class="mb"><button class="pri" id="m-ok">Зберегти в таблицю</button><button id="m-no">Скасувати</button></div>`, b => {
    const inputs = () => [...b.querySelectorAll('.pv')], num = i => parseMoney(i.value);
    const recalc = () => { if (isPlan) return; R.groups.forEach((g, i) => { const pi = b.querySelector(`.pv[data-i="${i}"][data-f="plan"]`), si = b.querySelector(`.pv[data-i="${i}"][data-f="sales"]`), pc = b.querySelector(`.pc[data-i="${i}"]`); if (!pc) return;
      const pl = plan0(g) ?? num(pi), pct = pctOf(num(si), pl); pc.textContent = Number.isNaN(pct) || pct == null ? '' : pctStr(pct); }); };
    inputs().forEach(i => i.oninput = recalc); recalc();
    b.querySelector('#m-no').onclick = closeM;
    b.querySelector('#m-ok').onclick = () => { const items = R.groups.map((g, i) => { const f = k => { const el = b.querySelector(`.pv[data-i="${i}"][data-f="${k}"]`); return el ? parseMoney(el.value) : undefined; }; return { name: g.name, plan: f('plan'), sales: f('sales') }; });
      if (items.some(x => Number.isNaN(x.plan) || Number.isNaN(x.sales))) return tst('Є некоректні числа — виправте їх');
      closeM(); apply(mode, items, R, r); }; }); }
async function apply(mode, items, R, r) {
  const col = mode === 'plan' ? 1 : 1 + SCANDAY; let res;
  try { res = await api.dbApply({ y: Y, m: M, mode, col, items, scan: scanMeta(R, r) }); } catch (e) { res = { ok: false, error: e.message }; }
  if (!res.ok) { await refreshState(); return saveFail(res); }   // успіх не показуємо, поки база не підтвердила запис
  await loadMonth(); if (GREENK !== key(Y, M)) { GREENK = key(Y, M); GREEN = new Set(); }
  items.forEach(it => { const v = mode === 'plan' ? it.plan : it.sales; const gi = G.indexOf(it.name); if (v != null && gi >= 0) GREEN.add(gi + 1); }); // зелений — рядки, успішно зчитані в цьому сеансі
  build(); updSt(); await refreshState();
  tst((r.complete ? '' : 'Збережено, але сканування неповне. ') + (mode === 'plan' ? 'План успішно заповнено' : `Продажі за ${p2(SCANDAY)} число оновлено`) + (res.newGroups && res.newGroups.length ? ` · нових груп: ${res.newGroups.length}` : '') + (res.planFilled ? ` · план заповнено для порожніх клітинок: ${res.planFilled}` : '') + (res.locked ? ` · захищених клітинок пропущено: ${res.locked}` : '')); }
function saveFail(res) { modal(`<h3>Помилка збереження даних</h3><p class="wr">${E(res.error)}</p><p>Таблицю НЕ оновлено. Розпізнані дані збережено в тимчасовій сесії — можна повторити збереження без нового сканування.</p><div class="mb"><button class="pri" id="m-rt">Повторити збереження</button><button id="m-no">Закрити</button></div>`, b => { b.querySelector('#m-no').onclick = closeM; b.querySelector('#m-rt').onclick = () => { closeM(); retrySave(); }; }); }
async function retrySave() {
  const r = await api.dbRetry(); if (!r.ok) { await refreshState(); return saveFail(r); }
  const [ry, rm] = r.mk.split('-').map(Number); Y = ry; M = rm; await gotoMonth(ry, rm); tst('Дані збережено'); }
$('#sh-xl').onclick = async () => { if (edit) return tst('Спочатку збережіть зміни — в Excel потрапляють збережені дані'); const r = await api.tableXlsx({ y: Y, m: M }); if (r.canceled) return; tst(r.ok ? 'Excel збережено: ' + r.path : 'Не вдалося створити Excel: ' + r.error); };
$('#sh-fill').onclick = () => scan('plan'); $('#sh-scan').onclick = () => scan('sales');

// ---------- ініціалізація ----------
$('#sh-m').innerHTML = MN.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('');
$('#sh-y').innerHTML = Array.from({ length: 12 }, (_, i) => 2024 + i).map(y => `<option>${y}</option>`).join('');
$('#sh-m').onchange = e => { const v = +e.target.value; if (edit) { e.target.value = M; return tst('Спочатку збережіть або скасуйте редагування'); } gotoMonth(Y, v); };
$('#sh-y').onchange = e => { const v = +e.target.value; if (edit) { e.target.value = Y; return tst('Спочатку збережіть або скасуйте редагування'); } gotoMonth(v, M); };
$('#sh-modal').addEventListener('mousedown', e => { if (e.target.id === 'sh-modal' && !scanning) closeM(); });
(async () => {
  const vr = await api.dbView(); V = { ...blankView(), ...((vr && vr.view) || {}) };
  const t = nowD(); Y = t.getFullYear(); M = t.getMonth() + 1;
  const pd = await api.dbPending(); if (pd.ok && pd.pending) { Y = pd.pending.y; M = pd.pending.m; }  // незбережений результат — показуємо його місяць і статус
  await gotoMonth(Y, M);
})();
window.TBL = { _preview: preview, scan, show() { if (V) { vars(); refresh(); refreshState(); if (sheet === 'history') renderHistory(); } }, state: () => refreshState() };
})();
