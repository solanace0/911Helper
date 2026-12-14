// Єдине місце роботи з вікнами Windows (пошук, розгортання, передній план). Використовується скануванням, UIA та знімком екрана.
//
// Пошук вікна 1С НЕ залежить від точного заголовка (він змінюється, коли відкривається звіт):
//   1) за іменем процесу 1С (1cv7s.exe / 1cv8.exe …) — найнадійніше;
//   2) за частковим входженням назви (наприклад «Pc_ekka») у заголовок, без урахування регістру.
// Вікно, що відповідає обом ознакам, має пріоритет. Мінімізоване вікно знаходиться так само, як і звичайне.
// Скрипти PowerShell передаються через -EncodedCommand, а C#-код — через змінну середовища: жодних проблем з лапками й екрануванням.
const { execFile } = require('child_process');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PROCS_1C = ['1cv7s', '1cv7', '1cv7l', '1cv7m', '1cv8', '1cv8c', '1cv8s'];
const is1C = name => /pc_?ekka|^\s*1[cс]/i.test(String(name || ''));            // для «Pc_ekka» додатково шукаємо за процесом 1С
const procsFor = name => (is1C(name) ? PROCS_1C : []);

// C# 5 (сумісно з Add-Type у Windows PowerShell 5.1). Одинарних лапок у коді немає.
const CS = `
using System; using System.Text; using System.Diagnostics; using System.Runtime.InteropServices;
public class W2 {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetWindowTextLengthW(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);

  // Повертає "hwnd<TAB>pid<TAB>процес<TAB>заголовок" найкращого вікна або "" (процеси — через кому, без .exe)
  public static string Find(string needle, string procs, int ownPid, long prefer) {
    string n = (needle ?? "").Trim();
    string[] pl = (procs ?? "").Split(new string[] { "," }, StringSplitOptions.RemoveEmptyEntries);
    string best = ""; int bestRank = 0; long bestArea = -1;
    EP cb = delegate (IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      if (GetWindow(h, 4) != IntPtr.Zero) return true;                       // вікна-власники (діалоги) пропускаємо
      uint pid = 0; GetWindowThreadProcessId(h, out pid);
      if ((int)pid == ownPid) return true;                                   // не чіпаємо власне вікно 911Helper
      int len = GetWindowTextLengthW(h); string title = "";
      if (len > 0) { StringBuilder sb = new StringBuilder(len + 2); GetWindowTextW(h, sb, sb.Capacity); title = sb.ToString(); }
      R r; GetWindowRect(h, out r); bool ic = IsIconic(h);
      long w = r.r - r.l, hh = r.b - r.t, area = ic ? 1 : (w > 0 && hh > 0 ? w * hh : 0);
      bool byTitle = n.Length > 0 && title.IndexOf(n, StringComparison.OrdinalIgnoreCase) >= 0;
      bool byProc = false; string pn = "";
      if (pl.Length > 0) {
        try { pn = Process.GetProcessById((int)pid).ProcessName; } catch (Exception) { }
        foreach (string p in pl) if (string.Equals(pn, p.Trim().Replace(".exe", ""), StringComparison.OrdinalIgnoreCase)) byProc = true;
        if (byProc && !byTitle && (title.Length == 0 || (!ic && (w < 300 || hh < 200)))) byProc = false;   // службові вікна процесу 1С
      }
      int score = (byProc ? 3 : 0) + (byTitle ? 2 : 0);                       // процес+заголовок=5, процес=3, заголовок=2
      if (score == 0) return true;
      int rank = score * 10 + (prefer != 0 && h.ToInt64() == prefer ? 5 : 0);
      if (rank > bestRank || (rank == bestRank && area > bestArea)) { bestRank = rank; bestArea = area; best = h.ToInt64() + "\\t" + pid + "\\t" + pn + "\\t" + title.Replace("\\t", " "); }
      return true;
    };
    EnumWindows(cb, IntPtr.Zero); GC.KeepAlive(cb);
    return best;
  }
  // Розгортає згорнуте вікно (SW_RESTORE) і виводить його на передній план (обхід блокування через «Alt»)
  public static void Raise(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    SetForegroundWindow(h); BringWindowToTop(h);
    if (GetForegroundWindow() != h) SwitchToThisWindow(h, true);
  }
}`;

const PRELUDE = `$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;`;
const TYPES = `Add-Type -TypeDefinition $env:W2CS -Language CSharp;`;
// opt: { timeout, maxBuffer, types (за замовчуванням true — підключити клас W2) }
const ps = (script, env = {}, opt = {}) => new Promise(res => {
  const body = PRELUDE + (opt.types === false ? '' : TYPES) + script;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(body, 'utf16le').toString('base64')],
    { env: { ...process.env, W2CS: CS, ...env }, encoding: 'utf8', windowsHide: true, timeout: opt.timeout || 20000, maxBuffer: opt.maxBuffer || 16 * 1024 * 1024 },
    (e, o, se) => res({ out: String(o || '').replace(/^\ufeff/, '').trim(), err: e ? (String(se || '').trim().split(/\r?\n/)[0] || e.message) : '' }));
});
const envOf = (name, o = {}) => ({ T: String(name || ''), PROCS: (o.procs || []).join(','), OWN: String(process.pid), PREFER: String(o.prefer || 0) });
const parseFound = s => { const a = String(s || '').split('\t'); const hwnd = Number(a[0]); return hwnd ? { hwnd, pid: Number(a[1]) || 0, proc: a[2] || '', title: a[3] || '' } : null; };

const FIND = `[W2]::Find($env:T,$env:PROCS,[int]$env:OWN,[long]$env:PREFER)`;
// Тільки знайти (без зміни стану вікна)
async function find(name, o = {}) {
  if (process.platform !== 'win32') return null;
  return parseFound((await ps(FIND, envOf(name, o), { timeout: 15000 })).out);
}
// Знайти, розгорнути, вивести на передній план, зачекати 500 мс на відмальовування і повернути координати + позицію курсора
const RESOLVE = `$f=${FIND}; if($f){$a=$f.Split([char]9);$h=[IntPtr][long]$a[0];
[W2]::Raise($h);Start-Sleep -Milliseconds 500;
if([W2]::IsIconic($h)){[W2]::Raise($h);Start-Sleep -Milliseconds 500};
$r=New-Object W2+R;[W2]::GetWindowRect($h,[ref]$r)|Out-Null;$c=New-Object W2+P;[W2]::GetCursorPos([ref]$c)|Out-Null;
"$($a[0]),$($r.l),$($r.t),$($r.r),$($r.b),$($c.x),$($c.y)"}`;
async function resolve(name, o = {}) {
  if (process.platform !== 'win32') return null;
  const n = (await ps(RESOLVE, envOf(name, o), { timeout: 25000 })).out.split(',').map(Number);
  if (n.length < 7 || !n[0] || n.some(Number.isNaN)) return null;
  // згорнуте вікно має координати -32000: не віддаємо їх як робочі
  if (n[1] <= -30000 || n[3] - n[1] < 50 || n[4] - n[2] < 50) return null;
  return { hwnd: n[0], rect: { L: n[1], T: n[2], R: n[3], B: n[4] }, cursor: { x: n[5], y: n[6] } };
}
// Якщо вікно згорнуте — розгорнути (повертає true, якщо воно було згорнуте)
async function restoreIfMinimized(hwnd) {
  const r = await ps(`$h=[IntPtr][long]$env:H;if([W2]::IsIconic($h)){[W2]::Raise($h);'1'}else{'0'}`, { H: String(hwnd) }, { timeout: 15000 });
  return r.out === '1';
}
const minimize = hwnd => ps(`[W2]::ShowWindow([IntPtr][long]$env:H,6)|Out-Null`, { H: String(hwnd) }, { timeout: 15000 });
// hwnd із id джерела desktopCapturer ("window:12345:0")
const hwndOfSource = s => { const m = /^window:(\d+):/.exec(String((s && s.id) || '')); return m ? m[1] : null; };
// Вибір вікна серед джерел desktopCapturer: за HWND → за точною назвою → за частковою назвою (без регістру)
function pickSource(wins, name, hwnd) {
  const q = String(name || '').toLowerCase();
  return (hwnd && wins.find(s => hwndOfSource(s) === String(hwnd))) || wins.find(s => s.name === name) || (q && wins.find(s => s.name.toLowerCase().includes(q))) || null;
}
module.exports = { find, resolve, restoreIfMinimized, minimize, ps, sleep, CS, PROCS_1C, procsFor, is1C, hwndOfSource, pickSource, parseFound };
