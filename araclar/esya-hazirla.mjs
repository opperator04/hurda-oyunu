// ham/<model>/m.gltf -> varliklar/<ad>.glb (webp kaplama, sadeleştirme)
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress, weld, simplify } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await Promise.all(Object.entries({ bariyer: ['concrete_road_barrier_02', 0.12], varil: ['Barrel_01', 1], lastik: ['old_tyre', 1], lamba: ['street_lamp_01', 0.2] }).map(async ([ad, [id, ratio]]) => {
  const doc = await io.read(`ham/${id}/m.gltf`);
  await doc.transform(weld(), ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 })] : []), prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, resize: [1024, 1024] }));
  await io.write(`varliklar/${ad}.glb`, doc);
}));
