// node scripts/headless.mjs tools/characters/it/market/carts.ts <out.json>
// Lists the satay carts, parasol tables and annexes around Lau Pa Sat for layout.py, in world space.
// Each fixture has its centre, the unit vectors along its width (ax, az) and out of its front (fx, fz).
import fs from 'node:fs';
import { ANNEXES, annexRect, CARTS, inRect, ORIGIN, PARASOLS, ROT, type Rect } from '../../../../src/world/landmarks/lau-pa-sat/plan';
import { hallPeople } from '../../../../src/world/landmarks/lau-pa-sat/seating';
import { stallRand } from '../../../../src/world/landmarks/lau-pa-sat/stalls';

type P2 = [number, number];
const c = Math.cos(ROT), s = Math.sin(ROT);
const W = ([x, z]: P2): P2 => [ORIGIN[0] + x * c + z * s, ORIGIN[2] - x * s + z * c];
const frame = (r: Rect) => {
  const o = W([r.x, r.z]), a = W(inRect(r, 1, 0)), f = W(inRect(r, 0, 1));
  return { x: o[0], z: o[1], ax: a[0] - o[0], az: a[1] - o[1], fx: f[0] - o[0], fz: f[1] - o[1], w: r.w, d: r.d };
};
const turn = (rot: number, x: number, z: number): P2 => [x * Math.cos(rot) + z * Math.sin(rot), -x * Math.sin(rot) + z * Math.cos(rot)];

export default function run([out]: string[]) {
  const folk = hallPeople();
  const parasols = PARASOLS.map((p, i) => {
    // The chairs as grounds.ts sets them around each table.
    const rnd = stallRand(5000 + i), seats: number[][] = [];
    for (let j = 0; j < 4; j++) {
      const a = j * 1.5708 + 0.78 + (rnd() - 0.5) * 0.3, x = (rnd() - 0.5) * 0.15, z = 0.8 + rnd() * 0.15, b = (rnd() - 0.5) * 0.5;
      const [lx, lz] = turn(a, x, z), [dx, dz] = turn(a + b, 0, -1);
      const o = W(inRect(p, lx, lz)), f = W(inRect(p, lx + dx, lz + dz));
      seats.push([o[0], o[1], f[0] - o[0], f[1] - o[1]]);
    }
    return { ...frame(p), seats };
  });
  fs.writeFileSync(out!, JSON.stringify({
    o: [ORIGIN[0], ORIGIN[2]], rot: ROT,
    carts: CARTS.map((r, i) => ({ ...frame(r), satay: i % 3 !== 2 })),
    parasols,
    annexes: ANNEXES.map((a) => frame(annexRect(a))),
    taken: [...folk.queue, ...folk.staff].map((p) => [p.pos.x, p.pos.z]),
  }));
}
