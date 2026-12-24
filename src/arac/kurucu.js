// Araç iskeleti kurmak için küçük yardımcı: adlı düğümler, kirişler, yüzey üçgenleri.
import { BEAM } from '../fizik/cekirdek.js';

export function createBuilder() {
  const nodes = [], beams = [], tris = [], names = new Map(), linked = new Set(), groups = [''];
  const id = (n) => { if (typeof n === 'number') return n; if (!names.has(n)) throw new Error(`Düğüm yok: ${n}`); return names.get(n); };
  const B = {
    nodes, beams, tris, names, groups, id,
    node(name, x, y, z, m, part, extra = {}) { names.set(name, nodes.length); nodes.push({ name, x, y, z, m, part, ...extra }); return nodes.length - 1; },
    pair(name, x, y, z, m, part, extra) { B.node(name + 'L', x, y, z, m, part, extra); B.node(name + 'R', -x, y, z, m, part, extra); },
    group(name) { let i = groups.indexOf(name); if (i < 0) i = groups.push(name) - 1; return i; },
    dist(a, b) { a = nodes[id(a)]; b = nodes[id(b)]; return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); },
    // k, d: N/m, Ns/m; yt/yc: kalıcı bükülme eşiği; s: kopma kuvveti
    beam(a, b, o) {
      a = id(a); b = id(b); if (a === b) return null; const key = Math.min(a, b) * 4096 + Math.max(a, b); if (linked.has(key) && !o.again) return null; linked.add(key);
      const x = { a, b, ...o, g: o.g ? B.group(o.g) : 0 }; beams.push(x); return beams.length - 1;
    },
    // Bir parçanın yakın düğümlerini birbirine bağlar
    mesh(filter, reach, opt) {
      const L = nodes.map((n, i) => [n, i]).filter(([n]) => filter(n));
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const d = Math.hypot(L[i][0].x - L[j][0].x, L[i][0].y - L[j][0].y, L[i][0].z - L[j][0].z);
        if (d >= reach) continue; const o = typeof opt === 'function' ? opt(L[i][0], L[j][0], d) : opt; if (o) B.beam(L[i][1], L[j][1], o);
      }
    },
    // Sac: komşu, çapraz ve bir atlayan (eğilme) kirişler. Boyuna direnç yüksek, eğilme zayıf: basılınca kısalmaz, katlanır.
    sheet(rows, o) {
      const at = (i, j) => rows[i]?.[j], put = (a, b, k, y) => a !== undefined && b !== undefined && B.beam(a, b, { k: o.k * k, d: o.d, yt: o.y * y * 1.25, yc: o.y * y, s: o.s ?? 6e4, hard: o.hard ?? 4e3, ms: o.ms ?? 1.55 });
      for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows[i].length; j++) {
        put(at(i, j), at(i, j + 1), 1, 1); put(at(i, j), at(i + 1, j), 1, 1); put(at(i, j), at(i + 1, j + 1), 0.7, 0.75); put(at(i, j + 1), at(i + 1, j), 0.7, 0.75);
        put(at(i, j), at(i, j + 2), 0.5, o.bend ?? 0.3); put(at(i, j), at(i + 2, j), 0.5, o.bend ?? 0.3);
      }
    },
    // Parçanın üçgen ağını sıklaştırır: maxLen'den uzun kenar ortasından bölünür, kütle paylaştırılır. Kenar kirişleri + eğilme kirişleri kurar.
    refine(part, maxLen, o) {
      const own = (t) => t.every((i) => nodes[i].part === part), len = (a, b) => Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y, nodes[a].z - nodes[b].z), old = nodes.filter((n) => n.part === part), mass = old.reduce((a, n) => a + n.m, 0);
      for (let c = 0; c < 400; c++) {
        let best = maxLen, e = null; for (const t of tris) if (own(t)) for (let k = 0; k < 3; k++) { const L = len(t[k], t[(k + 1) % 3]); if (L > best + 1e-6) { best = L; e = [t[k], t[(k + 1) % 3]]; } }
        if (!e) break; const [a, b] = e, A = nodes[a], C = nodes[b], m = B.node(`${part}_m${c}`, (A.x + C.x) / 2, (A.y + C.y) / 2, (A.z + C.z) / 2, 1, part);
        for (let i = tris.length - 1; i >= 0; i--) { const t = tris[i], p = t.indexOf(a), q = t.indexOf(b); if (p < 0 || q < 0 || !own(t)) continue; const u = [...t], v = [...t]; u[q] = m; v[p] = m; tris.splice(i, 1, u, v); }
      }
      const all = nodes.filter((n) => n.part === part); for (const n of all) n.m = mass / all.length;
      const edge = new Map(); for (const t of tris) if (own(t)) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = Math.min(a, b) * 4096 + Math.max(a, b); if (!edge.has(key)) edge.set(key, []); edge.get(key).push(t[(k + 2) % 3]); }
      const put = (a, b, k, y) => B.beam(a, b, { k: o.k * k, d: o.d, yt: o.y * y * 1.25, yc: o.y * y, s: 6e4, hard: o.hard ?? 3e3, ms: 1.7 });
      for (const key of edge.keys()) put(Math.floor(key / 4096), key % 4096, 1, 1);
      for (const l of edge.values()) if (l.length === 2) put(l[0], l[1], 0.5, o.bend ?? 0.3);
    },
    // Yalnız basınç taşıyan dayanak: parça boşluk kadar gelince değer (motor–ön duvar, teker–eşik)
    stop(a, b, gap, o = {}) { const L = B.dist(a, b); B.beam(a, b, { type: BEAM.SUPPORT, pre: Math.max(0.05, (L - gap) / L), k: 5e5, d: 300, yc: 3e4, again: true, ...o }); },
    // Düğümü başka bir parçanın en yakın n düğümüne bağlar
    mount(names_, filter, n, opt) {
      for (const nm of names_) {
        const a = nodes[id(nm)];
        const L = nodes.map((q, i) => [Math.hypot(a.x - q.x, a.y - q.y, a.z - q.z), i, q]).filter(([, i, q]) => filter(q) && i !== id(nm)).sort((x, y) => x[0] - y[0]);
        for (const [, i] of L.slice(0, n)) B.beam(nm, i, opt);
      }
    },
    // Üçgen; dış normal gövde merkezinden uzağa bakacak biçimde çevrilir
    tri(a, b, c, away = null) {
      a = id(a); b = id(b); c = id(c); const [p, q, r] = [nodes[a], nodes[b], nodes[c]];
      const ux = q.x - p.x, uy = q.y - p.y, uz = q.z - p.z, vx = r.x - p.x, vy = r.y - p.y, vz = r.z - p.z;
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], m = [(p.x + q.x + r.x) / 3, (p.y + q.y + r.y) / 3, (p.z + q.z + r.z) / 3];
      const o = away || [m[0] - 0, m[1] - B.centre[1], m[2] - Math.max(B.centre[2] - B.centre[3], Math.min(B.centre[2] + B.centre[3], m[2]))];
      if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) tris.push([a, c, b]); else tris.push([a, b, c]);
    },
    quad(a, b, c, d, away) { B.tri(a, b, c, away); B.tri(a, c, d, away); },
    strip(rows, away) { for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < rows[i].length; j++) B.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j], away); },
    centre: [0, 0.55, 0, 0.9],
  };
  return B;
}

/* Bağımsız süspansiyonlu köşe: taşıyıcı (5 düğüm), üst ve alt salıncak, amortisör, rot. */
export function addCorner(B, name, w) {
  const s = w.side, P = 'aski' + name, x = (v) => v * s;
  const { cx, cy, cz, kingTop, kingLow, tower, armTop, armLow, rack } = w;
  B.node(name + 'a', x(cx - 0.12), cy, cz, w.mass * 0.24, P, { col: false });
  B.node(name + 'b', x(cx + 0.10), cy, cz, w.mass * 0.24, P, { r: 0.12, mu: 0.6 });
  B.node(name + 't', x(kingTop[0]), kingTop[1], cz + kingTop[2], w.mass * 0.17, P, { col: false });
  B.node(name + 'l', x(kingLow[0]), kingLow[1], cz + kingLow[2], w.mass * 0.19, P, { mu: 0.5 });
  B.node(name + 's', x(kingLow[0] - 0.02), cy - 0.06, cz - w.steerArm, w.mass * 0.16, P, { col: false });
  const hub = ['a', 'b', 't', 'l', 's'].map((k) => name + k);
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) B.beam(hub[i], hub[j], { k: 6e6, d: 500, yt: 1.6e5, s: 5e5 });
  const arm = { k: 4e6, d: 700, yt: w.armYield, yc: w.armYield * 0.8, s: w.armBreak, hard: 6e4, ms: 1.18, tear: 0.35 };
  for (const m of armTop) B.beam(name + 't', m, { ...arm, g: P + 'ust' });
  for (const m of armLow) B.beam(name + 'l', m, { ...arm, yt: arm.yt * 1.25, yc: arm.yc * 1.25, s: arm.s * 1.25, g: P + 'alt' });
  const rod = B.beam(name + 's', rack, { k: 3e6, d: 500, yt: w.armYield * 0.7, s: w.armBreak * 0.8, type: BEAM.HYDRO, ms: 1.4, tear: 0.7, g: P + 'rot' });
  const L = B.dist(name + 'l', tower), sag = w.sag;
  const spring = B.beam(name + 'l', tower, { k: w.spring, d: w.damper, pre: (L + sag) / L, lo: sag + w.bump, hi: w.droop - sag, type: BEAM.BOUNDED, s: w.armBreak * 1.5, g: P + 'yay' });
  return { name, a: B.id(name + (s > 0 ? 'a' : 'b')), b: B.id(name + (s > 0 ? 'b' : 'a')), t: B.id(name + 't'), l: B.id(name + 'l'), tower: B.id(tower), rod, spring, steerArm: w.steerArm, side: s, part: P,
    radius: w.radius, width: w.width, rim: w.rim, k: w.tyreK, d: w.tyreD, grip: w.grip, nominal: w.nominal, cx0: w.cx0, cy0: w.cy0, maxLoad: w.nominal * 14, burstLoad: w.nominal * 6.5, steered: !!w.steered };
}

/* Motor bloğu, ön ve arka şasi ucu, ön ve arka duvar */
export function innerFaces(B) {
  const q = (a, b, c, d, n) => B.quad(a, b, c, d, n), has = (n) => B.names.has(n), last = has('onalt2L') ? 2 : 1, back = has('arkaalt2L') ? 2 : 1;
  q('motoralt1L', 'motoralt1R', 'motorust1R', 'motorust1L', [0, 0, 1]); q('motorust0L', 'motorust0R', 'motorust1R', 'motorust1L', [0, 1, 0]);
  q('onalt' + last + 'L', 'onalt' + last + 'R', 'onust' + last + 'R', 'onust' + last + 'L', [0, 0, 1]); q('arkaalt' + back + 'L', 'arkaalt' + back + 'R', 'arkaust' + back + 'R', 'arkaust' + back + 'L', [0, 0, -1]);
  q('taban0L', 'taban0R', 'onduvarR', 'onduvarL', [0, 0, 1]); q('taban3L', 'taban3R', 'arkaduvarR', 'arkaduvarL', [0, 0, -1]);
  for (const s of ['L', 'R']) {
    const n = [s === 'L' ? 1 : -1, 0, 0]; q('motoralt0' + s, 'motoralt1' + s, 'motorust1' + s, 'motorust0' + s, n);
    q('onalt0' + s, 'onalt1' + s, 'onust1' + s, 'onust0' + s, n); q('onalt1' + s, 'onalt2' + s, 'onust2' + s, 'onust1' + s, n); q('arkaalt0' + s, 'arkaalt1' + s, 'arkaust1' + s, 'arkaust0' + s, n);
    q('taban0' + s, 'esik0' + s, 'adirek' + s, 'onduvar' + s, [0, 0, 1]); q('taban3' + s, 'esik3' + s, (has('cdirekL') ? 'cdirek' : 'bdirek') + s, 'arkaduvar' + s, [0, 0, -1]);
    for (const w of [0, 2]) { const k = `tk${w + (s === 'L' ? 0 : 1)}`; if (has(k + 'b')) B.tri(k + 'b', k + 't', k + 'l', n); }
  }
}
