// Bakes a RaceFlow locator from a gameplay Course so both share one progress scale.
import type { Course, CourseSample } from '../course';
import { autoCheckpoints, Locator, type LocatorRoute, type LocatorSample } from './locator';
import tuning from './tuning.json';

const cache = new WeakMap<object, Locator>();

export function courseLocator(c: Course): Locator {
  const hit = cache.get(c.routes);
  if (hit) return hit;
  const routes: LocatorRoute[] = c.routes.map((r) => {
    const feats = c.features.filter((f) => f.route === r.index);
    const has = (s: number, kinds: string[], pad = 0) => feats.some((f) => kinds.includes(f.kind) && ((s >= f.s0 - pad && s <= f.s1 + pad) || (c.closed && r.index === 0 && s + c.length <= f.s1 + pad && s + c.length >= f.s0 - pad)));
    const conv = (q: CourseSample): LocatorSample => {
      const air = q.mode === 'air' || q.mode === 'glide' || q.mode === 'scripted' || r.kind === 'glide';
      const glide = has(q.s, ['glidePad']);
      return {
        x: q.pos.x, y: q.pos.y, z: q.pos.z, heading: q.heading, halfWidth: q.halfWidth,
        extL: q.halfWidth + q.runoffL + (q.edgeL === 'verge' ? 4 : 0), extR: q.halfWidth + q.runoffR + (q.edgeR === 'verge' ? 4 : 0),
        loose: air || glide || q.mode === 'rail', free: q.mode === 'scripted' || q.mode === 'rail' || r.kind === 'rail',
        safe: (q.mode === 'road' || q.mode === 'water') && !glide && !has(q.s, ['gap', 'ramp', 'hazard'], 2),
      };
    };
    const samples = r.samples.map(conv);
    if (r.closed) samples.push(samples[0]);
    const s0 = r.index ? r.p0 : 0, s1 = r.index ? r.p1 : c.length;
    return { id: r.id, loop: r.closed, s0, s1, samples, ratio: (s1 - s0) / Math.max(1, r.length) };
  });
  const cps: number[] = [];
  const loc = new Locator(routes, cps);
  const given = c.checkpoints?.length ? c.checkpoints : null;
  const authored = given && (!c.track || Array.isArray(c.track.def.checkpoints));
  if (authored) cps.push(...given);
  else cps.push(...autoCheckpoints(loc, c.startP, c.startP + c.lapLength, given?.length && !c.track ? given.length : undefined).map((s) => loc.wrap(s)));
  // Keep at least a few gates even when branches cover most of a lap.
  if (!authored && cps.length < tuning.course.minCheckpoints - 1) {
    cps.length = 0;
    for (let i = 1; i < tuning.course.minCheckpoints; i++) cps.push(loc.wrap(c.startP + (i * c.lapLength) / tuning.course.minCheckpoints));
  }
  cache.set(c.routes, loc);
  return loc;
}
