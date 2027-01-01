import * as THREE from 'three';
import { type MaterialExtension } from '../../lighting/shared/shader';
import { scanIndex, type ScanName } from './catalog';
import { pbrGlsl } from './glsl';
import { pbrUniforms } from './store';

/** Existing library ids served by the shared scans inside the region. */
export const LIBRARY_SCANS: Record<string, ScanName> = {
  asphalt: 'asphalt-city', 'asphalt-wet': 'asphalt-city', 'asphalt-worn': 'asphalt-worn',
  concrete: 'concrete', 'concrete-board': 'concrete-board', 'concrete-floor': 'concrete-floor', kerb: 'kerb',
  paving: 'paving', 'paving-brick': 'paving', granite: 'granite', 'granite-polished': 'granite-polished', stone: 'stone',
  marble: 'marble', 'terracotta-roof': 'terracotta', brick: 'brick', plaster: 'plaster', 'plaster-weathered': 'plaster-weathered',
  timber: 'timber', 'timber-deck': 'timber', 'brushed-metal': 'brushed-metal', 'painted-metal': 'painted-metal',
  aluminium: 'aluminium', 'roof-membrane': 'roof', grass: 'grass', soil: 'soil', fabric: 'fabric', foliage: 'foliage',
  bark: 'bark', 'ceramic-tile': 'tile',
};

const SIG = 'SrmSample srmSample(vec2 uv, vec2 gx, vec2 gy) {';
const FN = /* glsl */ `
uniform vec4 srmPbr; // scan, metres per old tile, rotate 90
float srmPbrK = 0.0;
SrmSample srmSample(vec2 uv, vec2 gx, vec2 gy) {
  if (srmPbrK <= 0.0) return srmSampleOld(uv, gx, gy);
  float k = srmPbr.y; bool turn = srmPbr.z > 0.5;
  vec2 m = uv * k, dx = gx * k, dy = gy * k;
  PbrSample p = pbrSample(int(srmPbr.x), turn ? m.yx : m, turn ? dx.yx : dx, turn ? dy.yx : dy);
  SrmSample s;
  s.a = p.rel / srmC.rgb; s.n = turn ? p.normal.yx : p.normal; s.d = vec3(p.ao, srmB.x + p.dRough, p.height);
  if (srmPbrK < 1.0) { SrmSample o = srmSampleOld(uv, gx, gy); s.a = mix(o.a, s.a, srmPbrK); s.n = mix(o.n, s.n, srmPbrK); s.d = mix(o.d, s.d, srmPbrK); }
  return s;
}
`;

/** Extension that swaps a library material's lookups for the shared scans. `metres` is the material's tile size. */
export function libraryPbr(id: string, metres: number): MaterialExtension | null {
  const name = LIBRARY_SCANS[id];
  if (!name) return null;
  return {
    id: 'srm-pbr', order: -5,
    uniforms: { ...pbrUniforms, srmPbr: { value: new THREE.Vector4(scanIndex(name), metres, id === 'timber' ? 1 : 0, 0) } },
    apply(sh) {
      const f = sh.fragmentShader, i = f.indexOf(SIG);
      if (i < 0) return;
      const end = f.indexOf('float srmBox', i);
      if (end < 0) return;
      const o = f.slice(0, i) + f.slice(i, end).replace(SIG, 'SrmSample srmSampleOld(vec2 uv, vec2 gx, vec2 gy) {') + pbrGlsl + FN + f.slice(end);
      sh.fragmentShader = o.replace('vec3 wn; SrmSample s;', 'vec3 wn; SrmSample s; srmPbrK = pbrCover(srmP);');
    },
  };
}
