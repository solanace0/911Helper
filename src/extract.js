// Вибір способу отримання даних зі сторінки таблиці 1С:
//   1) Windows UI Automation (точний текст, без помилок розпізнавання);
//   2) локальне OCR, якщо UIA нічого корисного не дав;
//   3) комбінований режим: назви/числа, яких не вистачає в UIA, добираються через OCR.
// Усі координати — в екранних пікселях, тому результати двох методів порівнюються напряму.
const P = require('./row-parser');

const kindsOf = hd => new Set(hd.phrases.map(p => p.kind));
// які з полів плану/продажів відсутні або нечитабельні в рядку макрогрупи
const missing = (r, hd) => { const ks = kindsOf(hd), miss = []; for (const k of ['plan', 'sales']) if (ks.has(k)) { const f = r[k]; if (!f || f.v == null || f.bad) miss.push(k); } return miss; };

// deps: { uia(): Promise<{words, scroll, error}|null>, ocr(): Promise<words[]> }
async function extractPage(deps, state, opt = {}) {
  const res = { rows: [], total: null, header: null, nameOnly: [], method: 'ocr', uiaTried: false, uiaUsable: false, ocrUsed: false, scroll: null, notes: [] };
  let pu = null;
  if (deps.uia && opt.useUia !== false) {
    res.uiaTried = true;
    try { const u = await deps.uia(); if (u && u.error) res.notes.push('UIA: ' + u.error);
      if (u && u.words) res.uiaWords = u.words;
      if (u && u.words && u.words.length) { res.scroll = u.scroll || null; const pg = P.parsePage(u.words, state, 'uia'); if (pg.header) pu = pg; else res.notes.push('UIA: таблицю «План за симптомами» у дереві елементів не знайдено'); }
      else if (u && !u.error) res.notes.push('UIA: вікно не віддає текстових елементів'); }
    catch (e) { res.notes.push('UIA: ' + e.message); }
  }
  res.uiaUsable = !!pu;
  const known = state.known || P.GROUPS, hd = pu ? pu.header : state.header;
  const zero = n => ({ name: n.name, plan: { v: 0, c: 100, zero: true }, sales: { v: 0, c: 100, zero: true }, y: n.y, src: n.src || 'uia' }); // порожні клітинки = 0
  // чи вистачає даних UIA? Порожня клітинка — це справжній 0, тому OCR потрібен лише якщо УСЯ колонка чисел недоступна
  let needOcr = !pu;
  if (pu) { const gr = pu.rows.filter(r => P.parentOf(r.name, known)), kinds = ['plan', 'sales'].filter(k => kindsOf(hd).has(k));
    if (!pu.rows.length) needOcr = true;                                                                   // назви є (або нічого немає), чисел немає
    else if (kinds.some(k => gr.length >= 3 && !gr.some(r => r[k] && r[k].v != null))) needOcr = true; }     // одна з колонок чисел не читається
  if (!needOcr) return { ...res, ...pu, rows: pu.rows.concat(pu.nameOnly.map(zero)), nameOnly: [], method: 'uia', header: pu.header };

  const words = await deps.ocr(); res.ocrUsed = true; res.ocrWords = words;
  const po = P.parsePage(words, { header: (pu && pu.header) || state.header, known }, 'ocr');
  if (!pu) return { ...res, rows: po.rows.concat(po.nameOnly.map(n => ({ ...zero(n), src: 'ocr' }))), total: po.total, header: po.header, nameOnly: [], method: 'ocr' };

  // ---- комбінування: основа — UIA, прогалини заповнює OCR ----
  const rows = pu.rows.map(r => ({ ...r })), used = new Set(), H = pu.header.h || 20;
  const same = (a, b) => P.norm(a) === P.norm(b);
  const findO = (name, y) => { let best = null, bd = 1e9;
    po.rows.forEach((o, i) => { if (used.has(i)) return; const d = Math.abs(o.y - y), eq = same(o.name, name) || (P.matchGroup(o.name, known) >= 0 && P.matchGroup(o.name, known) === P.matchGroup(name, known) && d < H * 0.8); if ((eq && d < H * 3) || d < H * 0.6) { const sc = d - (eq ? H : 0); if (sc < bd) { bd = sc; best = i; } } });
    return best; };
  rows.forEach(r => { const miss = missing(r, pu.header); if (!miss.length || !P.parentOf(r.name, known)) return; const i = findO(r.name, r.y); if (i == null) return;
    const o = po.rows[i]; let got = false; miss.forEach(k => { if (o[k] && o[k].v != null && !o[k].bad) { r[k] = o[k]; got = true; } }); if (got) { used.add(i); r.src = 'mixed'; } });
  pu.nameOnly.forEach(n => { const i = findO(n.name, n.y); if (i == null) { rows.push(zero(n)); return; } used.add(i); rows.push({ ...po.rows[i], name: n.name, src: 'mixed', y: n.y }); });
  const have = new Set(rows.map(r => P.norm(r.name)));
  po.rows.forEach((o, i) => { if (used.has(i) || have.has(P.norm(o.name))) return; rows.push({ ...o, src: 'ocr' }); });
  const srcs = new Set(rows.map(r => r.src));
  return { ...res, rows, total: pu.total && (pu.total.plan != null || pu.total.sales != null) ? pu.total : po.total, header: pu.header, nameOnly: [], method: srcs.size === 1 ? [...srcs][0] : 'mixed' };
}

const LABEL = { uia: 'Windows UI Automation', ocr: 'Локальне OCR', mixed: 'Комбіноване розпізнавання' };
const methodOf = st => { const b = (st && st.bySrc) || {}; if (b.mixed || (b.uia && b.ocr)) return 'mixed'; if (b.uia) return 'uia'; return 'ocr'; };

// Підсумок сканування: чи повне воно, скільки рядків отримано і скільки потребують перевірки.
// finished — таблицю пройдено до кінця; limit — зупинилися на ліміті сторінок; pages — сторінки з extractPage
function assess(R, o = {}) {
  const reasons = [], g = R.groups, st = R.stats;
  if (o.limit) reasons.push('Досягнуто ліміту сторінок — таблицю пройдено не повністю');
  if (R.mismatch) reasons.push('Сума рядків не збігається з «Разом» у 1С — можливо, пропущені рядки');
  const noTotal = !R.total || (R.total.plan == null && R.total.sales == null);
  const absent = g.filter(x => !x.n && !x.isNew).length;
  if (absent && (noTotal || R.mismatch)) reasons.push(`Не знайдено макрогруп у 1С: ${absent}`);
  const unread = g.filter(x => x.notes.some(n => n.startsWith('Не вдалося прочитати'))).length; if (unread) reasons.push(`Не вдалося прочитати значення у рядках: ${unread}`);
  const gFound = g.filter(x => x.n).length; if (!o.limit && gFound > 0 && gFound <= 2 && g.length > 6) reasons.push(`Знайдено лише макрогруп: ${gFound} — у 1С, схоже, вибрано окрему групу, а не «Всі». Оберіть у полі «Група» значення «Всі»`);
  const review = g.filter(x => x.n && x.review).length, obtained = g.filter(x => x.n && !x.review).length;
  return { complete: reasons.length === 0, reasons, method: methodOf(st), obtained, review, notFound: absent, total: g.length, newGroups: g.filter(x => x.isNew).map(x => x.name) };
}
module.exports = { extractPage, assess, missing, LABEL, methodOf };
