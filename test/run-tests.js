// Автотести 911Helper: A (UIA), B (резервне OCR), C (комбінований режим), D–H (історія, відновлення, актуальність, помилка збереження, ручні зміни)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const DB = require('../src/db'), P = require('../src/row-parser'), X = require('../src/extract'), U = require('../src/uia'), ocr = require('../src/ocr');
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/table.json'), 'utf8')), png = fs.readFileSync(path.join(__dirname, 'fixtures/table.png'));
let pass = 0, fail = 0; const tests = [];
const T = (n, f) => tests.push([n, f]);
const W = c => ({ t: c.t, c: 100, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 });
const uiaAll = fx.cells.map(W), uiaNames = fx.cells.filter(c => ['hname', 'hplan', 'hsales', 'name', 'tname'].includes(c.kind)).map(W);
const expect = (R, f) => R.groups.map((g, i) => [g[f], fx[f === 'plan' ? 'plan' : 'sales'][i]]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), '911h-'));
const mkDb = async (o = {}) => { const d = tmp(); const s = await DB.open({ file: path.join(d, 'x.db'), backupDir: path.join(d, 'b'), ...o }); s.dir = d; return s; };
const scanMeta = (o = {}) => ({ method: 'uia', rows: 20, found: 20, errors: 0, review: 0, complete: true, reasons: [], recognized: P.GROUPS, ...o });
const vals = (n = 100) => P.GROUPS.map((_, i) => (i + 1) * n);

// ---------- A: UI Automation ----------
T('A1. UIA повністю дає таблицю → метод UIA, OCR не викликається', async () => {
  let ocrCalls = 0, st = {};
  const pg = await X.extractPage({ uia: async () => ({ words: uiaAll, scroll: { vPct: 100 } }), ocr: async () => { ocrCalls++; return []; } }, st);
  assert.strictEqual(pg.method, 'uia'); assert.strictEqual(ocrCalls, 0); assert.strictEqual(pg.rows.length, 20);
  const R = P.combine([pg]); expect(R, 'plan').forEach(([a, b]) => assert.strictEqual(a, b)); expect(R, 'sales').forEach(([a, b]) => assert.strictEqual(a, b));
  const a = X.assess(R, {}); assert.ok(a.complete, a.reasons.join()); assert.strictEqual(a.method, 'uia'); assert.strictEqual(a.obtained, 20); assert.strictEqual(R.ok, true);
});
T('A2. Контейнерні елементи рядка (Name = весь рядок) не ламають розбір', () => {
  const rows = fx.cells.filter(c => c.row === 3), x0 = Math.min(...rows.map(c => c.x0)), x1 = Math.max(...rows.map(c => c.x1));
  const cont = { t: rows.map(c => c.t).join(' '), c: 100, x0, y0: rows[0].y0, x1, y1: rows[0].y1 };
  const out = U.dropContainers([cont, ...rows.map(W)]); assert.strictEqual(out.length, rows.length);
});
T('A3. Розбір виводу PowerShell (UIA) → слова та прокрутка', () => {
  const out = 'E\tАнгіопротектори\t10\t20\t200\t40\tText\nE\t12 000,00\t300\t20\t400\t40\tText\nS\t37,5\t12,5\t1\n';
  const d = U.parseDump(out); assert.strictEqual(d.words.length, 2); assert.strictEqual(d.scroll.vPct, 37.5); assert.strictEqual(d.words[1].x0, 300);
});
T('A4. Вікно без таблиці в UIA → UIA непридатна, пояснення в notes', async () => {
  const pg = await X.extractPage({ uia: async () => ({ words: [{ t: 'Файл', c: 100, x0: 0, y0: 0, x1: 40, y1: 20 }] }), ocr: async () => ocr.recognize(png) }, {});
  assert.strictEqual(pg.uiaUsable, false); assert.strictEqual(pg.method, 'ocr'); assert.ok(pg.notes.some(n => n.includes('UIA')));
});

// ---------- B: резервне OCR (реальний Tesseract, офлайн) ----------
let ocrWordsCache; const realOcr = async () => ocrWordsCache || (ocrWordsCache = await ocr.recognize(png));
T('B1. UIA недоступна → локальне OCR читає всю таблицю', async () => {
  const pg = await X.extractPage({ uia: null, ocr: realOcr }, {});
  assert.strictEqual(pg.method, 'ocr'); const R = P.combine([pg]); let badP = [], badS = [];
  expect(R, 'plan').forEach(([a, b], i) => a !== b && badP.push(`${P.GROUPS[i]}: ${a}≠${b}`)); expect(R, 'sales').forEach(([a, b], i) => a !== b && badS.push(`${P.GROUPS[i]}: ${a}≠${b}`));
  console.log(`   OCR: груп знайдено ${R.stats.found}/20, помилок плану ${badP.length}, продажів ${badS.length}; Разом збіглося: ${R.ok}`); if (badP.length + badS.length) console.log('   ', badP.concat(badS).join(' | '));
  assert.strictEqual(R.stats.found, 20); assert.ok(badP.length + badS.length <= 2, 'забагато помилок OCR');
  assert.strictEqual(X.assess(R, {}).method, 'ocr');
});
T('B2. UIA кидає помилку → тихий перехід на OCR', async () => {
  const pg = await X.extractPage({ uia: async () => { throw new Error('COM помилка'); }, ocr: realOcr }, {}); assert.strictEqual(pg.method, 'ocr'); assert.ok(pg.rows.length >= 18);
});

// ---------- C: комбінований режим ----------
T('C1. UIA дала лише назви, числа — OCR → «Комбіноване розпізнавання»', async () => {
  const pg = await X.extractPage({ uia: async () => ({ words: uiaNames }), ocr: realOcr }, {});
  assert.strictEqual(pg.method, 'mixed'); assert.ok(pg.ocrUsed && pg.uiaUsable);
  const R = P.combine([pg]); assert.strictEqual(R.stats.found, 20); const a = X.assess(R, {}); assert.strictEqual(a.method, 'mixed');
  const bad = expect(R, 'plan').concat(expect(R, 'sales')).filter(([x, y]) => x !== y).length; console.log(`   змішаний режим: розбіжностей ${bad} з 40`); assert.ok(bad <= 2);
});
T('C2. UIA не віддає всю колонку «Продано» → числа добираються з OCR (комбіновано), плани лишаються з UIA', async () => {
  const noSales = fx.cells.filter(c => c.kind !== 'sales' && c.kind !== 'tsales').map(W);
  const pg = await X.extractPage({ uia: async () => ({ words: noSales }), ocr: realOcr }, {}); const R = P.combine([pg]);
  assert.ok(pg.ocrUsed); assert.ok(R.stats.bySrc.mixed >= 18, JSON.stringify(R.stats.bySrc));
  for (let i = 0; i < 20; i++) assert.strictEqual(R.groups[i].plan, fx.plan[i]); assert.ok(R.groups.filter((g, i) => g.sales === fx.sales[i]).length >= 19);
});
T('C2b. Порожні клітинки в UIA — це 0, OCR не запускається', async () => {
  const sparse = fx.cells.filter(c => !(c.row >= 15 && c.kind === 'sales')).map(W); let o = 0;
  const pg = await X.extractPage({ uia: async () => ({ words: sparse }), ocr: async () => { o++; return []; } }, {}); assert.strictEqual(o, 0); const R = P.combine([pg]); assert.strictEqual(R.groups[16].sales, 0); assert.strictEqual(R.groups[3].sales, fx.sales[3]);
});
T('C3. Дублікати між UIA/OCR не подвоюють суму', async () => {
  const pg = await X.extractPage({ uia: async () => ({ words: uiaNames }), ocr: realOcr }, {}); const R = P.combine([pg, pg]);
  assert.strictEqual(R.stats.dup >= 20, true); assert.strictEqual(R.groups[0].plan, fx.plan[0]);
});
T('C4. Неповне читання → скан «неповний» з причиною', async () => {
  const only = fx.cells.filter(c => c.row === -1 || (c.row ?? 0) < 15 || c.kind.startsWith('h')).map(W);
  const pg = await X.extractPage({ uia: async () => ({ words: only }), ocr: async () => [] }, {}); const R = P.combine([pg]); const a = X.assess(R, {});
  assert.strictEqual(a.complete, false); assert.ok(a.reasons.length); assert.ok(R.mismatch);
  assert.ok(X.assess(P.combine([await X.extractPage({ uia: async () => ({ words: uiaAll }), ocr: async () => [] }, {})]), { limit: true }).reasons[0].includes('ліміту'));
});

// ---------- D, E: історія і відновлення ----------
T('D1. Кожна операція потрапляє в історію з усіма полями', async () => {
  const s = await mkDb(), mk = '2026-12';
  s.applyScan({ mk, mode: 'plan', col: 1, vals: vals(5000), scan: scanMeta() });
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta({ method: 'mixed' }) });
  s.logOp({ mk, kind: 'quick', method: 'ocr', rows: 20, grp: 18, errors: 2, status: 'З попередженнями', descr: 'x' });
  s.manualSave(mk, { ...s.month(mk).c, '1:14': { v: 777, s: 'm', l: 1, t: 1 } });
  s.clear(mk);
  const ops = s.ops({ mk }); assert.strictEqual(ops.length, 5); assert.deepStrictEqual(ops.map(o => o.kind).sort(), ['clear', 'manual', 'plan', 'quick', 'scan_full']);
  ops.forEach(o => { assert.ok(o.id.startsWith('OP-')); assert.ok(o.ts); assert.ok(o.mk && o.type && o.status); }); assert.strictEqual(new Set(ops.map(o => o.id)).size, 5);
  const sc = ops.find(o => o.kind === 'scan_full'); assert.strictEqual(sc.method, 'mixed'); assert.strictEqual(sc.rows, 20); assert.strictEqual(sc.grp, 20);
  const ch = s.changes({ mk }); assert.ok(ch.some(c => c.group === 'Ангіопротектори' && c.day === '13' && c.next === 100));
});
T('D2. Повторне сканування записує «було → стало» лише для змінених значень', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  const v2 = vals(100); v2[0] = 6500; v2[1] = 2500; const r = s.applyScan({ mk, mode: 'sales', col: 14, vals: v2, scan: scanMeta() }); assert.strictEqual(r.upd, 2); assert.strictEqual(r.unchanged, 18);
  const o = s.op(r.id); assert.strictEqual(o.changes.length, 2); assert.deepStrictEqual([o.changes[0].prev, o.changes[0].next, o.changes[0].day], [100, 6500, '13']);
  assert.deepStrictEqual(o.detail.changed, ['Ангіопротектори', 'Антигістамінні']); assert.strictEqual(o.detail.unchanged.length, 18);
});
T('E1. Відновлення повертає попередні значення, історія не видаляється, саме відновлення записується', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  const v2 = vals(100).map(x => x * 2), r = s.applyScan({ mk, mode: 'sales', col: 14, vals: v2, scan: scanMeta() });
  const pv = s.restorePreview(r.id); assert.strictEqual(pv.items.length, 20); assert.deepStrictEqual([pv.items[0].before, pv.items[0].after, pv.items[0].now, pv.items[0].restoreTo], [100, 200, 200, 100]);
  const rs = s.restore(r.id, false); assert.strictEqual(rs.upd, 20); const m = s.month(mk).c; assert.strictEqual(m['1:14'].v, 100); assert.strictEqual(m['20:14'].v, 2000);
  const ops = s.ops({ mk }); assert.strictEqual(ops.length, 3); assert.ok(ops.some(o => o.kind === 'restore')); assert.ok(s.op(r.id));
  // повторне відновлення тієї самої операції = немає чого змінювати; відновлення «відновлення» повертає значення назад
  assert.strictEqual(s.restorePreview(r.id).items.length, 0); s.restore(rs.id, false); assert.strictEqual(s.month(mk).c['1:14'].v, 200);
});
T('E2. Відновлення стосується лише вибраної операції та її місяця', async () => {
  const s = await mkDb(); s.applyScan({ mk: '2026-11', mode: 'sales', col: 5, vals: vals(7), scan: scanMeta() });
  const a = s.applyScan({ mk: '2026-12', mode: 'plan', col: 1, vals: vals(5000), scan: scanMeta() }); s.applyScan({ mk: '2026-12', mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  s.restore(a.id, false); assert.strictEqual(s.month('2026-12').c['1:1'], undefined); assert.strictEqual(s.month('2026-12').c['1:14'].v, 100); assert.strictEqual(s.month('2026-11').c['1:5'].v, 7);
});
T('E3. Відновлення очищеної таблиці', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); const c = s.clear(mk); assert.strictEqual(Object.keys(s.month(mk).c).length, 0);
  s.restore(c.id, false); assert.strictEqual(Object.keys(s.month(mk).c).length, 20);
});

// ---------- F: актуальність ----------
T('F. Усі чотири стани звіту', async () => {
  const s = await mkDb(), mk = '2026-12', now = Date.now(), o = { isCurrent: true, staleHours: 24, now };
  assert.strictEqual(s.status(mk, o).state, 2);                                                   // ще не було сканування
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(), scan: scanMeta(), ts: now - 3600e3 });
  let st = s.status(mk, o); assert.strictEqual(st.state, 1); assert.ok(st.lastScanTs);                // актуально
  assert.strictEqual(s.status(mk, { ...o, now: now + 25 * 3600e3 }).state, 2);                       // минув інтервал
  assert.strictEqual(s.status(mk, { ...o, now: now + 25 * 3600e3, staleHours: 48 }).state, 1);       // інтервал налаштовується
  s.manualSave(mk, { ...s.month(mk).c, '1:3': { v: 5, s: 'm', l: 1, t: 1 } }); assert.strictEqual(s.status(mk, o).state, 1); assert.strictEqual(s.status(mk, { ...o, now: now + 25 * 3600e3 }).state, 2); // ручна зміна не оновлює звіт
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(1), scan: scanMeta({ complete: false, reasons: ['Не знайдено макрогруп у 1С: 2'] }), ts: now + 10 });
  st = s.status(mk, o); assert.strictEqual(st.state, 3); assert.ok(st.reason.includes('макрогруп'));      // неповне
  s.logOp({ mk, kind: 'scan_full', status: 'Неповне', complete: false, reason: 'Сканування зупинено користувачем', ts: now + 20 }); assert.ok(s.status(mk, o).reason.includes('зупинено'));
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(2), scan: scanMeta(), ts: now + 30 }); assert.strictEqual(s.status(mk, o).state, 1); // повне сканування знімає «неповне»
  assert.strictEqual(s.status(mk, { ...o, pending: { mk, error: 'disk full' } }).state, 4);            // помилка збереження
  assert.strictEqual(s.status('2026-11', { ...o, isCurrent: false }).state, 2);
});
T('F2. Часткове сканування плану не робить звіт «актуальним»', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'plan', col: 1, vals: vals(), scan: scanMeta() }); assert.strictEqual(s.status(mk, { isCurrent: true }).state, 2);
});

// ---------- G: помилка збереження ----------
T('G. Збій запису на диск: успіху немає, база не змінена, повтор без повторного сканування працює', async () => {
  let broken = false; const d = tmp(), file = path.join(d, 'x.db');
  const wf = (f, b) => { if (broken) throw new Error('ENOSPC: на диску немає місця'); fs.writeFileSync(f, b); };
  const s = await DB.open({ file, backupDir: path.join(d, 'b'), writeFile: wf }), mk = '2026-12';
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); broken = true;
  let err; try { s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(999), scan: scanMeta() }); } catch (e) { err = e; }
  assert.ok(err && err.save, 'має бути помилка збереження'); assert.ok(/Помилка збереження даних/.test(err.message));
  assert.strictEqual(s.month(mk).c['1:14'].v, 100, 'у пам’яті лишився попередній стан'); assert.strictEqual(s.ops({ mk }).length, 1, 'запису в історії про невдалу операцію немає');
  const s2 = await DB.open({ file, backupDir: path.join(d, 'b') }); assert.strictEqual(s2.month(mk).c['1:14'].v, 100); assert.strictEqual(s2.ops({ mk }).length, 1); // і на диску теж
  broken = false; const r = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(999), scan: scanMeta() }); assert.strictEqual(r.month.c['1:14'].v, 999);   // повторне збереження тих самих даних
  const s3 = await DB.open({ file }); assert.strictEqual(s3.month(mk).c['1:14'].v, 999);
  // ручне збереження та очищення теж не вдають успіх
  broken = true; assert.throws(() => s.clear(mk), e => e.save); assert.strictEqual(s.month(mk).c['1:14'].v, 999);
});
T('G2. Пошкоджена база → відновлення з копії, а не втрата даних', async () => {
  const d = tmp(), file = path.join(d, 'x.db'); let s = await DB.open({ file }); s.applyScan({ mk: '2026-12', mode: 'sales', col: 2, vals: vals(3), scan: scanMeta() }); s.applyScan({ mk: '2026-12', mode: 'sales', col: 3, vals: vals(4), scan: scanMeta() });
  fs.writeFileSync(file, 'не sqlite'); s = await DB.open({ file }); assert.ok(s.corruptNote); assert.ok(s.month('2026-12').c['1:2']);
});

// ---------- H: ручні зміни та захист ----------
T('H1. Повторне сканування не затирає клітинки, змінені вручну', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  const c = s.month(mk).c; c['1:14'] = { v: 4242, s: 'm', l: 1, t: 1 }; s.manualSave(mk, c);
  const r = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(900), scan: scanMeta() }); assert.strictEqual(r.locked, 1); assert.strictEqual(s.month(mk).c['1:14'].v, 4242); assert.strictEqual(s.month(mk).c['2:14'].v, 1800);
  assert.deepStrictEqual(s.op(r.id).detail.locked.map(x => x.group), ['Ангіопротектори']);
});
T('H2. Відновлення не затирає захищені вручну клітинки без явної згоди', async () => {
  const s = await mkDb(), mk = '2026-12'; const a = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); const b = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(200), scan: scanMeta() });
  const c = s.month(mk).c; c['1:14'] = { v: 4242, s: 'm', l: 1, t: 1 }; s.manualSave(mk, c);
  const pv = s.restorePreview(b.id); assert.strictEqual(pv.lockedCount, 1); const r1 = s.restore(b.id, false); assert.strictEqual(r1.skipped.length, 1); assert.strictEqual(s.month(mk).c['1:14'].v, 4242); assert.strictEqual(s.month(mk).c['2:14'].v, 200);
  const r2 = s.restore(b.id, true); assert.strictEqual(s.month(mk).c['1:14'].v, 100); assert.ok(r2.upd >= 1);
  // і саме ручне редагування можна відмінити
  const man = s.ops({ mk }).find(o => o.kind === 'manual'); s.restore(man.id, true); assert.ok(s.month(mk).c['1:14']);
});
T('H3. Резервна копія створюється перед масовими змінами', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(5), scan: scanMeta() });
  const bk = fs.readdirSync(path.join(s.dir, 'b')); assert.ok(bk.length >= 1, 'немає резервних копій');
});
T('H4. Імпорт старого table.json зберігає дані й історію', async () => {
  const d = tmp(), f = path.join(d, 'table.json'); fs.writeFileSync(f, JSON.stringify({ months: { '2026-11': { c: { '1:2': { v: 123, s: 'o', l: 0, t: 1 } }, upd: 5 } }, hist: [{ id: 9, ts: 9, type: 'Повне сканування продажів', y: 2026, m: 11, rows: 20, groups: 20, status: 'Успішно', errors: 0, upd: 1 }], view: { zoom: 110 } }));
  const s = await DB.open({ file: path.join(d, 'x.db') }); assert.ok(s.importLegacy(f)); assert.strictEqual(s.month('2026-11').c['1:2'].v, 123); assert.strictEqual(s.ops({ mk: '2026-11' }).length, 1); assert.strictEqual(s.getMeta('view').zoom, 110); assert.ok(!s.importLegacy(f));
});

// ---------- N: «Група: Всі» — рядки «Група\Симптом», нові групи, суми, дублікати ----------
const hdr = fx.cells.filter(c => c.kind.startsWith('h')).map(W);
const rowW = (y, name, plan, sales) => { const out = [{ t: name, c: 100, x0: 40, y0: y, x1: 40 + name.length * 11, y1: y + 28 }]; const f = c => (c / 100).toLocaleString('uk-UA').replace(/\u00a0|\u202f/g, ' ');
  if (plan != null) { const t = f(plan) + ',00'; out.push({ t, c: 100, x0: 860 - t.length * 11, y0: y, x1: 860, y1: y + 28 }); } if (sales != null) { const t = f(sales) + ',00'; out.push({ t, c: 100, x0: 1210 - t.length * 11, y0: y, x1: 1210, y1: y + 28 }); } return out; };
const mkPage = (rows, tot) => hdr.concat(rows.flatMap((r, i) => rowW(80 + i * 34, ...r)), tot ? rowW(80 + rows.length * 34, 'Разом', ...tot) : []);
T('N1. Рядки «Група\\Симптом» → суми по батьківській групі, нова група додається, дублікати між сторінками не плюсуються', async () => {
  const A = [['Біль\\Головний біль', 10000, 3000], ['Біль\\Зуби', 20000, null], ['Вітаміни\\С', 5000, 1000], ['Нова група\\Х1', 7000, 700], ['Нова група\\Х2', null, null]];
  const B = [['Вітаміни\\С', 5000, 1000], ['Вітаміни\\D', 4000, 500], ['Нова група\\Х3', 1000, 100]];   // «Вітаміни\С» потрапило в кадр двічі
  const st = {}, pa = await X.extractPage({ uia: async () => ({ words: mkPage(A) }), ocr: async () => [] }, st), pb = await X.extractPage({ uia: async () => ({ words: mkPage(B, [47000, 5300]) }), ocr: async () => [] }, st);
  assert.strictEqual(pa.method, 'uia'); const R = P.combine([pa, pb]), g = n => R.groups.find(x => x.name === n);
  assert.strictEqual(g('Біль').plan, 30000); assert.strictEqual(g('Біль').sales, 3000); assert.strictEqual(g('Біль').n, 2);
  assert.strictEqual(g('Вітаміни').plan, 9000); assert.strictEqual(g('Вітаміни').sales, 1500); assert.strictEqual(R.stats.dup, 1);
  const ng = g('Нова група'); assert.ok(ng && ng.isNew); assert.strictEqual(ng.plan, 8000); assert.strictEqual(ng.sales, 800); assert.strictEqual(ng.n, 3);   // порожні клітинки = 0
  assert.strictEqual(R.groups.length, 21); assert.strictEqual(R.ok, true, R.warnings.join()); const a = X.assess(R, {}); assert.ok(a.complete, a.reasons.join()); assert.deepStrictEqual(a.newGroups, ['Нова група']);
  assert.strictEqual(P.parentOf('Нова\\X', P.GROUPS.concat(['Нова'])).isNew, false);
});
T('N2. Рядок-підсумок групи не подвоює суму', async () => {
  const pg = await X.extractPage({ uia: async () => ({ words: mkPage([['Біль', 30000, 3000], ['Біль\\А', 10000, 1000], ['Біль\\Б', 20000, 2000]], [30000, 3000]) }), ocr: async () => [] }, {}); const R = P.combine([pg]);
  assert.strictEqual(R.groups[2].plan, 30000); assert.strictEqual(R.ok, true, R.warnings.join()); assert.ok(R.warnings.some(w => w.includes('підсумки')));
});
T('N3. БД: нова група додається в кінець; план пишеться лише в порожню клітинку; режим плану перезаписує', async () => {
  const s = await mkDb(), mk = '2026-12';
  let r = s.applyScan({ mk, mode: 'sales', col: 14, items: [{ name: 'Біль', sales: 3000, plan: 30000 }, { name: 'Нова група', sales: 800, plan: 8000 }], scan: scanMeta() });
  assert.deepStrictEqual(r.newGroups, ['Нова група']); assert.strictEqual(r.groups.length, 21); assert.strictEqual(r.planFilled, 2); const m = s.month(mk).c; assert.strictEqual(m['3:1'].v, 30000); assert.strictEqual(m['21:14'].v, 800); assert.strictEqual(m['21:1'].v, 8000);
  r = s.applyScan({ mk, mode: 'sales', col: 15, items: [{ name: 'Біль', sales: 3500, plan: 99999 }], scan: scanMeta() }); assert.strictEqual(s.month(mk).c['3:1'].v, 30000, 'план не перезаписується щоденним скануванням'); assert.strictEqual(r.planFilled, 0);
  r = s.applyScan({ mk, mode: 'plan', col: 1, items: [{ name: 'Біль', plan: 31000 }], scan: scanMeta() }); assert.strictEqual(s.month(mk).c['3:1'].v, 31000);
  assert.strictEqual(s.groups().length, 21); assert.ok(s.op(r.id).changes.some(c => c.group === 'Біль' && c.day === 'План'));
  const s2 = await DB.open({ file: path.join(s.dir, 'x.db') }); assert.strictEqual(s2.groups()[20], 'Нова група');   // і після перезапуску
});
T('N4. Excel: двоповерхова шапка, об’єднання, закріплення, формули (перевірка на пересчёт у LibreOffice робиться окремо)', async () => {
  const { buildXlsx } = require('../src/xlsx-export'), ExcelJS = require('exceljs'); const buf = await buildXlsx({ y: 2026, m: 12, groups: ['Біль', 'Вітаміни'], cells: { '1:1': { v: 1000000 }, '2:1': { v: 500000 }, '1:3': { v: 650000 }, '2:3': { v: 100000 } } });
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); const ws = wb.worksheets[0];
  assert.strictEqual(ws.views[0].xSplit, 2); assert.strictEqual(ws.views[0].ySplit, 2); assert.strictEqual(Object.keys(ws.model.merges).length, 31);
  assert.strictEqual(ws.getCell('C1').value, '01'); assert.strictEqual(ws.getCell('C2').value, 'Продано аптекою, грн'); assert.strictEqual(ws.getCell('D2').value, 'Виконання плану, %'); assert.strictEqual(ws.getCell('A5').value, 'Разом по аптеці');
  assert.ok(String(ws.getCell('F3').value.formula).includes('E3/$B3')); assert.strictEqual(ws.getCell('F3').numFmt, '0.00%'); assert.strictEqual(ws.getCell('B5').value.formula, 'SUM(B3:B4)'); assert.strictEqual(ws.getCell('E5').value.formula, 'SUM(E3:E4)'); assert.ok(ws.getCell('F5').value.formula.includes('E5/$B5')); assert.ok(ws.getCell('A5').font.bold);
  assert.strictEqual(ws.getCell('E3').value, 6500);
});

// ---------- R: реальний вигляд 1С (з відео): числа з крапкою, «Разом» першим рядком, стовпці %/бонус, заголовок може не розпізнатися ----------
const w2 = (t, x1, y) => ({ t, c: 90, x0: x1 - t.length * 10, y0: y, x1, y1: y + 22 });
const real1c = (withHeader) => { const rows = [['Разом', 31000.5, 9000.25], ['Біль \\ Протизапальні ферменти', 2938.54, 2330.5], ['Біль \\ Від зубного болю', 3723.14, 2389.5], ['Біль \\ Від болю в м\'язах / суглобах (внутр)', 4133.6, 826], ['Вітаміни \\ Вітаміни', 17704.22, 574.5], ['Гастро \\ Дісбактеріоз/ПРОМО', 2102.82, null], ['Нова група \\ Щось', 500, 50]];
  const out = [w2('Група:', 90, 10), w2('Всі', 150, 10)]; if (withHeader) out.push({ t: 'Макрогрупа', c: 80, x0: 40, y0: 40, x1: 130, y1: 62 }, { t: '/', c: 80, x0: 134, y0: 40, x1: 142, y1: 62 }, { t: 'Симптом', c: 80, x0: 146, y0: 40, x1: 216, y1: 62 }, w2('План, грн', 760, 40), w2('Продано аптекою', 960, 40), w2('Виконання пл', 1090, 40));
  rows.forEach((r, i) => { const y = 80 + i * 26; const nm = r[0].split(' '); let x = 40; nm.forEach(t => { out.push({ t, c: 90, x0: x, y0: y, x1: x + t.length * 9, y1: y + 22 }); x += t.length * 9 + 6; });
    out.push(w2(r[1].toFixed(2), 760, y)); if (r[2] != null) out.push(w2(r[2].toFixed(2), 960, y)); out.push(w2((r[2] ? r[2] / r[1] * 100 : 0).toFixed(2) + '%', 1090, y), w2('4', 1160, y)); }); return out; };
for (const withHeader of [true, false]) T(`R${withHeader ? 1 : 2}. Вигляд 1С (${withHeader ? 'із заголовком' : 'заголовок не розпізнано — запасний режим за рядками'}): точка в числах, %, бонуси, «Разом» зверху`, async () => {
  const pg = await X.extractPage({ uia: null, ocr: async () => real1c(withHeader) }, { known: P.GROUPS }); assert.ok(pg.header, 'таблицю знайдено'); assert.strictEqual(!!pg.header.guessed, !withHeader);
  const R = P.combine([pg]), g = n => R.groups.find(x => x.name === n);
  assert.strictEqual(g('Біль').plan, Math.round((2938.54 + 3723.14 + 4133.6) * 100)); assert.strictEqual(g('Біль').sales, Math.round((2330.5 + 2389.5 + 826) * 100)); assert.strictEqual(g('Біль').n, 3);
  assert.strictEqual(g('Вітаміни').plan, 1770422); assert.strictEqual(g('Гастро').sales, 0); assert.strictEqual(g('Гастро').plan, 210282); assert.ok(g('Нова група').isNew);
  assert.ok(!R.groups.some(x => /%|\d/.test(x.name)), 'назви не засмічені числами/відсотками'); assert.strictEqual(R.total.plan, 3100050);
  assert.deepStrictEqual(R.unknown, []);
});
T('R3. Вибрано одну групу замість «Всі» → скан позначається неповним з підказкою', async () => {
  const pg = await X.extractPage({ uia: null, ocr: async () => real1c(true).filter(w => !/Вітаміни|Гастро|Нова|Дісбакт|Щось|Всі/.test(w.t)) }, { known: P.GROUPS }); const R = P.combine([pg]); const a = X.assess(R, {});
  assert.strictEqual(a.complete, false); assert.ok(a.reasons.some(x => x.includes('«Всі»')), a.reasons.join());
});

(async () => {
  for (const [n, f] of tests) { try { await f(); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, '\n   ', e.stack.split('\n').slice(0, 4).join('\n    ')); } }
  await ocr.close(); console.log(`\nПідсумок: ${pass} успішно, ${fail} з помилками`); process.exit(fail ? 1 : 0);
})();
