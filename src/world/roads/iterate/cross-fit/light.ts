// The shelters' own light inside the live dusk stage. That stage drops baked light, so this material adds it back
// on these surfaces alone.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import { S, STRIDE, type Buf } from '../../../lookdev/stretch/dress/geo';
import type { Fit } from './site';

const DECL = 'varying vec2 vDUv; varying vec4 vDCol; varying vec4 vDSurf; varying vec4 vDLight; varying vec3 vDW; varying vec3 vDN;';
// Centroid sampling keeps thin edges from extrapolating their light into bright specks.
const SAFE = 'varying vec2 vDUv; centroid varying vec4 vDCol; centroid varying vec4 vDSurf; centroid varying vec4 vDLight; varying vec3 vDW; centroid varying vec3 vDN;';
const END = '  outgoingLight = mix(outgoingLight, dNew, dW);';

const ADD = /* glsl */ `
  {
    vec3 fL = clamp(vDLight.rgb, 0.0, 8.0) * uFit.x;
    fL = fL / (1.0 + dot(fL, SRD_W) / uFit.y);
    // Upright faces of pale frames take a little more of the open sky than the stage gives walls.
    vec3 fSky = dS * uFit.z * (1.0 - dGnd) * (0.55 + 0.45 * dG.y + 0.25) * dOcc;
    vec3 fAlb = mix(dAl, dAlb, 0.6);
    dNew += (fAlb * srDuskSat(fL, 0.9) * mix(1.0, srAO, 0.7) + dAl * fSky) * SRD0.z;
  }
`;

/** `gain` scales baked light, `knee` softens its peaks, `sky` lifts upright faces. */
export function fitLight<M extends THREE.Material>(m: M, gain: number, knee: number, sky: number): M {
  const u = { value: new THREE.Vector4(gain, knee, sky, 0) };
  m.userData.fit = u.value;
  return extendMaterial(m, {
    id: 'roads-cross-fit-light', order: 1500, uniforms: { uFit: u },
    apply(s) {
      let f = s.fragmentShader.replace('#include <opaque_fragment>', () => (THREE.ShaderChunk as unknown as Record<string, string>).opaque_fragment!);
      if (!f.includes(END)) return;
      s.vertexShader = s.vertexShader.replace(DECL, SAFE);
      f = f.replace(DECL, SAFE).replace('float dAO = vDCol.a;', 'float dAO = clamp(vDCol.a, 0.0, 1.0);');
      f = inject(f, 'common', 'uniform vec4 uFit;');
      s.fragmentShader = f.replace(END, () => ADD + END);
    },
  });
}

const sat = (x: number) => Math.min(1, Math.max(0, x));

/** Light under each roof: pools beneath the battens, a wash over the soffit and columns, spill on the fascia. */
export function bakeRoofs(b: Buf, roofs: Fit['roofs']) {
  const a = b.a;
  for (const r of roofs) {
    const { f, hl, hw, H, bay, n, c, k } = r, reach = Math.hypot(hl, hw) + 3;
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      const dx = a[i] - f.o[0], dz = a[i + 2] - f.o[2];
      if (Math.abs(dx) > reach || Math.abs(dz) > reach || a[i + 12] === S.glow || a[i + 12] === S.screen || a[i + 12] === S.leaf) continue;
      const y = a[i + 1] - f.o[1];
      if (y > H + 0.8 || y < -0.6) continue;
      const x = dx * f.x[0] + dz * f.x[2], z = dx * f.z[0] + dz * f.z[2];
      const ox = Math.max(0, Math.abs(x) - hl), oz = Math.max(0, Math.abs(z) - hw), out = Math.hypot(ox, oz);
      if (out > 2.5) continue;
      const nx = a[i + 3] * f.x[0] + a[i + 5] * f.x[2], ny = a[i + 4], nz = a[i + 3] * f.z[0] + a[i + 5] * f.z[2];
      // Nearest batten.
      const j = Math.min(n - 1, Math.max(0, Math.floor((x + hl) / bay))), lx = -hl + (j + 0.5) * bay - x, lz = 0.15 - z, ly = H - 0.2 - y;
      const d2 = lx * lx + lz * lz, d = Math.sqrt(d2 + ly * ly) + 1e-3;
      const pool = Math.exp(-d2 / (bay * bay * 0.14)), fade = 1 - sat(out / 2.5);
      const facing = sat(0.35 + 0.65 * ((nx * lx + ny * ly + nz * lz) / d));
      let e: number;
      if (ny > 0.6) e = y > H - 0.3 ? 0 : (0.25 + 1.0 * pool) * fade * fade;
      else if (ny < -0.6) e = 0.3 + 1.0 * pool;
      else if (out > 0.01 && y > H - 0.4) e = (0.1 + 0.14 * pool) * (0.5 + 0.5 * sat((H + 0.3 - y) / 0.4));
      else e = (0.15 + 0.45 * pool + 0.35 * sat(y / H)) * (0.35 + 0.9 * facing) * fade;
      e *= k;
      a[i + 16] = Math.max(a[i + 16], c[0] * e); a[i + 17] = Math.max(a[i + 17], c[1] * e); a[i + 18] = Math.max(a[i + 18], c[2] * e);
    }
  }
}
