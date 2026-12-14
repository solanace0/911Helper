// Локальна SQLite-база 911Helper (sql.js: справжній SQLite, без нативних модулів і без хмарних сервісів).
// Усі зміни — у транзакціях; успіх повертається лише після підтвердженого запису файлу на диск.
const fs = require('fs'), path = require('path');
const initSqlJs = require('sql.js');
const P = require('./row-parser');

const DDL = `
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS months(mk TEXT PRIMARY KEY, upd INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS groups(r INTEGER PRIMARY KEY, name TEXT NOT NULL, nn TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS cells(mk TEXT NOT NULL, r INTEGER NOT NULL, c INTEGER NOT NULL, v INTEGER, s TEXT, l INTEGER NOT NULL DEFAULT 0, t INTEGER, PRIMARY KEY(mk, r, c));
CREATE TABLE IF NOT EXISTS ops(id TEXT PRIMARY KEY, ts INTEGER NOT NULL, mk TEXT NOT NULL, kind TEXT NOT NULL, type TEXT NOT NULL, method TEXT,
  rows INTEGER DEFAULT 0, grp INTEGER DEFAULT 0, errors INTEGER DEFAULT 0, review INTEGER DEFAULT 0, upd INTEGER DEFAULT 0,
  status TEXT NOT NULL, complete INTEGER, reason TEXT, descr TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS changes(op TEXT NOT NULL, r INTEGER NOT NULL, c INTEGER NOT NULL, prev INTEGER, next INTEGER,
  prev_ex INTEGER NOT NULL DEFAULT 0, next_ex INTEGER NOT NULL DEFAULT 0, prev_l INTEGER NOT NULL DEFAULT 0, next_l INTEGER NOT NULL DEFAULT 0, prev_s TEXT, next_s TEXT, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_ch_op ON changes(op);
CREATE INDEX IF NOT EXISTS ix_ops_mk ON ops(mk, ts);
`;
const TYPES = { plan: 'Заповнення місячного плану', scan_full: 'Повне сканування продажів', quick: 'Звичайне сканування', manual: 'Ручна зміна комірки', clear: 'Очищення таблиці', restore: 'Відновлення попереднього стану' };
const LEGACY = { 'Заповнення місячного плану': 'plan', 'Повне сканування продажів': 'scan_full', 'Ручне редагування': 'manual', 'Очищення': 'clear', 'Відновлення': 'restore' };
const mkOf = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const opId = ts => { const d = new Date(ts), p = n => String(n).padStart(2, '0'); return `OP-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`; };
const dayLabel = c => c === 1 ? 'План' : String(c - 1);
const clone = o => JSON.parse(JSON.stringify(o));

async function open(opt) {
  const SQL = await initSqlJs();
  const file = opt.file, backupDir = opt.backupDir;
  // writeFile можна підмінити (тести імітують помилку диска)
  const writeFile = opt.writeFile || ((f, bytes) => { const tmp = f + '.tmp'; fs.writeFileSync(tmp, bytes); const fd = fs.openSync(tmp, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.existsSync(f)) { try { fs.copyFileSync(f, f + '.prev'); } catch {} } fs.renameSync(tmp, f); });
  let db, lastGood, corruptNote = null;
  const tryOpen = f => { const b = fs.readFileSync(f); const d = new SQL.Database(new Uint8Array(b)); d.exec('SELECT count(*) FROM sqlite_master'); return d; };
  const fresh = () => new SQL.Database();
  if (fs.existsSync(file)) {
    for (const f of [file, file + '.prev']) { try { db = tryOpen(f); if (f !== file) corruptNote = 'Основну базу не вдалося відкрити — відновлено з попередньої копії'; break; } catch {} }
    if (!db) { try { fs.renameSync(file, file + '.corrupt-' + Date.now()); } catch {} db = fresh(); corruptNote = 'Базу пошкоджено — створено нову (стару збережено поруч із позначкою .corrupt)'; }
  } else db = fresh();
  db.run(DDL);
  if (db.exec('SELECT count(*) FROM groups')[0].values[0][0] === 0) P.GROUPS.forEach((g, i) => db.run('INSERT INTO groups(r,name,nn) VALUES(?,?,?)', [i + 1, g, P.norm(g)]));   // початковий перелік макрогруп
  lastGood = db.export();
  try { writeFile(file, lastGood); } catch {}

  const all = (sql, a = []) => { const st = db.prepare(sql); try { st.bind(a); const out = []; while (st.step()) out.push(st.getAsObject()); return out; } finally { st.free(); } };
  const one = (sql, a) => all(sql, a)[0] || null;
  const run = (sql, a = []) => db.run(sql, a);

  const S = {
    corruptNote,
    close() { try { db.close(); } catch {} },
    bytes() { return db.export(); },
    flush() {
      const bytes = db.export();
      writeFile(file, bytes); lastGood = bytes;
    },
    reload() { try { db.close(); } catch {} db = new SQL.Database(lastGood); },
    backup(tag) {
      if (!backupDir || !fs.existsSync(file)) return null;
      try { fs.mkdirSync(backupDir, { recursive: true }); const d = new Date(), p = n => String(n).padStart(2, '0');
        const f = path.join(backupDir, `911helper-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${tag || 'op'}.db`);
        fs.writeFileSync(f, lastGood); // остання підтверджена на диску версія
        fs.readdirSync(backupDir).filter(x => x.endsWith('.db')).sort().reverse().slice(60).forEach(x => { try { fs.unlinkSync(path.join(backupDir, x)); } catch {} });
        return f; } catch { return null; }
    },
    // транзакція: BEGIN → зміни → COMMIT → запис на диск. Якщо запис не вдався — база в пам'яті повертається до останнього підтвердженого стану.
    tx(fn, o = {}) {
      if (o.backup) S.backup(o.backup);
      run('BEGIN'); let out;
      try { out = fn(); run('COMMIT'); } catch (e) { try { run('ROLLBACK'); } catch {} throw e; }
      try { S.flush(); } catch (e) { S.reload(); const err = new Error('Помилка збереження даних: ' + e.message); err.save = true; throw err; }
      return out;
    },
    getMeta(k, d = null) { const r = one('SELECT v FROM meta WHERE k=?', [k]); return r ? JSON.parse(r.v) : d; },
    setMeta(k, v) { return S.tx(() => run('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)', [k, JSON.stringify(v)])); },

    // ---------- макрогрупи (перелік може рости: нові групи додаються зі сканування) ----------
    groups() { return all('SELECT name FROM groups ORDER BY r').map(x => x.name); },
    gname(r) { const x = one('SELECT name FROM groups WHERE r=?', [r]); return x ? x.name : `Рядок ${r}`; },
    _group(name) { const nn = P.norm(name), x = one('SELECT r FROM groups WHERE nn=?', [nn]); if (x) return x.r;
      const m = one('SELECT max(r) AS m FROM groups'), r = (m && m.m || 0) + 1; run('INSERT INTO groups(r,name,nn) VALUES(?,?,?)', [r, String(name).trim(), nn]); return r; },

    // ---------- читання ----------
    month(mk) {
      const c = {}; all('SELECT r,c,v,s,l,t FROM cells WHERE mk=?', [mk]).forEach(x => { c[x.r + ':' + x.c] = { v: x.v, s: x.s, l: x.l, t: x.t }; });
      const m = one('SELECT upd FROM months WHERE mk=?', [mk]);
      return { c, upd: m ? m.upd : 0 };
    },
    monthsOf(y) {
      const set = new Set(); const p = `${y}-%`;
      all('SELECT mk FROM months WHERE mk LIKE ?', [p]).forEach(x => set.add(+x.mk.slice(5)));
      all('SELECT DISTINCT mk FROM cells WHERE mk LIKE ?', [p]).forEach(x => set.add(+x.mk.slice(5)));
      all('SELECT DISTINCT mk FROM ops WHERE mk LIKE ?', [p]).forEach(x => set.add(+x.mk.slice(5)));
      return [...set].sort((a, b) => a - b);
    },
    ops(o = {}) {
      const w = [], a = []; if (o.mk) { w.push('mk=?'); a.push(o.mk); }
      const rows = all(`SELECT o.*, (SELECT count(*) FROM changes WHERE op=o.id) AS nch FROM ops o ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY ts DESC LIMIT ?`, [...a, o.limit || 500]);
      return rows.map(x => ({ ...x, detail: undefined }));
    },
    op(id) {
      const o = one('SELECT * FROM ops WHERE id=?', [id]); if (!o) return null;
      o.detail = o.detail ? JSON.parse(o.detail) : {};
      o.changes = all('SELECT r,c,prev,next,prev_ex,next_ex,prev_l,next_l FROM changes WHERE op=? ORDER BY r,c', [id]).map(x => ({ ...x, group: S.gname(x.r), day: dayLabel(x.c) }));
      return o;
    },
    changes(o = {}) {
      const w = [], a = []; if (o.mk) { w.push('p.mk=?'); a.push(o.mk); }
      return all(`SELECT ch.op, ch.r, ch.c, ch.prev, ch.next, ch.ts, p.type FROM changes ch JOIN ops p ON p.id=ch.op ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY ch.ts DESC, ch.r, ch.c LIMIT ?`, [...a, o.limit || 400])
        .map(x => ({ ...x, group: S.gname(x.r), day: dayLabel(x.c) }));
    },

    // ---------- допоміжне для записів ----------
    _cell(mk, r, c) { const x = one('SELECT v,s,l,t FROM cells WHERE mk=? AND r=? AND c=?', [mk, r, c]); return x ? { v: x.v, s: x.s, l: x.l, t: x.t } : null; },
    _put(mk, r, c, cell) { if (!cell) run('DELETE FROM cells WHERE mk=? AND r=? AND c=?', [mk, r, c]); else run('INSERT OR REPLACE INTO cells(mk,r,c,v,s,l,t) VALUES(?,?,?,?,?,?,?)', [mk, r, c, cell.v == null ? null : cell.v, cell.s || null, cell.l ? 1 : 0, cell.t || Date.now()]); },
    _touch(mk, ts) { run('INSERT OR REPLACE INTO months(mk,upd) VALUES(?,?)', [mk, ts]); },
    _change(id, r, c, a, b, ts) {
      run('INSERT INTO changes(op,r,c,prev,next,prev_ex,next_ex,prev_l,next_l,prev_s,next_s,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        [id, r, c, a && a.v != null ? a.v : null, b && b.v != null ? b.v : null, a ? 1 : 0, b ? 1 : 0, a && a.l ? 1 : 0, b && b.l ? 1 : 0, a ? a.s || null : null, b ? b.s || null : null, ts]);
    },
    _op(o, ts) {
      const id = o.id || opId(ts);
      run('INSERT INTO ops(id,ts,mk,kind,type,method,rows,grp,errors,review,upd,status,complete,reason,descr,detail) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [id, ts, o.mk, o.kind, o.type || TYPES[o.kind], o.method || null, o.rows || 0, o.grp || 0, o.errors || 0, o.review || 0, o.upd || 0, o.status || 'Успішно', o.complete == null ? null : (o.complete ? 1 : 0), o.reason || null, o.descr || null, JSON.stringify(o.detail || {})]);
      return id;
    },
    // запис в історію без змін даних (звичайне сканування, невдале сканування, скасування)
    logOp(o) { const ts = o.ts || Date.now(); return S.tx(() => S._op(o, ts)); },

    // ---------- операції зі змінами даних ----------
    // items: [{ name, sales?, plan? }] — суми по макрогрупах (копійки). Нові групи додаються автоматично.
    //  mode 'plan'  → записується лише план (стовпець 1), захищені вручну клітинки не чіпаємо;
    //  mode 'sales' → продажі за день (col) + план, але лише там, де клітинка плану ще порожня.
    // (сумісність: vals — значення по групах у порядку рядків)
    applyScan(a) {
      const ts = a.ts || Date.now(), mk = a.mk, sc = a.scan || {}, changed = [], unchanged = [], locked = [], keep = [], addedGroups = [], planFilled = [];
      const items = a.items || a.vals.map((v, i) => ({ name: S.groups()[i] || P.GROUPS[i], [a.mode === 'plan' ? 'plan' : 'sales']: v }));
      return S.tx(() => {
        const before = S.groups().length;
        const id = S._op({ mk, kind: a.mode === 'plan' ? 'plan' : 'scan_full', method: sc.method, rows: sc.rows, grp: sc.found, errors: sc.errors, review: sc.review, status: sc.complete === false ? 'Неповне' : (sc.warn ? 'З попередженнями' : 'Успішно'),
          complete: sc.complete, reason: (sc.reasons || []).join('; ') || null, upd: 0, descr: null, detail: {} }, ts);
        const put = (r, col, v, name, overwrite) => { const prev = S._cell(mk, r, col);
          if (v == null) { keep.push(name); return; }
          if (prev && prev.l) { locked.push({ group: name, day: dayLabel(col), value: prev.v }); return; }
          if (prev && prev.v === v) { unchanged.push(name); return; }
          if (!overwrite && prev && prev.v != null) return;
          const next = { v, s: 'o', l: 0, t: ts }; S._put(mk, r, col, next); S._change(id, r, col, prev, next, ts); changed.push(name); return true; };
        items.forEach(it => { const r = S._group(it.name), name = S.gname(r);
          if (a.mode === 'plan') put(r, 1, it.plan !== undefined ? it.plan : it.sales, name, true);
          else { if (it.sales !== undefined) put(r, a.col, it.sales, name, true); if (it.plan != null) { const pc = S._cell(mk, r, 1); if (!pc || pc.v == null) { if (put(r, 1, it.plan, name, false)) planFilled.push(name); } } } });
        const now = S.groups(); now.slice(before).forEach(n => addedGroups.push(n));
        S._touch(mk, ts);
        const descr = `Оновлено значень: ${changed.length}` + (planFilled.length ? ` (план заповнено: ${planFilled.length})` : '') + (addedGroups.length ? `, нових груп: ${addedGroups.length}` : '') + (locked.length ? `, захищених пропущено: ${locked.length}` : '') + (unchanged.length ? `, без змін: ${unchanged.length}` : '');
        run('UPDATE ops SET upd=?, descr=?, detail=? WHERE id=?', [changed.length, descr, JSON.stringify({ recognized: sc.recognized || [], notFound: sc.notFound || [], unrecognizedRows: sc.unknown || [], errorLog: sc.errorLog || [], reasons: sc.reasons || [], pages: sc.pages, dup: sc.dup,
          changed, unchanged, locked, keptEmpty: keep, col: a.col, newGroups: addedGroups, planFilled }), id]);
        return { id, upd: changed.length, locked: locked.length, unchanged: unchanged.length, keep: keep.length, newGroups: addedGroups, planFilled: planFilled.length, groups: S.groups(), month: S.month(mk) };
      }, { backup: a.mode === 'plan' ? 'plan' : 'scan' });
    },
    // draft — повний стан клітинок місяця після ручного редагування
    manualSave(mk, draft, ts = Date.now()) {
      const cur = S.month(mk).c, keys = new Set([...Object.keys(cur), ...Object.keys(draft)]), diffs = [];
      keys.forEach(k => { const x = cur[k], y = draft[k]; if (((x && x.v) ?? null) !== ((y && y.v) ?? null) || ((x && x.l) ? 1 : 0) !== ((y && y.l) ? 1 : 0)) diffs.push(k); });
      if (!diffs.length) return { id: null, upd: 0, month: S.month(mk) };
      return S.tx(() => {
        const id = S._op({ mk, kind: 'manual', status: 'Успішно', upd: diffs.length, descr: `Змінено клітинок: ${diffs.length}`, detail: {} }, ts);
        diffs.forEach(k => { const [r, c] = k.split(':').map(Number), x = cur[k] || null, y = draft[k] || null; S._put(mk, r, c, y); S._change(id, r, c, x, y, ts); });
        S._touch(mk, ts); return { id, upd: diffs.length, month: S.month(mk) };
      }, { backup: 'manual' });
    },
    clear(mk, ts = Date.now()) {
      const cur = S.month(mk).c, keys = Object.keys(cur);
      return S.tx(() => {
        const id = S._op({ mk, kind: 'clear', status: 'Успішно', upd: keys.length, descr: `Очищено клітинок: ${keys.length}` + (keys.some(k => cur[k].l) ? ` (з них змінених вручну: ${keys.filter(k => cur[k].l).length})` : ''), detail: {} }, ts);
        keys.forEach(k => { const [r, c] = k.split(':').map(Number); S._change(id, r, c, cur[k], null, ts); });
        run('DELETE FROM cells WHERE mk=?', [mk]); S._touch(mk, ts); return { id, upd: keys.length, month: S.month(mk) };
      }, { backup: 'clear' });
    },
    // Перегляд того, що зробить відновлення: лише клітинки, змінені вибраною операцією
    restorePreview(id) {
      const o = S.op(id); if (!o) throw new Error('Операцію не знайдено');
      const cur = S.month(o.mk).c, items = []; let same = 0;
      o.changes.forEach(ch => { const x = cur[ch.r + ':' + ch.c] || null, target = ch.prev_ex ? { v: ch.prev, l: ch.prev_l } : null;
        const curV = x ? x.v : null, tv = target ? target.v : null;
        if (curV === tv && (!!(x && x.l) === !!(target && target.l)) && !!x === !!target) { same++; return; }
        items.push({ r: ch.r, c: ch.c, group: ch.group, day: ch.day, before: ch.prev, after: ch.next, now: curV, restoreTo: tv, lockedNow: !!(x && x.l), changedLater: curV !== ch.next });
      });
      return { op: { id: o.id, ts: o.ts, mk: o.mk, type: o.type, method: o.method, status: o.status }, items, same, lockedCount: items.filter(i => i.lockedNow).length };
    },
    restore(id, overwriteLocked, ts = Date.now()) {
      const o = S.op(id); if (!o) throw new Error('Операцію не знайдено'); const mk = o.mk, skipped = []; let n = 0;
      return S.tx(() => {
        const rid = S._op({ mk, kind: 'restore', status: 'Успішно', descr: '', detail: { restoredOp: id } }, ts);
        o.changes.forEach(ch => { const x = S._cell(mk, ch.r, ch.c), target = ch.prev_ex ? { v: ch.prev, s: ch.prev_s || 'm', l: ch.prev_l, t: ts } : null;
          if (((x && x.v) ?? null) === ((target && target.v) ?? null) && !!x === !!target && !!(x && x.l) === !!(target && target.l)) return;
          if (x && x.l && !overwriteLocked) { skipped.push({ group: ch.group, day: ch.day }); return; }
          S._put(mk, ch.r, ch.c, target); S._change(rid, ch.r, ch.c, x, target, ts); n++; });
        S._touch(mk, ts);
        run('UPDATE ops SET upd=?, descr=?, detail=? WHERE id=?', [n, `Відновлено значень: ${n}` + (skipped.length ? `, захищених пропущено: ${skipped.length}` : ''), JSON.stringify({ restoredOp: id, restoredType: o.type, lockedSkipped: skipped }), rid]);
        return { id: rid, upd: n, skipped, mk, month: S.month(mk) };
      }, { backup: 'restore' });
    },

    // ---------- актуальність звіту ----------
    // pending — незбережений результат сканування (помилка запису) або null
    status(mk, o = {}) {
      const now = o.now || Date.now(), stale = (o.staleHours || 24) * 3600e3, isCur = !!o.isCurrent;
      const m = one('SELECT upd FROM months WHERE mk=?', [mk]), upd = m ? m.upd : 0;
      const lastScan = one("SELECT id,ts,method,status,complete,reason FROM ops WHERE mk=? AND kind='scan_full' ORDER BY ts DESC LIMIT 1", [mk]);
      const lastOk = one("SELECT id,ts,method FROM ops WHERE mk=? AND kind='scan_full' AND complete=1 ORDER BY ts DESC LIMIT 1", [mk]);
      const base = { upd, lastScanTs: lastOk ? lastOk.ts : null, method: (lastScan || lastOk || {}).method || null, isCurrent: isCur, staleHours: o.staleHours || 24, opId: lastScan ? lastScan.id : null };
      if (o.pending && o.pending.mk === mk) return { ...base, state: 4, reason: o.pending.error || 'Базу не вдалося оновити', opId: null };
      if (lastScan && !lastScan.complete && (!lastOk || lastScan.ts > lastOk.ts)) return { ...base, state: 3, reason: lastScan.reason || lastScan.status };
      if (lastOk) { if (isCur && now - lastOk.ts > stale) return { ...base, state: 2, reason: `З останнього повного сканування минуло понад ${o.staleHours || 24} год` }; return { ...base, state: 1 }; }
      return { ...base, state: 2, reason: 'Повного сканування за цей місяць ще не було' };
    },

    // ---------- одноразовий імпорт старого table.json ----------
    importLegacy(f) {
      if (S.getMeta('legacy_done')) return false; if (!fs.existsSync(f)) return false;
      let d; try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return false; }
      S.tx(() => {
        Object.entries(d.months || {}).forEach(([mk, m]) => { Object.entries(m.c || {}).forEach(([k, x]) => { const [r, c] = k.split(':').map(Number); S._put(mk, r, c, x); }); S._touch(mk, m.upd || 0); });
        (d.hist || []).slice().reverse().forEach(h => { const kind = LEGACY[h.type] || 'manual', ok = h.status === 'Успішно' || h.status === 'З попередженнями';
          S._op({ id: 'OP-LEG-' + h.id, mk: mkOf(h.y, h.m), kind, type: h.type, rows: h.rows, grp: h.groups, errors: h.errors, upd: h.upd, status: h.status || 'Успішно', complete: kind === 'scan_full' ? ok : null, descr: 'Імпортовано зі старої версії', detail: { legacy: true } }, h.ts || Date.now()); });
        if (d.view) run('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)', ['view', JSON.stringify(d.view)]);
        run('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)', ['legacy_done', '1']);
      });
      try { fs.renameSync(f, f + '.migrated'); } catch {}
      return true;
    },
  };
  return S;
}
module.exports = { open, mkOf, TYPES, dayLabel };
