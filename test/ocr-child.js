// Запускається з `node -r ./fake-electron.js`: OCR у середовищі, яке tesseract.js вважає Electron
const fs = require('fs'), path = require('path'), ocr = require('../src/ocr');
process.on('uncaughtException', e => { console.log('UNCAUGHT ' + e.message); process.exit(2); });
const png = fs.readFileSync(path.join(__dirname, 'fixtures/table.png'));
(async () => { const a = await ocr.recognize(png), b = await ocr.recognize('data:image/png;base64,' + png.toString('base64'));
  await ocr.close(); console.log(`WORDS ${a.length} ${b.length}`); process.exit(a.length > 20 && b.length > 20 ? 0 : 3); })().catch(e => { console.log('ERR ' + e.message); process.exit(1); });
