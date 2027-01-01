// Rewrites cameras.json from the current world and reports placement counts:
// node scripts/headless.mjs src/world/edge/dev/cameras.ts [report.json]
import { writeFileSync } from 'node:fs';
import { courseShape, roamShape, worldSite } from '../../../sim/race/edge/shape';
import { createTrackRuntime, getTrackDef } from '../../../sim/registry';
import { trackOf } from '../../../sim/track/adapter';
import { loadWorld, world } from '../../../sim/world';
import { buildTrackside } from '../../trackside/build';
import { loadSite } from '../../trackside/city';
import { roamShots, type Shot } from '../cameras';
import { SANDBOX_SHOTS } from '../edge.sandbox';
import { CourseGuard } from '../guard';
import { layoutEdge, type Layout } from '../layout';
import { citySite } from '../site';
import { EdgeView, modelKit } from '../view';
import { auditCourse, clearShots } from './audit';

const TRACKS: [string, number][] = [['marina-night', 21.5], ['river-run', 17], ['supertree-loop', 20], ['chinatown-sprint', 16], ['skyline-glide', 15]];

function measure(L: Layout, shots: Shot[]) {
  const v = new EdgeView(L), views = [];
  for (const s of L.spots) { v.update({ x: s.x + s.fx * 15, y: s.y + 2, z: s.z + s.fz * 15 }, 0); views.push({ ...v.stats }); }
  v.dispose();
  const tris = views.map((x) => x.triangles).sort((a, b) => a - b);
  return { instances: L.items.length, closures: L.spots.filter((s) => s.kind === 'closure').length, gaps: L.spots.filter((s) => s.kind === 'gap').length, lights: L.lamps.length, skipped: L.skipped, shots: shots.length,
    maxInstancesInRange: Math.max(0, ...views.map((x) => x.drawn)), medianTrisInRange: tris[tris.length >> 1] ?? 0, maxTrisInRange: tris[tris.length - 1] ?? 0, maxDraws: Math.max(0, ...views.map((x) => x.draws)) };
}

export default async function ([report]: string[]) {
  const rep: Record<string, unknown> = {};
  await loadWorld();
  const site = citySite(world), es = worldSite();
  const out: Record<string, { query: string; shots: Shot[] }> = {};
  const sb: Shot[] = Object.entries(SANDBOX_SHOTS).map(([name, cam]) => ({ name, time: 14.5, cam }));
  for (const n of ['closure', 'close', 'hoarding', 'water']) sb.push({ name: `${n}-night`, time: 21.5, cam: SANDBOX_SHOTS[n] });
  out.sandbox = { query: 'sandbox=edge', shots: sb };
  const roam = layoutEdge(roamShape(world.bounds, es), site);
  out.freeroam = { query: 'mode=freeroam', shots: roamShots(roam, site) };
  if (report) rep.freeroam = measure(roam, out.freeroam.shots);
  for (const [id, time] of TRACKS) {
    const t = trackOf(createTrackRuntime(getTrackDef(id)!, []))!;
    const kit = buildTrackside(t, { inCity: true, quality: 'medium', site: await loadSite(world.services.get('geo'), t), groundHeight: (x, z) => world.groundHeight(x, z) });
    const L = layoutEdge(courseShape(t, true, es), site, { track: t, cover: kit.edgeCover, spectators: kit.spectators });
    const shape = courseShape(t, true, es), shots = clearShots(L, t, kit, site, time);
    out[id] = { query: `track=${id}`, shots };
    if (report) {
      const g = new CourseGuard(t);
      rep[id] = { ...measure(L, shots), audit: auditCourse(t, shape, kit, L), kitClosures: kit.edgeCover!.closures.length, onCourse: L.items.filter((i) => !g.clear(i.x, i.y, i.z, 0)).length };
    }
    kit.dispose();
  }
  if (report) {
    rep.models = Object.fromEntries([...modelKit().lods].filter(([k]) => !/mural.[1-5]/.test(k)).map(([k, l]) => [k, l.map((x) => x.tris)]));
    writeFileSync(report, JSON.stringify(rep, null, 1));
  }
  writeFileSync('src/world/edge/dev/cameras.json', JSON.stringify(out, null, 1));
}
