// Вкладка «Діагностика»: інтерактивний графік виконання плану (стиль тренд-чарту курсу валют).
// Дані беруться з розділу «Таблиця»: план — стовпець B, накопичені продажі — за кожне число місяця.
(() => {
const $ = s => document.querySelector(s), E = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MG = ['Січня', 'Лютого', 'Березня', 'Квітня', 'Травня', 'Червня', 'Липня', 'Серпня', 'Вересня', 'Жовтня', 'Листопада', 'Грудня'];
const now = new Date(); let Y = now.getFullYear(), M = now.getMonth() + 1, GI = 0, G = [], C = {}, ready = false;
const p2 = n => String(n).padStart(2, '0'), money = c => (c / 100).toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dim = (y, m) => new Date(y, m, 0).getDate();
const v = (r, c) => { const x = C[r + ':' + c]; return x && x.v != null ? x.v : null; };

// точки графіка: лише дні, за які є продажі та відомий план
function series(gi) {
  const N = dim(Y, M), pts = [];
  for (let d = 1; d <= N; d++) {
    let sold = null, plan = 0;
    if (gi === 0) { for (let r = 1; r <= G.length; r++) { const p = v(r, 1), s = v(r, d + 1); if (p != null) plan += p; if (s != null) sold = (sold || 0) + s; } }
    else { plan = v(gi, 1) || 0; sold = v(gi, d + 1); }
    if (sold != null && plan > 0) pts.push({ d, sold, plan, pct: sold / plan * 100 });
  }
  return { N, pts };
}
function draw() {
  const box = $('#ch-box'); if (!box) return; const { N, pts } = series(GI), W = Math.max(520, box.clientWidth || 800), H = 380, L = 54, R = 86, T = 34, B = 40, pw = W - L - R, ph = H - T - B;
  if (!pts.length) { box.innerHTML = `<p class="dim" style="padding:30px 6px">За ${MN[M - 1].toLowerCase()} ${Y} немає даних для графіка${GI ? ' по цій групі' : ''}. Заповніть план і виконайте повне сканування на вкладці «Таблиця».</p>`; return; }
  const top = Math.max(100, Math.ceil(Math.max(...pts.map(p => p.pct)) / 25) * 25), X = d => L + (N > 1 ? (d - 1) / (N - 1) : 0) * pw, Yp = p => T + (1 - p / top) * ph;
  const isNow = Y === now.getFullYear() && M === now.getMonth() + 1, hi = (isNow && pts.find(p => p.d === now.getDate())) || pts[pts.length - 1];
  const grid = []; for (let g = 0; g <= top; g += 25) grid.push(g);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.d).toFixed(1)},${Yp(p.pct).toFixed(1)}`).join(' '), area = `${line} L${X(pts[pts.length - 1].d).toFixed(1)},${Yp(0)} L${X(pts[0].d).toFixed(1)},${Yp(0)} Z`;
  const step = pw / Math.max(1, N - 1) < 22 ? 2 : 1;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="C,Segoe UI,sans-serif">
   <defs><linearGradient id="chg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8c9eff" stop-opacity=".45"/><stop offset="1" stop-color="#8c9eff" stop-opacity="0"/></linearGradient></defs>
   ${grid.map(g => `<line x1="${L}" x2="${W - R}" y1="${Yp(g)}" y2="${Yp(g)}" style="stroke:var(--bd)" stroke-width="1"/><text x="${L - 8}" y="${Yp(g) + 4}" text-anchor="end" font-size="12" style="fill:var(--mut)">${g}%</text>`).join('')}
   ${Array.from({ length: N }, (_, i) => i + 1).filter(d => (d - 1) % step === 0 || d === N).map(d => `<text x="${X(d)}" y="${H - B + 20}" text-anchor="middle" font-size="11" style="fill:${isNow && d === now.getDate() ? 'var(--tx)' : 'var(--mut)'}" ${isNow && d === now.getDate() ? 'font-weight="700"' : ''}>${p2(d)}</text>`).join('')}
   <line x1="${X(1)}" y1="${Yp(0)}" x2="${X(N)}" y2="${Yp(100)}" stroke="#e9a23b" stroke-width="1.4" stroke-dasharray="6 5" opacity=".9"/>
   <text x="${X(N) - 4}" y="${Yp(100) - 8}" text-anchor="end" font-size="11" fill="#e9a23b">норма темпу</text>
   <path d="${area}" fill="url(#chg)"/><path d="${line}" fill="none" style="stroke:var(--acc)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
   ${pts.map(p => p === hi ? '' : `<circle cx="${X(p.d)}" cy="${Yp(p.pct)}" r="3.6" style="fill:var(--opt);stroke:var(--acc)" stroke-width="2"/>`).join('')}
   <circle cx="${X(hi.d)}" cy="${Yp(hi.pct)}" r="12" fill="#ff7a59" opacity=".22"/><circle cx="${X(hi.d)}" cy="${Yp(hi.pct)}" r="7.5" fill="#ff7a59" stroke="#fff" stroke-width="2.5"/>
   <text x="${Math.min(W - 8, X(hi.d) + 16)}" y="${Yp(hi.pct) - 12}" font-size="24" font-weight="700" style="fill:var(--tx)" ${X(hi.d) + 16 > W - 70 ? `text-anchor="end" x="${X(hi.d) - 16}"` : ''}>${hi.pct.toFixed(1)}%</text>
   <line id="ch-v" y1="${T}" y2="${H - B}" style="stroke:var(--mut)" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/><circle id="ch-d" r="6" style="fill:var(--acc);stroke:#fff" stroke-width="2" visibility="hidden"/>
   <rect id="ch-hit" x="${L}" y="${T}" width="${pw}" height="${ph}" fill="transparent"/></svg><div class="chtip" id="ch-tip" hidden></div>`;
  const hit = $('#ch-hit'), vl = $('#ch-v'), dot = $('#ch-d'), tip = $('#ch-tip'), byDay = new Map(pts.map(p => [p.d, p]));
  const hide = () => { vl.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  hit.addEventListener('mousemove', e => {
    const svg = box.querySelector('svg'), k = svg.getBoundingClientRect().width / W, mx = (e.clientX - svg.getBoundingClientRect().left) / k;
    const d = Math.max(1, Math.min(N, Math.round((mx - L) / pw * (N - 1)) + 1)), p = byDay.get(d), prev = byDay.get(d - 1);
    vl.setAttribute('x1', X(d)); vl.setAttribute('x2', X(d)); vl.setAttribute('visibility', 'visible');
    if (p) { dot.setAttribute('cx', X(d)); dot.setAttribute('cy', Yp(p.pct)); dot.setAttribute('visibility', 'visible'); } else dot.setAttribute('visibility', 'hidden');
    const diff = p && prev ? p.pct - prev.pct : null;
    tip.innerHTML = `<b>${d} ${MG[M - 1]} ${Y}</b>` + (p ? `<span>Виконання плану:</span> <b style="display:inline;font-size:13px">${p.pct.toFixed(2)}%</b><br><span>Продажі (накопичено):</span> ${money(p.sold)} грн<br><span>Прирост до вчора:</span> ${diff == null ? '—' : `<b class="${diff >= 0 ? 'up' : 'dn'}" style="display:inline;font-size:13px">${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}%</b>`}` : '<span>Немає даних за це число</span>');
    tip.hidden = false; const bw = box.clientWidth, tx = X(d) * k + 16; tip.style.left = (tx + 230 > bw ? X(d) * k - 16 - tip.offsetWidth : tx) + 'px'; tip.style.top = '14px';
  });
  hit.addEventListener('mouseleave', hide);
}
const fillSel = () => { const cur = GI; $('#ch-g').innerHTML = '<option value="0">Всі групи (загальний %)</option>' + G.map((n, i) => `<option value="${i + 1}">${E(n)}</option>`).join(''); $('#ch-g').value = String(cur <= G.length ? cur : 0); };
async function load() { const r = await api.dbMonth({ y: Y, m: M }); C = r.ok ? r.c : {}; if (r.ok && r.groups && r.groups.join() !== G.join()) { G = r.groups; fillSel(); } draw(); }
function init() {
  if (ready) return; ready = true;
  $('#ch-m').innerHTML = MN.map((n, i) => `<option value="${i + 1}">${n}</option>`).join(''); $('#ch-y').innerHTML = Array.from({ length: 12 }, (_, i) => 2024 + i).map(y => `<option>${y}</option>`).join('');
  $('#ch-m').value = M; $('#ch-y').value = Y;
  $('#ch-g').onchange = e => { GI = +e.target.value; draw(); }; $('#ch-m').onchange = e => { M = +e.target.value; load(); }; $('#ch-y').onchange = e => { Y = +e.target.value; load(); };
  window.addEventListener('resize', () => { if ($('#diag').classList.contains('on')) draw(); });
}
window.CHART = { show() { init(); load(); } };
})();
