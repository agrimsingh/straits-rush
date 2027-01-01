// Dumps track corridors and landmark metadata for the offline baker.
// npm run headless -- tools/phone/landmarks/survey.ts <out.json>
import { writeFileSync } from 'node:fs';
import { getTrack, listSpecs } from '../../../src/tracks/registry';
import { authoredMetas } from '../../../src/world/landmarks/_kit/api';

const r = (v: number) => Math.round(v * 100) / 100;

export default function main(args: string[]) {
  const tracks: Record<string, unknown> = {};
  for (const spec of listSpecs()) {
    if (spec.inCity === false) continue;
    const t = getTrack(spec.id)!, d = t.data;
    tracks[spec.id] = {
      timeOfDay: spec.timeOfDay,
      sections: d.sections.map((s) => ({ name: s.name, s0: r(s.s0), s1: r(s.s1) })),
      paths: d.paths.map((p) => ({
        id: p.id, closed: p.closed, spacing: p.spacing, kind: p.branch?.kind ?? 'main',
        // x y z heading hw shL shR headroom crossSlope solid kind safeL safeR
        samples: p.samples.map((s) => [r(s.pos.x), r(s.pos.y), r(s.pos.z), +s.heading.toFixed(4), r(s.halfWidth), r(s.shoulderL), r(s.shoulderR), r(s.headroom), +s.crossSlope.toFixed(4), s.solid ? 1 : 0, s.kind, r(s.safeL), r(s.safeR), s.mode]),
      })),
      transfers: d.transfers.map((x) => ({ hw: x.halfWidth, pts: x.points.map((p) => [r(p.x), r(p.y), r(p.z)]) })),
      glides: d.glides.map((g) => ({ hw: g.halfWidth, above: g.above, below: g.below, routes: (g.fork?.routes ?? []).map((q) => ({ hw: q.halfWidth, pts: q.points.map((p) => [r(p.x), r(p.y), r(p.z)]) })) })),
      rails: d.rails.map((x) => x.points.map((p) => [r(p.x), r(p.y), r(p.z)])),
    };
  }
  const landmarks = authoredMetas().map((m) => ({
    id: m.id, name: m.name, tier: m.tier, district: m.district, origin: m.origin, rot: m.rotationY ?? 0, height: m.height,
    bounds: m.world.bounds, replaces: m.replaces,
    footprint: m.masks.filter((k) => k.appliesTo?.includes('buildings')).map((k) => k.ring!.map((p) => [r(p[0]), r(p[1])])),
    views: m.views ?? {},
    paths: m.world.paths.map((p) => ({ id: p.id, kind: p.kind, width: p.width, clearance: p.clearance })),
  }));
  writeFileSync(args[0], JSON.stringify({ tracks, landmarks }));
}
