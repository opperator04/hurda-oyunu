import { stiffen } from './rijit.js';
import { buildSpor } from './spor.js';
import { buildSedan, buildKamyonet, buildHatchback, buildKupe, buildSuv, buildMinibus } from './kutu.js';
import { PRESETS, DEFAULTS } from '../fizik/aktarma.js';
export const revLimit = (def) => PRESETS[def.power]?.engine?.maxRpm ?? DEFAULTS.engine.maxRpm;
export const VEHICLES = {
  spor: { label: 'Karayel GT', text: 'Arkadan itiş, 450 beygir', build: () => stiffen(buildSpor()) },
  sedan: { label: 'Bozkır 1600', text: 'Önden çekiş, eski sedan', build: () => stiffen(buildSedan(), { strength: 0.82 }) },
  kamyonet: { label: 'Yayla 4x4', text: 'Dört çeker, kasalı', build: () => stiffen(buildKamyonet(), { strength: 1.35 }) },
  hatchback: { label: 'Çakıl 1.2', text: 'Önden çekiş, küçük şehir arabası', build: () => stiffen(buildHatchback(), { strength: 0.78 }) },
  kupe: { label: 'Doruk V8', text: 'Arkadan itiş, 340 beygir kupe', build: () => stiffen(buildKupe(), { strength: 1.0 }) },
  suv: { label: 'Sarp 4x4', text: 'Dört çeker, turbo SUV', build: () => stiffen(buildSuv(), { strength: 1.18 }) },
  minibus: { label: 'Kervan 2.3', text: 'Arkadan itiş, dizel minibüs', build: () => stiffen(buildMinibus(), { strength: 1.3 }) },
};
