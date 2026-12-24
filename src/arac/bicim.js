// Kaportanın kıvrımları: düz ölçülerden çıkan her nokta (sac, cam, döşeme ve çarpışma düğümü) aynı yumuşak bükmeden geçer.
const clamp = (x) => Math.max(0, Math.min(1, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, sq = (x) => x * x, lerp = (a, b, t) => a + (b - a) * t;
/* kavis: önden bakınca burnun yayı, kose: köşe yuvarlağı, yatik: burun eğimi, kaput: orta kabarıklık, inis: kaput ucunun inişi,
   tavanOn/tavanArka: tavanın uçlarda alçalması, kama: bel çizgisinin arkaya yükselmesi, kalca: arka çamurluk kabarığı */
const TEMEL = { kavis: 0.06, kose: 0.07, yatik: 0.05, kaput: 0.018, inis: 0.035, tavanOn: 0.035, tavanArka: 0.05, kama: 0.015, kalca: 0.010, arkaKavis: 0.045, arkaKose: 0.06, arkaYatik: 0.03 };
const BICIM = {
  sedan: { kavis: 0.045, yatik: 0.035, inis: 0.025 },
  kamyonet: { kavis: 0.05, yatik: 0.03, inis: 0.03, tavanArka: 0.03, kama: 0, arkaKavis: 0.012, arkaKose: 0.012, arkaYatik: 0 },
  hatchback: { kavis: 0.085, kose: 0.10, yatik: 0.085, kaput: 0.03, inis: 0.06, tavanOn: 0.05, tavanArka: 0.075, kama: 0.05, arkaKavis: 0.07, arkaKose: 0.08, arkaYatik: 0.05 },
  kupe: { kavis: 0.04, kose: 0.05, yatik: -0.03, kaput: 0.02, inis: 0.03, tavanOn: 0.04, tavanArka: 0.075, kama: 0.035, kalca: 0.030 },
  suv: { kavis: 0.085, kose: 0.09, yatik: 0.06, kaput: 0.028, inis: 0.05, tavanOn: 0.045, tavanArka: 0.085, kama: 0.045, kalca: 0.018, arkaKavis: 0.075, arkaKose: 0.08, arkaYatik: 0.04 },
  minibus: { kavis: 0.075, kose: 0.08, yatik: 0.07, kaput: 0.03, inis: 0.045, tavanOn: 0.07, tavanArka: 0.03, kama: 0, kalca: 0, arkaKavis: 0.03, arkaKose: 0.05, arkaYatik: 0.02 },
};
export function createShape(kind, o, topY) {
  const b = { ...TEMEL, ...BICIM[kind] }, Ra = o.R + o.arch, z1 = o.on + Ra, z2 = o.arka - Ra, apex = lerp(o.wsTop, o.roofR, 0.32);
  return (x, y, z) => {
    const r = Math.min(1.12, Math.abs(x) / o.W), h = clamp((y - o.belt) / (o.roof - o.belt)); let X = x, Y = y, Z = z;
    // burun ve arka: önden bakınca yay, köşede yuvarlak, yukarı doğru yatık
    const f = smooth(z1, o.zF, z), a = smooth(z2, o.zR, z);
    if (f > 0) { Z -= f * (b.kavis * r * r + b.kose * smooth(0.66, 1.05, r) + b.yatik * clamp((y - o.bump[1]) / (o.hoodF - o.bump[1])) + 0.045 * clamp((o.bump[0] - y) / 0.16)); X *= 1 - 0.03 * f; }
    if (a > 0) { Z += a * (b.arkaKavis * r * r + b.arkaKose * smooth(0.66, 1.05, r) + b.arkaYatik * clamp((y - o.bump[1]) / (o.tailY - o.bump[1])) + 0.04 * clamp((o.bump[0] - y) / 0.16)); X *= 1 - 0.025 * a; }
    // kaput: ortası kabarık, ucu inişli
    if (z > o.cowl && h < 1) { const t = (z - o.cowl) / (o.zF - o.cowl), top = topY(o, z), w = smooth(top - 0.17, top - 0.02, y); Y += w * (b.kaput * 4 * t * (1 - t) * (1 - 0.4 * r * r) - b.inis * sq(smooth(0.45, 1.05, t))); }
    // bel çizgisi arkaya doğru yükselir
    const u = smooth(o.cowl, o.glassR, z); Y += b.kama * u * (y < o.belt ? smooth(o.belt - 0.28, o.belt, y) : 1 - h);
    // tavan yayı ve camların bombesi
    if (h > 0) { const d = z > apex ? (z - apex) / (o.wsTop - apex) : (apex - z) / (apex - o.roofR); Y -= h * h * (z > apex ? b.tavanOn : b.tavanArka) * Math.min(1.7, d * d); X *= 1 + 0.024 * Math.sin(Math.PI * h); }
    // tekerlek üstü kabarıklar
    const m = Math.exp(-sq((y - lerp(o.y0, o.belt, 0.68)) / 0.17)) * smooth(0.7, 1, r) * Math.sign(x); X += m * (0.010 * Math.exp(-sq((z - o.on) / 0.42)) + b.kalca * Math.exp(-sq((z - o.arka) / 0.50)));
    return [X, Y, Z];
  };
}
/* Geometriyi büker; dik yönler bükmenin türevinden hesaplanır */
export function bend(shape, g) {
  const P = g.attributes.position, N = g.attributes.normal, e = 1e-4;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = shape(x, y, z);
    if (N) {
      const c = [shape(x + e, y, z), shape(x, y + e, z), shape(x, y, z + e)].map((k) => k.map((v, j) => (v - q[j]) / e)), n = [N.getX(i), N.getY(i), N.getZ(i)], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], K = [cr(c[1], c[2]), cr(c[2], c[0]), cr(c[0], c[1])];
      const m = [0, 1, 2].map((j) => K[0][j] * n[0] + K[1][j] * n[1] + K[2][j] * n[2]), l = Math.hypot(...m) || 1; N.setXYZ(i, m[0] / l, m[1] / l, m[2] / l);
    }
    P.setXYZ(i, ...q);
  }
  return g;
}
