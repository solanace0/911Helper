// Розбір розпізнаного тексту таблиці 1С «План за симптомами» за координатами слів (без хмарних сервісів)
const GROUPS = ['Ангіопротектори', 'Антигістамінні', 'Біль', 'Вітаміни', 'ВМП та Медтехніка', 'Гастро', 'Дерматологія', 'Діють на органи чуття', 'Допродаж залишків', 'Доступна терапія', 'Еректильна дисфункція', 'Застуда', 'Індивідуальне виготовлення', 'Метаболізм', 'Протимікробні', 'Протипаразитарні', 'Розчин внутрішньовенний', 'Серцево-судинні / Седативні', 'Урологія/Гінекологія', 'Фітотерапія'];
const norm = s => String(s ?? '').toLowerCase().replace(/[’'`ʼ"«»]/g, '').replace(/ё/g, 'е').replace(/[іїи]/g, 'и').replace(/є/g, 'е').replace(/\s*[\/\\|]\s*/g, '/').replace(/\s+/g, ' ').trim();
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);
const GN = GROUPS.map(g => norm(g)), gnCache = new WeakMap(); const gnOf = known => known === GROUPS ? GN : (gnCache.has(known) ? gnCache.get(known) : (gnCache.set(known, known.map(norm)), gnCache.get(known)));
const isLetter = ch => /[a-zа-яіїєґ]/i.test(ch || '');
// Назва рядка -> індекс однієї з 20 груп (або -1). Нових груп не створюємо.
function matchGroup(name, known = GROUPS) {
  const n = norm(name), GN = gnOf(known); let best = -1, bs = 0;
  GN.forEach((g, i) => { const pre = n.slice(0, g.length), nx = n[g.length]; if (nx && isLetter(nx)) return; const s = sim(pre, g); if (s >= 0.82 && (s > bs || (s === bs && best >= 0 && g.length > GN[best].length))) { bs = s; best = i; } });
  return best;
}
// Батьківська макрогрупа рядка «Група\Симптом»: відома група (за початком назви) або текст до символу «\» — тоді це НОВА група.
function parentOf(name, known = GROUPS) {
  const i = matchGroup(name, known); if (i >= 0) return { i, name: known[i], isNew: false };
  const t = String(name), bs = t.indexOf('\\'); if (bs < 1) return null;
  const p = t.slice(0, bs).replace(/\s+/g, ' ').trim(); if (p.length < 2 || !/[a-zа-яіїєґ]{2}/i.test(p)) return null;
  return { i: -1, name: p, isNew: true };
}
const hasSub = name => /\\/.test(String(name));
const MAP = { 'О': '0', 'о': '0', 'O': '0', 'o': '0', 'З': '3', 'з': '3', 'Z': '3', 'z': '3', 'l': '1', 'I': '1', '|': '1', 'і': '1', 'І': '1', '!': '1', 'S': '5', 's': '5', 'б': '6', 'Б': '6', 'В': '8', 'B': '8' };
const NUMCH = /^[\d.,\-\u00a0 OoОоЗзZzlI|іІ!SsбБВB%]+$/;
const isNumTok = t => /\d/.test(t) && NUMCH.test(t);
// Текст -> копійки (ціле число, без помилок округлення). fixed = було виправлено літеру-цифру
function cleanNum(t) {
  let s = String(t).replace(/[\s\u00a0]/g, '').replace(/^[^\dA-Za-zА-Яа-я|!\-]+|[^\dA-Za-zА-Яа-я|!]+$/g, ''), fixed = false, bad = false;
  s = s.replace(/[^\d.,\-]/g, ch => { if (MAP[ch] !== undefined) { fixed = true; return MAP[ch]; } bad = true; return '#'; });
  if (bad) return { v: null, fixed, bad: true };
  s = s.replace(/,/g, '.'); const dots = s.split('.'); if (dots.length > 2) s = dots.slice(0, -1).join('') + '.' + dots[dots.length - 1];
  if (!/^-?\d+(\.\d{1,3})?$/.test(s)) return { v: null, fixed, bad: true };
  return { v: Math.round(parseFloat(s) * 100), fixed, bad: false };
}
function toLines(words) {
  const hs = words.map(w => w.y1 - w.y0).sort((a, b) => a - b), mh = hs[hs.length >> 1] || 20, lines = [];
  [...words].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1)).forEach(w => { const cy = (w.y0 + w.y1) / 2; let l = lines[lines.length - 1];
    if (l && Math.abs(cy - l.cy) < mh * 0.55) { l.w.push(w); l.cy = (l.cy * (l.w.length - 1) + cy) / l.w.length; } else lines.push({ cy, w: [w] }); });
  lines.forEach(l => { l.w.sort((a, b) => a.x0 - b.x0); l.h = mh; }); return lines;
}
function findHeader(lines) {
  for (const l of lines) {
    const t = l.w.map(w => norm(w.t)), hasName = t.some(x => x.startsWith('макрог') || x.startsWith('макро') || x.includes('симптом')), hasCol = t.some(x => x.includes('продан') || x.startsWith('план'));
    if (!(hasName && hasCol)) continue;
    const ph = [], starts = x => /^(макро|продан|виконан|бонус|ваш|заман|залиш|цін|план([,.]|$))/.test(norm(x));   // сусідні заголовки в 1С торкаються один одного — новий стовпець починається з ключового слова
    l.w.forEach(w => { const p = ph[ph.length - 1]; if (p && w.x0 - p.x1 < l.h * 1.6 && !starts(w.t)) { p.t += ' ' + w.t; p.x1 = w.x1; } else ph.push({ t: w.t, x0: w.x0, x1: w.x1 }); });
    ph.forEach(p => { const n = norm(p.t); p.kind = n.startsWith('макро') || n.includes('симптом') ? 'name' : n.startsWith('план') ? 'plan' : n.includes('продан') ? 'sales' : 'other'; p.cx = (p.x0 + p.x1) / 2; });
    if (ph.some(p => p.kind === 'name') && ph.some(p => p.kind === 'plan' || p.kind === 'sales')) return { phrases: ph, cy: l.cy, h: l.h };
  }
  return null;
}
// Розбір однієї сторінки. state.header — заголовок із першої сторінки (якщо на цій його не видно)
// слова рядка → токени (розряди «12 000,00» склеюються)
function lineToks(l) {
  const toks = []; l.w.forEach(w => { const p = toks[toks.length - 1];
    if (p && p.num && isNumTok(w.t) && /^\d{1,3}$/.test(p.t.replace(/[^\d]/g, '')) && /^[\dOoОоЗзlIіІSsбБВB]{3}([.,]\d+)?$/.test(w.t.replace(/[\s\u00a0]/g, '')) && w.x0 - p.x1 < l.h * 1.5) { p.c = (p.c * p.t.length + w.c * w.t.length) / (p.t.length + w.t.length); p.t += w.t; p.x1 = w.x1; }
    else toks.push({ t: w.t, x0: w.x0, x1: w.x1, c: w.c, num: isNumTok(w.t) }); });
  return toks;
}
// Запасний режим: заголовок таблиці не розпізнано — визначаємо стовпці за самими рядками даних «Група \ Симптом».
// У 1С порядок стовпців: Макрогрупа / Симптом | План, грн | Продано аптекою | Виконання, % | …  (перші два числові стовпці = план і продано)
function guessHeader(lines, known) {
  const nums = [], names = []; let h = 0, top = Infinity, n = 0;
  for (const l of lines) { const toks = lineToks(l), nameTxt = toks.filter(k => !k.num).map(k => k.t).join(' ').replace(/\s+/g, ' ').trim(), nk = toks.filter(k => k.num);
    if (!nameTxt || !nk.length || !(hasSub(nameTxt) || matchGroup(nameTxt, known) >= 0) || /^(разом|итого|всього)/.test(norm(nameTxt))) continue;
    n++; h = l.h; top = Math.min(top, l.cy); toks.filter(k => !k.num).forEach(k => names.push(k)); nk.forEach(k => nums.push({ cx: (k.x0 + k.x1) / 2, x0: k.x0, x1: k.x1 })); }
  if (n < 3) return null;
  const maxNameX1 = names.reduce((a, k) => Math.max(a, k.x1), 0); nums.sort((a, b) => a.cx - b.cx);
  const cl = []; nums.forEach(k => { const c = cl[cl.length - 1]; if (c && k.cx - c.cx < h * 3) { c.a.push(k); c.cx = c.a.reduce((x, y) => x + y.cx, 0) / c.a.length; c.x1 = Math.max(c.x1, k.x1); c.x0 = Math.min(c.x0, k.x0); } else cl.push({ a: [k], cx: k.cx, x0: k.x0, x1: k.x1 }); });
  const cols = cl.filter(c => c.a.length >= Math.max(2, n * 0.3)); if (cols.length < 2) return null;
  const nameX0 = names.reduce((a, k) => Math.min(a, k.x0), Infinity), nameEnd = cols[0].x0 - h * 0.5;
  const ph = [{ t: 'Макрогрупа / Симптом', kind: 'name', x0: nameX0, x1: nameEnd, cx: (nameX0 + nameEnd) / 2 }].concat(cols.map((c, i) => ({ t: '', kind: i === 0 ? 'plan' : i === 1 ? 'sales' : 'other', x0: c.x0, x1: c.x1, cx: c.cx })));
  return { phrases: ph, cy: top - h * 1.6, h, guessed: true, nameEnd };
}
function parsePage(words, state = {}, src = 'ocr') {
  const lines = toLines(words), own = findHeader(lines), hd = own || state.header || guessHeader(lines, state.known || GROUPS), rows = [], nameOnly = []; let total = null;
  if (!hd) return { rows, total, header: null, nameOnly };
  const near = x => hd.guessed && x < hd.nameEnd ? hd.phrases[0] : hd.phrases.reduce((b, p) => Math.abs(p.cx - x) < Math.abs(b.cx - x) ? p : b);
  for (const l of lines) {
    if (own && l.cy <= hd.cy + l.h * 0.6) continue; // заголовок і все, що вище
    const toks = lineToks(l), name = [], cells = {};
    toks.forEach(k => { const p = near((k.x0 + k.x1) / 2); if (p.kind === 'name') { if (!k.num || !(hd.guessed || own)) name.push(k); else if (k.num) name.push(k); } else if (k.num && !/%$/.test(k.t.trim())) (cells[p.kind] = cells[p.kind] || []).push(k); });
    const nm = name.map(k => k.t).join(' ').replace(/\s+/g, ' ').trim(); if (!nm) continue;
    const fld = a => { if (!a || !a.length) return null; const k = a[a.length - 1], r = cleanNum(k.t); return { v: r.v, fixed: r.fixed, bad: r.bad, c: Math.round(k.c), many: a.length > 1, raw: k.t }; };
    const plan = fld(cells.plan), sales = fld(cells.sales);
    if (/^(разом|итого|всього|всего)($|[\s\/:])/.test(norm(nm))) { total = { plan: plan && plan.v, sales: sales && sales.v }; continue; }
    if (!plan && !sales) { if (parentOf(nm, state.known || GROUPS)) nameOnly.push({ name: nm, y: l.cy }); continue; } // назву прочитано, чисел немає
    rows.push({ name: nm, plan, sales, y: l.cy, src });
  }
  return { rows, total, header: hd, nameOnly };
}
const rconf = r => Math.min(...['plan', 'sales'].map(k => r[k] ? r[k].c : 100));
// Об'єднання сторінок: дублікати між сусідніми знімками враховуються один раз
function combine(pages, known = GROUPS) {
  const seen = new Map(), rows = []; let warnings = []; let dup = 0, conflicts = 0, total = null;
  pages.forEach(pg => { const fresh = [];
    if (pg.total) total = pg.total;
    for (const r of pg.rows) { const k = norm(r.name), pv = seen.get(k);
      if (pv) { const same = (pv.plan && pv.plan.v) === (r.plan && r.plan.v) && (pv.sales && pv.sales.v) === (r.sales && r.sales.v);
        if (same) { dup++; continue; } conflicts++; pv.conflict = true;
        if (rconf(r) > rconf(pv)) { const i = rows.indexOf(pv); r.conflict = true; rows[i] = r; fresh.push([k, r]); } continue; }
      rows.push(r); fresh.push([k, r]); }
    fresh.forEach(([k, r]) => seen.set(k, r)); });
  const groups = known.map(g => ({ name: g, plan: null, sales: null, n: 0, review: false, notes: [], src: null, isNew: false, subs: 0 })), unknown = [], bySrc = { uia: 0, ocr: 0, mixed: 0 }, subtotals = [];
  const slot = pr => { if (!pr.isNew) return pr.i; const k = norm(pr.name); let i = groups.findIndex((g, j) => j >= known.length && sim(norm(g.name), k) >= 0.9);
    if (i < 0) { groups.push({ name: pr.name, plan: null, sales: null, n: 0, review: false, notes: ['Нова група — буде додана до таблиці'], src: null, isNew: true, subs: 0 }); i = groups.length - 1; } return i; };
  const parents = rows.map(r => parentOf(r.name, known));
  rows.forEach((r, ri) => { const pr = parents[ri]; if (pr && hasSub(r.name)) groups[slot(pr)].subs++; });   // скільки підрядків має група
  let sumP = 0, sumS = 0;
  rows.forEach((r, ri) => { const pr = parents[ri];
    if (!pr) { unknown.push(r); return; } const i = slot(pr), g = groups[i];
    if (!hasSub(r.name) && g.subs > 0) { subtotals.push(r.name); return; }          // рядок-підсумок групи: підрядки вже враховані
    ['plan', 'sales'].forEach(f => { if (r[f] && r[f].v != null) { if (f === 'plan') sumP += r[f].v; else sumS += r[f].v; } });
    g.n++; g.src = g.src && g.src !== r.src ? 'mixed' : (r.src || 'ocr'); bySrc[r.src || 'ocr']++;
    ['plan', 'sales'].forEach(f => { const x = r[f]; if (!x) return; if (x.bad || x.v == null) { g.review = true; g.notes.push(`Не вдалося прочитати число «${x.raw}» (${r.name})`); return; }
      g[f] = (g[f] || 0) + x.v; if (x.fixed) { g.review = true; g.notes.push(`Виправлено символи в числі «${x.raw}» → ${x.v / 100}`); } if (x.c < 50) { g.review = true; g.notes.push(`Низька впевненість розпізнавання (${x.c}%) для «${x.raw}»`); } if (x.many) { g.review = true; g.notes.push(`У клітинці кілька чисел (${r.name})`); } });
    if (r.conflict) { g.review = true; g.notes.push(`Один рядок прочитано по-різному на сусідніх знімках: ${r.name}`); } });
  groups.forEach(g => { if (g.n && (g.plan == null)) g.plan = 0; if (g.n && g.sales == null) g.sales = 0; });   // порожні клітинки = 0
  const warnings0 = subtotals.length ? [`Рядки-підсумки груп пропущено, щоб не дублювати суми: ${subtotals.slice(0, 4).join('; ')}`] : [];
  warnings = warnings0.concat(warnings); let ok = false, mismatch = false;
  if (total && (total.plan != null || total.sales != null)) { ok = true;
    if (total.plan != null && Math.abs(total.plan - sumP) > 5) { ok = false; mismatch = true; warnings.push(`Сума «План, грн» (${sumP / 100}) не збігається з «Разом» (${total.plan / 100}) — можливо, прочитано не всі рядки`); }
    if (total.sales != null && Math.abs(total.sales - sumS) > 5) { ok = false; mismatch = true; warnings.push(`Сума «Продано аптекою» (${sumS / 100}) не збігається з «Разом» (${total.sales / 100}) — перевірте значення`); }
  } else warnings.push('Рядок «Разом» не знайдено — звірити суму неможливо');
  if (ok) groups.forEach(g => { g.notes = g.notes.filter(n => !n.startsWith('Низька впевненість')); g.review = g.notes.some(n => !n.startsWith('Нова група')); }); // суми зійшлися з «Разом»
  if (unknown.length) warnings.push(`Рядків без відомої макрогрупи: ${unknown.length} (їх не враховано): ` + unknown.slice(0, 5).map(r => r.name).join('; '));
  return { groups, unknown, warnings, ok, mismatch, total, stats: { pages: pages.length, rows: rows.length, dup, conflicts, found: groups.filter(g => g.n).length, skipped: unknown.length, bySrc } };
}
module.exports = { GROUPS, norm, matchGroup, parentOf, hasSub, cleanNum, parsePage, combine, toLines, findHeader, rconf };
