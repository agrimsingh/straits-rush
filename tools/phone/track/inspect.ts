// Summarises what each compiled track holds. npm run headless -- tools/phone/track/inspect.ts [id]
import { tracks } from '../../../src/sim/registry';
import { hostCompileOptions, trackOf } from '../../../src/sim/track/adapter';
import { loadWorld, world } from '../../../src/sim/world';

const r = (v: number) => Math.round(v);
const r1 = (v: number) => Math.round(v * 10) / 10;

export default async function (args: string[]) {
  await loadWorld();
  for (const def of tracks.values()) {
    if (args[0] && def.id !== args[0]) continue;
    const t = trackOf(def);
    if (!t) continue;
    const d = t.data, host = hostCompileOptions(t.spec);
    console.log(`\n##### ${d.id} "${d.name}" len=${r(d.length)} closed=${d.closed} start=${r(d.startS)} finish=${r(d.finishS)} tod=${d.timeOfDay} ${d.weather} accent=${d.accent} baseY=${t.spec.baseY} waterY=${t.spec.waterY}/${host.waterLevel}`);
    console.log('colliders in races:', [...world.colliders].filter((c) => c.inRaces).map((c) => c.id).join(','));
    for (const p of d.paths) {
      const b = p.branch;
      console.log(`-- path ${p.index} ${p.id} len=${r(p.length)} sp=${r1(p.spacing)} ${b ? `${b.kind} "${b.name}" ${b.traversal} main ${r(b.mainSplitS)}..${r(b.mainMergeS)} side=${b.side} hidden=${b.hidden} drop=${b.dropMerge} boost=${b.needsBoost}` : ''}`);
      let key = '', from = 0, txt = '';
      for (let i = 0; i <= p.samples.length; i++) {
        const m = p.samples[i];
        const k = m ? `${m.kind}${m.solid ? '' : '(air)'} ${m.surface}/${m.shoulderSurface} L:${m.edgeL}${m.wallL ? 'W' : ''}${m.runoffL ? 'r' : ''} R:${m.edgeR}${m.wallR ? 'W' : ''}${m.runoffR ? 'r' : ''} [${m.style}]` : '';
        if (k !== key) {
          if (key) console.log(`   ${r(from)}-${r(m ? m.s : p.length)} ${key} ${txt}`);
          key = k;
          if (m) { from = m.s; const g = host.groundHeight?.(m.pos.x, m.pos.z) ?? 0; txt = `hw=${r1(m.halfWidth)} sh=${r1(m.shoulderL)}/${r1(m.shoulderR)} y=${r1(m.pos.y)} up=${r1(m.pos.y - g)} hr=${r(m.headroom)}`; }
        }
      }
    }
    const sp = (q: { id: string | number; path: number; s0: number; s1: number }) => `${q.id}@${q.path}:${r(q.s0)}-${r(q.s1)}`;
    const at = (q: { id: string; path: number; s: number; offset: number }) => `${q.id}@${q.path}:${r(q.s)}/${r1(q.offset)}`;
    console.log('ramps', d.ramps.map((q) => `${at(q)} w${r1(q.width)} l${r1(q.length)} h${r1(q.height)} b${r1(q.bevelL)}/${r1(q.bevelR)}${q.glide ? ' G' : ''}${q.boost ? ' B' : ''}`).join(' | '));
    console.log('gaps', d.gaps.map((q) => `${sp(q)} drop${r1(q.drop)}`).join(' | '));
    console.log('pads', d.pads.length, d.pads.slice(0, 6).map((q) => `${q.kind} ${at(q)} ${r1(q.width)}x${r1(q.length)}`).join(' | '));
    console.log('strips', d.boostStrips.map((q) => `${sp(q)} o${q.offset} w${q.width} full=${q.full}`).join(' | '));
    console.log('rails', d.rails.map((q) => `${q.name}@${q.path}:${r(q.s0)}-${r(q.s1)} o${q.offset} h${r1(q.points[1].y - t.pointAt(q.path, q.s0 + 2, q.offset).y)}`).join(' | '));
    console.log('rides', d.wallRides.map((q) => `${sp(q)} side${q.side} h${q.height}`).join(' | '));
    for (const g of d.glides) console.log('glide', sp(g), `hw${g.halfWidth} land ${r(g.landing0)}-${r(g.landing1)} pad=${g.pad} rings=${g.rings.map((x) => `${r(x.s)}/${r(x.offset)} r${x.radius} ${x.route ?? ''}`).join(',')} up=${g.updrafts.map((x) => `${r(x.s)} r${x.radius} ${r(x.bottom)}-${r(x.top)}`).join(',')} fork=${g.fork?.routes.map((x) => x.id + x.color).join(',') ?? ''}`);
    console.log('water', d.water.map((q) => `${sp(q)} y${q.y} ${q.marker}`).join(' | '));
    console.log('transfers', d.transfers.map((q) => `${sp(q)} ${q.kind} hw${q.halfWidth} len${r(q.length)} ${q.exit}`).join(' | '));
    console.log('hazards', d.hazards.map((q) => `${at(q)} ${q.kind} r${q.radius}${q.motion ? ' M' : ''}`).join(' | '));
    console.log('walls', d.walls.length, [...new Set(d.walls.map((w) => `${w.height}/${w.side}/${w.rideable ? 'R' : ''}${w.invisible ? 'I' : ''}`))].join(','), d.walls.filter((w) => w.side === 0).map((w) => sp(w)).join(' '));
    console.log('noses', t.noses.length, 'pockets', t.pockets.length);
    console.log('sections', d.sections.map((q) => `${q.name}[${q.tag}]${r(q.s0)}-${r(q.s1)}`).join(' | '));
    console.log('corners', d.corners.map((q) => `${q.path}:${r(q.apex)} ${q.dir * r(q.turnDeg)} r${r(q.radius)}`).join(' | '));
    console.log('markers', d.markers.map((q) => `${q.id}:${q.kind}:${q.label}:${JSON.stringify(q.data)}`).join(' | '));
    console.log('spectators', d.spectators.length, d.spectators.slice(0, 8).map((q) => `${q.id}:${q.pose}:${q.points.length}`).join(' '));
    console.log('meta', JSON.stringify(d.meta).slice(0, 3000));
  }
}
