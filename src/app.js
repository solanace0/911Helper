const $ = s => document.querySelector(s); let cfg, rows = [], timer;
const log = t => $('#last').textContent = `Последнее действие: ${t} (${new Date().toLocaleTimeString('ru-RU')})`;
document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => api.win(b.dataset.w));
function go(p) { document.querySelectorAll('.page').forEach(e => e.classList.toggle('on', e.id === p));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.p === p));
  if (p === 'history') api.history().then(l => $('#hl').innerHTML = l.map(f => `<div>${f.name}</div>`).join('') || 'Пока пусто');
  if (p === 'diag') api.diag().then(d => $('#dg').textContent = JSON.stringify(d, null, 2)); }
document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => go(b.dataset.p));
async function show(dataURL) { const r = await api.process(dataURL); rows = r.rows; $('#res').hidden = false; $('#prev').src = dataURL;
  $('#tbl').innerHTML = rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join(''); log('данные получены'); }
async function shot() { const r = await api.capture(cfg.windowName); if (!r.dataURL) return log('не удалось сделать снимок');
  $('#found').textContent = r.found ? 'Окно найдено' : 'Окно не найдено — снят экран'; await show(r.dataURL); }
function fileToShow(f) { if (!f || !f.type.startsWith('image/')) return; const fr = new FileReader(); fr.onload = () => show(fr.result); fr.readAsDataURL(f); }
function renderCap() {
  if (cfg.manual) { $('#cap').innerHTML = '<div class="drop" id="dz">⇪ Перетащите скриншот сюда<small>или нажмите, или Ctrl+V</small></div><input type="file" id="fi" accept="image/*" hidden>';
    const dz = $('#dz'); dz.onclick = () => $('#fi').click(); $('#fi').onchange = e => fileToShow(e.target.files[0]);
    dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); fileToShow(e.dataTransfer.files[0]); };
  } else { $('#cap').innerHTML = '<button class="snap" id="sb">📷 Сделать скриншот<small>Получить и обработать данные</small></button>'; $('#sb').onclick = shot; }
  clearInterval(timer); if (cfg.auto && !cfg.manual) timer = setInterval(shot, Math.max(5, cfg.interval) * 1000); }
document.addEventListener('paste', e => { if (cfg.manual) fileToShow([...e.clipboardData.files][0]); });
function apply() { document.documentElement.dataset.theme = cfg.theme; $('#src').textContent = cfg.windowName; renderCap(); }
async function save(c) { cfg = await api.setCfg(c); apply(); }
(async () => { cfg = await api.getCfg(); apply();
  $('#theme').value = cfg.theme; $('#auto').checked = cfg.auto; $('#interval').value = cfg.interval; $('#manual').checked = cfg.manual; $('#format').value = cfg.format; $('#wname').value = cfg.windowName;
  $('#theme').onchange = e => save({ theme: e.target.value }); $('#auto').onchange = e => save({ auto: e.target.checked });
  $('#interval').onchange = e => save({ interval: +e.target.value }); $('#manual').onchange = e => save({ manual: e.target.checked });
  $('#format').onchange = e => save({ format: e.target.value }); $('#wname').onchange = e => save({ windowName: e.target.value });
  const add = async () => { const ok = await api.shortcut(); $('#scm').textContent = ok ? ' Ярлык создан на рабочем столе ✓' : ' Не удалось создать ярлык'; log(ok ? 'ярлык добавлен' : 'ошибка ярлыка'); return ok; };
  $('#sc').onclick = add;
  if (!cfg.asked) { $('#ask').hidden = false; $('#yes').onclick = async () => { await add(); $('#ask').hidden = true; save({ asked: true }); }; $('#no').onclick = () => { $('#ask').hidden = true; save({ asked: true }); }; }
  $('#xl').onclick = async () => { if (rows.length) { await api.exportAs('excel', rows); log('экспорт Excel'); } else log('нет данных для экспорта'); };
  $('#pf').onclick = async () => { await api.exportAs('pdf', rows); log('экспорт PDF'); }; $('#of').onclick = () => api.openFolder();
})();
