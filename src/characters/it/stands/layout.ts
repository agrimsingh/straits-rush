/** Fills grandstands as one mass. Node-safe. */

/** One member of a photographed group. `i` counts from the member nearest the viewer, `u` is metres across the photograph, `q` the group's pitch. */
export interface Pose { id: string; who: string; sit: number; cls: number; kind: string; mo: number; h: number; hip: number[]; neck: number[]; piv: number[][]; lods: [number, number][]; old: number; i: number; n: number; u: number; q: number }
export interface Manifest { v: number; view: number; nv: number; ni: number; size: [number, number]; bodies: Pose[] }

export interface Spot { x: number; y: number; z: number; h: number; seat: number; sit: boolean }
/** `grp`: metres along the row from the group's middle, metres across the photograph from its first member, half the span taken, pitch. `len`: photographed length. */
export interface Person extends Spot { pose: number; scale: number; wide: number; yaw: number; seed: number; dye: [number, number, number, number]; gain: number; shade: number; lean: number; keen: number; warm: number; grp: [number, number, number, number]; len: number; /** Free for a dressing layer. */ tag?: number }

export interface Mix { pack: number; rise: number; energy: number; team: number; dye: number; vivid: number; fall: number; pools: number; jitter: number; size: number; seg: number }
export const MIX: Mix = { pack: 1.08, rise: 0.16, energy: 0.45, team: 0.1, dye: 0.5, vivid: 0.15, fall: 0.35, pools: 0.25, jitter: 0.3, size: 1, seg: 5 };

export const hash = (n: number) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return (n ^ (n >>> 16)) >>> 0; };
export const rnd = (n: number, k: number) => hash(n + Math.imul(k, 0x9e3779b1)) / 4294967296;
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Smooth value noise in 2D, 0..1. */
export function noise(seed: number, x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const at = (p: number, q: number) => rnd(hash(seed ^ Math.imul(p, 73856093) ^ Math.imul(q, 19349663)), 3);
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

type Dye = [number, number, number, number];
const hex = (c: number, w: number): Dye => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, w];
/** Everyday tops in grandstand photos, as lit sRGB with a weight. Mostly neutrals. */
const TOPS: Dye[] = [
  hex(0xe0dcd0, 14), hex(0xc4c0b4, 5), hex(0x2e2e30, 11), hex(0x403f42, 6), hex(0x77767a, 5), hex(0x96928c, 3),
  hex(0x303a52, 6), hex(0x50688c, 4), hex(0x8aa0b8, 4), hex(0xb0a088, 4), hex(0xd0c4aa, 3), hex(0x666a4c, 3), hex(0x44523f, 2),
  hex(0x9c2e2a, 3), hex(0xa85a34, 1), hex(0x7a3030, 2), hex(0xc8a454, 3), hex(0xa87838, 1), hex(0xc0a0a0, 1.5), hex(0x447a78, 3), hex(0x3868a0, 4), hex(0x5a6070, 1.5), hex(0x5a7a4a, 2),
];
/** Colours a block of supporters shares. */
const TEAMS: Dye[] = [hex(0x9c2e2a, 2), hex(0x7c8a50, 1), hex(0x3a7470, 2), hex(0x3a5490, 2), hex(0x3e6e50, 1.5), hex(0xc0a448, 1.5), hex(0xdcd8d0, 3), hex(0x2e2f34, 2)];
/** Brighter supporter colours. */
const VIVID: Dye[] = [hex(0xa8342e, 4), hex(0x3a5a98, 3), hex(0x3c7c78, 2), hex(0xc0a04a, 1.2), hex(0x4a7a50, 1.5), hex(0xb06a3c, 0.8)];
const pick = (l: Dye[], r: number) => { let t = r * l.reduce((s, d) => s + d[3], 0); for (const d of l) if ((t -= d[3]) <= 0) return d; return l[0]!; };
const lin = (v: number) => v ** 2.2;

interface Gang { id: string; sit: boolean; members: number[]; e: number }

export class Caster {
  readonly gangs: Gang[] = [];
  constructor(readonly poses: Pose[]) {
    const by = new Map<string, Gang>();
    poses.forEach((p, i) => {
      let g = by.get(p.who);
      if (!g) { by.set(p.who, (g = { id: p.who, sit: !!p.sit, members: [], e: 0 })); this.gangs.push(g); }
      g.members[p.i] = i; g.e += p.cls / 2 / p.n;
    });
  }
  has(sit: boolean) { return this.gangs.some((g) => g.sit === sit); }
  /** A group near the wanted energy, avoiding the ones used lately. */
  pick(id: number, sit: boolean, e: number, avoid: string[]) {
    let best = this.gangs[0]!, score = -1e9;
    this.gangs.forEach((g, k) => {
      if (g.sit !== sit) return;
      const a = avoid.lastIndexOf(g.id), ago = avoid.length - a;
      const s = rnd(id, 200 + k) - Math.abs(g.e - e) * 1.6 - (a < 0 ? 0 : ago <= 4 ? 3 : 1.2 * (1 - ago / 16));
      if (s > score) { score = s; best = g; }
    });
    return best;
  }
}

export interface Block { seed: number; spots: Spot[]; covered: boolean; /** A point on the track from which this block is usually seen. */ eye: [number, number] }

/**
 * Seats one person on every spot, in photographed groups whose members keep their photographed order.
 * Each person's light depends on who sits in front.
 */
export function fill(B: Block, C: Caster, M: Mix): Person[] {
  const out: Person[] = [];
  if (!B.spots.length) return out;
  let y0 = Infinity, y1 = -Infinity;
  for (const s of B.spots) { y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
  const h0 = B.spots[0]!.h, rx = Math.cos(h0), rz = -Math.sin(h0), bx = Math.sin(h0), bz = Math.cos(h0);
  const U = (s: Spot) => s.x * rx + s.z * rz, D = (s: Spot) => s.x * bx + s.z * bz;
  let u0 = Infinity, u1 = -Infinity, d0 = Infinity;
  for (const s of B.spots) { const u = U(s), d = D(s); u0 = Math.min(u0, u); u1 = Math.max(u1, u); d0 = Math.min(d0, d); }
  const team = pick(TEAMS, rnd(B.seed, 7)), team2 = pick(TEAMS, rnd(B.seed, 8));
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  // The first member of a group is nearest the viewer.
  let cx = 0, cz = 0; for (const s of B.spots) { cx += s.x / B.spots.length; cz += s.z / B.spots.length; }
  const side = wrap(Math.atan2(B.eye[0] - cx, B.eye[1] - cz) - (h0 + Math.PI)) < 0 ? 1 : -1;

  const order = B.spots.map((s, i) => ({ s, i, u: U(s) - u0, d: D(s) - d0 })).sort((a, b) => Math.round(a.d / 0.4) - Math.round(b.d / 0.4) || side * (b.u - a.u));
  const runs: (typeof order)[] = [];
  for (const o of order) {
    const r = runs[runs.length - 1], l = r?.[r.length - 1];
    if (r && l && Math.abs(o.d - l.d) < 0.4 && Math.abs(o.u - l.u) < 1.2) r.push(o); else runs.push([o]);
  }
  const grid = new Map<number, Person[]>(), key = (x: number, z: number) => (Math.floor(x) + 4096) * 8192 + Math.floor(z) + 4096;
  const recent: string[] = [], recentUp: string[] = [], canRise = C.has(false);
  for (const run of runs) {
    let at = 0;
    while (at < run.length) {
      const { s: s0, i: i0, u: gu, d: gd } = run[at]!;
      const g = hash(B.seed + i0 * 7919 + 1), tier = y1 - y0 > 1 ? (s0.y - y0) / (y1 - y0) : 0;
      const patch = noise(B.seed, gu / 7, gd / 3.5);
      const gE = Math.min(1, Math.max(0, M.energy + (patch - 0.5) * 1.1 + (rnd(g, 3) - 0.5) * 0.6));
      const rise = canRise && rnd(g, 4) < M.rise * (0.2 + 2.2 * gE * gE) * (0.5 + 1.1 * tier);
      const fan = noise(B.seed + 31, gu / 5, gd / 3);
      const gDye = rnd(g, 5) < M.team * 2.4 * sm(0.45, 0.75, fan) ? team : rnd(g, 5) > 1 - M.team * 1.6 * sm(0.4, 0.2, fan) ? team2 : null;
      const used = rise ? recentUp : recent, G = C.pick(g, !rise, gE, used);
      used.push(G.id); if (used.length > (rise ? 2 : 14)) used.shift();
      const want = rise ? 1 + Math.floor(rnd(g, 11) * 2.5) : Math.max(2, M.seg - (rnd(g, 11) < 0.35 ? 1 : 0));
      let n = Math.min(G.members.length, run.length - at, want);
      if (run.length - at - n === 1 && n > 2) n--;
      // Start at one of the group's two intact ends.
      const first = n >= G.members.length - 1 || rnd(g, 6) < 0.6 ? 0 : G.members.length - n;
      const span = run.slice(at, at + n); at += n;
      const a = span[0]!.s, b = span[n - 1]!.s, len = Math.hypot(b.x - a.x, b.z - a.z);
      const ua = C.poses[G.members[first]!]!.u, ub = C.poses[G.members[first + n - 1]!]!.u;
      const r0 = run[0]!.s, r1 = run[run.length - 1]!.s, seat = run.length > 1 ? Math.hypot(r1.x - r0.x, r1.z - r0.z) / (run.length - 1) : 0.55;
      const q = C.poses[G.members[first]!]!.q, my = (a.y + b.y) / 2;
      const gs = (rise ? 0.93 : 1.0) * M.size * (0.97 + 0.06 * rnd(g, 7)), gf = (rnd(g, 8) - 0.5) * 0.08, gg = 0.9 + 0.2 * rnd(g, 9);
      span.forEach(({ s, i, u, d }, j) => {
        const id = hash(B.seed + i * 7919 + 17), pose = G.members[first + j]!, P = C.poses[pose]!;
        const t = n > 1 && len > 0.1 ? (P.u - ua) / (ub - ua) : 0;
        const px = n > 1 ? a.x + (b.x - a.x) * t : s.x, pz = n > 1 ? a.z + (b.z - a.z) * t : s.z, py = my;
        const sit = !rise, e = Math.min(1, P.cls / 2 * 0.7 + gE * 0.4);
        const fx = -Math.sin(s.h), fz = -Math.cos(s.h);
        const fwd = gf + (sit ? 0 : 0.22), x = px + fx * fwd, z = pz + fz * fwd;
        const scale = gs;
        const y = py + (sit ? Math.min(0.3, Math.max(-0.25, s.seat - 0.45 * scale)) : 0);
        const loud = rnd(id, 22) < M.vivid, dye = gDye && rnd(id, 13) < 0.7 ? gDye : pick(loud ? VIVID : TOPS, rnd(id, 14)), jj = 0.85 + 0.3 * rnd(id, 15);
        const amount = gDye || loud || rnd(id, 16) < M.dye ? 0.9 : 0;
        const pool = noise(B.seed + 77, (u + d * 0.6) / 11, d / 14);
        const back = y1 - y0 > 1 ? (s.y - y0) / (y1 - y0) : 0, edge = sm(0, 5, Math.min(u, u1 - u0 - u));
        const gain = Math.max(0.25, (1 - M.fall * (B.covered ? 1.3 : 0.8) * back) * (1 - M.pools + 2 * M.pools * pool) * (0.85 + 0.15 * edge) * gg * (1 - M.jitter / 2 + M.jitter * rnd(id, 17)));
        const p: Person = { x, y, z, h: s.h, seat: s.seat, sit, pose, scale, wide: side, yaw: s.h + Math.PI, grp: [(t - (n > 1 ? 0.5 : 0)) * len, P.u - ua, n * seat / 2, q], len: ub - ua, seed: rnd(id, 19),
          dye: [lin(dye[0]) * 0.75 * jj, lin(dye[1]) * 0.75 * jj, lin(dye[2]) * 0.75 * jj, amount], gain, shade: -1, lean: 0, keen: e, warm: (pool - 0.5) * 0.5 + (rnd(id, 21) - 0.5) * 0.3 };
        let top = -1;
        for (let q1 = -1; q1 <= 1; q1++) for (let q2 = -1; q2 <= 1; q2++) for (const q of grid.get(key(x + fx * 0.8 + q1, z + fz * 0.8 + q2)) ?? []) {
          const ox = q.x - x, oz = q.z - z, f = ox * fx + oz * fz, l = Math.abs(ox * Math.cos(s.h) - oz * Math.sin(s.h));
          if (f < 0.3 || f > 1.6 || l > 0.45) continue;
          top = Math.max(top, q.y + C.poses[q.pose]!.h * q.scale - f * 0.6 - y);
        }
        p.shade = top;
        const k = key(x, z), l = grid.get(k);
        if (l) l.push(p); else grid.set(k, [p]);
        out.push(p);
      });
    }
  }
  return out;
}
