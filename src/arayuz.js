// Gösterge, hasar şeması, bildirimler ve menü. Oyunu bilmez: on(komut, değer) çağırır.
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
const num = (x, d = 0) => x.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
import { LABELS } from './kamera.js';
const KEYS = [['W S', 'Gaz, fren ve geri'], ['A D', 'Direksiyon'], ['Boşluk', 'El freni'], ['C', 'Kamera değiştir'], ['Z', 'Basılı tut: arkaya bak'], ['R', 'Olduğun yerde onar'], ['Home', 'Başlangıç yerine dön'], ['F + fare', 'Parçayı tutup çek'], ['J', 'Ağır çekim'], ['P', 'Duraklat'], ['B', 'İskelet görünümü'], ['Q E', 'Vites küçült, büyüt'], ['Shift', 'Debriyaj (manuel)'], ['V', 'Kontak'], ['H K', 'Farlar, uzun far'], ['1 2 3', 'Sol, sağ, dörtlü sinyal'], ['T', 'Silecek'], ['G', 'Korna'], ['X', 'Aracı fırlat'], ['Tab', 'Sıradaki araca geç'], ['U', 'Göstergeyi gizle'], ['Fare', 'Çevrene bak, tekerlekle yaklaş']];

export function createInterface(root, { spawns, paints, vehicles, on }) {
  const load = el('div', 'yukle', '<b>Hurda</b><i></i><span>Şasi kaynatılıyor</span>');
  const hint = el('div', 'ipucu', '<kbd>Esc</kbd> menü ve tuşlar');
  const slow = el('div', 'zaman'), toasts = el('div', 'bildiri'); toasts.setAttribute('role', 'status');
  const dash = el('div', 'gosterge', '<canvas width="600" height="500"></canvas><div class="vites"></div><div class="hiz"><span>0</span><small>km/h</small></div><div class="lamba"><span>ABS</span><span>TC</span><span>ESC</span><span>El freni</span><span>Motor</span></div>');
  const Z = { on: 'M22 34 Q52 8 82 34 L82 46 L22 46Z', kaput: 'M22 49 H82 V74 H22Z', govde: 'M27 77 H77 V120 H27Z', kapiL: 'M17 78 H24 V124 H17Z', kapiR: 'M80 78 H87 V124 H80Z', arka: 'M22 127 H82 V162 Q52 176 22 162Z' };
  const wheel = (x, y) => `<rect class="t" x="${x}" y="${y}" width="10" height="26" rx="2"/>`;
  const map = el('div', 'sema', `<svg viewBox="0 0 104 190" role="img" aria-label="Hasar şeması">${Object.entries(Z).map(([k, d]) => `<path data-z="${k}" d="${d}"/>`).join('')}${wheel(6, 44)}${wheel(88, 44)}${wheel(6, 132)}${wheel(88, 132)}</svg><dl></dl>`);
  const menu = el('aside', 'menu', '<header><h1>Hurda</h1><button class="dugme" data-kapat>Oyuna dön</button></header><nav role="tablist"></nav>'); menu.setAttribute('aria-label', 'Menü');
  root.append(dash, map, hint, slow, toasts, menu, load);
  const paths = [...map.querySelectorAll('path')], tyres = [...map.querySelectorAll('.t')], dl = map.querySelector('dl'), g = dash.querySelector('canvas').getContext('2d'), spd = dash.querySelector('.hiz span'), gear = dash.querySelector('.vites'), lamps = [...dash.querySelectorAll('.lamba span')];

  const nav = menu.querySelector('nav'), tabs = {}; let shown = '';
  const tab = (k, label, html) => { const b = el('button', '', label); b.setAttribute('role', 'tab'); b.onclick = () => show(k); const s = el('section', '', html); s.setAttribute('role', 'tabpanel'); nav.append(b); menu.append(s); tabs[k] = { b, s }; return s; };
  const show = (k) => { shown = k; for (const [n, t] of Object.entries(tabs)) { t.b.setAttribute('aria-selected', n === k); t.s.classList.toggle('secili', n === k); } };
  const choice = (name, list, cur) => `<div class="sira" data-sec="${name}">${list.map(([v, t]) => `<button data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
  const range = (name, label, min, max, step, v) => `<label>${label}<output></output><input type="range" data-ayar="${name}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
  tab('yer', 'Yerler', `<div class="liste">${spawns.map((s, i) => `<button data-yer="${i}">${s.label}</button>`).join('')}</div>`);
  tab('arac', 'Araç', `${vehicles.length > 1 ? `<h2>Araç seç</h2><div class="liste">${vehicles.map((v) => `<button data-arac="${v.id}">${v.label}<small>${v.text}</small></button>`).join('')}</div>` : ''}<h2>Boya</h2><div class="sira boya" data-sec="boya">${Object.entries(paints).map(([k, [n, c]], i) => `<button data-v="${k}" aria-label="${n}" title="${n}" aria-pressed="${!i}" style="background:#${c.toString(16).padStart(6, '0')}"></button>`).join('')}</div>
    <h2>Vites</h2>${choice('vites', [['otomatik', 'Otomatik'], ['sirali', 'Sıralı'], ['manuel', 'Manuel']], 'otomatik')}<h2>Sürüş yardımları</h2><div class="sira" data-coklu="yardim"><button data-v="abs" aria-pressed="true">ABS</button><button data-v="tc" aria-pressed="true">Çekiş (TC)</button><button data-v="esc" aria-pressed="false">Denge (ESC)</button><button data-v="assist" aria-pressed="true">Direksiyon yardımı</button></div><p>Yan kaymak için TC ve ESC'yi kapat.</p>`);
  tab('dunya', 'Dünya', `<h2>Trafik</h2>${choice('trafik', [['0', 'Yok'], ['2', '2 araç'], ['4', '4 araç'], ['6', '6 araç']], '0')}<h2>Diğer sürücüler</h2><div class="liste"><button data-ai="yaris">Rakip çağır<small>çevre yolunda yarışır</small></button><button data-ai="kovala">Peşime birini tak<small>sana çarpmaya çalışır</small></button><button data-ai="kac">Kaçan araç<small>yakala</small></button><button data-ai="park">Park etmiş araç<small>önüne bırakır</small></button><button data-ai="sil">Hepsini kaldır</button></div>
    <h2>Eşya bırak</h2><div class="sira" data-esya><button data-v="varil">Varil</button><button data-v="lastik">Lastik</button><button data-v="kasa">Sandık</button><button data-v="koni">Koni</button><button data-v="topla">Hepsini yerine koy</button></div>${range('gravity', 'Yer çekimi', 0, 20, 0.1, 9.8)}`);
  tab('eglence', 'Hasar', '<div class="liste"><button data-boom="firlat">Havaya fırlat</button><button data-boom="lastik">Lastikleri patlat</button><button data-boom="parcala">Bütün bağlantıları sök</button><button data-boom="onar">Aracı onar</button></div><p>F tuşunu basılı tutup aracın bir yerini fareyle sürüklersen o parçayı çekersin. Panel sökmek için güçlü çek.</p>');
  tab('ayar', 'Ayarlar', `<h2>Kamera</h2>${choice('camera', Object.entries(LABELS), 'takip')}<h2>Görüntü</h2>${choice('kalite', [['dusuk', 'Düşük'], ['orta', 'Orta'], ['yuksek', 'Yüksek']], 'yuksek')}${range('volume', 'Ses', 0, 100, 1, 70)}<h2>Tuşlar</h2><div class="tuslar">${KEYS.map(([k, t]) => `<span>${k.split(' ').map((x) => (x === '+' ? '+' : `<kbd>${x}</kbd>`)).join(' ')}</span><div>${t}</div>`).join('')}</div><p>Oyun kolu da çalışır: tetikler gaz ve fren, sol çubuk direksiyon.</p><h2>Kaynaklar</h2><p>Karayel GT: “Car Concept”, Unity Fan ve Eric Chadwick (DGG), Khronos glTF Sample Assets, CC BY 4.0, değiştirildi. Kaplama, gökyüzü ve bitkiler: Poly Haven, CC0. Yazı tipi: Barlow Condensed, OFL 1.1. 3 boyut: three.js, MIT.</p>`);
  show('yer');
  const press = (b) => { for (const o of b.parentElement.children) o.setAttribute('aria-pressed', o === b); };
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('kapat' in d) on('menu'); else if (d.yer) on('goto', +d.yer); else if (d.arac) on('vehicle', d.arac); else if (d.ai) on('ai', d.ai); else if (d.boom) on(d.boom === 'onar' ? 'reset' : 'boom', d.boom);
    else if (b.parentElement.dataset.sec) { press(b); on(b.parentElement.dataset.sec, d.v); }
    else if (b.parentElement.dataset.coklu) { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); on('aids', Object.fromEntries([...b.parentElement.children].map((x) => [x.dataset.v, x.getAttribute('aria-pressed') === 'true']))); }
    else if ('esya' in b.parentElement.dataset) on('prop', d.v);
    if (!d.v && !('kapat' in d)) b.blur();
  });
  const fmt = { gravity: (v) => (v < 0.05 ? 'yok' : `${num(v, 1)} m/s²`), volume: (v) => `%${v}` };
  menu.querySelectorAll('input[type=range]').forEach((i) => { const o = i.previousElementSibling, f = () => { o.textContent = fmt[i.dataset.ayar](+i.value); }; f(); i.addEventListener('input', () => { f(); on(i.dataset.ayar, +i.value); }); });

  const colour = (v) => (v < 0.03 ? '#e9e6dd' : v < 0.25 ? '#f2c25a' : v < 0.7 ? '#ee7b2c' : '#d8311f');
  /* Devir saati: kadran bir kez çizilir, her karede yalnız ibre ve rakam */
  const dialFace = document.createElement('canvas'); dialFace.width = 600; dialFace.height = 500; let faceMax = 0, lastRpm = -1, needle = 0;
  const cx = 300, cy = 262, R = 232, a0 = Math.PI * 0.79, a1 = Math.PI * 2.21, top = (max) => Math.ceil((max + 1) / 1000) * 1000, at = (r, max) => a0 + (a1 - a0) * Math.min(1, Math.max(0, r / top(max)));
  function drawFace(max) {
    const f = dialFace.getContext('2d'), arc = (r, a, b, w, c) => { f.lineWidth = w; f.strokeStyle = c; f.beginPath(); f.arc(cx, cy, r, a, b); f.stroke(); }; faceMax = max; f.clearRect(0, 0, 600, 500);
    const bg = f.createRadialGradient(cx, cy, 40, cx, cy, R + 14); bg.addColorStop(0, '#0c0e10b8'); bg.addColorStop(0.8, '#0c0e10c4'); bg.addColorStop(1, '#0c0e10e0'); f.fillStyle = bg; f.beginPath(); f.arc(cx, cy, R + 14, a0 - 0.1, a1 + 0.1); f.closePath(); f.fill();
    arc(R + 6, a0, a1, 3, '#efebe255'); arc(R - 5, at(max * 0.9, max), a1, 18, '#d8311f');
    f.textAlign = 'center'; f.textBaseline = 'middle'; f.font = '700 40px Barlow, sans-serif';
    for (let r = 0; r <= top(max); r += 250) { const a = at(r, max), c = Math.cos(a), n = Math.sin(a), big = r % 1000 === 0, L = big ? 32 : r % 500 === 0 ? 22 : 13; f.strokeStyle = r >= max * 0.9 && !big ? '#ffb7aa' : '#efebe2'; f.lineWidth = big ? 6 : 3; f.beginPath(); f.moveTo(cx + c * (R + 5), cy + n * (R + 5)); f.lineTo(cx + c * (R + 5 - L), cy + n * (R + 5 - L)); f.stroke(); if (big) { f.fillStyle = r >= max * 0.9 ? '#ff7a63' : '#efebe2'; f.fillText(r / 1000, cx + c * (R - 53), cy + n * (R - 53)); } }
  }
  function drawDash(dt, s, max) {
    if (max !== faceMax) { drawFace(max); lastRpm = -1; } needle += ((s.rpm || 0) - needle) * (1 - Math.exp(-dt * 28)); if (Math.abs(needle - lastRpm) < 3 && lastRpm >= 0) return; lastRpm = needle;
    const a = at(needle, max), c = Math.cos(a), n = Math.sin(a), hot = needle > max * 0.9, tri = (r0, r1, w0, w1, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(cx + c * r0 - n * w0, cy + n * r0 + c * w0); g.lineTo(cx + c * r1 - n * w1, cy + n * r1 + c * w1); g.lineTo(cx + c * r1 + n * w1, cy + n * r1 - c * w1); g.lineTo(cx + c * r0 + n * w0, cy + n * r0 - c * w0); g.fill(); };
    g.clearRect(0, 0, 600, 500); g.drawImage(dialFace, 0, 0); g.lineCap = 'butt'; g.lineWidth = 8; g.strokeStyle = hot ? '#ff5a3d' : '#f2a516'; g.beginPath(); g.arc(cx, cy, R + 12, a0, a); g.stroke();
    tri(R - 68, R + 8, 9, 3, '#000a'); tri(R - 70, R + 6, 7, 2, hot ? '#ff5a3d' : '#ff8a1e');
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = hot ? '#ff7a63' : '#efebe2'; g.font = '600 34px Barlow, sans-serif'; g.fillText(`${num(Math.round(needle / 10) * 10)} d/dk`, cx, 414);
  }
  let slowClock = 0;
  return {
    progress(p) { load.style.setProperty('--p', p); },
    toast(t, heavy) { if ([...toasts.children].some((x) => x.textContent === t)) return; const head = t.split(':')[0]; if (t.includes(':')) for (const x of [...toasts.children]) if (x.textContent.startsWith(head + ':')) x.remove(); const p = el('p', heavy ? 'agir' : '', ''); p.textContent = t; toasts.prepend(p); while (toasts.children.length > 5) toasts.lastChild.remove(); setTimeout(() => p.remove(), 3800); },
    slow(v, paused) { slow.textContent = paused ? 'Duraklatıldı' : v === 1 ? '' : `Ağır çekim ×${num(v, 2)}`; },
    open(v) { document.body.dataset.menu = v ? 'acik' : ''; if (v) tabs[shown].b.focus({ preventScroll: true }); else document.activeElement?.blur(); },
    reflect(name, v) { const b = menu.querySelector(`[data-sec="${name}"] [data-v="${v}"]`); if (b) press(b); },
    // zones: parça -> 0..1, wheels: [{attached, burst, temp}]
    update(dt, s, { maxRpm, zones, wheels, peakG, damage }) {
      drawDash(dt, s, maxRpm); spd.textContent = Math.abs(s.speed * 3.6).toFixed(0); gear.textContent = s.stalled || !s.ignition ? 'Kapalı' : s.gearLabel;
      const L = [s.abs, s.tc, s.esc, s.input.handbrake > 0.5, s.engineDamage > 0.15 || s.coolant > 115]; lamps.forEach((l, i) => { l.className = L[i] ? (i === 4 ? 'kotu' : 'yan') : ''; });
      if ((slowClock -= dt) > 0) return; slowClock = 0.12;
      for (const p of paths) { p.setAttribute('fill', colour(zones[p.dataset.z] || 0)); } tyres.forEach((t, i) => { const w = wheels[i]; t.setAttribute('fill', !w.attached ? 'none' : w.burst ? '#d8311f' : w.temp > 450 ? '#ee7b2c' : '#e9e6dd'); t.setAttribute('stroke', w.attached ? 'none' : '#d8311f'); t.setAttribute('stroke-width', 2); });
      dl.innerHTML = `<dt>Yana</dt><dd>${num(Math.abs(s.g[1]), 1)} g</dd><dt>En sert darbe</dt><dd>${num(peakG)} g</dd><dt>Motor suyu</dt><dd>${num(s.coolant)} °C</dd><dt>Fren</dt><dd>${num(Math.max(...s.brakeTemp))} °C</dd><dt>Hasar</dt><dd>${damage}</dd>`;
    },
  };
}
