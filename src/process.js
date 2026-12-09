// ТОЧКА ПОДКЛЮЧЕНИЯ: сюда вставьте вашу логику разбора скриншота (OCR и т.д.)
// Вход: dataURL картинки. Выход: { rows: [[колонка1, колонка2], ...] }
const { nativeImage } = require('electron');
module.exports = async function processImage(dataURL) {
  const s = nativeImage.createFromDataURL(dataURL).getSize();
  return { rows: [['Поле', 'Значение'], ['Размер скриншота', `${s.width}×${s.height}`], ['Время', new Date().toLocaleString('ru-RU')]] };
};
