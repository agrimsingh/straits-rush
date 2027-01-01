// Hands a built trackside kit's route, fittings and occluders to the light field.
import { Color } from 'three';
import { fieldInput, fieldOnTrack, nightFieldOn, publishRoute } from './api';
import type { FieldMesh, FieldPath, V3 } from './api';
import { DUSK_TRACK, duskLive, publishDuskRoute } from '../dusk-live/api';

interface GeoLike { pos: { a: ArrayLike<number> }; idx: ArrayLike<number> }
interface SampleLike { pos: { x: number; y: number; z: number }; heading: number; halfWidth: number; shoulderL: number; shoulderR: number; wallL: boolean; wallR: boolean; s: number; crossSlope: number; solid: boolean; kind: string }
interface KitLike {
  track?: { id: string };
  theme: { id: string; light: number };
  paths: ({ p: { samples: SampleLike[]; spacing: number; closed: boolean } } | undefined)[];
  fixtures: { p: V3; to: V3; lux: number; r: number; cone: number; c: number }[];
  lamps: { p: V3; r: number; k: number }[];
  chunks: Map<number, Partial<Record<string, GeoLike>>>;
  lods: Map<number, { far: GeoLike }>;
  edgeCover: { posts?: { x: number; y: number; z: number; r: number }[]; barriers: { points: V3[] }[]; taken: readonly { x: number; z: number; r: number }[] };
  opts: { groundHeight?: (x: number, z: number) => number; site?: { roofAt?: (x: number, z: number) => number } };
}

const lin = (c: number): V3 => { const k = new Color(c); return [k.r, k.g, k.b]; };
const copy = (g: GeoLike): FieldMesh => ({ pos: Float32Array.from(g.pos.a), idx: Uint32Array.from(g.idx) });

/** Call before the kit releases its geometry. */
export function kitRoute(ctx: KitLike): () => void {
  const bake = nightFieldOn && fieldInput.live && fieldOnTrack(ctx.track?.id);
  // A route left over from the previous track must not light this one.
  if (!bake && nightFieldOn && fieldInput.live && fieldInput.route) { fieldInput.route = null; fieldInput.version++; }
  // The live dusk lighting keeps its own copy of the route and fittings.
  const dusk = duskLive.live && ctx.track?.id === DUSK_TRACK;
  if (!bake && !dusk) return () => {};
  const meshes: FieldMesh[] = [];
  if (bake) for (const c of ctx.chunks.values()) for (const l of ['solid', 'detail', 'feature']) { const g = c[l]; if (g?.idx.length) meshes.push(copy(g)); }
  if (bake) for (const c of ctx.lods.values()) if (c.far.idx.length) meshes.push(copy(c.far));
  const paths: FieldPath[] = [];
  for (const pi of ctx.paths) {
    if (!pi) continue;
    const samples = pi.p.samples.filter((q) => q.solid && q.kind !== 'water').map((q) => ({
      x: q.pos.x, y: q.pos.y, z: q.pos.z, heading: q.heading, half: q.halfWidth, left: q.halfWidth + q.shoulderL, right: q.halfWidth + q.shoulderR,
      wallL: q.wallL, wallR: q.wallR, s: q.s, slope: q.crossSlope,
    }));
    if (samples.length) paths.push({ samples, spacing: pi.p.spacing, closed: pi.p.closed });
  }
  if (!paths.length) return () => {};
  const route = {
    circuit: ctx.theme.id === 'night-circuit', garden: ctx.theme.id === 'garden', paths, meshes,
    fixtures: ctx.fixtures.map((f) => ({ p: f.p, to: f.to, lux: f.lux, range: f.r, cone: f.cone, color: lin(f.c) })),
    fill: ctx.lamps, color: lin(ctx.theme.light),
    barriers: ctx.edgeCover.barriers.map((b) => b.points), blocks: ctx.edgeCover.taken, posts: ctx.edgeCover.posts,
    groundAt: ctx.opts.groundHeight,
  };
  const off = bake ? publishRoute(route) : () => {}, offDusk = dusk ? publishDuskRoute(route) : () => {};
  return () => { off(); offDusk(); };
}
