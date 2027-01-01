import { trackOf } from '../../src/sim/track';
import def from '../../src/tracks/river-run/track';
import { bankSpots } from '../../src/world/trackside/it/riverfix/banks';
import { layout, VARIANTS } from '../../src/world/trackside/it/riverbank/layout';
export default async function () {
  const t = trackOf(def)!;
  const boats = (t.data.meta.river as { boats?: [number, number, number][] } | undefined)?.boats ?? [];
  const room = (x: number, z: number) => {
    let r = t.locate(x, 1, z).outside;
    for (const [bx, bz, h] of boats) {
      const dx = x - bx, dz = z - bz;
      if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
      const al = Math.max(-7, Math.min(7, dx * Math.sin(h) + dz * Math.cos(h)));
      r = Math.min(r, Math.hypot(dx - Math.sin(h) * al, dz - Math.cos(h) * al) - 0.8);
    }
    return r;
  };
  const crowd = bankSpots(t, () => true);
  for (const v of VARIANTS) for (const fine of [true, false]) {
    const t0 = performance.now(), L = layout(v, fine, room);
    let bad = 0, inside = 0;
    for (const c of L.chunks) for (const p of [c.g, c.c]) { const a = p.g.pos; for (let i = 0; i < a.length; i += 3) { if (!Number.isFinite(a[i] + a[i + 1] + a[i + 2])) bad++; else if (i % 90 === 0 && t.locate(a[i], 1, a[i + 2]).outside < 1.5) { if (inside++ < 5) console.log('near', a[i], a[i + 2]); } } }
    console.log(v, fine, Math.round(performance.now() - t0), 'ms', L.chunks.map((c) => `${Math.round(c.g.tris / 1000)}+${Math.round(c.c.tris / 100) / 10}`).join(' '), 'total', L.chunks.reduce((n, c) => n + c.g.tris + c.c.tris, 0), 'people', L.people.length, 'keep', L.keep.length, 'bad', bad, 'inside', inside);
    const t1 = performance.now();
    L.ground.reset(L.people);
    const now = crowd.map((g, i) => { const f = g.map((q) => ({ ...q.pos, h: q.heading, kind: q.seatHeight ? 1 : 0, seat: 0.45 })); L.ground.move(`g${i}`, f); return f; }).flat();
    console.log('  spectators', crowd.flat().length, 'moved', L.ground.moved, 'lost', L.ground.lost, 'seated', now.filter((q) => q.kind & 1).length, Math.round(performance.now() - t1), 'ms');
  }
}
