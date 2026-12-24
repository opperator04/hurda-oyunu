// ham/car.glb -> varliklar/arac.glb: gereksiz parçalar, logolar ve plaka çıkar, kaplamalar webp olur.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress } from '@gltf-transform/functions'; import sharp from 'sharp'; import { mkdirSync, writeFileSync } from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read('ham/car.glb'), root = doc.getRoot();
mkdirSync('ham/kaplama', { recursive: true });
root.listTextures().forEach((t, i) => writeFileSync(`ham/kaplama/${i}_${t.getName() || ''}.png`, t.getImage()));
for (const m of root.listMaterials()) console.log(m.getName(), m.getBaseColorTexture()?.getName(), m.getNormalTexture()?.getName(), m.getBaseColorFactor().map((x) => +x.toFixed(2)).join(','), 'm', m.getMetallicFactor(), 'r', m.getRoughnessFactor(), m.listExtensions().map((e) => e.extensionName.replace('KHR_materials_', '')).join(' '));
for (const n of root.listNodes()) if (/Wipers$|Emblem|License/.test(n.getName())) n.dispose();
for (const m of root.listMaterials()) if (m.getName() === 'Tireside') m.setBaseColorTexture(null).setNormalTexture(null).setBaseColorFactor([0.012, 0.012, 0.012, 1]).setRoughnessFactor(0.75);
await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, resize: [1024, 1024] }));
await io.write('varliklar/arac.glb', doc);
