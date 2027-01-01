// Replaces the kit's remaining race features with built objects that share its materials.
// Stock objects are still generated and are hidden once the race is set up.
import * as THREE from 'three';
import type { Pad } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { cutTriangles } from '../../cut';
import { Frame, type Geo } from '../../geo';
import type { Trackside, TracksideCut } from '../../types';
import { Batch, type Piece } from '../stunts/batch';
import { patchBuilt } from '../stunts-d';
import { artOf, type Art } from './art';
import { VARIANTS, borrowed, dimming, moreMode, vkey, type Borrowed, type Variant } from './flag';
import { buildFloat } from './float';
import { buildGantry } from './gantry';
import { buildGate, gateSite, type GateOpts, type GateSite } from './gate';
import { lookOf, out, type Look, type Out } from './kit';

/** Branches that get a gate, and how. The cuts on the river and the bay stay open to the quays, the Plaza Cut to its corner
 * cues and the skyline, and the Garden Cut keeps its slim arch around the Flyer. */
const GATES: Record<string, Record<string, GateOpts>> = {
  'marina-night': { 'temasek-cut': {} },
  'skyline-glide': { 'lawn-cut': { out: 0.8 } },
  'chinatown-sprint': { 'park-cut': { out: 0.9 } },
};
const LAYERS = ['solid', 'detail', 'feature', 'sign', 'fence', 'fx', 'decal'] as const;

interface Item { kind: string; s: number; box: THREE.Box3; tall: boolean; build: (k: Look, art: Art, o: Out) => void }

class More {
  items: Item[] = [];
  byKey = new Map<string, Item>();
  gates = new Map<string, Item>();
  constructor(readonly ctx: Ctx, readonly mode: Variant | 'dev') {}

  private geos() {
    const g: Geo[] = [];
    for (const c of this.ctx.chunks.values()) for (const l of LAYERS) if (c[l]) g.push(c[l]!);
    for (const c of this.ctx.lods.values()) g.push(c.far, c.fence);
    return g;
  }
  /** Runs a stock builder and remembers the triangles it drew. */
  record<T>(it: Item, draw: () => T): T {
    const before = new Map(this.geos().map((g) => [g, g.idx.length])), v = new THREE.Vector3();
    try { return draw(); } finally {
      for (const g of this.geos()) {
        const P = g.pos.a;
        for (let i = before.get(g) ?? 0; i < g.idx.length; i += 3) {
          const a = g.idx[i]! * 3;
          this.byKey.set(vkey(P[a]!, P[a + 1]!, P[a + 2]!), it);
          it.box.expandByPoint(v.set(P[a]!, P[a + 1]!, P[a + 2]!));
        }
      }
    }
  }
  add(kind: string, s: number, build: Item['build'], tall = false) {
    const it: Item = { kind, s, box: new THREE.Box3(), tall, build };
    this.items.push(it);
    return it;
  }
}

const live = new WeakMap<Ctx, More | null>();
let latest: More | null = null;
function of(ctx: Ctx): More | null {
  let s = live.get(ctx);
  if (s === undefined) {
    const m = ctx.tier > 0 ? moreMode(ctx.track.id) : null;
    live.set(ctx, (s = m ? new More(ctx, m) : null));
    latest = s;
  }
  return s;
}

/** Each hook draws the stock object itself and returns true when it has taken it over. */
export function morePad(ctx: Ctx, pi: PathInfo, p: Pad, draw: () => void): boolean {
  const S = of(ctx);
  if (!S || ctx.sample(pi, p.s).kind !== 'water') return false;
  // A pad lying against a ramp stays flat.
  if ((ctx.track.ramps ?? []).some((r) => r.path === p.path && Math.abs(ctx.delta(pi, r.s - r.length / 2, p.s)) < (r.length + p.length) / 2 + 3)) return false;
  S.record(S.add('pad', ctx.sample(pi, p.s).mainS, (k, art, o) => buildFloat(ctx, pi, p, k, art, o)), draw);
  return true;
}

function gate(S: More, pi: PathInfo): Item | null {
  const ctx = S.ctx, id = pi.p.id, opt = GATES[ctx.track.id]?.[id];
  if (!opt) return null;
  const had = S.gates.get(id);
  if (had) return had;
  let site: GateSite | null;
  if (ctx.track.id === 'chinatown-sprint') {
    const sand = pi.p.samples.find((q) => q.surface === 'sand');
    site = sand ? gateSite(ctx, pi, { ...opt, at: sand.s - 1 }) : null;
  } else site = gateSite(ctx, pi, opt);
  if (!site) return null;
  const G = site;
  const it = S.add('gate', ctx.sample(pi, G.s).mainS, (k, art, o) => buildGate(G, k, art, o), true);
  S.gates.set(id, it);
  return it;
}

/** Draws the kit's marker posts at a cut; a gate takes their place. */
export function moreCut(ctx: Ctx, pi: PathInfo, draw: () => void) {
  const S = of(ctx), it = S && gate(S, pi);
  if (S && it) S.record(it, draw); else draw();
}

export function moreGantry(ctx: Ctx, pi: PathInfo, s: number, kind: string, H: number, draw: () => boolean): boolean {
  const S = of(ctx);
  // Chinatown keeps its painted heritage gate.
  if (!S || (kind !== 'start' && kind !== 'finish') || !H || ctx.theme.id === 'heritage') return draw();
  const q = ctx.frameAt(pi, s), f = Frame.at([q.pos.x, q.pos.y, q.pos.z], q.heading);
  const x0 = -(Ctx.edge(q, 1) + 1.4), x1 = Ctx.edge(q, -1) + 1.4;
  const drop = (x: number) => { const p = f.p(x, -x * q.crossSlope, 0); return Math.min(2, Math.max(0, p[1] - ctx.base(p[0], p[2], p[1], q.kind)) - 0.3); };
  const site = { f, x0, x1, H, slope: q.crossSlope, start: kind === 'start', drop: [drop(x0), drop(x1)] as [number, number] };
  return S.record(S.add('gantry', s, (k, art, o) => buildGantry(site, k, art, o, Math.round(s) + 11), true), draw);
}

type Kind = 'solid' | 'tall' | 'sign' | 'shade' | 'fx' | 'decal';

/** Adds the taken-over objects to a built kit. */
export function attachMore(kit: Trackside) {
  const S = latest; latest = null;
  dimming.value = 0;
  if (!S || !kit.cut) { borrowed.length = 0; return; }
  const ctx = S.ctx, cut = kit.cut.bind(kit);
  for (const pi of ctx.paths) if (pi?.p.branch) gate(S, pi);
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre)) return o as THREE.Mesh; return null; };
  const body = find('trackside-feature') ?? find('trackside-solid');
  if (!body) return;
  const src: Record<Kind, THREE.Mesh | null> = { solid: body, tall: body, sign: find('trackside-sign'), shade: find('trackside-shade'), fx: find('trackside-fx'), decal: find('trackside-decal') };
  const root = new THREE.Group(); root.name = 'trackside-stunts-d2';
  kit.group.add(root);

  const box = new THREE.Box3();
  for (const it of S.items) box.union(it.box);
  box.expandByScalar(2);
  const itemAt = (v: number, g: THREE.BufferGeometry) => { const P = g.attributes.position!; return S.byKey.get(vkey(P.getX(v), P.getY(v), P.getZ(v))); };
  const hide: TracksideCut = { layers: [...LAYERS], box, hit: (_x, _y, _z, v, g) => !!itemAt(v, g) };

  const lent: Borrowed[] = [];
  let waiting: Borrowed[] = [], unhide: (() => void)[] | null = null;
  const everywhere = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
  const hideLent = () => {
    if (borrowed.length) { const more = borrowed.splice(0); lent.push(...more); if (unhide) waiting.push(...more); }
    if (!unhide || !waiting.length) return;
    waiting = waiting.filter((b) => {
      let found = false;
      kit.group.traverse((o) => {
        const g = (o as THREE.Mesh).geometry, P = g?.attributes.position;
        if (found || o.name !== b.name || !P || P.count !== b.count) return;
        found = true;
        const r = cutTriangles(g, { layers: [], box: everywhere, hit: (_x, _y, _z, v) => b.keys.has(vkey(P.getX(v), P.getY(v), P.getZ(v))) });
        if (r) unhide!.push(r.undo);
      });
      return !found;
    });
  };
  const setHidden = (on: boolean) => {
    if (on && !unhide) { unhide = [cut(hide)]; waiting = [...lent]; hideLent(); }
    else if (!on && unhide) { unhide.reverse().forEach((f) => f()); unhide = null; waiting = []; }
  };

  const floor = ctx.theme.id === 'night-circuit' ? 0.9 : 0.35;
  const lift = ctx.theme.id === 'night-circuit' ? 0.45 : 0.22;
  const light = (g: Geo, extra: Out['lamps'], own = false) => {
    const P = g.pos.a, N = g.nrm.a, L = g.lit.a, X = g.e4.a, bb = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < g.count; i += 5) bb.expandByPoint(v.fromArray(P, i * 3));
    bb.expandByScalar(45);
    const ls = [...ctx.lamps.filter((l) => bb.containsPoint(v.set(...l.p))), ...extra];
    for (let i = 0; i < g.count; i++) {
      let e = 0;
      for (const l of ls) {
        const dx = l.p[0] - P[i * 3]!, dy = l.p[1] - P[i * 3 + 1]!, dz = l.p[2] - P[i * 3 + 2]!, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
        if (d2 > r2) continue;
        const ndl = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / (Math.sqrt(d2) || 1);
        e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.15 + 0.85 * Math.max(0, ndl));
      }
      const v = Math.max(floor, 2.4 * (1 - Math.exp(-e * 0.8)));
      L[i * 2] = v;
      if (own) X[i * 4 + 3] = (((X[i * 4 + 3]! % 100) + 100) % 100) + 1000 * Math.max(1, Math.round((lift * (0.7 + 0.3 * Math.min(1, v / 2))) / 0.05));
    }
  };

  const hi = ctx.tier >= 2, cast = ctx.opts.castShadows ?? true;
  const reach: Record<Kind, [number, number]> = { solid: [hi ? 120 : 70, 500], tall: [hi ? 140 : 90, 800], sign: [500, 500], shade: [120, 120], fx: [200, 200], decal: [160, 160] };
  const meshes: { m: THREE.Mesh; k: Kind }[] = [];
  type Set_ = { v: string; g: THREE.Group; batches: Batch[]; tris: number; parts: number };
  const sets = new Map<string, Set_>();
  const build = (v: string): Set_ => {
    const g = new THREE.Group(), batches: Batch[] = []; root.add(g);
    let tris = 0, parts = 0;
    if (v !== '0') {
      const look = lookOf(ctx), art = artOf(ctx.atlas, ctx.theme.id);
      const lists: Record<Kind, Piece[]> = { solid: [], tall: [], sign: [], shade: [], fx: [], decal: [] };
      for (const it of S.items) {
        const o = out(); it.build(look, art, o);
        if (!o.near.idx.length) continue;
        light(o.near, o.lamps, true); light(o.far, o.lamps, true); light(o.sign, o.lamps);
        lists[it.tall ? 'tall' : 'solid'].push(o);
        for (const k of ['sign', 'shade', 'fx', 'decal'] as const) lists[k].push({ near: o[k] });
        tris += o.near.triangles; parts++;
      }
      for (const k of Object.keys(lists) as Kind[]) {
        const s = src[k];
        if (!s || !lists[k].some((p) => p.near.idx.length)) continue;
        const b = new Batch(lists[k], s.material as THREE.Material, ...reach[k]), m = b.mesh;
        m.name = `stunts-d2-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
        m.userData.bake = { exclude: true };
        if (k === 'tall' && cast) { m.castShadow = true; m.userData.shadowCascades = 2; }
        g.add(m); meshes.push({ m, k }); batches.push(b);
      }
    }
    const s = { v, g, batches, tris, parts }; sets.set(v, s); return s;
  };
  const first = ctx.paths[0]!.p.samples[0]!.pos, cam = new THREE.Vector3(first.x, first.y, first.z);
  let cur = build('0'), pending = S.mode === 'dev' ? null : S.mode;
  const cull = () => {
    root.visible = kit.isLayerVisible('feature');
    for (const { m, k } of meshes) { const mat = src[k]!.material as THREE.Material; if (k === 'solid' || k === 'tall') patchBuilt(ctx, mat); m.material = mat; }
    for (const b of cur.batches) b.update(cam);
    return cur.batches.reduce((a, b) => a + b.near, 0);
  };
  const show = (v: string) => {
    const pick = (VARIANTS as readonly string[]).includes(v) ? v : '0';
    cur = sets.get(pick) ?? build(pick);
    for (const s of sets.values()) s.g.visible = s === cur;
    setHidden(pick !== '0');
    dimming.value = pick !== '0' ? 1 : 0;
    if (pick !== '0') patchBuilt(ctx, body.material as THREE.Material);
    const r = { v: pick, tris: cur.tris, near: cull(), parts: cur.parts };
    kit.group.userData.stuntsD2 = r;
    return r;
  };
  const win = window as unknown as Record<string, unknown>;
  if (S.mode === 'dev') win.__stuntsD2 = { show, root, items: () => S.items.map((i) => `${i.kind}@${Math.round(i.s)}`) };
  const update = kit.update, dispose = kit.dispose;
  kit.update = (dt, camera, time, simTime) => {
    update.call(kit, dt, camera, time, simTime);
    if (camera) { const c = camera as THREE.Camera; if (c.isCamera) c.getWorldPosition(cam); else { const q = camera as { x: number; y: number; z: number }; cam.set(q.x, q.y, q.z); } }
    if (pending) { const v = pending; pending = null; show(v); }
    hideLent();
    cull();
  };
  kit.dispose = () => {
    for (const { m } of meshes) m.geometry.dispose();
    root.removeFromParent(); delete win.__stuntsD2; dimming.value = 0; dispose.call(kit);
  };
}
