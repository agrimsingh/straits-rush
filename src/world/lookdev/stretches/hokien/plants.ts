// Planting drawn by the vegetation renderer, and the ground it takes from spectators.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { registry, resolvePlant, type PlantSpec, type ResolvedPlant } from '../../../vegetation/core/api';
import { SPECIES } from '../../../vegetation/core/catalog';
import type { V } from '../../stretch/dress/geo';
import { HEDGE_Z, hedgeRuns, REAR } from './fronts';
import { along, AXIS_S, HOKIEN, leftOf } from './plan';

/** Upright, dense-crowned stand-ins for the sea gutta planted along this street. */
export const TREES = ['sterculia'];

export function treeSpec(species: string, p: V, k: number): PlantSpec {
  return { species, position: p, height: 11.5 * k, crown: 9 * k };
}

/** One 2.4 m length of a bed. */
export function bedSpec(kind: string, p: V, k: number, rot: number): PlantSpec {
  switch (kind) {
    case 'hedge': return { species: 'hedge-low', position: p, scale: 0.85 * k, heading: rot };
    case 'ti': return { species: 'ti-plant', position: p, height: 1.35 * k };
    case 'fern': return { species: 'broadleaf-cluster', position: p, height: 0.95 * k, crown: 1.2 * k };
    case 'ixora': return { species: 'ixora', position: p, height: 0.9 * k, crown: 1.1 };
    case 'broad': return { species: 'broadleaf-cluster', position: p, height: 1.1 * k, crown: 1.4 };
    default: return { species: 'groundcover', position: p, scale: 0.7 * k };
  }
}

/**
 * Plants this stretch's beds. While it stands, the hotel's broad rear hedges give way to a slimmer run against
 * the wall, which leaves the strip behind the barrier free for spectators.
 * Returns whether a spot is clear of planting, and the release.
 */
export function plantStreet(specs: PlantSpec[], hotel: boolean, raised: PlantSpec[] = []) {
  const mine = specs.map((s) => resolvePlant(s));
  const swapped: [ResolvedPlant[], ResolvedPlant[]][] = [];
  const others: ResolvedPlant[] = [];
  for (const list of [...registry.plants]) {
    let hit = false;
    const kept: ResolvedPlant[] = [];
    for (const p of list) {
      const s = along(HOKIEN, p.x, p.z) + AXIS_S, d = leftOf(HOKIEN, p.x, p.z);
      if (hotel && p.species === 'hedge-low' && s > 300 && s < 421 && d < -8.5 && d > -10.8 && p.y < 6) { hit = true; continue; }
      kept.push(p);
    }
    if (hit) { registry.plants.delete(list); registry.plants.add(kept); swapped.push([list, kept]); }
    for (const p of kept) if (p.y < 8 && Math.abs(p.x - HOKIEN.x) < 300 && Math.abs(p.z - HOKIEN.z) < 300 && SPECIES[p.species]?.kind !== 'climber') others.push(p);
  }
  // hedge-low is 0.8 m tall and deep and 3 m long at scale 1.
  const hedge: ResolvedPlant[] = [];
  if (hotel) for (const [a, b] of hedgeRuns()) {
    const n = Math.max(1, Math.round((b - a) / 2.7)), len = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const p = resolvePlant({ species: 'hedge-low', position: REAR.p(a + (i + 0.5) * len, 0.1, HEDGE_Z), scale: 1.15, heading: Math.atan2(-REAR.x[2], REAR.x[0]) });
      hedge.push({ ...p, spread: len / 3.45 });
    }
  }
  const all = [...mine, ...hedge, ...raised.map((s) => resolvePlant(s))];
  registry.plants.add(all); registry.version++;

  const cells = new Map<number, number[]>();
  const put = (x: number, z: number, r: number) => {
    for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++) for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) {
      const k = i * 65536 + j; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(x, z, r * r);
    }
  };
  for (const p of hedge) for (const o of [-1, 0, 1]) put(p.x + REAR.x[0] * o, p.z + REAR.x[2] * o, 0.45);
  for (const p of [...mine, ...others]) {
    const info = SPECIES[p.species];
    if (info.kind === 'tree' || info.kind === 'palm') { put(p.x, p.z, 0.55); continue; }
    const r = (info.crown / 2) * p.scale * p.spread + 0.3, len = info.length * p.scale * p.spread;
    if (len > 0) {
      const c = Math.cos(p.heading), sn = Math.sin(p.heading), n = Math.ceil(len / 0.5);
      for (let i = 0; i <= n; i++) { const u = (i / n - 0.5) * len; put(p.x + c * u, p.z - sn * u, r); }
    } else put(p.x, p.z, r);
  }
  return {
    clear(x: number, z: number) {
      const l = cells.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4));
      if (l) for (let i = 0; i < l.length; i += 3) if ((l[i] - x) ** 2 + (l[i + 1] - z) ** 2 < l[i + 2]) return false;
      return true;
    },
    release() {
      registry.plants.delete(all);
      for (const [was, now] of swapped) if (registry.plants.delete(now)) registry.plants.add(was);
      registry.version++;
    },
  };
}

// The sea gutta of this street carries dense, dark crowns that hang lower and further over the road than the
// stand-in models. While the stretch stands, trees rooted along it are reshaped and deepened in the vegetation
// renderer's own shaders, so their cast shadows follow.

const ID = 'hokien-canopy';
const n = (v: number) => v.toFixed(4);
const PARS = /* glsl */ `
uniform vec4 hkLeaf; uniform vec4 hkShape; uniform vec4 hkDeep; uniform vec4 hkLimb; uniform vec4 hkOwn;
varying vec3 vHk; varying vec3 vHkP;
// x: weight for a tree rooted here. yz: direction toward the middle of the road.
vec3 hkStreet(vec3 root) {
  const vec2 F = vec2(${HOKIEN.fx.toFixed(5)}, ${HOKIEN.fz.toFixed(5)}), L = vec2(F.y, -F.x);
  vec2 e = root.xz - vec2(${n(HOKIEN.x)}, ${n(HOKIEN.z)});
  float s = dot(e, F) + ${n(AXIS_S)}, d = dot(e, L);
  float k = step(298.0, s) * step(s, 486.0) * step(abs(d), hkShape.z > 0.0 ? 20.0 : 13.0) * step(root.y, 7.0);
  return vec3(k, -sign(d) * L);
}
`;
// hkLeaf: rgb gain on leaves, w closure of the older round dapple holes.
// hkShape: x metres the crown reaches further over the road, y share by which its lower half drops, w gain on understory.
// Kept slight, because stretching enlarges the coarse shapes of the shadow casters.
// hkDeep: x gain on lit leaves, y share of their colour kept, z gain left in the core, w lowering of the alpha cutoff.
// hkShape.z above zero and hkOwn: trees modelled for this street stand here. hkOwn: x added gain on sunlight, yzw gain on leaves.
// hkLimb: x metres from the trunk beyond which limbs are hidden, y gain on limbs, w metres low limbs rise into the leaves.
// vHk: x 1 on leaves and -1 on bark, y gain on this point. vHkP: unwarped position of bark.
// The trunk stays upright; only the side of the crown that faces the road is drawn out.
const SHAPE = /* glsl */ `
  vec3 hkS = hkStreet(root);
  vHk = vec3(0.0, 1.0, 0.0); vHkP = vec3(0.0);
  if (hkS.x > 0.0 && tall && hkShape.z > 0.0) {
    // Trees modelled for this street keep their shape; only their tone follows the baked visibility.
    vHk = vec3(leaf > 0.5 ? 1.0 : -1.0, leaf > 0.5 ? hkDeep.x * mix(hkDeep.z, 1.0, smoothstep(0.4, 0.95, iTint.a)) : hkLimb.y, hkOwn.x);
  } else if (hkS.x > 0.0 && tall) {
    float mid = iMdl.z * sc, c = smoothstep(2.6, 4.8, rel.y), r = length(lp.xz);
    if (hkDeep.x > 0.0) {
      float open = clamp(0.6 * smoothstep(0.8, 4.2, r) + 0.4 * smoothstep(mid - 3.0, mid + 2.5, rel.y) + 0.3 * (iTint.a - 0.55), 0.0, 1.0);
      if (leaf > 0.5) vHk = vec3(1.0, hkDeep.x * mix(hkDeep.z, 1.0, open), 0.0);
      else {
        float out1 = smoothstep(0.35, 1.4, r) * smoothstep(3.0, 3.8, lp.y);
        vHk = vec3(-1.0, mix(1.0, hkLimb.y, out1), 0.0); vHkP = lp;
        rel.y += hkLimb.w * out1 * (1.0 - smoothstep(mid, mid + 2.0, lp.y));
      }
    }
    float reach = max(dot(rel.xz, hkS.yz), 0.0);
    rel.xz += hkS.yz * hkShape.x * smoothstep(0.0, 3.5, reach) * c;
    rel.y -= hkShape.y * max(mid - rel.y, 0.0) * c + hkShape.y * 1.2 * c;
  }
`;
const TINT = /* glsl */ `
  if (hkS.x > 0.0 && leaf > 0.5) vVegTint.rgb *= tall ? (hkShape.z > 0.0 ? hkOwn.yzw : hkLeaf.rgb) : mix(vec3(1.0), hkLeaf.rgb, hkShape.w);
`;
// Shared by the visible mesh and its shadow caster, so hidden limbs cast no shadow.
const CPARS = /* glsl */ `
uniform vec4 hkDeep; uniform vec4 hkLimb; varying vec3 vHk; varying vec3 vHkP;
#define HK_CUT (0.5 - hkDeep.w * max(vHk.x, 0.0))
void hkTrim() { if (vHk.x < 0.0 && vHkP.y > 3.0 && length(vHkP.xz) > hkLimb.x) discard; }
`;
const FPARS = CPARS + /* glsl */ `
// Applied after the foliage grade, which would otherwise restore the colour.
vec3 hkTone(vec3 c) {
  if (vHk.x > 0.0) c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, hkDeep.y);
  return c * vHk.y;
}
`;
const TONE = /* glsl */ `
  hkTrim();
  reflectedLight.directDiffuse = hkTone(reflectedLight.directDiffuse) * (1.0 + vHk.z); reflectedLight.indirectDiffuse = hkTone(reflectedLight.indirectDiffuse);
`;

const A_SHAPE = 'vec3 wn = normalize(vegRotY(', A_TINT = 'rel += vegWindOffset(root, rel, wn, iWind,';
const A_CAST = 'vDap = vec3(wp.xz - slope * (wp.y - 4.0), saturate(0.15 + rim * 0.65 + thin * 0.45));';
const A_IMP = 'vImpRot = vec3(vegI1.xy, hero ? -vegI1.z : vegI1.z);';
const A_LEAN = 'vec3 outgoingLight = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse + vVegC.rgb;';
const A_LIT = 'reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k;\n}';

// Only the older round holes are closed. Dapple measured from real tree shadows keeps its full open share.
const CLOSE = 'vDap.z = mix(vDap.z, vDap.z * (1.0 - hkLeaf.w), hkS.x);';

function patch(src: string) {
  if (src.includes(A_SHAPE) && src.includes(A_TINT)) {
    const close = src.includes('uniform vec4 vegDapK;') ? `if (vegDapK.x < 0.5) ${CLOSE}` : CLOSE;
    return PARS + src.replace(A_SHAPE, () => SHAPE + A_SHAPE)
      .replace(A_TINT, () => `#ifndef VEG_CASTER\n${TINT}#endif\n${A_TINT}`)
      .replace(A_CAST, () => `${A_CAST}\n  ${close}\n`);
  }
  if (src.includes(A_IMP)) return PARS + src.replace(A_IMP, () => `${A_IMP}\n  vImpTint *= mix(vec3(1.0), hkShape.z > 0.0 ? hkOwn.yzw : hkLeaf.rgb, hkStreet(root).x);\n  vHk = hkDeep.x > 0.0 && hkStreet(root).x > 0.0 ? vec3(1.0, hkDeep.x * mix(hkDeep.z, 1.0, 0.6), hkOwn.x) : vec3(0.0, 1.0, 0.0); vHkP = vec3(0.0);`);
  return src;
}

function patchLit(src: string) {
  const cut = ' < HK_CUT) discard;';
  let f = src.replace('if (leaf && a.a < 0.5) discard;', 'if (leaf && a.a' + cut).replace('if (vegLeaf > 0.5 && vegA.a < 0.5) discard;', 'if (vegLeaf > 0.5 && vegA.a' + cut);
  f = f.includes(A_LEAN) ? f.replace(A_LEAN, () => TONE + A_LEAN) : f.replace(A_LIT, () => A_LIT + TONE);
  return f.replace('void main()', () => FPARS + 'void main()');
}

/**
 * Caster selection, fades and dapple stay with vegetation. Only the plain 0.5 cut of the older caster follows
 * the visible leaves; the newer caster's cut is calibrated with its gaps and would close them if lowered.
 */
function patchCaster(src: string) {
  return src.replace('#include <clipping_planes_pars_fragment>', (m) => `${m}\n${CPARS}`)
    .replace('#include <clipping_planes_fragment>', (m) => `${m}\nhkTrim();`)
    .replace('if (a < 0.5 ||', 'if (a < HK_CUT ||');
}

// Shared by every build: a compiled program keeps the uniforms it was linked with.
const leaf = new THREE.Vector4(), shape = new THREE.Vector4(), deep = new THREE.Vector4(), limb = new THREE.Vector4(), own = new THREE.Vector4();
const uniforms = { hkLeaf: { value: leaf }, hkShape: { value: shape }, hkDeep: { value: deep }, hkLimb: { value: limb }, hkOwn: { value: own } };
let standing = false;
const fitted = () => { shape.set(0.3, 0.15, 0, 0.5); deep.set(0.68, 0.68, 0.4, 0.2); limb.set(1.6, 0.45, 0, 0.8); own.set(0, 1, 1, 1); };

/** Tone of trees modelled for this street, which take the place of the stand-ins. */
export interface OwnTone { gain: number; sat: number; core: number; cut: number; sun: number; bark: number; tint: [number, number, number] }
/** Gives the street's trees their own tone and leaves their shape alone. Null restores the stand-ins' treatment. */
export function ownCanopy(t: OwnTone | null) {
  if (!standing) return;
  if (!t) { fitted(); return; }
  shape.set(0, 0, 1, 0.5); deep.set(t.gain, t.sat, t.core, t.cut); limb.set(1e4, t.bark, 0, 0); own.set(t.sun - 1, ...t.tint);
}

export function deepenCanopy(scene: THREE.Object3D) {
  leaf.set(0.72, 0.76, 0.75, 0.6); fitted(); standing = true;
  const seen = new Set<THREE.Material>();
  let root: THREE.Object3D | undefined;
  const take = (m: THREE.Material | undefined) => {
    if (!m || seen.has(m) || !/^veg-(inst|pull|caster|imp)/.test(m.name)) return;
    seen.add(m);
    extendMaterial(m, { id: ID, order: 40, uniforms, apply(s) {
      const v = patch(s.vertexShader);
      if (v === s.vertexShader) return;
      s.vertexShader = v;
      s.fragmentShader = v.includes('#define VEG_CASTER') ? patchCaster(s.fragmentShader) : patchLit(s.fragmentShader);
    } });
  };
  return {
    leaf, shape, deep, limb,
    /** Picks up vegetation materials as they appear. */
    scan() {
      if (!root?.parent) root = scene.getObjectByName('vegetation');
      root?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { take(m.material as THREE.Material); take(m.customDepthMaterial); } });
    },
    release() {
      // Neutral values leave the patched shaders drawing trees as before.
      standing = false; own.set(0, 1, 1, 1);
      leaf.set(1, 1, 1, 0); shape.set(0, 0, 0, 0); deep.set(0, 0, 0, 0); limb.set(0, 0, 0, 0);
      seen.clear();
    },
  };
}
