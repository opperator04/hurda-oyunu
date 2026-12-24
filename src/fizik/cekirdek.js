// Yumuşak gövde çekirdeği: düğümler (kütle), kirişler (yay + sönüm, kalıcı bükülme, kopma),
// düğüm-zemin, düğüm-engel, kenar-direk ve araçlar arası düğüm-üçgen teması, fırça lastik.
// Adım: 1/2000 s, yarı örtük Euler. Adım içinde bellek ayrılmaz.
export const DT = 1 / 2000;
const REFRESH = 8;                       // yakın çevre listesi kaç adımda bir yenilenir
const REACH = 0.45;
const CREEP = 600 * DT;
export const BEAM = { NORMAL: 0, SUPPORT: 1, BOUNDED: 2, HYDRO: 3 };

export function createBody(def, id = 0) {
  const n = def.nodes.length, bn = def.beams.length, tn = def.tris ? def.tris.length : 0;
  const b = {
    id, def, n, bn, tn, kind: def.kind,
    p: new Float64Array(n * 3), v: new Float64Array(n * 3), f: new Float64Array(n * 3), q: new Float64Array(n * 3),
    m: new Float64Array(n), mu: new Float64Array(n), rad: new Float64Array(n), brad: new Float64Array(n), cn: new Uint16Array(n), cq: new Uint16Array(n), col: new Uint8Array(n),
    A: new Int32Array(bn), B: new Int32Array(bn), type: new Uint8Array(bn), K: new Float64Array(bn), D: new Float64Array(bn),
    L0: new Float64Array(bn), Lr: new Float64Array(bn), Yt: new Float64Array(bn), Yc: new Float64Array(bn), S: new Float64Array(bn),
    hard: new Float64Array(bn), ms: new Float64Array(bn), lo: new Float64Array(bn), hi: new Float64Array(bn), group: new Int32Array(bn), bent: new Uint8Array(bn), alive: new Uint8Array(bn), soft: new Uint8Array(bn), tear: new Float64Array(bn), wear: new Float64Array(bn), pk: new Float64Array(bn), calm: new Float64Array(bn), KD: new Float64Array(bn * 2), AB: new Int32Array(bn * 2),
    T: new Int32Array(tn * 3), triAlive: new Uint8Array(tn),
    gh: new Float64Array(n), ggx: new Float64Array(n), ggz: new Float64Array(n), gs: new Uint8Array(n), near: new Uint8Array(n),
    pairN: new Int32Array(1024), pairS: new Array(1024).fill(null), pairF: new Int8Array(1024), pairs: 0,
    edgeP: new Int32Array(512), edgeS: new Array(512).fill(null), edges: 0,
    box: new Float64Array(6), nearStatics: [], nearCount: 0, wheels: [], still: 0, asleep: false,
    damage: 0, broken: 0, groupsBroken: new Set(), strain: new Float64Array(n), time: 0, maxHit: 0, glass: (def.glass || []).map((g) => ({ ...g, state: 0, rest: g.pairs.map(([i, j]) => { const a = def.nodes[i], c = def.nodes[j]; return Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z); }) })), glassRev: 0, hot: 0, vx: 0, vy: 0, vz: 0,
  };
  def.nodes.forEach((o, i) => {
    b.p[i * 3] = b.q[i * 3] = o.x; b.p[i * 3 + 1] = b.q[i * 3 + 1] = o.y; b.p[i * 3 + 2] = b.q[i * 3 + 2] = o.z;
    b.m[i] = o.m; b.mu[i] = o.mu ?? 0.5; b.rad[i] = o.r ?? 0; b.col[i] = o.col === false ? 0 : 1;
  });
  def.beams.forEach((o, i) => {
    const { a, b: c } = o;
    b.A[i] = a; b.B[i] = c; b.type[i] = o.type || 0; b.K[i] = o.k; b.D[i] = o.d;
    const L = Math.hypot(b.p[a * 3] - b.p[c * 3], b.p[a * 3 + 1] - b.p[c * 3 + 1], b.p[a * 3 + 2] - b.p[c * 3 + 2]);
    b.L0[i] = b.Lr[i] = L * (o.pre ?? 1);
    b.Yt[i] = o.yt ?? Infinity; b.Yc[i] = o.yc ?? b.Yt[i]; b.S[i] = o.s ?? Infinity; b.hard[i] = o.hard ?? 0; b.ms[i] = o.ms ?? 1.6;
    b.lo[i] = o.lo ?? 0; b.hi[i] = o.hi ?? 0; b.group[i] = o.g || 0; b.alive[i] = 1; b.soft[i] = o.soft ? 1 : 0; b.tear[i] = o.tear ?? Infinity;
  });
  if (tn) def.tris.forEach((t, i) => { b.T.set(t, i * 3); b.triAlive[i] = 1; });
  // Direk teması için dış yüzeyin kenarları
  // başka araca karşı teker de katıdır: göbek düğümü lastik yarıçapına yakın bir küre taşır
  b.brad.set(b.rad); for (const w of def.wheels || []) { b.brad[w.a] = b.brad[w.b] = w.radius * 0.82; }
  const seen = new Set(), ed = [];
  for (const t of def.tris || []) for (let k = 0; k < 3; k++) {
    const a = t[k], c = t[(k + 1) % 3], key = a < c ? a * 4096 + c : c * 4096 + a;
    if (!seen.has(key)) { seen.add(key); ed.push(Math.min(a, c), Math.max(a, c)); }
  }
  b.edgeA = Int32Array.from(ed); b.en = ed.length / 2;
  for (const w of def.wheels || []) b.wheels.push({
    ...w, omega: 0, angle: 0, attached: true, burst: false, pressure: 1, ux: 0, uy: 0, load: 0, slip: 0, slipAngle: 0, road: 0, contact: false,
    surface: 0, sliding: 0, heat: 0, h: 0, gx: 0, gz: 0, cx: 0, cy: 0, cz: 0, R: w.radius,
  });
  b.mass = b.m.reduce((a, c) => a + c, 0);
  limitStiffness(b);
  for (let i = 0; i < bn; i++) { b.KD[i * 2] = b.K[i]; b.KD[i * 2 + 1] = b.D[i]; b.AB[i * 2] = b.A[i] * 3; b.AB[i * 2 + 1] = b.B[i] * 3; relax(b, i); }
  return b;
}

// Hızlı yol sınırı: kuvveti bunun altında kalan kiriş ne bükülür ne kopar, bütün denetimler atlanır.
// -1: her adım denetlenir, -2: kopuk
function relax(b, i) { const t = b.type[i]; b.calm[i] = !b.alive[i] ? -2 : (t === 0 || t === 3) && !b.bent[i] && !(b.pk[i] > 0) ? Math.min(0.12 * b.Yt[i], 0.12 * b.Yc[i], b.S[i]) : -1; }

// Açık çözümün kararlı kalması için düğüm başına sertlik ve sönüm bütçesi.
function limitStiffness(b) {
  const k = new Float64Array(b.n), d = new Float64Array(b.n);
  for (let i = 0; i < b.bn; i++) for (const j of [b.A[i], b.B[i]]) { k[j] += b.K[i]; d[j] += b.D[i]; }
  let worst = 0;
  const sk = k.map((s, i) => { const r = (s * DT * DT) / b.m[i]; worst = Math.max(worst, r); return Math.min(1, 0.62 / r); });
  const sd = d.map((s, i) => Math.min(1, 0.5 / ((s * DT) / b.m[i])));
  for (let i = 0; i < b.bn; i++) {
    if (b.type[i] === BEAM.BOUNDED) continue;
    b.K[i] *= Math.min(sk[b.A[i]], sk[b.B[i]]);
    b.D[i] *= Math.min(sd[b.A[i]], sd[b.B[i]]);
  }
  b.stiffnessRatio = worst;
}

export function placeBody(b, x, y, z, yaw, ground) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let lift = 0;
  let sl = null;
  if (ground) { const g = ground.sample(x, z); sl = { gx: g.gx, gz: g.gz, h: g.h }; }
  for (let i = 0; i < b.n; i++) {
    const X = b.q[i * 3], Z = b.q[i * 3 + 2], wx = X * c + Z * s, wz = -X * s + Z * c;
    b.p[i * 3] = x + wx; b.p[i * 3 + 2] = z + wz;
    b.p[i * 3 + 1] = b.q[i * 3 + 1] + (sl ? sl.h + sl.gx * wx + sl.gz * wz : y);
    if (ground && b.col[i]) lift = Math.max(lift, ground.height(x + wx, z + wz) - b.p[i * 3 + 1] + 0.02);
  }
  for (let i = 0; i < b.n; i++) b.p[i * 3 + 1] += lift + (ground ? y : 0);
  b.v.fill(0);
}

// Uyurken ya da sıfırlanınca eski çarpışmadan değer kalmasın
function calm(b) { b.v.fill(0); b.vx = b.vy = b.vz = b.hot = 0; b.cn.fill(0); b.cq.fill(0); }

export function resetBody(b) {
  calm(b); b.f.fill(0); b.maxHit = 0;
  for (let i = 0; i < b.bn; i++) {
    const o = b.def.beams[i];
    b.L0[i] = b.Lr[i]; b.alive[i] = 1; b.bent[i] = 0; b.wear[i] = b.pk[i] = 0; b.Yt[i] = o.yt ?? Infinity; b.Yc[i] = o.yc ?? b.Yt[i]; relax(b, i);
  }
  b.triAlive.fill(1); for (const g of b.glass) g.state = 0; b.glassRev++; b.damage = 0; b.broken = 0; b.groupsBroken.clear(); b.strain.fill(0); b.still = 0; b.asleep = false; b.pairs = b.edges = 0; b.time = 0;
  for (const w of b.wheels) Object.assign(w, { omega: 0, angle: 0, attached: true, burst: false, pressure: 1, ux: 0, uy: 0, R: w.radius, load: 0, heat: 0, road: 0, contact: false, sliding: 0, slip: 0, slipAngle: 0 });
}

export function createWorld(ground, { gravity = 9.81, onBreak = null } = {}) {
  const bodies = [];
  const EV = 96, events = { n: 0, data: new Float32Array(EV * 8) };   // x y z tür güç kayma yüzey gövde
  const world = { bodies, ground, gravity, events, onBreak, step, wind: [0, 0, 0], steps: 0 };
  let least = 0;   // dolu kayıttaki en zayıf darbenin alt sınırı: altındakiler taranmadan elenir
  const event = (x, y, z, type, power, slide, surface, id) => {
    let i = events.n; if (i < EV) least = 0; else if (type <= 1 && power <= least) return;
    if (i >= EV) { // dolunca yalnızca darbe ve sürtünme kayıtları yer açar; kopma, patlama ve cam olayı kaybolmaz
      i = -1; let low = type > 1 ? Infinity : power; for (let k = 0; k < EV; k++) if (events.data[k * 8 + 3] <= 1 && events.data[k * 8 + 4] < low) { low = events.data[k * 8 + 4]; i = k; } if (type <= 1 && low <= power) least = low; if (i < 0) return; } else events.n++;
    const d = events.data; i *= 8;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = type; d[i + 4] = power; d[i + 5] = slide; d[i + 6] = surface; d[i + 7] = id;
  };
  world.event = event;

  /* ---------- kirişler ---------- */
  function beams(b) {
    const { p, v, f, A, B, K, D, L0, Lr, Yt, Yc, S, hard, type, alive, lo, hi, ms, group, strain, bent, pk, calm, KD, AB } = b, soak = b.hot > 0 ? 0.12 : 0.3;   // çarpışma sürerken daha çok enerji yutulur
    for (let i = 0, n = b.bn; i < n; i++) {
      const quiet = calm[i]; if (quiet === -2) continue;
      const a = AB[i * 2], c = AB[i * 2 + 1];
      const dx = p[c] - p[a], dy = p[c + 1] - p[a + 1], dz = p[c + 2] - p[a + 2];
      const L = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, inv = 1 / L;
      const rv = ((v[c] - v[a]) * dx + (v[c + 1] - v[a + 1]) * dy + (v[c + 2] - v[a + 2]) * dz) * inv;
      const e = L - L0[i];
      let fs = KD[i * 2] * e;
      if (fs < quiet && fs > -quiet) {
        const F = (fs + KD[i * 2 + 1] * rv) * inv, x = dx * F, y = dy * F, z = dz * F;
        f[a] += x; f[a + 1] += y; f[a + 2] += z; f[c] -= x; f[c + 1] -= y; f[c + 2] -= z; continue;
      }
      const t = type[i];
      if (t === 0 || t === 3) {
        if (fs > Yt[i]) {
          if (fs > S[i]) { snap(b, i); continue; }
          const dl = (fs - Yt[i]) / K[i];
          L0[i] += dl; fs = Yt[i]; Yt[i] += hard[i] * dl; dent(b, i, dl, strain);
          if (L0[i] > Lr[i] * ms[i] || b.wear[i] > b.tear[i]) { snap(b, i); continue; }
        } else if (fs < -Yc[i]) {
          if (L0[i] > Lr[i] * 0.3) {       // altında ezilen metal sıkışır, artık bükülmez
            const dl = (-Yc[i] - fs) / K[i];
            L0[i] -= dl; fs = -Yc[i]; Yc[i] += hard[i] * dl; dent(b, i, dl, strain);
            if (b.wear[i] > b.tear[i]) { snap(b, i); continue; }
          }
        } else if (fs > S[i]) { snap(b, i); continue; }
        else if (bent[i]) {                  // bükülmüş sac yaylanmaz: kalan gerilim hızla söner
          const Y = fs > 0 ? 0.15 * Yt[i] : -0.15 * Yc[i];
          if (fs > 0 ? fs > Y : fs < Y) { L0[i] += ((fs - Y) / K[i]) * CREEP; }
        }
      } else if (t === 1) {                 // yalnız basınç
        if (fs > 0) continue;
        if (fs < -Yc[i] && L0[i] > Lr[i] * 0.3) { L0[i] -= (-Yc[i] - fs) / K[i]; fs = -Yc[i]; }
      } else {                              // amortisör: yay + yön duyarlı sönüm + dayama
        const x = L - Lr[i];
        let F = K[i] * e + (rv < 0 ? D[i] * 0.6 : D[i]) * rv;
        if (x < -lo[i]) F += (x + lo[i]) * 9 * K[i] + rv * D[i]; else if (x > hi[i]) F += (x - hi[i]) * 9 * K[i] + rv * D[i];
        if (F > S[i] || F < -S[i]) { snap(b, i); continue; }
        F *= inv;
        f[a] += dx * F; f[a + 1] += dy * F; f[a + 2] += dz * F; f[c] -= dx * F; f[c + 1] -= dy * F; f[c + 2] -= dz * F;
        continue;
      }
      if (t !== 3 && !b.soft[i]) {           // aşırı yükten dönen metal enerjiyi geri vermez: boşalırken sekiz kat dik iner, farkı kalıcı kayma olur
        const g = fs > 0 ? fs : -fs, Y = soak * (fs > 0 ? Yt[i] : Yc[i]);
        if (g > Y && g < pk[i]) { const go = Math.min(7 * (pk[i] - g), g - Y); L0[i] += (fs > 0 ? go : -go) / K[i]; fs += fs > 0 ? -go : go; pk[i] = g - go; } else pk[i] = g > Y ? g : 0;
        if (!bent[i]) relax(b, i);
      }
      const F = (fs + D[i] * rv) * inv;
      f[a] += dx * F; f[a + 1] += dy * F; f[a + 2] += dz * F;
      f[c] -= dx * F; f[c + 1] -= dy * F; f[c + 2] -= dz * F;
    }
  }
  function dent(b, i, dl, strain) {
    const s = dl / b.Lr[i];
    strain[b.A[i]] += s; strain[b.B[i]] += s; b.damage += dl; b.bent[i] = 1; b.calm[i] = -1; b.wear[i] += s;
  }
  function snap(b, i) {
    if (!b.alive[i]) return;
    b.alive[i] = 0; b.calm[i] = -2; b.broken++;
    const g = b.group[i];
    if (g && !b.soft[i] && !b.groupsBroken.has(g)) {
      b.groupsBroken.add(g);
      for (let k = 0; k < b.bn; k++) if (b.group[k] === g) { b.alive[k] = 0; b.calm[k] = -2; }
      const a = b.A[i] * 3;
      event(b.p[a], b.p[a + 1], b.p[a + 2], 2, 1, 0, 0, b.id);
      world.onBreak?.(b, g);
    }
  }
  // Camlar: çerçevesi çarpılınca temperli cam dağılır (2), lamine ön cam önce çatlar (1), çok açılırsa düşer
  function panes(b) {
    const p = b.p;
    for (const g of b.glass) {
      if (g.state === 2) continue; let e = 0;
      for (let k = 0; k < g.pairs.length; k++) { const i = g.pairs[k][0] * 3, j = g.pairs[k][1] * 3, L = Math.sqrt((p[i] - p[j]) ** 2 + (p[i + 1] - p[j + 1]) ** 2 + (p[i + 2] - p[j + 2]) ** 2); e = Math.max(e, Math.abs(L / g.rest[k] - 1)); }
      const s = g.lam ? (e > 0.34 ? 2 : e > 0.012 ? 1 : 0) : e > 0.022 ? 2 : 0; if (s <= g.state) continue;
      g.state = s; b.glassRev++; const v = b.v, i = g.pairs[0][0] * 3, j = g.pairs[0][1] * 3;
      event((p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2, (p[i + 2] + p[j + 2]) / 2, 5, s === 2 ? g.area : 0.1, Math.sqrt(v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2), 10, b.id);
    }
  }
  world.breakGroup = (b, g) => { for (let k = 0; k < b.bn; k++) if (b.group[k] === g && b.alive[k] && !b.soft[k]) { snap(b, k); return true; } return false; };

  /* ---------- yakın çevre ---------- */
  function refresh(b) {
    const { p, box } = b;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0, k = 0; i < b.n; i++, k += 3) {
      const x = p[k], y = p[k + 1], z = p[k + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      const g = ground.sample(x, z);
      b.gh[i] = g.h - g.gx * x - g.gz * z; b.ggx[i] = g.gx; b.ggz[i] = g.gz;
      b.near[i] = b.col[i] && y - g.h < REACH + b.rad[i] ? 1 : 0;
      if (b.near[i]) b.gs[i] = ground.surface(x, z);
    }
    box[0] = x0; box[1] = y0; box[2] = z0; box[3] = x1; box[4] = y1; box[5] = z1;
    b.nearCount = ground.query(x0 - 0.6, y0 - 0.6, z0 - 0.6, x1 + 0.6, y1 + 0.6, z1 + 0.6, b.nearStatics);
    const old = b.pairs; let c = 0;
    // Eski çiftlerin giriş yüzü korunur: ince engelin öbür yanına geçmeyi önler.
    const on = world._on, os = world._os, of = world._of;
    for (let i = 0; i < old; i++) { on[i] = b.pairN[i]; os[i] = b.pairS[i]; of[i] = b.pairF[i]; }
    let ec = 0;
    for (let s = 0; s < b.nearCount; s++) {
      const o = b.nearStatics[s];
      for (let i = 0; i < b.n && c < 1024; i++) {
        if (!b.col[i]) continue;
        const r = REACH + b.rad[i];
        const dx = p[i * 3] - o.x, dy = p[i * 3 + 1] - o.y, dz = p[i * 3 + 2] - o.z;
        let near;
        if (o.cyl) near = Math.abs(dy) < o.hy + r && dx * dx + dz * dz < (o.r + r) * (o.r + r);
        else { const m = o.m; near = Math.abs(m[0] * dx + m[3] * dy + m[6] * dz) < o.hx + r && Math.abs(m[1] * dx + m[4] * dy + m[7] * dz) < o.hy + r && Math.abs(m[2] * dx + m[5] * dy + m[8] * dz) < o.hz + r; }
        if (!near) continue;
        let face = 0;
        for (let k = 0; k < old; k++) if (on[k] === i && os[k] === o) { face = of[k]; break; }
        b.pairN[c] = i; b.pairS[c] = o; b.pairF[c] = face; c++;
      }
      if (o.cyl && o.r < 0.8) for (let e = 0; e < b.en && ec < 512; e++) {
        const i = b.edgeA[e * 2] * 3, j = b.edgeA[e * 2 + 1] * 3, r = o.r + REACH;
        if (Math.min(p[i], p[j]) - o.x > r || o.x - Math.max(p[i], p[j]) > r || Math.min(p[i + 2], p[j + 2]) - o.z > r || o.z - Math.max(p[i + 2], p[j + 2]) > r) continue;
        b.edgeP[ec] = e; b.edgeS[ec] = o; ec++;
      }
    }
    b.pairs = c; b.edges = ec;
  }
  world._on = new Int32Array(1024); world._os = new Array(1024); world._of = new Int8Array(1024);

  // Düğüme temas kuvveti: n dış normal, depth giriş, mu sürtünme. Hız sınırlı Coulomb.
  function push(b, i, nx, ny, nz, depth, mu, surface) {
    const k = i * 3, { v, f, m } = b, M = m[i];
    const vx = v[k], vy = v[k + 1], vz = v[k + 2], vn = vx * nx + vy * ny + vz * nz;
    let N = M * (depth * 5.0e5 - vn * (vn < 0 ? 700 : 260));
    if (N <= 0) return;
    if (vn > 0) N /= 1 + vn * 7;               // ezilen yüzey geri itmez: çarpan araç duvardan sekmez
    const cap = M * 5.5e4; if (N > cap) N = cap;
    const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, vt = Math.sqrt(tx * tx + ty * ty + tz * tz);
    let T = 0;
    if (vt > 1e-6) { T = Math.min(mu * N, M * vt * 500) / vt; }
    f[k] += nx * N - tx * T; f[k + 1] += ny * N - ty * T; f[k + 2] += nz * N - tz * T;
    if (N > b.maxHit) b.maxHit = N; if (vn < -3) b.hot = 1000;
    if (vn < -1.2 || (vt > 2.5 && N > M * 25)) {
      if (vn < -1.2) event(b.p[k], b.p[k + 1], b.p[k + 2], 0, -vn * M, vt, surface, b.id);
      else if ((world.steps + i) % 24 === 0) event(b.p[k], b.p[k + 1], b.p[k + 2], 1, N, vt, surface, b.id);
    }
  }

  function contacts(b) {
    const { p, near, gh, ggx, ggz, rad, mu, gs } = b;
    for (let i = 0, k = 0, n = b.n; i < n; i++, k += 3) {
      if (!near[i]) continue;
      const gx = ggx[i], gz = ggz[i], d = gh[i] + gx * p[k] + gz * p[k + 2] - p[k + 1];
      const c = 1 / Math.sqrt(1 + gx * gx + gz * gz), depth = d * c + rad[i];
      if (depth > 0) push(b, i, -gx * c, c, -gz * c, depth, mu[i] * ground.mu[gs[i]] * 1.2, gs[i]);
    }
    for (let e = 0; e < b.pairs; e++) {
      const i = b.pairN[e], o = b.pairS[e], k = i * 3, r = rad[i];
      const dx = p[k] - o.x, dy = p[k + 1] - o.y, dz = p[k + 2] - o.z;
      if (o.cyl) {
        const s = Math.sqrt(dx * dx + dz * dz) + 1e-9, side = o.r + r - s, top = o.hy + r - Math.abs(dy);
        if (side <= 0) { b.pairF[e] = 1; continue; }
        if (top <= 0) { b.pairF[e] = 2; continue; }
        if (b.pairF[e] === 2 || (b.pairF[e] === 0 && top < side)) push(b, i, 0, Math.sign(dy), 0, top, mu[i] * o.mu, 10);
        else push(b, i, dx / s, 0, dz / s, side, mu[i] * o.mu, 10);
        continue;
      }
      const m = o.m;
      const lx = m[0] * dx + m[3] * dy + m[6] * dz, ly = m[1] * dx + m[4] * dy + m[7] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz;
      const sx = Math.abs(lx) - o.hx - r, sy = Math.abs(ly) - o.hy - r, sz = Math.abs(lz) - o.hz - r;
      const w = sx > sy ? (sx > sz ? 0 : 2) : (sy > sz ? 1 : 2), sm = w === 0 ? sx : w === 1 ? sy : sz;
      if (sm >= 0) { b.pairF[e] = w === 0 ? (lx > 0 ? 1 : -1) : w === 1 ? (ly > 0 ? 2 : -2) : (lz > 0 ? 3 : -3); continue; }
      let face = b.pairF[e]; if (!face) face = b.pairF[e] = w === 0 ? (lx > 0 ? 1 : -1) : w === 1 ? (ly > 0 ? 2 : -2) : (lz > 0 ? 3 : -3);
      const a = Math.abs(face) - 1, sg = face > 0 ? 1 : -1;
      const depth = a === 0 ? o.hx + r - sg * lx : a === 1 ? o.hy + r - sg * ly : o.hz + r - sg * lz;
      push(b, i, m[a] * sg, m[a + 3] * sg, m[a + 6] * sg, Math.min(depth, 0.3), mu[i] * o.mu, 10);
    }
    // İnce direkler düğümlerin arasından geçemez: yüzey kenarlarıyla temas
    for (let e = 0; e < b.edges; e++) {
      const o = b.edgeS[e], E = b.edgeP[e] * 2, i = b.edgeA[E], j = b.edgeA[E + 1], a = i * 3, c = j * 3;
      const ex = p[c] - p[a], ez = p[c + 2] - p[a + 2], l2 = ex * ex + ez * ez + 1e-9;
      let t = ((o.x - p[a]) * ex + (o.z - p[a + 2]) * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const y = p[a + 1] + (p[c + 1] - p[a + 1]) * t; if (Math.abs(y - o.y) > o.hy) continue;
      const nx = p[a] + ex * t - o.x, nz = p[a + 2] + ez * t - o.z, s = Math.sqrt(nx * nx + nz * nz) + 1e-9;
      if (s >= o.r) continue;
      share(b, i, j, 1 - t, t, nx / s, nz / s, o.r - s, o.mu * 0.5, p[a] + ex * t, y, p[a + 2] + ez * t);
    }
  }
  function share(b, i, j, wi, wj, nx, nz, depth, mu, x, y, z) {
    const { v, f, m } = b, a = i * 3, c = j * 3, M = Math.min(m[i], m[j]);
    const vx = v[a] * wi + v[c] * wj, vy = v[a + 1] * wi + v[c + 1] * wj, vz = v[a + 2] * wi + v[c + 2] * wj, vn = vx * nx + vz * nz;
    let N = M * (depth * 4e5 - vn * 420); if (N <= 0) return; if (vn > 0) N /= 1 + vn * 7; N = Math.min(N, M * 6e4);
    const tx = vx - vn * nx, tz = vz - vn * nz, vt = Math.sqrt(tx * tx + vy * vy + tz * tz) + 1e-9, T = Math.min(mu * N, M * vt * 300) / vt;
    const fx = nx * N - tx * T, fy = -vy * T, fz = nz * N - tz * T;
    f[a] += fx * wi; f[a + 1] += fy * wi; f[a + 2] += fz * wi; f[c] += fx * wj; f[c + 1] += fy * wj; f[c + 2] += fz * wj;
    if (vn < -1.2) event(x, y, z, 0, -vn * M, vt, 10, b.id);
  }

  /* ---------- araçlar arası: düğüm-üçgen ---------- */
  const PAIR = 16000, pA = new Array(256), pB = new Array(256), pStart = new Int32Array(257), pn = new Int32Array(PAIR), pt = new Int32Array(PAIR);
  const nearby = new Int32Array(4096), spot = new Float64Array(4096 * 4); let pairBodies = 0;
  // Yakın düğümler üç eksende dilimlere işaretlenir (dilim başına bit dizisi); üçgen yalnız kendi dilimlerindekilere bakar
  const BIN = 24, bits = new Int32Array(3 * BIN * 128), lowOf = [0, 0, 0], per = [0, 0, 0], bin = (k, x) => { const i = Math.floor((x - lowOf[k]) * per[k]); return i < 0 ? 0 : i >= BIN ? BIN - 1 : i; };
  function slice(near, x0, x1, y0, y1, z0, z1) {
    lowOf[0] = x0; lowOf[1] = y0; lowOf[2] = z0; per[0] = BIN / (x1 - x0 + 1e-6); per[1] = BIN / (y1 - y0 + 1e-6); per[2] = BIN / (z1 - z0 + 1e-6); bits.fill(0);
    for (let u = 0; u < near; u++) { const q = u * 4, w = spot[q + 3], word = u >> 5, bit = 1 << (u & 31); for (let k = 0; k < 3; k++) { const c = spot[q + k], h = bin(k, c + w); for (let i = bin(k, c - w); i <= h; i++) bits[(k * BIN + i) * 128 + word] |= bit; } }
  }
  function broad() {
    pairBodies = 0; let c = 0;
    for (const a of bodies) for (const b of bodies) {
      if (a === b || !b.tn || (a.asleep && b.asleep) || pairBodies >= 256) continue;
      const x = a.box, y = b.box, g = 0.3 + REFRESH * DT * Math.sqrt((a.vx - b.vx) ** 2 + (a.vy - b.vy) ** 2 + (a.vz - b.vz) ** 2), gap = g - 0.2;   // hızlı yaklaşan araçlar iki yenileme arasında kaçmasın
      if (x[0] > y[3] + g || x[3] < y[0] - g || x[1] > y[4] + g || x[4] < y[1] - g || x[2] > y[5] + g || x[5] < y[2] - g) continue;
      wake(a); wake(b);
      pStart[pairBodies] = c; pA[pairBodies] = a; pB[pairBodies] = b;
      const P = a.p, Q = b.p, T = b.T; let near = 0, X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
      for (let s = 0, e = 0; s < a.n; s++, e += 3) {
        const w = a.brad[s] + g; if ((a.col[s] || a.brad[s]) && P[e] > y[0] - w && P[e] < y[3] + w && P[e + 1] > y[1] - w && P[e + 1] < y[4] + w && P[e + 2] > y[2] - w && P[e + 2] < y[5] + w) {
          const r = a.brad[s], q = near * 4, px = P[e], py = P[e + 1], pz = P[e + 2]; spot[q] = px; spot[q + 1] = py; spot[q + 2] = pz; spot[q + 3] = r; nearby[near++] = s;
          if (px - r < X0) X0 = px - r; if (px + r > X1) X1 = px + r; if (py - r < Y0) Y0 = py - r; if (py + r > Y1) Y1 = py + r; if (pz - r < Z0) Z0 = pz - r; if (pz + r > Z1) Z1 = pz + r;
        }
      }
      if (near) slice(near, X0, X1, Y0, Y1, Z0, Z1); const words = (near + 31) >> 5;
      for (let t = 0; t < b.tn && c < PAIR; t++) {
        if (!b.triAlive[t]) continue;
        const i = T[t * 3] * 3, j = T[t * 3 + 1] * 3, k = T[t * 3 + 2] * 3;
        const x0 = Math.min(Q[i], Q[j], Q[k]) - g, x1 = Math.max(Q[i], Q[j], Q[k]) + g; if (x1 < X0 || x0 > X1) continue;
        const z0 = Math.min(Q[i + 2], Q[j + 2], Q[k + 2]) - g, z1 = Math.max(Q[i + 2], Q[j + 2], Q[k + 2]) + g; if (z1 < Z0 || z0 > Z1) continue;
        const y0 = Math.min(Q[i + 1], Q[j + 1], Q[k + 1]) - g, y1 = Math.max(Q[i + 1], Q[j + 1], Q[k + 1]) + g; if (y1 < Y0 || y0 > Y1) continue;
        const ax = Q[j] - Q[i], ay = Q[j + 1] - Q[i + 1], az = Q[j + 2] - Q[i + 2], bx = Q[k] - Q[i], by = Q[k + 1] - Q[i + 1], bz = Q[k + 2] - Q[i + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9; nx /= nl; ny /= nl; nz /= nl; const off = nx * Q[i] + ny * Q[i + 1] + nz * Q[i + 2];
        const slack = -0.02 - gap * Math.sqrt(Math.max(ax * ax + ay * ay + az * az, bx * bx + by * by + bz * bz, (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2)) / nl;
        const bx0 = bin(0, x0) * 128, bx1 = bin(0, x1) * 128, by0 = (BIN + bin(1, y0)) * 128, by1 = (BIN + bin(1, y1)) * 128, bz0 = (2 * BIN + bin(2, z0)) * 128, bz1 = (2 * BIN + bin(2, z1)) * 128;
        for (let word = 0; word < words && c < PAIR; word++) {
          let mx = 0, my = 0, mz = 0; for (let h = bx0; h <= bx1; h += 128) mx |= bits[h + word]; if (!mx) continue; for (let h = bz0; h <= bz1; h += 128) mz |= bits[h + word]; mz &= mx; if (!mz) continue; for (let h = by0; h <= by1; h += 128) my |= bits[h + word];
          for (let m = my & mz; m; m &= m - 1) {
          const u = word * 32 + 31 - Math.clz32(m & -m), q = u * 4, w = spot[q + 3], px = spot[q], pz = spot[q + 2]; if (px + w < x0 || px - w > x1 || pz + w < z0 || pz - w > z1) continue; const py = spot[q + 1]; if (py + w < y0 || py - w > y1) continue;
          const dist = nx * px + ny * py + nz * pz - off; if (dist > gap + w || dist < -gap - 0.25) continue;   // düzlemden uzak
          const rx = px - Q[i], ry = py - Q[i + 1], rz = pz - Q[i + 2];
          const wc = ((ay * rz - az * ry) * nx + (az * rx - ax * rz) * ny + (ax * ry - ay * rx) * nz) / nl, wb = ((ry * bz - rz * by) * nx + (rz * bx - rx * bz) * ny + (rx * by - ry * bx) * nz) / nl;
          if (wb < slack || wc < slack || 1 - wb - wc < slack) continue;   // üçgenin yanından uzak
          pn[c] = nearby[u]; pt[c] = t; if (++c >= PAIR) break;
          }
        }
      }
      pairBodies++;
    }
    pStart[pairBodies] = c;
  }
  function wake(b) { if (b.asleep) { b.asleep = false; b.still = 0; refresh(b); wheelRefresh(b); } }
  world.wake = wake;
  function bodyContacts() {
    for (const b of bodies) if (!b.asleep) { const t = b.cq; b.cq = b.cn; b.cn = t; t.fill(0); }
    for (let q = 0; q < pairBodies; q++) {
      const a = pA[q], b = pB[q], P = a.p, Q = b.p, U = a.v, V = b.v, F = a.f, G = b.f;
      const rel = Math.sqrt((a.vx - b.vx) ** 2 + (a.vy - b.vy) ** 2 + (a.vz - b.vz) ** 2), kn = 2.2e5 * Math.min(1, 0.2 + rel * 0.5), loud = rel > 0.7, deep = 0.2 + rel * 0.003, top = 5e4 + rel * 1200;   // kenetlenip duran araçlar titremesin
      // çiftler üçgene göre sıralıdır: üçgenin düzlemi adımda bir kez hesaplanır
      let last = -1, ia = 0, ib = 0, ic = 0, i = 0, j = 0, k = 0, e1x = 0, e1y = 0, e1z = 0, e2x = 0, e2y = 0, e2z = 0, NX = 0, NY = 0, NZ = 0, A2 = 0, il = 0;
      for (let c = pStart[q]; c < pStart[q + 1]; c++) {
        const s = pn[c], e = s * 3;
        if (pt[c] !== last) {
          last = pt[c]; const t = last * 3; ia = b.T[t]; ib = b.T[t + 1]; ic = b.T[t + 2]; i = ia * 3; j = ib * 3; k = ic * 3;
          e1x = Q[j] - Q[i]; e1y = Q[j + 1] - Q[i + 1]; e1z = Q[j + 2] - Q[i + 2]; e2x = Q[k] - Q[i]; e2y = Q[k + 1] - Q[i + 1]; e2z = Q[k + 2] - Q[i + 2];
          NX = e1y * e2z - e1z * e2y; NY = e1z * e2x - e1x * e2z; NZ = e1x * e2y - e1y * e2x; A2 = NX * NX + NY * NY + NZ * NZ; il = 1 / Math.sqrt(A2);
        }
        if (A2 < 1e-10) continue; let nx = NX, ny = NY, nz = NZ;
        const rx = P[e] - Q[i], ry = P[e + 1] - Q[i + 1], rz = P[e + 2] - Q[i + 2];
        const dist = (rx * nx + ry * ny + rz * nz) * il, r = a.brad[s] + 0.015, depth = r - dist;
        if (depth <= 0 || depth > r + deep) continue;
        // ağırlık merkezi koordinatları
        const wc = ((e1y * rz - e1z * ry) * nx + (e1z * rx - e1x * rz) * ny + (e1x * ry - e1y * rx) * nz) / A2;
        const wb = ((ry * e2z - rz * e2y) * nx + (rz * e2x - rx * e2z) * ny + (rx * e2y - ry * e2x) * nz) / A2, wa = 1 - wb - wc;
        if (wa < -0.02 || wb < -0.02 || wc < -0.02) continue;
        nx *= il; ny *= il; nz *= il;
        const vx = U[e] - V[i] * wa - V[j] * wb - V[k] * wc, vy = U[e + 1] - V[i + 1] * wa - V[j + 1] * wb - V[k + 1] * wc, vz = U[e + 2] - V[i + 2] * wa - V[j + 2] * wb - V[k + 2] * wc;
        const vn = vx * nx + vy * ny + vz * nz, M = Math.min(a.m[s], b.m[ia], b.m[ib], b.m[ic]);
        let N = M * (Math.min(depth, 0.12) * kn - vn * 420); if (N <= 0) continue; if (vn > 0) N /= 1 + vn * 7; N = Math.min(N, M * top);
        a.cn[s]++; b.cn[ia]++; b.cn[ib]++; b.cn[ic]++; const crowd = Math.max(a.cq[s], b.cq[ia], b.cq[ib], b.cq[ic]); if (crowd > 4) N *= 4 / crowd;   // üst üste binen temaslar kuvveti katlamasın
        const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, vt = Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-9, T = Math.min(0.4 * N, M * vt * 300) / vt;
        const fx = nx * N - tx * T, fy = ny * N - ty * T, fz = nz * N - tz * T;
        F[e] += fx; F[e + 1] += fy; F[e + 2] += fz;
        G[i] -= fx * wa; G[i + 1] -= fy * wa; G[i + 2] -= fz * wa; G[j] -= fx * wb; G[j + 1] -= fy * wb; G[j + 2] -= fz * wb; G[k] -= fx * wc; G[k + 1] -= fy * wc; G[k + 2] -= fz * wc;
        if (N > a.maxHit) a.maxHit = N; if (N > b.maxHit) b.maxHit = N; if (vn < -3) a.hot = b.hot = 1000;
        if (!loud) continue;
        if (vn < -1.2) event(P[e], P[e + 1], P[e + 2], 0, -vn * M, vt, 11, a.id);
        else if (vt > 2.5 && (world.steps + s) % 24 === 0) event(P[e], P[e + 1], P[e + 2], 1, N, vt, 11, a.id);
      }
    }
  }

  /* ---------- lastik ---------- */
  function wheelRefresh(b) {
    const { p } = b;
    for (const w of b.wheels) {
      const a = w.a * 3, c = w.b * 3, x = (p[a] + p[c]) / 2, z = (p[a + 2] + p[c + 2]) / 2;
      const g = ground.sample(x, z); w.h = g.h - g.gx * x - g.gz * z; w.gx = g.gx; w.gz = g.gz; w.surface = ground.surface(x, z);
    }
  }
  function wheelContact(b, w, px, py, pz, nx, ny, nz, depth, mu, rr, main, part) {
    // p temas noktası, n normal. Kuvvet göbeğe, eksene dik moment iki aks düğümüne çift olarak gider.
    const { p, v, f } = b, a = w.a * 3, c = w.b * 3;
    let ax = p[c] - p[a], ay = p[c + 1] - p[a + 1], az = p[c + 2] - p[a + 2]; const len = Math.sqrt(ax * ax + ay * ay + az * az) + 1e-9;
    ax /= len; ay /= len; az /= len;
    const cx = (p[a] + p[c]) / 2, cy = (p[a + 1] + p[c + 1]) / 2, cz = (p[a + 2] + p[c + 2]) / 2;
    const vx = (v[a] + v[c]) / 2, vy = (v[a + 1] + v[c + 1]) / 2, vz = (v[a + 2] + v[c + 2]) / 2;
    // aksın dönüşünden gelen açısal hız (eksene dik)
    const dx = (v[c] - v[a]) / len, dy = (v[c + 1] - v[a + 1]) / len, dz = (v[c + 2] - v[a + 2]) / len;
    const ox = ay * dz - az * dy, oy = az * dx - ax * dz, oz = ax * dy - ay * dx;
    const rx = px - cx, ry = py - cy, rz = pz - cz;
    const ux = vx + oy * rz - oz * ry, uy = vy + oz * rx - ox * rz, uz = vz + ox * ry - oy * rx;
    const vn = ux * nx + uy * ny + uz * nz;
    const kt = (w.burst ? 9e5 : w.k * (0.35 + 0.65 * w.pressure)) * part;
    let N = kt * depth - w.d * part * vn; if (N <= 0) return 0; if (part < 1 && vn > 0 && ny < 0.5) N /= 1 + vn * 5;   // duvara çarpan lastik geri fırlatmaz
    const cap = w.maxLoad * part; if (N > cap) N = cap;
    // ileri = eksen x normal
    let fx = ay * nz - az * ny, fy = az * nx - ax * nz, fz = ax * ny - ay * nx; const fl = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (fl < 0.2) {                           // yanağından sürtünüyor
      const tx = ux - vn * nx, ty = uy - vn * ny, tz = uz - vn * nz, vt = Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-9, T = Math.min(0.6 * N, 6 * vt * 300) / vt;
      apply(f, a, c, ax, ay, az, len, rx, ry, rz, nx * N - tx * T, ny * N - ty * T, nz * N - tz * T); return N;
    }
    fx /= fl; fy /= fl; fz /= fl;
    const lx = ny * fz - nz * fy, ly = nz * fx - nx * fz, lz = nx * fy - ny * fx;   // yan = n x ileri (sola)
    const vf = ux * fx + uy * fy + uz * fz, vl = ux * lx + uy * ly + uz * lz, R = w.R;
    const sx = w.omega * R - vf, sy = -vl;
    let Fx, Fy;
    const load = N / (w.nominal * part), m0 = mu * w.grip * (w.burst ? 0.55 : 1) * Math.max(0.55, 1.06 - 0.07 * load);
    if (main) {
      const sig = 0.32, vr = Math.max(Math.abs(w.omega * R), Math.abs(vf)), dt = DT;
      const rel = 1 / (1 + (vr / sig) * dt);
      w.ux = (w.ux + sx * dt) * rel; w.uy = (w.uy + sy * dt) * rel;
      const Cx = (w.cx0 * m0) / sig, Cy = (w.cy0 * m0) / sig;       // yük başına
      let qx = w.ux * Cx / m0, qy = w.uy * Cy / m0, q = Math.sqrt(qx * qx + qy * qy) + 1e-9;
      if (q > 9) { w.ux *= 9 / q; w.uy *= 9 / q; qx *= 9 / q; qy *= 9 / q; q = 9; }
      const g = Math.sin(1.46 * Math.atan(q * 0.685)) / q;
      const slow = Math.exp(-vr * 0.7);        // dururken bıraktığı yerde kalması için sönüm
      Fx = m0 * N * g * qx + sx * 1400 * slow; Fy = m0 * N * g * qy + sy * 1400 * slow;
      const tot = Math.sqrt(Fx * Fx + Fy * Fy), lim = m0 * N; if (tot > lim) { Fx *= lim / tot; Fy *= lim / tot; }
      const pv = Math.max(vr, 1);
      w.slip = sx / pv; w.slipAngle = Math.atan2(sy, Math.max(Math.abs(vf), 1));
      w.sliding = q > 2.4 ? Math.sqrt(sx * sx + sy * sy) : 0; w.slideForce = lim;
    } else {
      const s = Math.sqrt(sx * sx + sy * sy) + 1e-9, T = Math.min(m0 * N, s * 2500) / s; Fx = sx * T; Fy = sy * T;
    }
    const roll = (rr + (w.burst ? 0.12 : 0)) * N * R * Math.tanh(w.omega * 2);
    w.road += -Fx * R - roll;
    apply(f, a, c, ax, ay, az, len, rx, ry, rz, nx * N + fx * Fx + lx * Fy, ny * N + fy * Fx + ly * Fy, nz * N + fz * Fx + lz * Fy);
    w.contact = true;
    return N;
  }
  function apply(f, a, c, ax, ay, az, len, rx, ry, rz, Fx, Fy, Fz) {
    let mx = ry * Fz - rz * Fy, my = rz * Fx - rx * Fz, mz = rx * Fy - ry * Fx;
    const s = mx * ax + my * ay + mz * az; mx -= s * ax; my -= s * ay; mz -= s * az;
    const gx = (my * az - mz * ay) / len, gy = (mz * ax - mx * az) / len, gz = (mx * ay - my * ax) / len;
    f[a] += Fx / 2 - gx; f[a + 1] += Fy / 2 - gy; f[a + 2] += Fz / 2 - gz;
    f[c] += Fx / 2 + gx; f[c + 1] += Fy / 2 + gy; f[c + 2] += Fz / 2 + gz;
  }
  function wheels(b) {
    const { p, v } = b;
    for (const w of b.wheels) {
      const a = w.a * 3, c = w.b * 3;
      let ax = p[c] - p[a], ay = p[c + 1] - p[a + 1], az = p[c + 2] - p[a + 2]; const len = Math.sqrt(ax * ax + ay * ay + az * az) + 1e-9; ax /= len; ay /= len; az /= len;
      const cx = (p[a] + p[c]) / 2, cy = (p[a + 1] + p[c + 1]) / 2, cz = (p[a + 2] + p[c + 2]) / 2;
      w.road = 0; w.contact = false; w.sliding = 0; let load = 0;
      const R = w.R, hw = w.width * 0.42;
      const nl = 1 / Math.sqrt(1 + w.gx * w.gx + w.gz * w.gz), nx = -w.gx * nl, ny = nl, nz = -w.gz * nl;
      const over = (cy - (w.h + w.gx * cx + w.gz * cz)) * nl;
      let strong = 0;
      if (over < R + 0.15) {
        const s = nx * ax + ny * ay + nz * az; let dx = -(nx - s * ax), dy = -(ny - s * ay), dz = -(nz - s * az); const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dl > 0.25) {
          dx /= dl; dy /= dl; dz /= dl;
          let bump = ground.rough[w.surface];
          if (bump) bump *= Math.sin(cx * 7.3 + Math.sin(cz * 3.1) * 2) * Math.sin(cz * 6.1 + Math.sin(cx * 2.3) * 2) * w.R / 0.38;
          // iki kenarın yük ortalaması tek temas noktasına indirgenir: kamber etkisi kalır, gürültü olmaz
          const dA = R * dl - over + hw * s + bump, dB = R * dl - over - hw * s + bump;
          const eA = dA > 0 ? dA : 0, eB = dB > 0 ? dB : 0, sum = eA + eB;
          if (sum > 0) {
            const off = ((eB - eA) / sum) * hw, depth = sum / 2;
            const N = wheelContact(b, w, cx + dx * (R - depth) + ax * off, cy + dy * (R - depth) + ay * off, cz + dz * (R - depth) + az * off, nx, ny, nz, depth, ground.mu[w.surface], ground.roll[w.surface], true, 1);
            load += N; strong = N;
          }
        } else if (over < w.width / 2) load += wheelContact(b, w, cx - nx * over, cy - ny * over, cz - nz * over, nx, ny, nz, w.width / 2 - over, 0.6, 0.02, false, 1);
      }
      // engeller: en yakın nokta diskin içindeyse temas
      for (let s = 0; s < b.nearCount; s++) {
        const o = b.nearStatics[s], hx = cx - o.x, hy = cy - o.y, hz = cz - o.z, reach = R + 0.2;
        if (Math.abs(hx) > o.ex + reach || Math.abs(hy) > o.ey + reach || Math.abs(hz) > o.ez + reach) continue;
        for (let side = -1; side <= 1; side += 2) {
          const ex = hx + ax * hw * side, ey = hy + ay * hw * side, ez = hz + az * hw * side;
          let qx, qy, qz, inside = false;
          if (o.cyl) {
            const r = Math.sqrt(ex * ex + ez * ez) + 1e-9, k = Math.min(1, o.r / r); qx = ex * k; qz = ez * k; qy = Math.max(-o.hy, Math.min(o.hy, ey)); inside = r < o.r && Math.abs(ey) < o.hy;
            if (inside) { qx = (ex * o.r) / r; qz = (ez * o.r) / r; qy = ey; }
          } else {
            const m = o.m, lx = m[0] * ex + m[3] * ey + m[6] * ez, ly = m[1] * ex + m[4] * ey + m[7] * ez, lz = m[2] * ex + m[5] * ey + m[8] * ez;
            let kx = Math.max(-o.hx, Math.min(o.hx, lx)), ky = Math.max(-o.hy, Math.min(o.hy, ly)), kz = Math.max(-o.hz, Math.min(o.hz, lz));
            inside = kx === lx && ky === ly && kz === lz;
            if (inside) { const ix = o.hx - Math.abs(lx), iy = o.hy - Math.abs(ly), iz = o.hz - Math.abs(lz); if (ix < iy && ix < iz) kx = o.hx * Math.sign(lx || 1); else if (iy < iz) ky = o.hy * Math.sign(ly || 1); else kz = o.hz * Math.sign(lz || 1); }
            qx = m[0] * kx + m[1] * ky + m[2] * kz; qy = m[3] * kx + m[4] * ky + m[5] * kz; qz = m[6] * kx + m[7] * ky + m[8] * kz;
          }
          let rx = qx - ex, ry = qy - ey, rz = qz - ez; const along = rx * ax + ry * ay + rz * az, dist = Math.sqrt(rx * rx + ry * ry + rz * rz) + 1e-9;
          let mx, my, mz, depth;
          if (inside) { mx = rx / dist; my = ry / dist; mz = rz / dist; depth = Math.min(0.12, dist + 0.02); }
          else {
            if (Math.abs(along) > 0.04 + dist * 0.45) continue;
            const ix = rx - along * ax, iy = ry - along * ay, iz = rz - along * az, il = Math.sqrt(ix * ix + iy * iy + iz * iz) + 1e-9;
            depth = R - il; if (depth <= 0) continue; if (depth > 0.16) depth = 0.16;
            mx = -rx / dist; my = -ry / dist; mz = -rz / dist;
          }
          const isMain = !strong || (my > 0.5 && load < 1);
          const N = wheelContact(b, w, qx + o.x, qy + o.y, qz + o.z, mx, my, mz, depth, o.mu, o.roll, isMain && side === (w.lastSide || -1), 0.5);
          if (N > 0 && isMain) w.lastSide = side;
          load += N;
          if (N > w.burstLoad && !w.burst && depth > w.radius * 0.24) { w.burst = true; w.pressure = 0; event(qx + o.x, qy + o.y, qz + o.z, 3, 1, 0, 10, b.id); }
        }
      }
      if (!w.contact) { w.ux *= 0.98; w.uy *= 0.98; w.slip = 0; w.slipAngle = 0; }
      if (load > w.burstLoad * 1.7 && !w.burst) { w.burst = true; w.pressure = 0; event(cx, cy - R, cz, 3, 1, 0, w.surface, b.id); }
      const goal = w.burst ? w.rim + 0.015 : w.radius; w.R += (goal - w.R) * 0.003;
      w.load = load; w.cx = cx; w.cy = cy; w.cz = cz;
      if (w.sliding > 1.2 && load > 300 && (world.steps + w.a) % 40 === 0) event(cx - nx * R, cy - ny * R, cz - nz * R, 4, load, w.sliding, w.surface, b.id);
    }
  }
  // Momenti bir düğüm kümesine dağıtır
  world.torque = (b, set, mx, my, mz) => {
    const { p, f } = b; let cx = 0, cy = 0, cz = 0; const n = set.length;
    for (let i = 0; i < n; i++) { const k = set[i] * 3; cx += p[k]; cy += p[k + 1]; cz += p[k + 2]; } cx /= n; cy /= n; cz /= n;
    const M = Math.sqrt(mx * mx + my * my + mz * mz); if (M < 1e-6) return; const ax = mx / M, ay = my / M, az = mz / M; let I = 1e-6;
    for (let i = 0; i < n; i++) { const k = set[i] * 3, rx = p[k] - cx, ry = p[k + 1] - cy, rz = p[k + 2] - cz, s = rx * ax + ry * ay + rz * az; I += rx * rx + ry * ry + rz * rz - s * s; }
    const g = M / I;
    for (let i = 0; i < n; i++) { const k = set[i] * 3, rx = p[k] - cx, ry = p[k + 1] - cy, rz = p[k + 2] - cz; f[k] += (ay * rz - az * ry) * g; f[k + 1] += (az * rx - ax * rz) * g; f[k + 2] += (ax * ry - ay * rx) * g; }
  };

  function aero(b) {                         // yüzey üçgenlerine rüzgâr basıncı
    const { p, v, f, T } = b, c0 = 0.5 * 1.225 * (b.def.dragScale ?? 0.32);
    for (let t = 0, n = b.def.outer ?? b.tn; t < n; t++) {
      const i = T[t * 3] * 3, j = T[t * 3 + 1] * 3, k = T[t * 3 + 2] * 3;
      const vx = (v[i] + v[j] + v[k]) / 3 - world.wind[0], vy = (v[i + 1] + v[j + 1] + v[k + 1]) / 3, vz = (v[i + 2] + v[j + 2] + v[k + 2]) / 3 - world.wind[2];
      const ax = p[j] - p[i], ay = p[j + 1] - p[i + 1], az = p[j + 2] - p[i + 2], bx = p[k] - p[i], by = p[k + 1] - p[i + 1], bz = p[k + 2] - p[i + 2];
      const nx = (ay * bz - az * by) / 2, ny = (az * bx - ax * bz) / 2, nz = (ax * by - ay * bx) / 2, d = vx * nx + vy * ny + vz * nz;
      if (d <= 0) continue;
      const area = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9, F = (-c0 * d * d) / (area * area) * REFRESH / 3;   // REFRESH adımda bir uygulanan itme
      const fx = nx * F, fy = ny * F, fz = nz * F;
      f[i] += fx; f[i + 1] += fy; f[i + 2] += fz; f[j] += fx; f[j + 1] += fy; f[j + 2] += fz; f[k] += fx; f[k + 1] += fy; f[k + 2] += fz;
    }
  }

  function integrate(b) {
    const { p, v, f, m } = b, g = world.gravity * DT; let e = 0, sx = 0, sy = 0, sz = 0;
    for (let i = 0, k = 0, n = b.n; i < n; i++, k += 3) {
      const s = DT / m[i];
      let x = v[k] + f[k] * s, y = v[k + 1] + f[k + 1] * s - g, z = v[k + 2] + f[k + 2] * s;
      const q = x * x + y * y + z * z; if (q > 22500) { const c = 150 / Math.sqrt(q); x *= c; y *= c; z *= c; } e += q;
      v[k] = x; v[k + 1] = y; v[k + 2] = z; sx += x; sy += y; sz += z;
      p[k] += x * DT; p[k + 1] += y * DT; p[k + 2] += z * DT;
      f[k] = f[k + 1] = f[k + 2] = 0;
    }
    if (b.hot > 0) b.hot--; b.vx = sx / b.n; b.vy = sy / b.n; b.vz = sz / b.n;
    if (e / b.n < 0.0025) b.still++; else b.still = 0;
  }

  function step(control) {
    const phase = world.steps % REFRESH;
    for (const b of bodies) {
      if (b.asleep) continue;
      if (phase === 0 || !b.time) { refresh(b); wheelRefresh(b); }
    }
    if (phase === 0) broad();
    for (const b of bodies) {
      if (b.asleep) continue;
      beams(b); contacts(b);
      if (b.wheels.length) wheels(b);
      if (phase === 1) aero(b);
      if (phase === 5 && b.glass.length) panes(b);
      control?.(b);
    }
    bodyContacts();
    for (const b of bodies) {
      if (b.asleep) continue;
      integrate(b); b.time += DT;
      if (b.still > 3000 && b.canSleep) { b.asleep = true; calm(b); }
    }
    world.steps++;
  }
  return world;
}
