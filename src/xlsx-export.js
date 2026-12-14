// Вивантаження таблиці «Звіт» у .xlsx: двоповерхова шапка з об'єднаними комірками, закріплені області, робочі формули.
const ExcelJS = require('exceljs');
const MN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const col = i => { let s = ''; i++; while (i > 0) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; }; // 0 → A

// groups: ['Біль', ...]; cells: { 'гр:стовпець': {v(копійки)} } (стовпець 1 = план, день+1 = накопичені продажі)
async function buildXlsx({ y, m, groups, cells }) {
  const N = new Date(y, m, 0).getDate(), n = groups.length, first = 3, last = first + n - 1, tot = last + 1;
  const wb = new ExcelJS.Workbook(); wb.creator = '911Helper';
  const ws = wb.addWorksheet(`${MN[m - 1]} ${y}`, { views: [{ state: 'frozen', xSplit: 2, ySplit: 2, showGridLines: true }] });
  const v = (g, c) => { const x = cells[g + ':' + c]; return x && x.v != null ? x.v / 100 : null; };
  const thin = { style: 'thin', color: { argb: 'FFB0B7C9' } }, box = { top: thin, left: thin, bottom: thin, right: thin };
  const head = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE4E9F5' } }, totF = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE4ECFB' } };
  const money = '#,##0.00', pct = '0.00%';
  ws.getColumn(1).width = 34; ws.getColumn(2).width = 18;
  // шапка: рядок 1 — числа (об'єднані на 2 стовпці), рядок 2 — підколонки
  ws.getCell('A2').value = 'Група'; ws.getCell('B2').value = 'План на місяць';
  for (let d = 1; d <= N; d++) { const cs = 2 + (d - 1) * 2, a = col(cs), b = col(cs + 1);
    ws.mergeCells(`${a}1:${b}1`); ws.getCell(`${a}1`).value = String(d).padStart(2, '0'); ws.getCell(`${a}2`).value = 'Продано аптекою, грн'; ws.getCell(`${b}2`).value = 'Виконання плану, %';
    ws.getColumn(cs + 1).width = 17; ws.getColumn(cs + 2).width = 14; }
  for (let r = 1; r <= 2; r++) for (let c = 1; c <= 2 + N * 2; c++) { const x = ws.getCell(r, c); x.fill = head; x.border = box; x.font = { bold: true }; x.alignment = { horizontal: c <= 2 && r === 2 ? 'left' : 'center', vertical: 'middle', wrapText: true }; }
  ws.getRow(2).height = 32;
  // групи
  groups.forEach((name, i) => { const r = first + i, g = i + 1; ws.getCell(r, 1).value = name;
    const p = v(g, 1); const pc = ws.getCell(r, 2); pc.value = p; pc.numFmt = money;
    for (let d = 1; d <= N; d++) { const cs = 2 + (d - 1) * 2, a = col(cs), s = v(g, d + 1);
      const sc = ws.getCell(r, cs + 1); sc.value = s; sc.numFmt = money;
      const f = ws.getCell(r, cs + 2); f.value = { formula: `IF(AND(ISNUMBER(${a}${r}),$B${r}>0),${a}${r}/$B${r},"")`, result: s != null && p > 0 ? s / p : '' }; f.numFmt = pct; }
    for (let c = 1; c <= 2 + N * 2; c++) ws.getCell(r, c).border = box; });
  // «Разом по аптеці»
  ws.getCell(tot, 1).value = 'Разом по аптеці';
  const sum = (c) => `SUM(${col(c)}${first}:${col(c)}${last})`, plans = groups.reduce((a, _, i) => a + (v(i + 1, 1) || 0), 0);
  ws.getCell(tot, 2).value = { formula: sum(1), result: plans }; ws.getCell(tot, 2).numFmt = money;
  for (let d = 1; d <= N; d++) { const cs = 2 + (d - 1) * 2, a = col(cs), ts = groups.reduce((x, _, i) => x + (v(i + 1, d + 1) || 0), 0), any = groups.some((_, i) => v(i + 1, d + 1) != null);
    const sc = ws.getCell(tot, cs + 1); sc.value = { formula: sum(cs), result: ts }; sc.numFmt = money;
    const f = ws.getCell(tot, cs + 2); f.value = { formula: `IF(AND(COUNT(${a}${first}:${a}${last})>0,$B${tot}>0),${a}${tot}/$B${tot},"")`, result: any && plans > 0 ? ts / plans : '' }; f.numFmt = pct; }
  for (let c = 1; c <= 2 + N * 2; c++) { const x = ws.getCell(tot, c); x.font = { bold: true }; x.fill = totF; x.border = { ...box, top: { style: 'medium', color: { argb: 'FF6B7AA8' } } }; }
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
module.exports = { buildXlsx };
