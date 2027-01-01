/**
 * Replants the trees of Bayfront Avenue on skyline-glide with Hopea grown to match street photos.
 * The stretch keeps its beds, kerbs and spectators, and the new trees share its foliage materials.
 */
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import type { Track } from '../../../sim/track';
import { makeFrame } from '../../../sim/track/surface';
import { LOOKS, SLOTS, pack, patch } from '../daytrace/light';
import { brokenShader } from '../dense/stream';
import type { VegDriver } from '../runtime/driver';
import { IS_TALL } from '../runtime/field';
import { grow, type Grown } from './grow';
import { balls, castTree, LODS, meshTree, Soup, type Kit } from './mesh';
import { stripTrees } from './strip';
import type { Look, Plan, V3 } from './types';
import { HEAD, lightVolume } from './volume';
import { RUN, type Sources } from './gate';

const KIT = 'lookdev/straitsview.pack.bin/kit.json';
/** Raised verge of the stretch: span and height. */
const VERGE = { s0: 1626, s1: 1722, reach: 8, h: 0.16 };
const CHUNK = 60;

export interface Stats { trees: number; dropped: number; moved: number; skipped: number[]; tris: number; draws: number; ms: number; texMB: number }
export interface Host { stats: Stats; root: THREE.Group; update(): void; setActive(on: boolean): void; dispose(): void }

interface FanSet { n: number; x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number> }
interface Fans { sets?: Map<string, FanSet>; defs?(): Iterable<{ id: string; spots?: readonly { pos: { x: number; y: number; z: number } }[] }> }
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number } | null }

/** Offsets tried, along and outward, when spectators stand where a trunk was meant to go. */
const NUDGE: [number, number][] = [[0, 0], [1.2, 0], [-1.2, 0], [0, 0.8], [2.4, 0], [-2.4, 0], [1.2, 0.8], [-1.2, 0.8], [0, 1.6]];
const ROOM = 0.9;

function spectators(b: readonly number[]): number[] {
  const fans = (globalThis as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans, out: number[] = [];
  if (!fans?.sets) return out;
  const put = (x: number, y: number, z: number) => { if (x > b[0] && z > b[1] && x < b[2] && z < b[3]) out.push(x, y, z); };
  for (const s of fans.sets.values()) for (let i = 0; i < s.n; i++) put(s.x[i], s.y[i], s.z[i]);
  if (fans.defs) for (const d of fans.defs()) if (!fans.sets.has(d.id)) for (const q of d.spots ?? []) put(q.pos.x, q.pos.y, q.pos.z);
  return out;
}

function volumeTex(d: Uint8Array, n: V3) {
  const t = new THREE.Data3DTexture(d, n[0], n[1], n[2]);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

export async function build(ctx: WorldContext, scene: THREE.Object3D, t: Track, d: VegDriver | null, plan: Plan, src: Sources): Promise<Host | null> {
  const run = scene.getObjectByName(RUN), foliage = run?.getObjectByName('baked-foliage');
  if (!run || !foliage) return null;
  const kit = await assetIO.json<Kit>(KIT);
  const t0 = performance.now(), look: Look = plan.look ?? {}, fr = makeFrame();
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const at = (s: number, side: number, e: number) => {
    t.frameAt(0, s, fr);
    const o = side > 0 ? fr.L + e : -(fr.R + e), x = fr.x + fr.fz * o, z = fr.z - fr.fx * o;
    const g = ctx.world.groundHeight(x, z), r = roads?.surfaceAt?.(x, z, g)?.y;
    let y = r !== undefined && Math.abs(r - g) < 2 ? r : g;
    if (s >= VERGE.s0 && s <= VERGE.s1 && e < VERGE.reach) y = Math.max(y, fr.y + VERGE.h + 0.05);
    return { p: [x, y - 0.05, z] as V3, ix: -fr.fz * side, iz: fr.fx * side };
  };
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const widen = (x: number, z: number) => { box[0] = Math.min(box[0], x - 6); box[1] = Math.min(box[1], z - 6); box[2] = Math.max(box[2], x + 6); box[3] = Math.max(box[3], z + 6); };
  for (const q of plan.trees) { const { p } = at(q.s, q.side, q.e); widen(p[0], p[2]); }
  for (const [x, z] of plan.drop) widen(x, z);
  const fans = spectators(box);
  const free = (p: V3) => { for (let i = 0; i < fans.length; i += 3) if (Math.abs(fans[i + 1] - p[1]) < 2.5 && (fans[i] - p[0]) ** 2 + (fans[i + 2] - p[2]) ** 2 < ROOM * ROOM) return false; return true; };

  const stats: Stats = { trees: 0, dropped: 0, moved: 0, skipped: [], tris: 0, draws: 0, ms: 0, texMB: 0 };
  const grown: { g: Grown; s: number; back: boolean }[] = [];
  for (const q of plan.trees) {
    let spot: ReturnType<typeof at> | null = null;
    for (const [ds, de] of NUDGE) { const c = at(q.s + ds, q.side, q.e + de); if (free(c.p)) { spot = c; if (ds || de) stats.moved++; break; } }
    if (!spot) { stats.skipped.push(q.s); continue; }
    const lean = q.lean ?? 0.8, th = q.cast ?? 0;
    grown.push({ s: q.s, back: !!q.back, g: grow({ pos: spot.p, h: q.h, w: q.w, clear: q.clear, habit: q.habit, lean: [spot.ix * lean, 0, spot.iz * lean], dense: q.dense ?? 1, seed: q.seed, cast: [spot.ix * th, 0, spot.iz * th] }) });
  }
  if (!grown.length) return null;
  stats.trees = grown.length;
  const trees = grown.map((q) => q.g);
  t.frameAt(0, 1690, fr);
  const ground = Math.min(...trees.map((g) => g.pos[1]));
  const vol = lightVolume(balls(trees, look), [fr.fx, fr.fz], ground);

  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (owned.push(x), x);
  const tex = [own(volumeTex(vol.a, vol.head.n)), own(volumeTex(vol.b, vol.head.n))], K = new Float32Array(SLOTS), B = LOOKS.base;
  stats.texMB = Math.round((vol.a.length * 2) / 1e5) / 10;
  pack({ ...B, sun: B.sun * (look.sun ?? 1), sky: B.sky * (look.sky ?? 1), bounce: B.bounce * (look.bounce ?? 1), sat: B.sat * (look.sat ?? 1) }, K);
  const lit = (m: THREE.ShaderMaterial, kind: 'leaf' | 'bark') => {
    const c = own(m.clone());
    c.uniforms = { ...m.uniforms, dtA: { value: tex[0] }, dtB: { value: tex[1] }, dtK: { value: K } };
    c.fragmentShader = patch(m.fragmentShader, kind, vol.head); c.name = `hopea-${kind}`;
    return c;
  };
  const mats = { bark: [src.bark, lit(src.bark, 'bark')], leaf: [src.leaf, lit(src.leaf, 'leaf')] };

  const root = new THREE.Group(); root.name = 'hopea-trees';
  const chunks: { box: THREE.Box3; lods: THREE.Group[]; tris: number[]; cur: number }[] = [], swaps: [THREE.Mesh, 'bark' | 'leaf'][] = [];
  const shadows = !!src.cast && !!src.solid;
  const groups = new Map<number, typeof grown>();
  for (const q of grown) { const k = Math.floor(q.s / CHUNK); groups.set(k, [...(groups.get(k) ?? []), q]); }
  for (const g of groups.values()) {
    const o = g[0].g.pos, bb = new THREE.Box3(), lods: THREE.Group[] = [], tris: number[] = [];
    for (const [li, D] of LODS.entries()) {
      const w = new Soup(o), l = new Soup(o), G = new THREE.Group(); G.position.fromArray(o);
      for (const tr of g) meshTree(tr.g, w, l, kit, vol, tr.back && li === 0 ? LODS[1] : D, look);
      for (const [s, kind] of [[w, 'bark'], [l, 'leaf']] as const) {
        const m = new THREE.Mesh(own(s.build()), mats[kind][0]); m.name = kind === 'bark' ? 'foliage-bark' : 'foliage-leaves';
        m.userData.noReflection = true; m.receiveShadow = shadows; G.add(m); swaps.push([m, kind]);
      }
      G.visible = false; root.add(G); lods.push(G); tris.push((w.i.length + l.i.length) / 3);
    }
    if (shadows) {
      const w = new Soup(o), l = new Soup(o);
      for (const tr of g) castTree(tr.g, w, l, kit, look);
      for (const [s, mat] of [[w, src.solid!], [l, src.cast!]] as const) {
        const c = new THREE.Mesh(own(s.build()), mat); c.position.fromArray(o); c.castShadow = true; c.name = 'hopea-caster';
        c.userData.shadowCascades = 3; c.userData.noReflection = true;
        c.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(c);
        root.add(c);
      }
    }
    for (const tr of g) bb.expandByPoint(new THREE.Vector3(...tr.g.pos));
    bb.min.y -= 50; bb.max.y += 50;
    chunks.push({ box: bb, lods, tris, cur: -1 });
  }

  let unhide: (() => void) | null = null;
  const hide = (on: boolean) => {
    if (!d || !plan.drop.length || on === !!unhide) return;
    const f = d.field;
    if (on) {
      f.sync();
      const hit = (i: number) => { const F = f.d; return !!IS_TALL[F.sp[i]] && !F.custom[i] && plan.drop.some(([x, z]) => (x - F.x[i]) ** 2 + (z - F.z[i]) ** 2 < 0.64); };
      unhide = f.hide({ bounds: box as [number, number, number, number], plant: hit });
      stats.dropped = 0;
      for (let i = 0; i < f.d.n; i++) if (f.d.hidden[i] && f.present(i) && hit(i)) stats.dropped++;
    } else { unhide?.(); unhide = null; }
    d.view?.snap();
  };
  hide(true);
  const back = stripTrees(foliage);
  run.add(root);
  const redraw = () => { for (const o of ctx.scene.children) (o as { shadow?: { invalidate?(): void } }).shadow?.invalidate?.(); };
  redraw();
  const setActive = (on: boolean) => { root.visible = on; back(!on); hide(on); redraw(); };

  const traced = new THREE.Vector3(...HEAD.sun).normalize(), sun = src.leaf.uniforms.fSunDir.value as THREE.Vector3;
  let shown = false, dead = false, frames = 0;
  const show = (v: boolean) => { if (v === shown) return; shown = v; for (const [m, k] of swaps) m.material = mats[k][v ? 1 : 0]; };
  const update = () => {
    const e = ctx.env;
    show(!dead && sun.dot(traced) > 0.985 && e.rain < 0.3 && e.night < 0.3);
    if (shown && ++frames === 60 && brokenShader(ctx.renderer, [mats.bark[1], mats.leaf[1]])) { dead = true; show(false); console.warn('[hopea] shader failed to compile'); }
    stats.tris = stats.draws = 0;
    for (const c of chunks) {
      const dist = c.box.distanceToPoint(ctx.camera.position), l = dist < 30 ? 0 : dist < 90 ? 1 : dist < 450 ? 2 : -1;
      if (l !== c.cur) { if (c.cur >= 0) c.lods[c.cur].visible = false; if (l >= 0) c.lods[l].visible = true; c.cur = l; }
      if (l >= 0) { stats.tris += c.tris[l]; stats.draws += 2; }
    }
  };
  update();
  stats.ms = Math.round(performance.now() - t0);
  return {
    stats, root, update, setActive,
    dispose() {
      setActive(false); root.removeFromParent();
      for (const x of owned.splice(0)) x.dispose();
    },
  };
}
