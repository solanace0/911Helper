const { dialog, app, BrowserWindow, ipcMain, desktopCapturer, shell, screen, globalShortcut } = require('electron');
const path = require('path'), fs = require('fs');
const { processForHome, ocrWords } = require('./process'), { scanFull, probePage } = require('./scanner'), P = require('./row-parser'), ocr = require('./ocr'), X = require('./extract'), uia = require('./uia'), DB = require('./db');
const U = p => path.join(app.getPath('userData'), p);
const GROUPS = P.GROUPS;
const def = { theme: 'dark', auto: false, interval: 30, manual: false, format: 'png', windowName: 'Pc_ekka', asked: false, groups: GROUPS, selfReport: true, staleHours: 24, autoSave: true };
const cfg = () => { let c; try { c = { ...def, ...JSON.parse(fs.readFileSync(U('config.json'))), groups: GROUPS }; } catch { c = { ...def }; } if (c.windowName === 'Discord') c.windowName = 'Pc_ekka'; return c; };
const eff = () => ({ ...cfg(), groups: GROUPS });
const dir = n => { const p = U(n); fs.mkdirSync(p, { recursive: true }); return p; };
let win;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 980, minHeight: 640, show: false, frame: false,
    backgroundColor: cfg().theme === 'light' ? '#dfe5ff' : '#0a0e2c', icon: path.join(__dirname, '../assets/icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, spellcheck: false, devTools: false } });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { globalShortcut.unregisterAll(); ocr.close(); try { store && store.close(); } catch {} });
const h = (n, f) => ipcMain.handle(n, (_, ...a) => f(...a));
h('win', a => { if (a === 'min') win.minimize(); else if (a === 'max') win.isMaximized() ? win.unmaximize() : win.maximize(); else win.close(); });
h('cfg:get', () => cfg());
h('cfg:set', c => { fs.writeFileSync(U('config.json'), JSON.stringify({ ...cfg(), ...c })); return cfg(); });
const { execFile } = require('child_process');
const PS = (script, T) => new Promise(r => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script],
  { env: { ...process.env, T }, encoding: 'utf8', windowsHide: true, timeout: 15000 }, (e, o) => r(e ? '' : String(o).replace(/^\ufeff/, '').trim())));
const WIN32 = `Add-Type 'using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);}';`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const grab = async name => {
  const disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()), k = disp.scaleFactor || 1;
  const size = { width: Math.min(3840, Math.max(2560, Math.round(disp.size.width * k))), height: Math.min(2160, Math.max(1440, Math.round(disp.size.height * k))) };
  const src = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: size });
  const q = String(name).toLowerCase(), own = new Set(['911helper', win ? win.getTitle().toLowerCase() : '']);
  const wins = src.filter(s => s.id.startsWith('window') && !own.has(s.name.toLowerCase()) && !s.thumbnail.isEmpty());
  const w = wins.find(s => s.name === name) || wins.find(s => s.name.toLowerCase().includes(q));
  const scrs = src.filter(s => s.id.startsWith('screen'));
  return { w: w || null, scr: scrs.find(s => s.display_id === String(disp.id)) || scrs[0] };
};
const doCapture = async name => {
  let { w, scr } = await grab(name), restored = '';
  if (!w && process.platform === 'win32') {
    restored = await PS(WIN32 + `$p=Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle.Contains($env:T)}|Select-Object -First 1; if($p -and [W]::IsIconic($p.MainWindowHandle)){[W]::ShowWindow($p.MainWindowHandle,9)|Out-Null; $p.MainWindowHandle.ToInt64()}`, name);
    if (!/^\d+$/.test(restored)) restored = '';
    if (restored) { await new Promise(r => setTimeout(r, 900)); ({ w, scr } = await grab(name)); }
  }
  const s = w || scr;
  if (restored) PS(WIN32 + `[W]::ShowWindow([IntPtr]${restored},6)|Out-Null`, '');
  return { found: !!w, title: s ? s.name : '', dataURL: s ? s.thumbnail.toDataURL() : null };
};
h('capture', async (name, auto) => {
  if (auto && win.isFocused()) return { skipped: true }; // автоснимок не мешает, пока работаете в 911Helper
  const vis = win.isVisible() && !win.isMinimized();
  if (vis) { win.hide(); await sleep(500); } // окно полностью скрывается, чтобы не попасть в кадр
  try { return await doCapture(name); } finally { if (vis) { if (auto) win.showInactive(); else { win.show(); win.focus(); } } }
});
h('process', async list => {
  list = [].concat(list); const c = eff();
  list.forEach((d, i) => { const img = require('electron').nativeImage.createFromDataURL(d); if (img.isEmpty()) return; fs.writeFileSync(path.join(dir('shots'), `shot-${Date.now()}-${i}.${c.format}`), c.format === 'jpg' ? img.toJPEG(92) : img.toPNG()); });
  if (!c.selfReport) return { rows: [], extra: [], saved: true };
  const t = new Date(), mk = DB.mkOf(t.getFullYear(), t.getMonth() + 1);
  try { const r = await processForHome(list); const got = r.rows.filter(x => x[1] !== '').length;
    await log({ mk, kind: 'quick', method: 'ocr', rows: r.raw.length, grp: got, errors: (r.warn || []).length, review: 0, status: r.ok ? 'Успішно' : 'З попередженнями', descr: `Знімків: ${list.length}, груп зі значеннями: ${got}`, detail: { errorLog: r.warn || [] } }); return r; }
  catch (e) { await log({ mk, kind: 'quick', method: 'ocr', status: 'Помилка', descr: e.message, errors: 1, detail: { errorLog: [e.message] } }); return { rows: [], extra: [], error: e.message }; }
});
h('clip', t => require('electron').clipboard.writeText(String(t)));
h('history', () => fs.readdirSync(dir('shots')).sort().reverse().slice(0, 50).map(f => ({ name: f, path: path.join(dir('shots'), f) })));
h('openFolder', () => shell.openPath(dir('shots')));
h('shortcut', () => {
  const lnk = path.join(app.getPath('desktop'), '911Helper.lnk');
  const ok = shell.writeShortcutLink(lnk, 'create', { target: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: app.isPackaged ? '' : `"${app.getAppPath()}"`,
    cwd: app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(), icon: path.join(__dirname, '../assets/icon.ico'), description: '911Helper' });
  return ok && fs.existsSync(lnk);
});
h('diag', () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform, data: app.getPath('userData') }));
h('windows', async () => {
  const s = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false });
  let n = s.map(x => x.name);
  if (process.platform === 'win32') n = n.concat((await PS(`Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle}|ForEach-Object{$_.MainWindowTitle}`, '')).split(/\r?\n/));
  return [...new Set(n.map(x => x.trim()).filter(x => x && x !== '911Helper'))].sort((a, b) => a.localeCompare(b));
});

// ---------- Локальна SQLite-база: ініціалізація ----------
let store = null, storeErr = null, pending = null;
const dbReady = (async () => {
  try { store = await DB.open({ file: U('911helper.db'), backupDir: path.join(app.getPath('userData'), 'backups') });
    store.importLegacy(U('table.json'));
    try { pending = JSON.parse(fs.readFileSync(U('pending-scan.json'), 'utf8')); } catch { pending = null; }
  } catch (e) { storeErr = e; }
})();
const S = async () => { await dbReady; if (!store) throw new Error('Базу даних не вдалося відкрити: ' + (storeErr && storeErr.message)); return store; };
const log = async o => { try { return (await S()).logOp(o); } catch { return null; } };
const savePending = p => { pending = p; try { if (p) fs.writeFileSync(U('pending-scan.json'), JSON.stringify(p)); else fs.rmSync(U('pending-scan.json'), { force: true }); } catch {} };
const safe = f => async (...a) => { try { return await f(...a); } catch (e) { return { ok: false, error: e.message, save: !!e.save }; } };
const mkOf = o => DB.mkOf(o.y, o.m);
const isCur = mk => { const t = new Date(); return mk === DB.mkOf(t.getFullYear(), t.getMonth() + 1); };

// ---------- Повне сканування (Pc_ekka) ----------
let scanCancel = false;
const grabWindow = async name => {
  const src = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 3840, height: 2160 } });
  const q = String(name).toLowerCase(), own = new Set(['911helper', win ? win.getTitle().toLowerCase() : '']);
  const wins = src.filter(s => !own.has(s.name.toLowerCase()) && !s.thumbnail.isEmpty());
  return wins.find(s => s.name === name) || wins.find(s => s.name.toLowerCase().includes(q)) || null;
};
const sendP = o => { try { win.webContents.send('scan:progress', o); if (typeof o.pct === 'number') win.setProgressBar(Math.min(1, o.pct / 100)); } catch {} };
h('scan:start', async (name, o = {}) => {
  scanCancel = false; const wasMax = win.isMaximized(), mk = DB.mkOf(o.y, o.m), kind = o.mode === 'plan' ? 'plan' : 'scan_full';
  globalShortcut.register('Escape', () => { scanCancel = true; });
  win.minimize(); await sleep(600); // 911Helper не потрапляє в кадр і не заважає прокрутці
  try {
    const known = (await S()).groups();
    const r = await scanFull(name, { grabWindow, onProgress: sendP, cancelled: () => scanCancel, ocrWords, uia, debug: debugDump }, { known });
    sendP({ stage: 'dedupe', pct: 90 }); const result = r.pages.length ? P.combine(r.pages, known) : null;
    if (r.cancelled) { await log({ mk, kind, method: result ? X.methodOf(result.stats) : null, status: 'Неповне', complete: false, reason: 'Сканування зупинено користувачем', descr: `Опрацьовано сторінок: ${r.pages.length}. У таблицю нічого не записано`, detail: { reasons: ['Зупинено користувачем'] } });
      if (result) fs.writeFileSync(U('scan-session.json'), JSON.stringify({ ts: Date.now(), result })); return { cancelled: true, partial: !!result }; }
    sendP({ stage: 'process', pct: 96 });
    if (!result) { const reason = 'У вікні не знайдено жодного рядка таблиці'; await log({ mk, kind, status: 'Помилка', complete: false, reason, descr: reason }); return { error: reason }; }
    const a = X.assess(result, { limit: r.incomplete });
    return { result, incomplete: !!r.incomplete, pages: r.pages.length, method: a.method, methodLabel: X.LABEL[a.method], complete: a.complete, reasons: a.reasons, obtained: a.obtained, review: a.review, notFound: a.notFound, newGroups: a.newGroups, info: r.info };
  } catch (e) { await log({ mk, kind, status: 'Помилка', complete: false, reason: e.message, descr: e.message, errors: 1, detail: { errorLog: [e.message] } }); return { error: e.message }; }
  finally { globalShortcut.unregister('Escape'); win.setProgressBar(-1); win.restore(); if (wasMax) win.maximize(); win.show(); win.focus(); }
});
h('scan:cancel', () => { scanCancel = true; });
// збереження знімка та результату розпізнавання для діагностики (лише локально, у папці даних програми)
const debugDump = async (w, pg, rect) => { const d = path.join(app.getPath('userData'), 'scan-debug'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'last.png'), w.thumbnail.toPNG()); const sm = a => (a || []).slice(0, 500).map(x => ({ t: x.t, x0: Math.round(x.x0), y0: Math.round(x.y0), x1: Math.round(x.x1), y1: Math.round(x.y1), c: x.c }));
  fs.writeFileSync(path.join(d, 'last.json'), JSON.stringify({ ts: new Date().toISOString(), rect, notes: pg.notes, method: pg.method, header: pg.header, ocrWords: sm(pg.ocrWords), uiaWords: sm(pg.uiaWords) }, null, 1)); return d; };
h('scan:probe', async () => { const s = await S(); try { return await probePage(cfg().windowName || 'Pc_ekka', { grabWindow, ocrWords, uia, debug: debugDump }, { known: s.groups() }); } catch (e) { return { ok: false, reason: e.message }; } });
h('scan:debugfolder', () => shell.openPath(path.join(app.getPath('userData'), 'scan-debug')));
h('uia:probe', async () => uia.probe(cfg().windowName || 'Pc_ekka'));

// ---------- Дані таблиці, історія, відновлення, статус ----------
h('db:month', safe(async o => { const s = await S(), mk = mkOf(o); return { ok: true, ...s.month(mk), groups: s.groups(), months: s.monthsOf(o.y), note: s.corruptNote }; }));
h('db:view', safe(async v => { const s = await S(); if (v) s.setMeta('view', v); return { ok: true, view: s.getMeta('view', null) }; }));
h('db:status', safe(async o => { const s = await S(), mk = mkOf(o); return { ok: true, ...s.status(mk, { isCurrent: isCur(mk), staleHours: cfg().staleHours, pending }) }; }));
const applyArgs = a => ({ mk: mkOf(a), mode: a.mode, col: a.col, items: a.items, vals: a.vals, scan: a.scan });
const doApply = async a => { const s = await S();
  try { const r = s.applyScan(applyArgs(a)); if (pending && pending.mk === mkOf(a)) savePending(null); return { ok: true, mk: mkOf(a), ...r }; }
  catch (e) { if (e.save) { savePending({ ...a, mk: mkOf(a), error: e.message, ts: Date.now() }); return { ok: false, save: true, error: e.message, pending: true }; } throw e; } };
h('db:apply', safe(doApply));
h('db:pending', safe(async () => ({ ok: true, pending: pending ? { y: pending.y, m: pending.m, mode: pending.mode, ts: pending.ts, error: pending.error } : null })));
h('db:retry', safe(async () => { if (!pending) return { ok: false, error: 'Немає незбереженого результату' }; return doApply(pending); }));
h('db:discard', safe(async () => { savePending(null); return { ok: true }; }));
h('db:manual', safe(async o => { const s = await S(); return { ok: true, ...s.manualSave(mkOf(o), o.cells) }; }));
h('db:clear', safe(async o => { const s = await S(); return { ok: true, ...s.clear(mkOf(o)) }; }));
h('db:ops', safe(async o => { const s = await S(); return { ok: true, ops: s.ops({ mk: o.all ? null : mkOf(o), limit: 500 }), changes: s.changes({ mk: o.all ? null : mkOf(o), limit: 400 }) }; }));
h('db:op', safe(async id => { const s = await S(), op = s.op(id); return op ? { ok: true, op } : { ok: false, error: 'Операцію не знайдено' }; }));
h('db:restorePreview', safe(async id => { const s = await S(); return { ok: true, ...s.restorePreview(id) }; }));
h('db:restore', safe(async (id, overwriteLocked) => { const s = await S(); return { ok: true, ...s.restore(id, !!overwriteLocked) }; }));

// ---------- Вивантаження таблиці в Excel (структура як у програмі, формули працюють) ----------
h('table:xlsx', safe(async o => { const s = await S(), mk = mkOf(o), { buildXlsx } = require('./xlsx-export');
  const def = path.join(app.getPath('downloads'), `911Helper-${mk}.xlsx`);
  const r = await dialog.showSaveDialog(win, { title: 'Зберегти таблицю в Excel', defaultPath: def, filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled || !r.filePath) return { ok: true, canceled: true };
  const buf = await buildXlsx({ y: o.y, m: o.m, groups: s.groups(), cells: s.month(mk).c }); fs.writeFileSync(r.filePath, buf); try { shell.showItemInFolder(r.filePath); } catch {} return { ok: true, path: r.filePath }; }));
