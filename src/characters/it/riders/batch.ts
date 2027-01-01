/** The pedestrians' batch, with every figure carried on a hull. */
import * as THREE from 'three';
import { extendMaterial } from '../../../render/lighting/shared';
import { Batch, type Piece } from '../pedfit/batch';
import type { Geometry, Manifest } from '../pedfit/format';
import { B } from '../../../world/crowds/people/rig';
import { RD_LIGHT, RD_PARS, RD_POST, RD_ROW, RD_VERT } from './shader';

function swap(src: string, a: string, b: string) {
  if (!src.includes(a)) throw new Error(`riders: shader lacks ${a}`);
  return src.replace(a, () => b);
}

export class Riders {
  readonly batch: Batch;
  readonly look = { value: new THREE.Vector4(1.05, 1.0, 1.3, 1.0) };
  readonly look2 = { value: new THREE.Vector4(1, 1, 1.2, 1.1) };
  readonly cabin = { value: new THREE.Vector4(1, 1, 0.5, 1) };
  readonly lamp = { value: new THREE.Vector4(1, 0, 0, 0) };
  /** Bodies without lower legs, for seats behind a bulwark. */
  readonly busts: Piece[][];
  private data: Float32Array; private tex: THREE.DataTexture;

  constructor(m: Manifest, g: Geometry, map: THREE.Texture, mask: THREE.Texture, cap: number, maxTris: number) {
    const b = (this.batch = new Batch(m, g, map, mask, cap, maxTris));
    this.data = new Float32Array(RD_ROW * 4 * cap);
    this.tex = new THREE.DataTexture(this.data, RD_ROW, cap, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const U = { rdInst: { value: this.tex }, rdLook: this.cabin, rdLamp: this.lamp, pfLook: this.look, pfLook2: this.look2 };
    const shin = (i: number) => { const k = g.skin[i * 3]!; return (k > B.thighL && k <= B.toeL) || (k > B.thighR && k <= B.toeR); };
    this.busts = b.bodies.map((l) => l.map((p) => {
      const I = p.index, o: number[] = [];
      for (let i = 0; i < I.length; i += 3) if (!(shin(I[i]!) && shin(I[i + 1]!) && shin(I[i + 2]!))) o.push(I[i]!, I[i + 1]!, I[i + 2]!);
      return { index: Uint32Array.from(o) };
    }));
    b.material.name = b.mesh.name = 'characters-riders';
    extendMaterial(b.material, {
      id: 'characters-riders-v1', order: 10, uniforms: U,
      apply(s) {
        let v = swap(s.vertexShader, 'void pfSkin() {', 'void pfSkin0() {');
        v = swap(v, 'pfSkin(); objectNormal = gN;', 'pfSkin0(); rdCarry(); objectNormal = gN;');
        s.vertexShader = swap(v, 'void main() {', `${RD_VERT}\nvoid main() {`);
        s.vertexShader = swap(s.vertexShader, 'pfToSun * 0.45', 'pfToSun * 0.2');
        let f = swap(s.fragmentShader, 'float pfSkin = 0.0,', `${RD_PARS}\nfloat pfSkin = 0.0,`);
        f = swap(f, 'material.specularColorBlended = material.specularColor;', `material.specularColorBlended = material.specularColor;\n${RD_LIGHT}`);
        f = swap(f, 'srLocalIrradiance = vPfZ.rgb * pfRoom;', 'srLocalIrradiance = rdGlow;');
        f = swap(f, 'float srSunVis = 1.0 - srIndoorMix;', 'float srSunVis = (1.0 - srIndoorMix) * rdSun;');
        f = swap(f, 'open = 1.0 - smoothstep(0.15, 0.7, 1.0 - srOpenSun(vSunShadowWorldPosition.xyz, 2.8));', 'open = (1.0 - smoothstep(0.15, 0.7, 1.0 - srOpenSun(vSunShadowWorldPosition.xyz, 2.8))) * mix(1.0, rdSun, rdIn);');
        f = swap(f, 'open *= 1.0 - 0.5 * pfUnder;', 'open *= mix(1.0, 0.5, rdIn);');
        s.fragmentShader = swap(f, '#include <aomap_fragment>', `#include <aomap_fragment>\n${RD_POST}`);
      },
    });
  }

  /** Puts the figure just opened on a hull. */
  carry(q: THREE.Quaternion, x: number, y: number, z: number, cat: boolean, inside: number, lamps: number, crowd: number) {
    const D = this.data, o = (this.batch.n - 1) * RD_ROW * 4;
    D[o] = q.x; D[o + 1] = q.y; D[o + 2] = q.z; D[o + 3] = q.w;
    D[o + 4] = x; D[o + 5] = y; D[o + 6] = z; D[o + 7] = cat ? 1 : 0;
    D[o + 8] = inside; D[o + 9] = lamps; D[o + 10] = crowd; D[o + 11] = 0;
  }
  end() { const n = this.batch.end(); if (n) this.tex.needsUpdate = true; return n; }
  dispose() { this.batch.dispose(); this.tex.dispose(); }
}
