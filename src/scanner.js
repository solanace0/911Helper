// Повне сканування таблиці 1С: знімок вікна -> OCR -> прокрутка коліщатком миші -> ... до кінця списку
const { execFile } = require('child_process');
const { NOT_FOUND } = require('./process'), P = require('./row-parser'), { extractPage } = require('./extract');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPES = `Add-Type 'using System;using System.Runtime.InteropServices;public class W2{[StructLayout(LayoutKind.Sequential)]public struct R{public int l,t,r,b;}[StructLayout(LayoutKind.Sequential)]public struct P{public int x,y;}[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")]public static extern bool GetCursorPos(out P p);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint dx,uint dy,int d,UIntPtr e);[DllImport("user32.dll")]public static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);}';`;
const PSX = (script, env = {}) => new Promise(r => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + TYPES + script],
  { env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout: 20000 }, (e, o) => r(e ? '' : String(o).replace(/^\ufeff/, '').trim())));
const FIND = `$p=Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle.Contains($env:T)}|Select-Object -First 1; if($p){$h=$p.MainWindowHandle; if([W2]::IsIconic($h)){[W2]::ShowWindow($h,9)|Out-Null;Start-Sleep -Milliseconds 700}; $r=New-Object W2+R; [W2]::GetWindowRect($h,[ref]$r)|Out-Null; $c=New-Object W2+P; [W2]::GetCursorPos([ref]$c)|Out-Null; "$($h.ToInt64()),$($r.l),$($r.t),$($r.r),$($r.b),$($c.x),$($c.y)"}`;
// виводимо вікно на передній план (з обхідним «Alt»), наводимо курсор на таблицю і крутимо колесо вниз
const SCROLL = `$h=[IntPtr][long]$env:H; if([W2]::GetForegroundWindow() -ne $h){[W2]::keybd_event(0x12,0,0,[UIntPtr]::Zero);[W2]::keybd_event(0x12,0,2,[UIntPtr]::Zero);if([W2]::IsIconic($h)){[W2]::ShowWindow($h,9)|Out-Null};[W2]::SetForegroundWindow($h)|Out-Null;Start-Sleep -Milliseconds 300}; [W2]::SetCursorPos([int]$env:X,[int]$env:Y)|Out-Null; Start-Sleep -Milliseconds 80; if([int]$env:N -gt 0){for($i=0;$i -lt [int]$env:N;$i++){[W2]::mouse_event(0x0800,0,0,-120,[UIntPtr]::Zero);Start-Sleep -Milliseconds 60}}; 'ok'`;
const finger = img => { const b = img.resize({ width: 96, height: 96 }).toBitmap(); return b; };
const diff = (a, b) => { if (!a || !b || a.length !== b.length) return 255; let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; } return s / n; };

// deps: { grabWindow(name)->{name,thumbnail}|null, onProgress(o), cancelled()->bool, ocrWords(thumbnail, rect)->Promise<words[]> у екранних координатах, uia?: { dump(hwnd) } }
// Для кожної сторінки: UI Automation → (за потреби) OCR → об'єднання. Метод визначається автоматично.
async function scanFull(name, deps, opt = {}) {
  const { grabWindow, onProgress, cancelled, ocrWords } = deps, MAX = opt.maxPages || 80, notches = opt.notches || 3;
  if (process.platform !== 'win32') throw new Error('Повне сканування працює лише у Windows.');
  onProgress({ stage: 'prepare', pct: 2 });
  const f = (await PSX(FIND, { T: name })).split(',').map(Number);
  if (f.length < 5 || !f[0]) throw new Error(`Вікно «${name}» не знайдено. Запустіть Pc_ekka та відкрийте таблицю «План за симптомами».`);
  const [H, L, T, R, B, cx0, cy0] = f, rect = { L, T, R, B }, state = { known: opt.known }, pages = [], info = { uiaPages: 0, ocrPages: 0, mixedPages: 0, uiaTried: false, uiaWorked: false, notes: [] };
  let prevFp = null, aim = null, stale = 0, finished = false, uiaOn = !!(deps.uia && opt.useUia !== false), uiaFails = 0;
  try {
    await PSX(SCROLL, { H, X: Math.round((L + R) / 2), Y: Math.round((T + B) / 2), N: 0 }); await sleep(500);
    for (let i = 1; i <= MAX; i++) {
      if (cancelled()) return { cancelled: true, pages, info };
      onProgress({ stage: 'page', page: i, pct: Math.min(85, 5 + i * 6) });
      const w = await grabWindow(name); if (!w) throw new Error(`Вікно «${name}» зникло під час сканування.`);
      const fp = finger(w.thumbnail), d = prevFp ? diff(prevFp, fp) : 255;
      if (prevFp && d < 0.7) { finished = true; break; } // зображення не змінилось — кінець списку
      prevFp = fp;
      onProgress({ stage: 'read', page: i, pct: Math.min(88, 8 + i * 6), method: i === 1 ? null : info.last });
      const pg = await extractPage({ uia: uiaOn ? () => deps.uia.dump(H) : null, ocr: () => ocrWords(w.thumbnail, rect) }, state);
      if (pg.uiaTried) info.uiaTried = true;
      if (pg.uiaTried && !pg.uiaUsable) { uiaFails++; if (i === 1 || uiaFails >= 3) { uiaOn = false; info.notes.push(...pg.notes); } } else if (pg.uiaUsable) { uiaFails = 0; info.uiaWorked = true; }
      info.last = pg.method; info[pg.method === 'uia' ? 'uiaPages' : pg.method === 'ocr' ? 'ocrPages' : 'mixedPages']++;
      onProgress({ stage: 'read', page: i, pct: Math.min(88, 8 + i * 6), method: pg.method });
      if (pg.header && !state.header) { state.header = pg.header;
        const hd = pg.header, nm = hd.phrases.find(p => p.kind === 'name') || hd.phrases[0], pl = hd.phrases.find(p => p.kind === 'plan') || hd.phrases[hd.phrases.length - 1];
        aim = { X: Math.round((nm.x0 + pl.cx) / 2), Y: Math.round(Math.min(B - 24, hd.cy + hd.h * 6)) }; }
      if (!state.header) { let where = ''; try { where = deps.debug ? await deps.debug(w, pg, rect) : ''; } catch {} throw new Error(NOT_FOUND + (where ? ` Знімок і результат розпізнавання для діагностики збережено: ${where}` : '')); }
      pages.push(pg);
      stale = pg.rows.length ? 0 : stale + 1; if (stale >= 3) { finished = true; break; } // три сторінки без рядків — стоп
      if (pg.scroll && pg.scroll.vPct != null && pg.scroll.vPct >= 99.5) { finished = true; break; } // UIA: смуга прокрутки внизу
      await PSX(SCROLL, { H, ...aim, N: notches }); await sleep(550);
    }
    return { pages, info, incomplete: !finished };
  } finally { await PSX(SCROLL.replace(/\$h=.*?;\s*\[W2\]::SetCursorPos/, '[W2]::SetCursorPos'), { H, X: cx0, Y: cy0, N: 0 }); }
}
// Діагностика без запису: один кадр вікна → що побачили UIA/OCR, чи знайдено таблицю, скільки рядків і груп
async function probePage(name, deps, opt = {}) {
  if (process.platform !== 'win32') return { ok: false, reason: 'Працює лише у Windows' };
  const f = (await PSX(FIND, { T: name })).split(',').map(Number); if (f.length < 5 || !f[0]) return { ok: false, reason: `Вікно «${name}» не знайдено. Запустіть Pc_ekka.` };
  const [H, L, T, R, B] = f, rect = { L, T, R, B }, w = await deps.grabWindow(name); if (!w) return { ok: false, reason: 'Не вдалося зробити знімок вікна' };
  const pg = await extractPage({ uia: deps.uia ? () => deps.uia.dump(H) : null, ocr: () => deps.ocrWords(w.thumbnail, rect) }, { known: opt.known });
  const R2 = P.combine([pg], opt.known || P.GROUPS); let where = ''; try { where = deps.debug ? await deps.debug(w, pg, rect) : ''; } catch {}
  return { ok: true, found: !!pg.header, guessed: !!(pg.header && pg.header.guessed), method: pg.method, uiaTried: pg.uiaTried, uiaUsable: pg.uiaUsable, ocrUsed: pg.ocrUsed, notes: pg.notes, rows: pg.rows.length, groups: R2.groups.filter(g => g.n).map(g => `${g.name} (${g.n})`), newGroups: R2.groups.filter(g => g.isNew).map(g => g.name),
    total: pg.total, ocrWords: (pg.ocrWords || []).length, uiaWords: (pg.uiaWords || []).length, sample: (pg.ocrWords || pg.uiaWords || []).slice(0, 25).map(x => x.t), debug: where };
}
module.exports = { scanFull, probePage };
