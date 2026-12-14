// Локальне розпізнавання (Tesseract, офлайн): мови ukr + eng лежать у assets/tessdata
//
// ВАЖЛИВО (причина збою «TypeError: Only absolute URLs are supported»):
// у Electron tesseract.js бачить середовище «electron», а не «node», і тому трактує локальний `langPath`
// як URL та передає його в node-fetch → падіння у головному процесі. Тому `langPath` ми НЕ використовуємо:
// мовні файли читаються звичайним fs.readFile через `cachePath` (cacheMethod 'readOnly'), без жодного fetch.
// Помилки воркера перехоплюються `errorHandler`-ом (інакше tesseract.js робить throw у головному потоці).
const path = require('path'), fs = require('fs');
const LANGS = ['ukr', 'eng'], INIT_TIMEOUT = 90000, OCR_TIMEOUT = 120000;
let worker = null, starting = null, queue = Promise.resolve(), lastError = null;

// app.asar → app.asar.unpacked: воркер і traineddata не можна читати з архіву
const real = p => { const u = p.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1'); return u !== p && fs.existsSync(u) ? u : p; };
const abs = p => path.resolve(real(p));
const tessDir = () => abs(path.join(__dirname, '..', 'assets', 'tessdata'));
const modPath = (m, sub) => { try { return abs(require.resolve(sub ? `${m}/${sub}` : m)); } catch { return null; } };

// Перевірка файлів ДО запуску воркера: зрозуміла помилка замість зависання/падіння
function check() {
  const dir = tessDir(), miss = LANGS.filter(l => { try { return fs.statSync(path.join(dir, l + '.traineddata')).size < 1024; } catch { return true; } });
  if (miss.length) throw new Error(`Не знайдено файли розпізнавання (${miss.map(l => l + '.traineddata').join(', ')}) у «${dir}». Перевстановіть програму.`);
  return dir;
}
const withTimeout = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t)); };

async function create() {
  const dir = check(), { createWorker } = require('tesseract.js');
  let fail; const failed = new Promise((_, rej) => { fail = rej; });
  const workerPath = modPath('tesseract.js', 'src/worker-script/node/index.js');
  const opts = {
    cachePath: dir, cacheMethod: 'readOnly', gzip: false,          // читання .traineddata з диска, без мережі
    errorHandler: e => { lastError = String(e && e.message || e); fail(new Error(lastError)); }, // не кидати throw у main
    logger: () => {},
  };
  if (workerPath) opts.workerPath = workerPath;                      // завжди абсолютний шлях
  const w = await withTimeout(Promise.race([createWorker(LANGS.join('+'), 1, opts), failed]), INIT_TIMEOUT, 'Розпізнавання не запустилося за відведений час');
  failed.catch(() => {}); return w;
}
async function get() {
  if (worker) return worker;
  if (!starting) starting = create().then(w => { worker = w; return w; }).finally(() => { starting = null; });
  try { return await starting; } catch (e) { lastError = e.message; throw new Error('Помилка запуску розпізнавання: ' + e.message); }
}
const reset = async () => { const w = worker; worker = null; if (w) { try { await w.terminate(); } catch {} } };

// PNG-буфер (або data:image URL) -> [{t,c,x0,y0,x1,y1}]. Зображення завжди передається як Buffer, не як шлях до файлу.
// Виклики йдуть по черзі, головний потік не блокується. Після збою воркер перестворюється при наступному виклику.
function toBuffer(img) {
  if (Buffer.isBuffer(img)) return img;
  if (img instanceof Uint8Array) return Buffer.from(img);
  if (typeof img === 'string' && /^data:image\/[a-z0-9.+-]+;base64,/i.test(img)) return Buffer.from(img.split(',')[1], 'base64');
  throw new Error('OCR: очікується зображення у вигляді Buffer або data:image/...;base64');
}
function recognize(img) {
  const run = async () => {
    const buf = toBuffer(img);
    try {
      const w = await get(), { data } = await withTimeout(w.recognize(buf), OCR_TIMEOUT, 'Розпізнавання зображення зайняло забагато часу');
      return (data.words || []).filter(x => x.text && x.text.trim()).map(x => ({ t: x.text.trim(), c: x.confidence, x0: x.bbox.x0, y0: x.bbox.y0, x1: x.bbox.x1, y1: x.bbox.y1 }));
    } catch (e) { await reset(); throw e; }
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}
async function close() { starting && await starting.catch(() => {}); await reset(); }
module.exports = { recognize, close, tessDir };
