// Builds the quays and the fleet headless and dumps the layout: node tools/eval/lib/node.mjs tools/it-rivercombo/plan.ts out.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createTrackRuntime, getTrackDef } from '../../src/sim/registry';
import { trackOf } from '../../src/sim/track/adapter';
import { loadWorld, world } from '../../src/sim/world';
import { buildTrackside } from '../../src/world/trackside/build';
import { loadSite } from '../../src/world/trackside/city';
import { banks, layout as quays } from '../../src/world/trackside/it/riverbank/layout';
import { layout } from '../../src/world/trackside/it/riverbank-b/layout';
import { ASSET } from '../../src/world/trackside/it/riverbank-b/plan';
import { worldOf } from '../../src/world/trackside/it/riverbank-b/world';
import { Footprint, built } from '../../src/world/trackside/it/rivercombo/ground';
import { buildQuay } from '../../src/world/trackside/it/riverfix2/quay';
import { attachStunts } from '../../src/world/trackside/it/stunts';

export default async function ([out]: string[]) {
  await loadWorld();
  const t = trackOf(createTrackRuntime(getTrackDef('river-run')!, []))!;
  const site = await loadSite(world.services.get('geo') as any, t);
  const g = globalThis as any;
  g.location = { search: '' }; g.window ??= g;
  const kit = buildTrackside(t, { inCity: true, quality: 'medium', theme: 'river', propDensity: 0.6, site, groundHeight: (x, z) => world.groundHeight(x, z) });
  attachStunts(kit);
  const boats = (t.data.meta.river as { boats?: [number, number, number][] }).boats ?? [];
  const props = (kit.footprints ?? []).filter((f) => !f.kind && f.r >= 2 && f.r <= 6 && t.locate(f.x, 1, f.z).outside < 12);
  const room = (x: number, z: number) => {
    let r = t.locate(x, 1, z).outside;
    for (const f of props) if (Math.abs(f.x - x) < 12 && Math.abs(f.z - z) < 12) r = Math.min(r, Math.hypot(f.x - x, f.z - z) - f.r + 1.5);
    for (const [bx, bz, h] of boats) {
      const dx = x - bx, dz = z - bz;
      if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
      const al = Math.max(-7, Math.min(7, dx * Math.sin(h) + dz * Math.cos(h)));
      r = Math.min(r, Math.hypot(dx - Math.sin(h) * al, dz - Math.cos(h) * al) - 0.8);
    }
    return r;
  };
  const Q = quays('landings', true, room, false, true);
  let t0 = performance.now();
  const F = (built.quay = new Footprint());
  for (const ch of Q.chunks) F.add(ch.g.g.pos);
  for (const r of Q.open) F.reserve(r);
  const S = buildQuay('stone');
  built.steps = new Footprint().add(S.near.pos.a, S.near.idx);
  console.log('footprint ms', Math.round(performance.now() - t0), 'cells', F.top.size, 'afloat', built.afloat?.top.size);
  const b = readFileSync(`public/__cursor/assets/${ASSET}`), n = b.readUInt32LE(4), head = JSON.parse(b.subarray(8, 8 + n).toString());
  const W = worldOf(t, kit, (x, z) => world.groundHeight(x, z));
  t0 = performance.now();
  const L = layout(t, head.modules, W);
  console.log('ms', Math.round(performance.now() - t0), 'craft', L.items.filter((i) => i.m === 'bumboat').length, 'lines', L.lines.length);
  const B = banks();
  const where = (x: number, z: number) => {
    const c = B.map((k, i) => { const s = k.find(x, z), o = k.at(s); return { i, s, r: Math.hypot(o.x - x, o.z - z) }; }).sort((p, q) => p.r - q.r)[0]!;
    return `${'SN'[c.i]}${Math.round(c.s)}/${c.r.toFixed(0)}`;
  };
  for (const i of L.items) if (i.m === 'bumboat') console.log(where(i.x, i.z), Math.round(t.locateOn(0, i.x, 1, i.z).s), i.out.toFixed(1));
  const marks: any[] = [];
  B.forEach((k, i) => {
    let row = '';
    for (let s = 0; s <= k.len; s += 5) {
      let d = -14; while (d < 6 && W.wet(k.p(s, d, 0)[0], k.p(s, d, 0)[2])) d += 0.25;
      const p = k.p(s, d - 3.2, 0), o = t.locate(p[0], 1, p[2]).outside;
      const ch = W.open?.(p[0], p[2]) ? 'x' : W.taken(p[0], p[2], 1.5) ? 't' : o < 4.5 ? '.' : '#';
      row += ch;
      if (s % 50 === 0) { const q = k.p(s, 6, 0); marks.push([q[0], q[2], `${'SN'[i]}${s}`]); }
      if (s % 100 === 95 || s + 5 > k.len) { console.log(`${'SN'[i]}${String(Math.floor(s / 100) * 100).padStart(3)} ${row} (route ${Math.round(t.locateOn(0, p[0], 1, p[2]).s)}, out ${o.toFixed(0)}, face ${d.toFixed(1)})`); row = ''; }
    }
  });
  console.log('stock', boats.map(([x, z]) => where(x, z)).join(' '));
  console.log('open', Q.open.map((r) => where(r[0]![0], r[0]![1]) + '-' + where(r[1]![0], r[1]![1])).join(' '));
  writeFileSync(out!, JSON.stringify({ items: L.items, lines: L.lines, marks, cells: [...F.cells(), ...built.steps.cells(), ...(built.afloat?.cells() ?? [])] }));
}
