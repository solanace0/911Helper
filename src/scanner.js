// Повне сканування таблиці 1С: знімок вікна -> OCR -> прокрутка коліщатком миші -> ... до кінця списку
const WF = require('./winfind');
const { NOT_FOUND } = require('./process'), P = require('./row-parser'), { extractPage } = require('./extract');
const sleep = WF.sleep;
const PSX = async (script, env = {}) => (await WF.ps(script, env)).out;
// виводимо вікно на передній план (розгортання + обхідний «Alt»), наводимо курсор на таблицю і крутимо колесо вниз
const SCROLL = `$h=[IntPtr][long]$env:H; if([W2]::GetForegroundWindow() -ne $h -or [W2]::IsIconic($h)){[W2]::Raise($h);Start-Sleep -Milliseconds 500}; [W2]::SetCursorPos([int]$env:X,[int]$env:Y)|Out-Null; Start-Sleep -Milliseconds 80; if([int]$env:N -gt 0){for($i=0;$i -lt [int]$env:N;$i++){[W2]::mouse_event(0x0800,0,0,-120,[UIntPtr]::Zero);Start-Sleep -Milliseconds 60}}; 'ok'`;
const RESTORE_CURSOR = `[W2]::SetCursorPos([int]$env:X,[int]$env:Y)|Out-Null; 'ok'`;
const finger = img => { const b = img.resize({ width: 96, height: 96 }).toBitmap(); return b; };
const diff = (a, b) => { if (!a || !b || a.length !== b.length) return 255; let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; } return s / n; };

// deps: { grabWindow(name, hwnd)->{name,thumbnail}|null, onProgress(o), cancelled()->bool, ocrWords(thumbnail, rect)->Promise<words[]> у екранних координатах, uia?: { dump(hwnd) } }
// Для кожної сторінки: UI Automation → (за потреби) OCR → об'єднання. Метод визначається автоматично.
async function scanFull(name, deps, opt = {}) {
  const { grabWindow, onProgress, cancelled, ocrWords } = deps, MAX = opt.maxPages || 80, notches = opt.notches || 3;
  if (process.platform !== 'win32') throw new Error('Повне сканування працює лише у Windows.');
  onProgress({ stage: 'prepare', pct: 2 });
  // Вікно 1С шукаємо за ім'ям процесу (1cv7s/1cv8…) або за частковим входженням назви в заголовок; згорнуте — розгортаємо
  const procs = WF.procsFor(name);
  const locate = prev => WF.resolve(name, { procs, prefer: prev || 0 });   // знайти + SW_RESTORE + передній план + пауза 500 мс
  const loc = await locate(0);
  if (!loc) throw new Error(`Вікно «${name}» не знайдено. Запустіть Pc_ekka та відкрийте таблицю «План за симптомами».`);
  let H = loc.hwnd, rect = { ...loc.rect }; const cx0 = loc.cursor.x, cy0 = loc.cursor.y;
  const state = { known: opt.known }, pages = [], info = { uiaPages: 0, ocrPages: 0, mixedPages: 0, uiaTried: false, uiaWorked: false, notes: [] };
  let prevFp = null, aim = null, stale = 0, finished = false, uiaOn = !!(deps.uia && opt.useUia !== false), uiaFails = 0;
  // Знімок вікна; якщо вікно зникло (згорнули/перекрили/змінився заголовок) — шукаємо знову, розгортаємо і пробуємо ще, і лише потім помилка
  const grabOrRecover = async () => {
    let w = await grabWindow(name, H);
    for (let k = 1; !w && k <= 3 && !cancelled(); k++) {
      onProgress({ stage: 'prepare', pct: 2 });
      const l = await locate(H); if (l) { H = l.hwnd; rect = { ...l.rect }; }
      await sleep(500 + k * 300);
      w = await grabWindow(name, H);
    }
    return w;
  };
  try {
    await PSX(SCROLL, { H, X: Math.round((rect.L + rect.R) / 2), Y: Math.round((rect.T + rect.B) / 2), N: 0 }); await sleep(500);
    for (let i = 1; i <= MAX; i++) {
      if (cancelled()) return { cancelled: true, pages, info };
      onProgress({ stage: 'page', page: i, pct: Math.min(85, 5 + i * 6) });
      const w = await grabOrRecover(); if (cancelled()) return { cancelled: true, pages, info };
      if (!w) throw new Error(`Вікно «${name}» зникло під час сканування і не відновилось. Переконайтесь, що Pc_ekka не закрито й не сховано в трей, та повторіть.`);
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
        aim = { X: Math.round((nm.x0 + pl.cx) / 2), Y: Math.round(Math.min(rect.B - 24, hd.cy + hd.h * 6)) }; }
      if (!state.header) throw new Error(NOT_FOUND);
      pages.push(pg);
      stale = pg.rows.length ? 0 : stale + 1; if (stale >= 3) { finished = true; break; } // три сторінки без рядків — стоп
      if (pg.scroll && pg.scroll.vPct != null && pg.scroll.vPct >= 99.5) { finished = true; break; } // UIA: смуга прокрутки внизу
      await PSX(SCROLL, { H, ...aim, N: notches }); await sleep(550);
    }
    return { pages, info, incomplete: !finished };
  } finally { await PSX(RESTORE_CURSOR, { X: cx0, Y: cy0 }); }
}
module.exports = { scanFull };
