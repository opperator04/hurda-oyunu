// Rijitlik denetimi: her düğümün üç yöndeki sertliğini ölçer, zayıf yöne şasiden destek ekler.
// Desteksiz yön = jöle: ince sac kendi düzlemine dik yönde kirişlerle tutulamaz.
const zero = () => [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
export function weakest(K) {
  const A = K.map((r) => [...r]), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let s = 0; s < 14; s++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(A[p][q]) < 1e-6) continue; const t = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(t), d = Math.sin(t);
    for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - d * b; A[k][q] = d * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - d * b; A[q][k] = d * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - d * b; V[k][q] = d * a + c * b; }
  }
  const i = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b])[0]; return { k: A[i][i], dir: V.map((r) => r[i]) };
}
const HZ = 48, W2 = (2 * Math.PI * HZ) ** 2;
export function stiffen(def, { strength = 1 } = {}) {
  const N = def.nodes, beams = def.beams, body = (n) => n.part && !/^aski/.test(n.part), core = (n) => n.part === 'govde', linked = new Set(beams.map((b) => Math.min(b.a, b.b) * 4096 + Math.max(b.a, b.b)));
  const K = N.map(zero), put = (i, o, k) => { const n = [N[i].x - N[o].x, N[i].y - N[o].y, N[i].z - N[o].z], l = Math.hypot(...n) || 1; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) K[i][a][b] += k * n[a] * n[b] / l / l; };
  // komşu sac parçası tam dayanak sayılmaz: bütün sac birlikte sallanabilir
  for (const e of beams) if (!e.type) for (const [i, o] of [[e.a, e.b], [e.b, e.a]]) put(i, o, core(N[o]) ? e.k : N[o].part === N[i].part && !core(N[i]) ? e.k * 0.15 : e.k * 0.4);
  const groupOf = (i) => { let best = 0, score = Infinity; for (const e of beams) { if (!e.g) continue; for (const j of [e.a, e.b]) if (N[j].part === N[i].part) { const s = Math.hypot(N[i].x - N[j].x, N[i].y - N[j].y, N[i].z - N[j].z) + (/kilit/.test(def.groups[e.g]) ? 0 : /mentese/.test(def.groups[e.g]) ? 9 : 1); if (s < score) { score = s; best = e.g; } } } return best; };
  let added = 0;
  N.forEach((n, i) => {
    if (!body(n) || n.part === 'motor') return; const need = n.m * W2, g = core(n) ? 0 : groupOf(i);
    for (let t = 0; t < 5; t++) {
      const { k, dir } = weakest(K[i]); if (k >= need) break; let best = -1, top = 0.05;
      N.forEach((o, j) => { if (j === i || !core(o) || linked.has(Math.min(i, j) * 4096 + Math.max(i, j))) return; const d = [o.x - n.x, o.y - n.y, o.z - n.z], l = Math.hypot(...d); if (l < 0.08 || l > 1.7) return; const c = (d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2]) / l, s = c * c / (0.5 + l); if (s > top) { top = s; best = j; } });
      if (best < 0) break; const o = N[best], l = Math.hypot(o.x - n.x, o.y - n.y, o.z - n.z), c2 = Math.min(1, top * (0.5 + l)), k2 = Math.min(need * 6, 1.3 * (need - k) / Math.max(0.12, c2)), y = (core(n) ? 2.2e4 : 1500 * n.m + 600) * strength;
      beams.push({ a: i, b: best, k: k2, d: 2 * 0.35 * Math.sqrt(k2 * n.m), yt: y * 1.2, yc: y, hard: 1.5e4, ms: 1.4, g, soft: 1 }); linked.add(Math.min(i, best) * 4096 + Math.max(i, best)); put(i, best, k2); added++;
    }
  });
  def.supports = added; return def;
}
