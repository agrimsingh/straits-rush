import * as THREE from 'three';
import { greyboxRoad } from '../../app/debugDraw';
import { contextLoss } from '../../core/contextLoss';
import type { ModuleInstance, RaceSession, TrackView, WorldContext } from '../../core/world-types';
import { trackOf } from '../../sim/track/adapter';
import { makeFrame } from '../../sim/track/surface';
import type { Track } from '../../sim/track/track';
import { phoneTexture, releasePhoneTexture } from '../tex';
import { ATLAS_PATH, GRAIN_PATH, LEAF_PATH, WEAR_PATH } from './atlas';
import { buildTrack, siteFor } from './build';
import { inRings, type Site } from './ctx';
import { TrackMaterial } from './material';
import { STRIDE, type Packed } from './mesh';
import { Surround, surroundPath } from './surround';

/** Chunks farther than this from the camera are hidden. */
const RANGE = 1500;

const empties = new Map<unknown, THREE.TypedArray>();
function release(this: THREE.BufferAttribute) {
  const C = this.array.constructor as Float32ArrayConstructor;
  let e = empties.get(C);
  if (!e) empties.set(C, (e = new C(0)));
  this.array = e;
}

async function loadFit(ctx: WorldContext, id: string): Promise<Surround | null> {
  if (!ctx.services.get('phoneCity')) return null;
  const path = surroundPath(id);
  try {
    if (!(await ctx.assets.has?.(path))) return null;
    let buf = await ctx.assets.binary(path);
    const b = new Uint8Array(buf);
    if (b[0] === 0x1f && b[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return Surround.parse(buf);
  } catch (err) { console.warn('[phone track] surroundings unavailable', err); return null; } finally { ctx.assets.release(path); }
}

function geometry(p: Packed): THREE.BufferGeometry {
  const n = p.verts, W = STRIDE / 4, f = new Float32Array(p.data), b = new Uint8Array(p.data), h = new Int16Array(p.data);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), nrm = new Int8Array(n * 4), col = new Uint8Array(n * 4), info = new Uint8Array(n * 4), ext = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) {
    const o = i * W, q = i * STRIDE;
    pos[i * 3] = f[o]; pos[i * 3 + 1] = f[o + 1]; pos[i * 3 + 2] = f[o + 2];
    uv[i * 2] = f[o + 3]; uv[i * 2 + 1] = f[o + 4];
    for (let k = 0; k < 4; k++) { nrm[i * 4 + k] = b[q + 20 + k]; col[i * 4 + k] = b[q + 24 + k]; info[i * 4 + k] = b[q + 28 + k]; }
    ext[i * 2] = h[q / 2 + 16]; ext[i * 2 + 1] = h[q / 2 + 17];
  }
  const g = new THREE.BufferGeometry();
  const attrs: [string, THREE.BufferAttribute][] = [
    ['position', new THREE.BufferAttribute(pos, 3)], ['uv', new THREE.BufferAttribute(uv, 2)], ['aNrm', new THREE.BufferAttribute(nrm, 4, true)],
    ['aCol', new THREE.BufferAttribute(col, 4, true)], ['aInfo', new THREE.BufferAttribute(info, 4)], ['aExt', new THREE.BufferAttribute(ext, 2)],
  ];
  const index = new THREE.BufferAttribute(p.index, 1);
  for (const [k, a] of attrs) g.setAttribute(k, a);
  g.setIndex(index);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...p.min), new THREE.Vector3(...p.max));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  if (contextLoss.canRelease) { for (const [, a] of attrs) a.onUpload(release); index.onUpload(release); }
  return g;
}

/** Draws every chunk once, so that off-screen ones also reach the GPU and drop their CPU copy. */
function uploadAll(o: THREE.Mesh) {
  if (!contextLoss.canRelease) return;
  o.frustumCulled = false;
  o.onAfterRender = () => { o.frustumCulled = true; o.onAfterRender = () => {}; };
}

function site(t: Track, race: RaceSession, ctx: WorldContext, fit: Surround | null): Site {
  const s = siteFor(t);
  s.fit = fit;
  const look = ctx.services.get('phoneLook') as { waterMaterial?: unknown } | undefined;
  const lm = ctx.services.get('phoneLandmarks');
  const level = ctx.city?.waterY;
  s.hostWater = !!look?.waterMaterial && ctx.params.raw.get('water') !== '0' && typeof level === 'number' && t.data.water.every((w) => Math.abs(w.y - level) < 0.3);
  s.landmarks = lm?.ids ?? [];
  if (race.track.def.inCity) {
    const roads = ctx.world.services.get('roads'), city = roads?.city ?? roads;
    const gone = new Set<string>();
    for (const o of t.data.clearance.overrides) if (o.action === 'suppress') for (const id of o.ids ?? []) gone.add(id);
    const rings = (lm?.clear ?? []).flatMap((c) => c.footprint);
    const at = typeof city?.buildingAt === 'function' ? (x: number, z: number) => city.buildingAt(x, z) : null;
    s.blocked = (x, z) => {
      if (rings.length && inRings(x, z, rings)) return true;
      const b = at?.(x, z);
      return !!b && !gone.has(b.id);
    };
  }
  return s;
}

async function build(t: Track, race: RaceSession, ctx: WorldContext): Promise<ModuleInstance> {
  const held: string[] = [];
  const load = async (path: string, o: { srgb: boolean; repeat?: boolean; anisotropy?: number }) => {
    try { const x = await phoneTexture(ctx, path, o); held.push(path); return x; } catch (err) { console.warn('[phone track] texture unavailable', path, err); return null; }
  };
  const [atlas, wear, grain, leaves, fit] = await Promise.all([
    load(ATLAS_PATH, { srgb: true, anisotropy: 4 }), load(WEAR_PATH, { srgb: false, repeat: true, anisotropy: 4 }),
    load(GRAIN_PATH, { srgb: false, repeat: true, anisotropy: 8 }), load(LEAF_PATH, { srgb: true }), loadFit(ctx, t.data.id),
  ]);
  const built = buildTrack(t, site(t, race, ctx, fit));
  const mat = new TrackMaterial(built.look, { atlas, wear, grain, leaves });
  mat.update(ctx, 0);
  const root = new THREE.Group();
  root.name = 'phone-track';
  root.userData.perfLayer = 'tracks';
  root.userData.stats = built.stats;
  const mesh = (p: Packed, m: THREE.Material, name: string) => {
    const o = new THREE.Mesh(geometry(p), m);
    o.name = name; o.matrixAutoUpdate = false; o.raycast = () => {};
    uploadAll(o);
    root.add(o);
    return o;
  };
  const chunks = built.chunks.map((p, i) => mesh(p, mat.material, `phone-track-${i}`));
  const plants = leaves ? built.leaves.map((p, i) => mesh(p, mat.leaves, `phone-track-leaves-${i}`)) : [];
  for (const o of plants) o.renderOrder = 1;
  if (built.sprites) mesh(built.sprites, mat.lanterns, 'phone-track-lanterns').renderOrder = 5;
  const movers = built.movers.map((q) => {
    const m = new THREE.Mesh(geometry(q.mesh), mat.material);
    m.name = `phone-track-${q.h.id}`; m.rotation.y = q.heading;
    root.add(m);
    return { m, h: q.h };
  });
  built.chunks = []; built.leaves = []; built.sprites = null; built.movers = [];
  const fr = makeFrame(), st = race.sim.status, span = Math.max(3, st.countdown);
  const place = (time: number) => {
    for (let i = 0; i < movers.length; i++) {
      const { m, h } = movers[i], mo = h.motion!, w = Math.sin((time / mo.period + mo.phase) * 2 * Math.PI), d = h.offset + w * mo.sweep;
      t.strips[h.path].frame(h.s + w * mo.travel, fr);
      m.position.set(fr.x + fr.fz * d, fr.y + fr.g * d, fr.z - fr.fx * d);
    }
  };
  place(race.sim.time);
  return {
    object: root,
    update(f, c) {
      mat.update(c, f.time);
      mat.startLights = st.phase === 'countdown' ? Math.min(5, Math.max(0, Math.ceil((span - st.countdown) / 0.5))) : st.phase === 'racing' && st.clock < 4 && !race.sim.config.skipCountdown ? 6 : 0;
      place(race.sim.time);
      const cam = c.camera.position;
      for (let i = 0; i < chunks.length; i++) chunks[i].visible = !chunks[i].frustumCulled || chunks[i].geometry.boundingBox!.distanceToPoint(cam) < RANGE;
      for (let i = 0; i < plants.length; i++) plants[i].visible = !plants[i].frustumCulled || plants[i].geometry.boundingBox!.distanceToPoint(cam) < 500;
    },
    dispose() {
      for (const o of root.children) (o as THREE.Mesh).geometry.dispose();
      root.clear();
      mat.dispose();
      for (const p of held.splice(0)) releasePhoneTexture(ctx, p);
    },
  };
}

/** The phone version of a track's visuals, generated from the compiled track. */
export default async function phoneTrackView(_id: string, _desktop: () => Promise<TrackView | null>): Promise<TrackView | null> {
  return {
    drawsRoad: true,
    build(race, ctx) {
      const t = trackOf(race.track);
      return t && race.track.def.layout !== 'open' ? build(t, race, ctx) : greyboxRoad(race.track, ctx.materials);
    },
  };
}
