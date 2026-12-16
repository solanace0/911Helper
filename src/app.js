const $ = s => document.querySelector(s), PAGES = ['home', 'history', 'settings', 'diag', 'sheet'];
let cfg, rows = [], timer, busy = false, tt;
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2400); };
const log = t => { $('#last').textContent = `Последнее действие: ${t} (${new Date().toLocaleTimeString('ru-RU')})`; const c = $('#lastc'); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); toast(t); };
document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => api.win(b.dataset.w));
function go(p) {
  document.querySelectorAll('.page').forEach(e => e.classList.toggle('on', e.id === p));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.p === p));
  $('#nav').style.setProperty('--n', PAGES.indexOf(p));
  if (p === 'history') api.history().then(l => $('#hl').innerHTML = l.map((f, i) => `<div style="animation-delay:${i * 30}ms">${f.name}</div>`).join('') || 'Пока пусто');
  if (p === 'sheet' && window.TBL) TBL.show();
  if (p === 'diag' && window.CHART) CHART.show();
  if (p === 'diag') api.diag().then(d => $('#dg').textContent = JSON.stringify(d, null, 2));
}
document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => go(b.dataset.p));
async function show(d) {
  if (busy) return toast('Подождите, идёт обработка…'); busy = true;
  try { await show2(d); } catch (e) { log('ошибка: ' + e.message); } finally { busy = false; }
}
async function show2(d) {
  const list = [].concat(d); toast('Распознаю…');
  const r = await api.process(list); if (r.saved) return log('скриншот сохранён в историю'); if (r.error) return log('ошибка: ' + r.error);
  rows = r.rows; $('#res').hidden = false; $('#prev').src = list[0];
  $('#tbl').innerHTML = rows.map((x, i) => `<tr style="animation-delay:${i * 30}ms"><td>${esc(x[0])}</td><td>${x[1] === '' ? '<span class="dim">—</span>' : x[1]}</td></tr>`).join('');
  $('#extra').innerHTML = (r.warn || []).map(w => `<div class="warn">⚠ ${esc(w)}</div>`).join('') + (r.ok ? '<div class="okk">✓ Сумма строк сошлась с «Разом»</div>' : '');
  $('#raw').innerHTML = (r.raw || []).map(x => `<tr><td>${esc(x[0])}</td><td>${x[1]}</td></tr>`).join('');
  log(!rows.some(x => x[1] !== '') ? 'в таблице ничего не найдено' : r.ok ? 'данные получены, сумма сошлась' : 'данные получены — проверьте предупреждения');
}
async function shot(auto) {
  if (busy) return; busy = true;
  try { const r = await api.capture(cfg.windowName, auto === true); if (r.skipped) return; if (!r.dataURL) return log('не удалось сделать снимок');
    $('#found').textContent = r.found ? 'Окно найдено' : 'Окно не найдено — снят весь экран'; busy = false; await show(r.dataURL); }
  catch (e) { log('ошибка снимка'); } finally { busy = false; }
}
function fileToShow(fl) {
  const imgs = [...(fl && fl.length !== undefined ? fl : [fl])].filter(f => f && f.type.startsWith('image/')); if (!imgs.length) return toast('Нужна картинка');
  Promise.all(imgs.map(async f => { const b = await createImageBitmap(f), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); return c.toDataURL('image/png'); })).then(show).catch(() => toast('Не удалось прочитать картинку'));
}
let wins = [];
const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function syncSel() {
  const s = $('#srcSel'); if (!s) return; const names = [...wins]; if (!names.includes(cfg.windowName)) names.unshift(cfg.windowName);
  s.innerHTML = names.map(n => `<option value="${esc(n)}">${esc(n)}${wins.includes(n) ? '' : ' (не запущено)'}</option>`).join(''); s.value = cfg.windowName;
  $('#found').textContent = wins.includes(cfg.windowName) ? 'Окно найдено' : 'Запустите приложение и нажмите ↻';
}
async function loadWins(manual) {
  if (manual === true) { const b = $('#rf'); b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin'); }
  let n = []; try { n = await api.windows(); } catch (e) {}
  const changed = JSON.stringify(n) !== JSON.stringify(wins); wins = n;
  if (manual === true || (changed && document.activeElement !== $('#srcSel'))) syncSel();
}
function renderCap() {
  const sr = !!cfg.selfReport;
  const btn = sr ? '<div class="snapw"><button class="snap" id="sb"><svg class="i"><use href="#cam"/></svg>Повне сканування<small>Автоматично пройти всю таблицю 1С</small></button><button class="ghost" id="sb1">Один знімок</button></div>'
    : '<button class="snap" id="sb"><svg class="i"><use href="#cam"/></svg>Сделать скриншот<small>Сохранить снимок в историю</small></button>';
  const dz = '<div class="drop" id="dz"><svg class="i"><use href="#up"/></svg>Перетащите скриншоты сюда<small>или нажмите, или Ctrl+V</small></div><input type="file" id="fi" accept="image/*" multiple hidden>';
  $('#cap').className = sr ? 'two' : ''; $('#cap').innerHTML = sr ? btn + dz : btn; $('#sb').onclick = () => sr ? window.TBL.scan('sales') : shot(); if (sr) $('#sb1').onclick = () => shot();
  if (sr) {
    const z = $('#dz'); z.onclick = () => $('#fi').click(); $('#fi').onchange = e => fileToShow(e.target.files);
    z.ondragover = e => { e.preventDefault(); z.classList.add('over'); }; z.ondragleave = () => z.classList.remove('over');
    z.ondrop = e => { e.preventDefault(); z.classList.remove('over'); fileToShow(e.dataTransfer.files); };
  }
  clearInterval(timer); if (cfg.auto) timer = setInterval(() => shot(true), Math.max(5, cfg.interval) * 1000);
}
document.addEventListener('paste', e => { if (cfg.selfReport && $('#home').classList.contains('on') && e.clipboardData.files.length) fileToShow(e.clipboardData.files); });
document.addEventListener('dragover', e => e.preventDefault()); document.addEventListener('drop', e => e.preventDefault());
function apply() { document.documentElement.dataset.theme = cfg.theme; document.body.classList.toggle('sr-on', !!cfg.selfReport); renderCap(); syncSel(); }
async function save(c) { cfg = await api.setCfg(c); apply(); }
(async () => {
  cfg = await api.getCfg(); apply(); go('home'); loadWins();
  $('#rf').onclick = () => loadWins(true); window.addEventListener('focus', () => loadWins()); $('#srcSel').parentElement.addEventListener('mouseenter', () => loadWins());
  $('#srcSel').onchange = async e => { await save({ windowName: e.target.value }); };
  api.diag().then(d => $('#ver').textContent = 'v' + d.version);
  $('#theme').value = cfg.theme; $('#auto').checked = cfg.auto; { const iv = $('#interval'); if (![...iv.options].some(o => +o.value === +cfg.interval)) iv.add(new Option(cfg.interval + ' сек', cfg.interval)); iv.value = cfg.interval; } $('#selfrep').checked = cfg.selfReport; { const as = $('#autosave'); as.checked = cfg.autoSave !== false; as.onchange = e => save({ autoSave: e.target.checked }); } { const sv = $('#stale'); if (![...sv.options].some(o => +o.value === +cfg.staleHours)) sv.add(new Option(cfg.staleHours + ' год', cfg.staleHours)); sv.value = cfg.staleHours; sv.onchange = e => { save({ staleHours: +e.target.value }); if (window.TBL) TBL.state(); }; } $('#format').value = cfg.format; $('#groups').innerHTML = (cfg.groups || []).map((g, i) => `<div>${i + 1}. ${esc(g)}</div>`).join('');
  $('#theme').onchange = e => save({ theme: e.target.value }); $('#auto').onchange = e => save({ auto: e.target.checked });
  $('#interval').onchange = e => save({ interval: Math.min(3600, Math.max(5, +e.target.value || 30)) }); $('#selfrep').onchange = e => save({ selfReport: e.target.checked });
  $('#format').onchange = e => save({ format: e.target.value });
  const add = async () => { const ok = await api.shortcut(); log(ok ? 'ярлык добавлен на рабочий стол' : 'не удалось создать ярлык'); return ok; };
  $('#sc').onclick = add;
  if (!cfg.asked) { $('#ask').hidden = false;
    $('#yes').onclick = async () => { $('#ask').hidden = true; save({ asked: true }); await add(); };
    $('#no').onclick = () => { $('#ask').hidden = true; save({ asked: true }); }; }
  $('#of').onclick = () => api.openFolder();
  $('#scf').onclick = () => api.debugFolder();
  $('#scp').onclick = async () => { const b = $('#scp'), o = $('#scr'); b.disabled = true; o.textContent = 'Перевірка… (до 20 секунд)';
    try { const r = await api.scanProbe(); const M = { uia: 'Windows UI Automation', ocr: 'Локальне OCR', mixed: 'Комбіноване розпізнавання' };
      o.textContent = !r.ok ? 'Не вдалося: ' + r.reason : [`Таблицю знайдено: ${r.found ? 'так' + (r.guessed ? ' (стовпці визначено за рядками даних — заголовок не розпізнано)' : '') : 'НІ'}`, `Метод: ${M[r.method] || '—'}  (UIA: ${r.uiaTried ? (r.uiaUsable ? 'працює' : 'не дає таблицю') : 'не пробували'}, OCR: ${r.ocrUsed ? 'так' : 'ні'})`,
        `Прочитано рядків: ${r.rows}; макрогруп на екрані: ${r.groups.length}${r.groups.length ? ' — ' + r.groups.join('; ') : ''}`, r.newGroups.length ? `Нові групи: ${r.newGroups.join(', ')}` : '', r.total ? `Рядок «Разом»: план ${r.total.plan != null ? r.total.plan / 100 : '—'}, продано ${r.total.sales != null ? r.total.sales / 100 : '—'}` : 'Рядок «Разом» на цьому екрані не видно', r.notes.length ? 'Примітки: ' + r.notes.join(' | ') : '',
        `Слів розпізнано: OCR ${r.ocrWords}, UIA ${r.uiaWords}`, r.sample.length ? 'Приклад: ' + r.sample.join(' | ') : '', r.debug ? 'Знімок і дані збережено: ' + r.debug : ''].filter(Boolean).join('\n'); } catch (e) { o.textContent = 'Помилка перевірки: ' + e.message; } b.disabled = false; };
  $('#uiap').onclick = async () => { const b = $('#uiap'), o = $('#uiar'); b.disabled = true; o.textContent = 'Перевірка…';
    try { const r = await api.uiaProbe(); o.textContent = r.available || r.elements != null
      ? [`Результат: ${r.available ? 'UI Automation читає таблицю напряму' : 'UI Automation не дає всіх даних'}`, r.reason, `Текстових елементів: ${r.elements}`, `Заголовок таблиці знайдено: ${r.header ? 'так' : 'ні'}`, `Рядків таблиці: ${r.rows}, макрогруп: ${r.groups}, з числами: ${r.withNumbers}, лише назви: ${r.nameOnly}`,
         r.scroll ? `Смуга прокрутки: ${r.scroll.vPct != null ? Math.round(r.scroll.vPct) + '%' : 'є'}` : 'Смуга прокрутки: не віддається', `Час читання: ${r.ms} мс`, `Приклад елементів: ${r.sample.join(' | ')}`].join('\n')
      : 'UI Automation недоступна: ' + r.reason; } catch (e) { o.textContent = 'Помилка перевірки: ' + e.message; } b.disabled = false; };
  $('#cp').onclick = async () => { if (!rows.length) return toast('Сначала получите данные'); await api.clip(rows.map(r => r[1] === '' ? '' : String(r[1]).replace('.', ',')).join('\n')); log('столбец скопирован — вставьте в таблицу (Ctrl+V)'); };
})();
