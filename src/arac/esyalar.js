// Yerinden oynayan eşyalar: varil, koni, lastik, sandık. Hepsi küçük düğüm-kiriş gövdeleri.
import { createBuilder } from './kurucu.js';
function ring(B, p, n, r, y, m, extra) { const a = []; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; a.push(B.node(`${p}${i}`, Math.cos(t) * r, y, Math.sin(t) * r, m, 'esya', extra)); } return a; }
const make = (B, kind) => ({ kind, nodes: B.nodes, beams: B.beams, tris: B.tris, wheels: [], groups: B.groups, names: B.names, mass: B.nodes.reduce((a, n) => a + n.m, 0), prop: true });
const lathe = (kind, rows, link, { cap = true } = {}) => () => {
  const B = createBuilder(); const h = Math.max(...rows.map((r) => r[1])); B.centre = [0, h / 2, 0, 0]; const n = rows[0][3] || 8;
  const R = rows.map(([r, y, m], i) => ring(B, 'r' + i + '_', n, r, y, m, { mu: 0.7 }));
  const top = cap ? B.node('ust', 0, h, 0, rows.at(-1)[2], 'esya', { mu: 0.7 }) : null, bot = cap ? B.node('alt', 0, 0, 0, rows[0][2], 'esya', { mu: 0.7 }) : null;
  B.mesh(() => true, 10, link);
  for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) B.quad(R[i][j], R[i][(j + 1) % n], R[i + 1][(j + 1) % n], R[i + 1][j]);
  if (cap) for (let j = 0; j < n; j++) { B.tri(top, R.at(-1)[j], R.at(-1)[(j + 1) % n], [0, 1, 0]); B.tri(bot, R[0][j], R[0][(j + 1) % n], [0, -1, 0]); }
  return make(B, kind);
};
export const PROPS = {
  varil: lathe('varil', [[0.29, 0, 1.3, 8], [0.29, 0.45, 1.3], [0.29, 0.88, 1.3]], { k: 1.5e5, d: 40, yt: 1800, yc: 1300, hard: 6e3, ms: 9 }),
  koni: lathe('koni', [[0.21, 0.02, 0.32, 6], [0.11, 0.32, 0.1], [0.035, 0.7, 0.07]], { k: 7e3, d: 3, ms: 9 }),
  lastik: lathe('lastik', [[0.33, 0.02, 0.6, 8], [0.36, 0.11, 0.3], [0.33, 0.2, 0.6]], { k: 4e4, d: 22, ms: 9 }),
  kasa: () => {
    const B = createBuilder(); B.centre = [0, 0.4, 0, 0]; const s = 0.4;
    for (let i = 0; i < 8; i++) B.node('k' + i, i & 1 ? s : -s, i & 2 ? 2 * s : 0, i & 4 ? s : -s, 1.6, 'esya', { mu: 0.6 }); B.node('orta', 0, s, 0, 1.6, 'esya', { col: false });
    B.mesh(() => true, 3, { k: 2.4e5, d: 60, yt: 6500, yc: 6500, s: 1.4e4, ms: 1.1 });
    for (const f of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) B.quad(...f);
    return make(B, 'kasa');
  },
};
