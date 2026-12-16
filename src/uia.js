// Читання вікна Pc_ekka через Windows UI Automation (лише читання; нічого не змінює в 1С).
// PowerShell + System.Windows.Automation, без сторонніх бібліотек. Працює тільки у Windows.
const { execFile } = require('child_process');
const P = require('./row-parser');

const FINDWIN = `$p=Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle.Contains($env:T)}|Select-Object -First 1; if($p){$p.MainWindowHandle.ToInt64()}`;

// Виводить рядки: "S<TAB>vPct<TAB>vView<TAB>vScrollable" та "E<TAB>text<TAB>l<TAB>t<TAB>r<TAB>b<TAB>type" (по одному на елемент)
const DUMP = `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$A=[System.Windows.Automation.AutomationElement]
$h=[IntPtr][long]$env:H
$root=$A::FromHandle($h)
$cr=New-Object System.Windows.Automation.CacheRequest
$cr.Add($A::NameProperty);$cr.Add($A::BoundingRectangleProperty);$cr.Add($A::ControlTypeProperty);$cr.Add($A::IsOffscreenProperty)
$cr.Add([System.Windows.Automation.ValuePattern]::ValueProperty)
$cr.Add([System.Windows.Automation.ScrollPattern]::VerticalScrollPercentProperty)
$cr.Add([System.Windows.Automation.ScrollPattern]::VerticalViewSizeProperty)
$cr.Add([System.Windows.Automation.ScrollPattern]::VerticallyScrollableProperty)
$cr.TreeScope=[System.Windows.Automation.TreeScope]::Element
$cr.Activate()
try{$all=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)}finally{$cr.Pop()}
$sb=New-Object System.Text.StringBuilder
$n=0;$bestA=0;$sc=''
foreach($e in $all){
  if($n -ge 6000){break}
  try{
    $rc=$e.GetCachedPropertyValue($A::BoundingRectangleProperty)
    if(-not ($rc -is [System.Windows.Rect])){continue}
    if([double]::IsInfinity($rc.X) -or [double]::IsInfinity($rc.Width) -or $rc.Width -lt 1 -or $rc.Height -lt 1){continue}
    $vs=$e.GetCachedPropertyValue([System.Windows.Automation.ScrollPattern]::VerticallyScrollableProperty)
    if($vs -is [bool] -and $vs){ $ar=$rc.Width*$rc.Height; if($ar -gt $bestA){ $bestA=$ar; $pc=$e.GetCachedPropertyValue([System.Windows.Automation.ScrollPattern]::VerticalScrollPercentProperty); $vw=$e.GetCachedPropertyValue([System.Windows.Automation.ScrollPattern]::VerticalViewSizeProperty); $sc="S"+[char]9+$pc+[char]9+$vw+[char]9+"1" } }
    if($e.GetCachedPropertyValue($A::IsOffscreenProperty) -eq $true){continue}
    $t=$e.GetCachedPropertyValue([System.Windows.Automation.ValuePattern]::ValueProperty)
    if(-not ($t -is [string]) -or $t.Trim() -eq ''){ $t=$e.GetCachedPropertyValue($A::NameProperty) }
    if(-not ($t -is [string]) -or $t.Trim() -eq ''){continue}
    $t=($t -replace '[\\t\\r\\n]+',' ').Trim()
    $ty=$e.GetCachedPropertyValue($A::ControlTypeProperty).ProgrammaticName -replace 'ControlType\\.',''
    [void]$sb.Append("E"+[char]9+$t+[char]9+[int]$rc.Left+[char]9+[int]$rc.Top+[char]9+[int]$rc.Right+[char]9+[int]$rc.Bottom+[char]9+$ty+[char]10)
    $n++
  }catch{}
}
if($sc){[void]$sb.Append($sc+[char]10)}
[Console]::Out.Write($sb.ToString())
`;

const ps = (script, env, timeout = 30000) => new Promise(res => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script],
  { env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 64 * 1024 * 1024 }, (e, o, se) => res({ out: String(o || '').replace(/^\ufeff/, ''), err: e ? (String(se || '').trim().split(/\r?\n/)[0] || e.message) : '' })));

// Контейнерні елементи (рядок таблиці з Name = «весь рядок») дублюють текст клітинок — прибираємо їх.
function dropContainers(w) {
  const keep = [];
  w.forEach((a, i) => { let inside = 0; for (let j = 0; j < w.length && inside < 2; j++) { if (i === j) continue; const b = w[j];
      if (b.x0 >= a.x0 - 2 && b.x1 <= a.x1 + 2 && b.y0 >= a.y0 - 2 && b.y1 <= a.y1 + 2 && (b.x1 - b.x0) * (b.y1 - b.y0) < (a.x1 - a.x0) * (a.y1 - a.y0) && a.t.includes(b.t)) inside++; }
    if (inside < 2) keep.push(a); });
  return keep;
}
// текст виводу PowerShell -> { words, scroll }
function parseDump(out) {
  const words = []; let scroll = null;
  out.split('\n').forEach(line => { const f = line.replace(/\r$/, '').split('\t');
    if (f[0] === 'E' && f.length >= 7) { const [, t, l, tp, r, b, ty] = f; words.push({ t, c: 100, x0: +l, y0: +tp, x1: +r, y1: +b, ty }); }
    else if (f[0] === 'S') { const v = parseFloat(String(f[1]).replace(',', '.')), view = parseFloat(String(f[2]).replace(',', '.')); scroll = { vPct: Number.isFinite(v) ? v : null, vView: Number.isFinite(view) ? view : null }; } });
  return { words: dropContainers(words), scroll };
}
async function dump(hwnd) {
  if (process.platform !== 'win32') return { words: [], scroll: null, error: 'UI Automation доступна лише у Windows' };
  const r = await ps(DUMP, { H: String(hwnd) });
  if (r.err && !r.out) return { words: [], scroll: null, error: r.err };
  const d = parseDump(r.out); return { ...d, raw: (r.out.match(/\nE\t/g) || []).length };
}
// Перевірка доступності UIA на реальному вікні (кнопка в «Діагностиці»)
async function probe(name) {
  if (process.platform !== 'win32') return { available: false, reason: 'UI Automation працює лише у Windows' };
  const f = await ps(FINDWIN, { T: name }, 15000), h = +String(f.out).trim();
  if (!h) return { available: false, reason: `Вікно «${name}» не знайдено. Запустіть Pc_ekka та відкрийте таблицю «План за симптомами».` };
  const t0 = Date.now(), d = await dump(h);
  if (d.error) return { available: false, reason: d.error };
  const pg = P.parsePage(d.words, {}, 'uia'), groups = pg.rows.filter(r => P.matchGroup(r.name) >= 0);
  const withNums = groups.filter(r => r.plan && r.plan.v != null || r.sales && r.sales.v != null);
  const ok = !!pg.header && groups.length > 0 && withNums.length > 0;
  return { available: ok, elements: d.words.length, header: !!pg.header, rows: pg.rows.length, groups: groups.length, withNumbers: withNums.length, nameOnly: pg.nameOnly.length, scroll: d.scroll, ms: Date.now() - t0,
    sample: d.words.slice(0, 12).map(w => w.t.slice(0, 40)),
    reason: ok ? 'Таблиця читається напряму' : !d.words.length ? 'Вікно не віддає текстових елементів — програма використає локальне OCR' : !pg.header ? 'Текст є, але заголовок таблиці «Макрогрупа / План / Продано» не знайдено — програма використає OCR' : 'Назви рядків є, але числа не читаються — програма використає комбінований режим' };
}
module.exports = { dump, probe, parseDump, dropContainers, FINDWIN, ps };
