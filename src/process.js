// Локальна обробка зображень: підготовка -> OCR -> розбір рядків -> групування (без інтернету та API)
const { nativeImage } = require('electron');
const ocr = require('./ocr'), P = require('./row-parser');
const NOT_FOUND = 'Не знайдено таблицю «Макрогрупа / Симптом». Відкрийте в Pc_ekka «Мотивація по симптомам», у полі «Група» оберіть «Всі» і залиште таблицю повністю видимою (нічого не має її перекривати).';
function prep(d) {
  const img = typeof d === 'string' ? nativeImage.createFromDataURL(d) : d;
  if (img.isEmpty()) throw new Error('Не вдалося прочитати зображення (потрібен PNG або JPG)');
  const sz = img.getSize(), f = Math.max(1, Math.min(2.5, 2800 / sz.width));
  return { buf: (f > 1.05 ? img.resize({ width: Math.round(sz.width * f), quality: 'best' }) : img).toPNG(), f, size: sz };
}
async function readPage(d, state) { const { buf, f, size } = prep(d); const pg = P.parsePage(await ocr.recognize(buf), state, 'ocr'); return { ...pg, f, size }; }
// OCR знімка вікна -> слова в екранних координатах (rect — положення вікна на екрані), щоб порівнювати з UI Automation
async function ocrWords(d, rect) { const { buf, f, size } = prep(d), sx = (rect.R - rect.L) / size.width / f, sy = (rect.B - rect.T) / size.height / f;
  return (await ocr.recognize(buf)).map(w => ({ ...w, x0: rect.L + w.x0 * sx, x1: rect.L + w.x1 * sx, y0: rect.T + w.y0 * sy, y1: rect.T + w.y1 * sy })); }
async function processImages(list, onProgress = () => {}) {
  const state = {}, pages = [];
  for (let i = 0; i < list.length; i++) { onProgress({ stage: 'ocr', page: i + 1 });
    const pg = await readPage(list[i], state); if (pg.header && !state.header) state.header = pg.header; pages.push(pg); }
  if (!state.header) throw new Error(NOT_FOUND);
  return P.combine(pages);
}
// формат для головної сторінки («Одиночний знімок»)
async function processForHome(list) {
  const r = await processImages(list);
  return { rows: r.groups.map(g => [g.name, g.sales == null ? '' : g.sales / 100]), extra: [], ok: r.ok,
    warn: [...r.warnings, ...r.groups.flatMap(g => g.notes.map(n => `${g.name}: ${n}`))], raw: r.groups.filter(g => g.n).map(g => [g.name, g.sales == null ? '' : g.sales / 100]) };
}
module.exports = { processImages, processForHome, readPage, ocrWords, NOT_FOUND };
