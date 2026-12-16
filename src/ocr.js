// Локальне розпізнавання (Tesseract, офлайн): мови ukr + eng лежать у assets/tessdata
const path = require('path');
let worker = null, queue = Promise.resolve();
const LANG = path.join(__dirname, '..', 'assets', 'tessdata');
async function get() {
  if (worker) return worker;
  const { createWorker } = require('tesseract.js');
  worker = await createWorker('ukr+eng', 1, { langPath: LANG, gzip: false, cacheMethod: 'none' });
  return worker;
}
// PNG-буфер -> [{t,c,x0,y0,x1,y1}]. Виклики йдуть по черзі, головний потік не блокується.
function recognize(buf) {
  const run = async () => { const w = await get(); const { data } = await w.recognize(buf);
    return (data.words || []).filter(x => x.text && x.text.trim()).map(x => ({ t: x.text.trim(), c: x.confidence, x0: x.bbox.x0, y0: x.bbox.y0, x1: x.bbox.x1, y1: x.bbox.y1 })); };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}
async function close() { if (worker) { const w = worker; worker = null; try { await w.terminate(); } catch {} } }
module.exports = { recognize, close };
