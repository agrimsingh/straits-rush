/** Generates all static geometry of one track from its compiled form. */
import { hostCompileOptions } from '../../sim/track/adapter';
import type { Track } from '../../sim/track/track';
import type { Hazard } from '../../sim/track/types';
import { buildBarriers } from './barriers';
import { Ctx, type Site } from './ctx';
import { buildFeatures } from './features';
import type { Look } from './material';
import { STRIDE, type Packed } from './mesh';
import { buildChevrons, buildGantries, buildLamps, buildStands, planLamps } from './props';
import { buildRoad } from './road';
import { buildPieces, planPieces } from './setpieces';

export interface Built {
  chunks: Packed[];
  leaves: Packed[];
  /** Every lantern of the track, drawn in one call. */
  sprites: Packed | null;
  movers: { h: Hazard; mesh: Packed; heading: number }[];
  look: Look;
  stats: { tris: number; verts: number; bytes: number; chunks: number; ms: number; counts: Record<string, number> };
}

export function siteFor(t: Track): Site {
  const h = hostCompileOptions(t.spec), base = t.spec.baseY ?? 4;
  return { ground: h.groundHeight ?? (() => base), water: h.waterLevel ?? t.spec.waterY ?? 1, wet: h.overWater };
}

export function buildTrack(t: Track, site: Site = siteFor(t)): Built {
  const t0 = performance.now();
  const c = new Ctx(t, site);
  for (const w of t.data.wallRides) c.claim(w.path, w.side, w.s0 - 10, w.s1 + 5);
  planPieces(c);
  const lamps = planLamps(c);
  buildGantries(c);
  buildStands(c);
  buildPieces(c);
  buildRoad(c);
  buildBarriers(c);
  const movers = buildFeatures(c);
  buildChevrons(c);
  buildLamps(c, lamps.filter((l) => !c.claimed(l.p, l.side, l.s)));
  const chunks = c.chunks.filter((m) => m.ni > 0).map((m) => m.pack()), leaves = c.chunks.filter((m) => m.cut!.ni > 0).map((m) => m.cut!.pack());
  const mv = movers.map((m) => ({ h: m.h, mesh: m.mesh.pack(), heading: m.heading }));
  let tris = 0, verts = 0, bytes = 0;
  // Far lanterns first, as drivers mostly look ahead.
  const sprites = c.sprites.ni ? c.sprites.pack(2, true) : null;
  for (const p of [...chunks, ...leaves, ...mv.map((m) => m.mesh), ...(sprites ? [sprites] : [])]) { tris += p.index.length / 3; verts += p.verts; bytes += p.verts * STRIDE + p.index.byteLength; }
  return { chunks, leaves, sprites, movers: mv, look: c.kit.look, stats: { tris, verts, bytes, chunks: chunks.length, ms: Math.round(performance.now() - t0), counts: c.counts } };
}
