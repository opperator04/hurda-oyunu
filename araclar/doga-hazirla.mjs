// ham/atlas ve ham/bitki -> varliklar: bitki atlasları (webp), kayalar (glb), 4K gökyüzü (webp, geri çevrilebilir eğri)
import sharp from 'sharp'; import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { prune, dedup, textureCompress, weld, simplify, joinPrimitives } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer';
const jobs = [];
for (const k of ['bitki', 'agac']) for (const [t, q] of [['renk', 82], ['normal', 78], ['alfa', 80]]) jobs.push(sharp(`ham/atlas/${k}_${t}.png`).removeAlpha().webp({ quality: q }).toFile(`varliklar/${k}_${t}.webp`));
copyFileSync('ham/atlas/liste.json', 'varliklar/bitki.json');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [ad, id, n] of [['kaya1', 'namaqualand_boulder_02', 3500], ['kaya2', 'namaqualand_boulder_03', 4000], ['kaya3', 'namaqualand_boulder_05', 3000], ['tas1', 'rock_07', 500]]) jobs.push((async () => { const doc = await io.read(`ham/bitki/${id}/m.gltf`); const t = doc.getRoot().listMeshes()[0].listPrimitives()[0].getIndices().getCount() / 3; await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: n / t, error: 0.05 }), prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, resize: ad === 'tas1' ? [512, 512] : [1024, 1024] })); await io.write(`varliklar/${ad}.glb`, doc); })());
// Radiance RGBE oku; renk = c/(c+1) ile sıkıştır. Ufkun altı gerekmez.
jobs.push((async () => {
  const b = readFileSync('ham/gok4k.hdr'); let p = 0; const line = () => { let e = b.indexOf(10, p), s = b.toString('latin1', p, e); p = e + 1; return s; }; let l; do l = line(); while (l !== ''); const [, H, , W] = line().split(' ').map(Number), rows = Math.round(H * 0.56), out = Buffer.alloc(W * rows * 3), sc = Buffer.alloc(W * 4);
  for (let y = 0; y < rows; y++) { p += 4; for (let c = 0; c < 4; c++) for (let x = 0; x < W;) { let n = b[p++]; if (n > 128) { const v = b[p++]; for (n -= 128; n--;) sc[x++ * 4 + c] = v; } else while (n--) sc[x++ * 4 + c] = b[p++]; } for (let x = 0; x < W; x++) { const e = 2 ** (sc[x * 4 + 3] - 136); for (let c = 0; c < 3; c++) { const v = sc[x * 4 + c] * e; out[(y * W + x) * 3 + c] = Math.round(255 * Math.sqrt(v / (v + 1))); } } }
  await sharp(out, { raw: { width: W, height: rows, channels: 3 } }).webp({ quality: 88, smartSubsample: true }).toFile('varliklar/gok4k.webp'); console.log('gök', W, rows);
})());
await Promise.all(jobs);
