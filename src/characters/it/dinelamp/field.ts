/** Where lamplight comes from for a seated diner at Lau Pa Sat, Boat Quay or Riverwalk. Node-safe. */
import { inRect, LAMPS, ORIGIN, ROT, STALLS } from '../../../world/landmarks/lau-pa-sat/plan';
import { rnd, STRIDE, type Hall, type Terrace } from '../dinefit/data';

/** Floats per record: direction to the leading lamps and their strength about 1, then direction (x, z) to the stalls, their strength and warmth. */
export const LF = 8;
/** Outside the lit venues diners keep their usual light. */
export const DARK = new Float32Array(LF);

/** The terraces that are lit, and how far from one of their tables a diner or dish may be. */
const TERRACES = /boat-quay|riverwalk/, NEAR = 2.5;
/** Lau Pa Sat's floor, as far out as dinefit counts seated people as its diners. */
const FLOOR_R = 45;

/** A source of light in a hall's own plan. `face` limits a stall front to the side it opens on. */
interface Lamp { x: number; y: number; z: number; k: number; soft: number; reach: number; face?: [number, number] }
interface Fittings { ox: number; oz: number; turn: number; over: Lamp[]; side: Lamp[] }
interface Field extends Fittings { mid: number; top: number }

const rot = (a: number, x: number, z: number): [number, number] => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
const HEAD = 1.15;

const lauPaSat = (): Fittings => ({
  ox: ORIGIN[0], oz: ORIGIN[2], turn: ROT,
  // Strengths and falloffs after the hall's own light field, with every stall front lit.
  over: LAMPS.map(([x, y, z], i) => ({ x, y, z, k: (0.75 + 0.45 * (0.5 + 0.5 * Math.sin(i * 2.4))) * 30, soft: 5, reach: 14 })),
  side: STALLS.filter((s) => !s.out).flatMap((s) => [-0.25, 0.25].map((u): Lamp => {
    const [x, z] = inRect(s, s.w * u, s.d / 2 + 0.15), [fx, fz] = inRect(s, s.w * u, s.d / 2 + 1.15);
    return { x, y: 2.4, z, k: (0.7 + 0.5 * (((s.id * 37) % 11) / 10)) * 3.5, soft: 4, reach: 18, face: [fx - x, fz - z] };
  })),
});

/** Light gathered at a seated head: total, and the mean direction it comes from. */
function gather(list: Lamp[], x: number, z: number, sharp: number): [number, number, number, number] {
  let e = 0, dx = 0, dy = 0, dz = 0, w = 0;
  for (const l of list) {
    const ax = l.x - x, ay = l.y - HEAD, az = l.z - z, d2 = ax * ax + ay * ay + az * az, r2 = l.reach * l.reach;
    if (d2 > r2) continue;
    const d = Math.sqrt(d2);
    let f = (l.k / (d2 + l.soft)) * (1 - (d2 / r2) ** 2);
    if (l.face) f *= Math.max(0, -(ax * l.face[0] + az * l.face[1]) / Math.max(Math.hypot(ax, az), 0.1));
    if (f <= 0) continue;
    // The nearest fitting leads, so bodies keep a lit and a shaded side.
    const q = f ** sharp;
    e += f; w += q; dx += (q * ax) / d; dy += (q * ay) / d; dz += (q * az) / d;
  }
  return w ? [e, dx / w, dy / w, dz / w] : [0, 0, 1, 0];
}

const rank = (v: number[], q: number) => Math.max(v.sort((a, b) => a - b)[Math.floor(v.length * q)] ?? 0, 1e-6);
const spot = (x: number, z: number) => Math.floor(x / 2) * 8191 + Math.floor(z / 2);
const cellOf = (x: number, z: number) => Math.floor(x / 5) * 7919 + Math.floor(z / 5);

/** Lamplight for a diner where no fittings are known: from above and to one side, the same for everyone at a table. */
export function looseLight(x: number, z: number, indoor: boolean): Float32Array {
  const cell = cellOf(x, z), a = rnd(cell, 51) * Math.PI * 2, b = a + 2 + rnd(cell, 52) * 2, tilt = indoor ? 0.55 : 0.7;
  return Float32Array.of(Math.cos(a) * tilt, Math.sqrt(1 - tilt * tilt), Math.sin(a) * tilt, 0.8 + 0.4 * rnd(cell, 53), Math.cos(b), Math.sin(b), 0.5, rnd(cell, 54));
}

/** A lamp hung over a terrace table, a little off its middle, so faces turned to the table catch it and backs fall into shade. */
export function tableLight(x: number, z: number, cx: number, cz: number, id: number): Float32Array {
  const a = rnd(id, 61) * Math.PI * 2, off = 0.25 + 0.3 * rnd(id, 62);
  let dx = cx + Math.cos(a) * off - x, dz = cz + Math.sin(a) * off - z;
  const l = Math.hypot(dx, dz);
  if (l < 0.12) { dx = Math.cos(a); dz = Math.sin(a); } else { dx /= l; dz /= l; }
  // Light from the restaurant front fills in from one side for the whole row.
  const b = rnd(Math.floor(cx / 12) * 7919 + Math.floor(cz / 12), 63) * Math.PI * 2;
  return Float32Array.of(dx * 0.7, 0.71, dz * 0.7, 0.75 + 0.5 * rnd(id, 64), Math.cos(b), Math.sin(b), 0.6, 0.5 + 0.5 * rnd(id, 65));
}

function lightIn(F: Field, wx: number, wz: number): Float32Array | null {
  const [x, z] = rot(-F.turn, wx - F.ox, wz - F.oz);
  const o = gather(F.over, x, z, 2);
  if (!o[0]) return null;
  const s = gather(F.side, x, z, 1.5), spill = Math.min(1.5, s[0] / F.top), [kx, kz] = rot(F.turn, o[1], o[3]);
  // Away from the stalls the wider field of lamps fills in from the other side.
  const far = spill < 0.25;
  let sx = s[1], sz = s[3];
  if (far) { const all = gather(F.over, x, z, 0.7); sx = all[1] - o[1]; sz = all[3] - o[3]; }
  const [tx, tz] = rot(F.turn, sx, sz), l = Math.hypot(tx, tz) || 1;
  return Float32Array.of(kx, o[2], kz, Math.max(0.05, Math.min(1.8, o[0] / F.mid)), tx / l, tz / l, far ? 0.4 : spill, far ? 0.1 : 0.5 + 0.5 * rnd(cellOf(wx, wz), 55));
}

/** Lamplight by position. The hall's field is set up the first time someone in it is lit. */
export class LampField {
  private hall: Hall | undefined;
  private lit?: Field;
  private cache = new Map<number, Float32Array>();
  private tables = new Map<number, [number, number, number][]>();
  constructor(halls: Hall[], terraces: Terrace[] = []) {
    this.hall = halls.find((h) => h.id === 'lau-pa-sat');
    const seen = new Set<number>();
    for (const t of terraces) if (TERRACES.test(t.id)) for (let i = 0; i + STRIDE <= t.seats.length; i += STRIDE) {
      const id = t.seats[i + 7]!, cx = t.seats[i + 9]!, cz = t.seats[i + 10]!;
      if (seen.has(id)) continue;
      seen.add(id);
      for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) {
        const k = spot(cx + u * 2, cz + v * 2);
        (this.tables.get(k) ?? this.tables.set(k, []).get(k)!).push([cx, cz, id]);
      }
    }
  }

  private table(x: number, z: number) {
    let best: [number, number, number] | null = null, bd = NEAR;
    for (const t of this.tables.get(spot(x, z)) ?? []) { const d = Math.hypot(t[0] - x, t[1] - z); if (d < bd) { bd = d; best = t; } }
    return best;
  }

  private field(h: Hall): Field {
    if (this.lit) return this.lit;
    const F = lauPaSat(), a = h.places, over: number[] = [], side: number[] = [];
    // Strengths are read against the hall's own seats.
    const step = 8 * Math.max(1, Math.floor(a.length / 8 / 120));
    for (let i = 0; i + 7 < a.length; i += step) {
      const [x, z] = rot(-F.turn, a[i]! - F.ox, a[i + 1]! - F.oz);
      over.push(gather(F.over, x, z, 1)[0]); side.push(gather(F.side, x, z, 1)[0]);
    }
    return (this.lit = { ...F, mid: rank(over, 0.5), top: rank(side, 0.8) });
  }

  /** Record for someone at (x, z), or DARK outside the lit venues. `indoor` tilts the light where no fittings are known. */
  at(x: number, z: number, indoor: boolean): Float32Array {
    const key = ((Math.round(x * 2) + 16384) * 32768 + Math.round(z * 2) + 16384) * 2 + (indoor ? 1 : 0);
    let l = this.cache.get(key);
    if (l) return l;
    if (this.hall && Math.hypot(x - ORIGIN[0], z - ORIGIN[2]) < FLOOR_R) l = lightIn(this.field(this.hall), x, z) ?? looseLight(x, z, indoor);
    else {
      const t = this.table(x, z);
      l = !t ? DARK : Math.hypot(t[0] - x, t[1] - z) < 1.6 ? tableLight(x, z, t[0], t[1], t[2]) : looseLight(x, z, indoor);
    }
    if (this.cache.size > 6000) this.cache.clear();
    this.cache.set(key, l);
    return l;
  }
}
