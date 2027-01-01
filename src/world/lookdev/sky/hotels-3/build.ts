// Draws the added parts with the mandarin-e material, extended by a few surface kinds.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { extendMaterial, inject, type RenderSystem } from '../../../../render/lighting/shared';
import { distToRing, distToSeg, pointInPoly } from '../../../buildings/core/geom';
import { plant, type VegHandle } from '../../../vegetation/core/api';
import { TUNE as HOST_TUNE } from '../mandarin-e/build';
import * as host from '../mandarin-e/glsl';
import { roomCells } from '../mandarin-e/plan';
import { atlasTexture } from '../mandarin-e/textures';
import { K as WING_K } from '../square-7/plan';
import { H_MAIN, H_PARS } from './glsl';
import { Kit, local, xz, type V2 } from './kit';
import { link } from './link';
import { mandarin } from './mandarin';
import { parkroyal } from './parkroyal';
import { BAKED, CENTRE, EAST, EAST_Y, GROUND, HIDE, HOST, LINK_E, LOD_AT, PARK, P_EAST, P_EAST_WING, P_WEST, P_WEST_WING, SYSTEM, WING_B, WING_FLAG, WING_HOST, WING_ROOF, WING_Y, linkWest } from './plan';
import { signTexture } from './signs';

export const TUNE = {
  albedo: 1, fill: 0.12, glyph: 1.35, glass: 1, glow: 1, lamp: 0.7, sign: 1, pool: 0.2,
  body: 0.55, refl: 0.85, roof: 0.8, lit: 1.6, stone: 0.85, leaf: 0.75, mullion: 0.55, frost: 0.85,
};
export type Tune = typeof TUNE;

export function model(lod: number, high = true) {
  const k = new Kit(GROUND, lod);
  mandarin(k, high); parkroyal(k); link(k);
  return k;
}

function geometry(k: Kit) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(k.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(k.nrm, 3));
  g.setAttribute('mUv', new THREE.Float32BufferAttribute(k.uv, 2));
  g.setAttribute('mK', new THREE.Float32BufferAttribute(k.kind, 4));
  g.setAttribute('mC', new THREE.Float32BufferAttribute(k.col, 4));
  g.setIndex(k.idx); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

const ANCHOR = '// grime at the foot of walls', PARS = 'struct MOut';
export function splice(src: string) {
  if (!src.includes(ANCHOR) || !src.includes(PARS)) return null;
  return src.replace(PARS, () => `${H_PARS}\n${PARS}`).replace(ANCHOR, () => `${H_MAIN}\n  ${ANCHOR}`);
}

/** A material of our own when the host is switched off. */
function standalone() {
  const t = HOST_TUNE, v = (x: number, y: number, z: number, w: number) => ({ value: new THREE.Vector4(x, y, z, w) });
  const atlas = atlasTexture(roomCells(t.extra));
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  mat.name = SYSTEM; mat.userData.pbr = 'own';
  extendMaterial(mat, {
    id: 'sky-mandarin-e-1', order: -10,
    uniforms: {
      mAtlas: { value: atlas }, mDay: v(t.glass, t.see, t.depth, t.lift), mDay2: v(t.reveal, t.white, t.letters, t.glassSun),
      mNight: v(t.rooms, t.frame, t.sign, t.warm), mNight2: v(t.sides, t.spill, t.scene, t.sat), mMisc: v(GROUND, 0, t.halo, t.haze),
      mMisc2: v(0, t.dark, t.green, t.stair), mFar: v(t.farFrame, t.farRooms, t.grow, t.shade), mG1: v(t.foot, t.dayGrow, t.pier, t.pierFade),
      mG2: v(t.footN, t.inset, t.shift, t.transom), mG3: v(t.sheer, t.vary, t.detail, t.glyph), mG4: v(t.loggia, t.ledge, t.pierN, t.greenDay),
      mG5: v(t.stairE, t.knee, t.crown, t.greenSun),
    },
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', host.VERT_PARS), 'begin_vertex', host.VERT_MAIN);
      let f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', host.FRAG_PARS, 'before');
      f = inject(f, 'emissivemap_fragment', host.FRAG_MAIN);
      f = inject(f, 'lights_physical_fragment', host.FRAG_PHYS);
      f = inject(f, 'aomap_fragment', host.FRAG_LIGHT);
      f = inject(f, 'opaque_fragment', host.FRAG_OUT, 'before');
      if (f.includes('#include <fog_fragment>')) f = inject(inject(f, 'fog_fragment', host.FRAG_FOG_PRE, 'before'), 'fog_fragment', host.FRAG_FOG_POST);
      s.fragmentShader = f;
    },
  });
  return { mat, dispose() { mat.dispose(); atlas.dispose(); } };
}

const grow = (r: V2[], m: number): V2[] => {
  const c = r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]);
  return r.map(([x, z]) => { const l = Math.hypot(x - c[0], z - c[1]) || 1; return [x + ((x - c[0]) / l) * m, z + ((z - c[1]) / l) * m]; });
};
const CLEAR = [
  { ring: grow(EAST.map(([s, d]) => xz(WING_B, s, d)), 1), y0: EAST_Y + 0.05, y1: EAST_Y + 9 },
  { ring: grow(P_WEST_WING.map(([s, d]) => xz(PARK, s, d)), -1), y0: P_WEST + 0.05, y1: P_WEST + 9 },
  { ring: grow(P_EAST_WING.map(([s, d]) => xz(PARK, s, d)), -1), y0: P_EAST + 0.05, y1: P_EAST + 9 },
];
/** Whether a baked triangle stands where an added part now goes. */
export function displaced(x: number, y: number, z: number) {
  const h = y - GROUND;
  // the whole of the baked One Raffles Link
  const [s, d] = local(LINK_E, x, z);
  if (s > -3 && s < 166 && d < 11.5 && d > linkWest(s) - 4 && h < 50) return true;
  for (const c of CLEAR) if (h > c.y0 && h < c.y1 && pointInPoly(x, z, c.ring)) return true;
  return false;
}

function clear(root: THREE.Object3D) {
  const undo: (() => void)[] = []; let cut = 0;
  for (const grp of root.children) {
    if (!grp.name.includes(':lod')) continue;
    const o = grp.position;
    grp.traverse((c) => {
      const g = (c as THREE.Mesh).geometry;
      if (!(c as THREE.Mesh).isMesh || !g?.index) return;
      const p = g.attributes.position, old = g.index, a = old.array, keep: number[] = [];
      for (let i = 0; i < a.length; i += 3) {
        let x = 0, y = 0, z = 0;
        for (let j = 0; j < 3; j++) { x += p.getX(a[i + j]); y += p.getY(a[i + j]); z += p.getZ(a[i + j]); }
        if (displaced(x / 3 + o.x, y / 3 + o.y, z / 3 + o.z)) { cut++; continue; }
        keep.push(a[i], a[i + 1], a[i + 2]);
      }
      if (keep.length === a.length) return;
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
      undo.push(() => g.setIndex(old));
    });
  }
  return { cut, undo: () => undo.forEach((u) => u()) };
}

/** Whether planting on square-7's east wing stands where the terrace goes. The hedge along the outer edges stays. */
export function onTerrace(x: number, z: number, top: number) {
  if (top < WING_Y + 0.1 || !pointInPoly(x, z, WING_ROOF)) return false;
  if (distToRing(x, z, WING_ROOF) > 3.6 || top > WING_Y + 2.2) return true;
  const [a, b] = WING_ROOF;
  return distToSeg(x, z, a[0], a[1], b[0], b[1]) < 3.6;
}

/** Removes that planting from each LOD geometry of the wing as it comes into use. */
function clearWing() {
  const done = new Map<THREE.BufferGeometry, THREE.BufferAttribute>();
  let last: THREE.BufferGeometry | null = null;
  return {
    run(g: THREE.BufferGeometry) {
      if (g === last) return;
      last = g;
      const K = g.attributes.qK, P = g.attributes.position, old = g.index;
      if (done.has(g) || !K || !old) return;
      const a = old.array, keep: number[] = [];
      for (let i = 0; i < a.length; i += 3) {
        const kind = K.getX(a[i]);
        if (kind === WING_K.leaf || kind === WING_K.timber) {
          let x = 0, z = 0, top = -1e9;
          for (let j = 0; j < 3; j++) { x += P.getX(a[i + j]) / 3; z += P.getZ(a[i + j]) / 3; top = Math.max(top, P.getY(a[i + j]) - GROUND); }
          if (onTerrace(x, z, top)) continue;
        }
        keep.push(a[i], a[i + 1], a[i + 2]);
      }
      done.set(g, old);
      if (keep.length < a.length) g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
    },
    undo() { done.forEach((old, g) => g.setIndex(old)); done.clear(); last = null; },
  };
}

export interface Live { update(): void; dispose(): void }

export function build(ctx: WorldContext): Live {
  const high = ctx.params.raw.get(WING_FLAG) !== '0';
  const kits = [0, 1, 2].map((l) => model(l, high)), geos = kits.map(geometry);
  const signs = signTexture();
  const U = { hSigns: { value: signs as THREE.Texture }, hDay: { value: new THREE.Vector4() }, hNight: { value: new THREE.Vector4() }, hLink: { value: new THREE.Vector4() }, hLink2: { value: new THREE.Vector4() } };
  let cur = { ...TUNE };
  const tune = (o: Partial<Tune>) => {
    const t = (cur = { ...cur, ...o });
    U.hDay.value.set(t.albedo, t.fill, t.glyph, t.glass); U.hNight.value.set(t.glow, t.lamp, t.sign, t.pool);
    U.hLink.value.set(t.body, t.refl, t.roof, t.lit); U.hLink2.value.set(t.stone, t.leaf, t.mullion, t.frost);
    return t;
  };
  tune({});

  let own: ReturnType<typeof standalone> | null = null;
  const hostMesh = ctx.cityRoot.getObjectByName(HOST) as THREE.Mesh | undefined;
  let mat = hostMesh?.material as THREE.Material | undefined;
  if (!mat || !splice(host.FRAG_PARS + host.FRAG_MAIN)) { own = standalone(); mat = own.mat; }
  const m = mat, prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { prev.call(m, s, r); Object.assign(s.uniforms, U); s.fragmentShader = splice(s.fragmentShader) ?? s.fragmentShader; };
  m.customProgramCacheKey = () => `${key.call(m)}|sky-hotels-3-1`;
  m.needsUpdate = true;

  const mesh = new THREE.Mesh(geos[1], m);
  mesh.name = SYSTEM; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
  mesh.userData.noMerge = true; mesh.userData.surface = true; mesh.userData.perfLayer = 'buildings';
  const reach = ctx.quality.distanceScale || 1, low = ctx.quality.level < 1;
  const stats = { tris: kits.map((k) => k.tris), draws: 1, shared: !own, cut: 0, plants: kits[0].plants.length };
  let grown: VegHandle | null = plant(kits[0].plants);
  let lod = -1, fixed = Number(ctx.params.raw.get('sky.hotels-3.lod') ?? -1), on = true, cleared: ReturnType<typeof clear> | null = null, wait = 0;

  const attach = () => {
    if (cleared) return;
    const root = ctx.cityRoot.getObjectByName(BAKED);
    if (root) { cleared = clear(root); stats.cut = cleared.cut; }
  };
  const wing = clearWing();
  let wingMesh: THREE.Mesh | undefined, wingWait = 0;
  const pick = (p: THREE.Vector3) => {
    if (!cleared && wait-- <= 0) { wait = 30; attach(); }
    if (high && on) {
      if (!wingMesh && wingWait-- <= 0) { wingWait = 30; wingMesh = ctx.cityRoot.getObjectByName(WING_HOST) as THREE.Mesh | undefined; }
      if (wingMesh) wing.run(wingMesh.geometry);
    }
    const d = Math.hypot(p.x - CENTRE[0], p.y - 40, p.z - CENTRE[1]) / reach;
    let l = d < LOD_AT[0] ? 0 : d < LOD_AT[1] ? 1 : 2;
    if (lod >= 0 && l !== lod && Math.abs(d - LOD_AT[Math.min(l, lod)]) < 20) l = lod;
    if (low) l = Math.max(l, 1);
    if (fixed >= 0) l = fixed;
    mesh.visible = on && (fixed >= 0 || d < HIDE);
    if (l === lod) return;
    lod = l; mesh.geometry = geos[l]; mesh.castShadow = l === 0 && !!ctx.quality.shadows;
  };
  pick(ctx.camera.position);
  ctx.cityRoot.add(mesh);
  const pipe = ctx.services.get<{ pipeline?: { systems: RenderSystem[] } }>('render')?.pipeline;
  const sys: RenderSystem = { name: SYSTEM, init() {}, update() {}, preRender(c) { pick(c.camera.position); } };
  pipe?.systems.push(sys);

  const win = window as unknown as Record<string, unknown>;
  win.__hotels3 = {
    mesh, tune, stats, get current() { return lod; },
    lod: (l: number) => { fixed = l; pick(ctx.camera.position); },
    show: (v: boolean) => { on = v; if (!v) { wing.undo(); grown?.remove(); grown = null; } else grown ??= plant(kits[0].plants); if (!v && cleared) { cleared.undo(); cleared = { cut: 0, undo() {} }; } else if (v && cleared?.cut === 0) { cleared = null; attach(); } pick(ctx.camera.position); },
  };
  return {
    update() { if (!pipe) pick(ctx.camera.position); },
    dispose() {
      delete win.__hotels3;
      if (pipe) { const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1); }
      grown?.remove(); cleared?.undo(); wing.undo(); mesh.removeFromParent(); geos.forEach((g) => g.dispose()); signs.dispose();
      m.onBeforeCompile = prev; m.customProgramCacheKey = key; m.needsUpdate = true;
      own?.dispose();
    },
  };
}
