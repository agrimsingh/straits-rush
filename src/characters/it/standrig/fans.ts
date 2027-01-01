/** Supporter groups in a grandstand: who wears which team's colours, who holds a flag and when each person reacts. Node-safe. */
import type { Pose, Person } from '../stands/layout';

export const rnd = (a: number, b = 0) => {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export const hashId = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h; };
const noise = (seed: number, x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const at = (p: number, q: number) => rnd(seed ^ Math.imul(p, 73856093), Math.imul(q, 19349663));
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
};

export type RGB = [number, number, number];
/** Lit sRGB to the linear values the grandstand crowd dyes its shirts with. */
export const dye = (c: number, k = 0.75): RGB => [16, 8, 0].map((s) => (((c >> s) & 255) / 255) ** 2.2 * k) as RGB;

/** Colours of the circuit's invented teams. `kit` picks the trim on the shirt and `flag` the design on the flag. */
export const TEAMS = [
  { name: 'nineknot', a: 0xb63a31, b: 0xd8d2c6, share: 0.4, kit: 0, flag: 0 },
  { name: 'tidewell', a: 0x3e568e, b: 0xccae5c, share: 0.2, kit: 2, flag: 2 },
  { name: 'kopi', a: 0xba7a48, b: 0x2e3852, share: 0.16, kit: 1, flag: 1 },
  { name: 'squall', a: 0x3c787a, b: 0xd0ccc4, share: 0.14, kit: 3, flag: 3 },
  { name: 'olla', a: 0xc4a656, b: 0x34363e, share: 0.06, kit: 2, flag: 5 },
  { name: 'palmwright', a: 0x48705a, b: 0xc8c0a4, share: 0.04, kit: 0, flag: 4 },
];
export const CHEQUER = 6;
function pickTeam(r: number) { let a = 0; for (let i = 0; i < TEAMS.length; i++) { a += TEAMS[i]!.share; if (r < a) return i; } return 0; }

type Pt = [number, number];
/** Raised hands in body space, metres, for the bodies of the grandstand crowd. */
const HANDS: Record<string, Pt> = {
  'obl02-0': [-0.14, 1.37], 'obl04-0': [-0.2, 1.1], 'obl04-4': [0.27, 0.97], 'obl08-1': [-0.06, 1.25], 'obl08-3': [-0.01, 1.42], 'obl10-0': [-0.03, 1.41],
  'obl10-1': [0.02, 1.39], 'obl10-4': [0.37, 1.25], 'obl12-0': [-0.38, 1.2], 'obl12-1': [0.2, 1.05], 'obl12-2': [0.21, 1.08], 'obl12-4': [0.02, 1.3],
  'obl13-1': [0.21, 1.1], 'obl22-1': [0.03, 1.37], 'oup01-0': [-0.27, 1.93], 'oup01-2': [-0.13, 1.69], 'oup03-0': [-0.16, 1.75], 'oup03-1': [0.2, 1.43],
  'oup04-0': [-0.42, 1.83], 'oup05-2': [0.16, 1.55],
};

export interface Held {
  who: Person; a: Pt;
  /** Width of the cloth in metres and the length of pole above the hand. */
  size: number; pole: number;
  team: number; design: number; seed: number;
}

export interface Mix {
  /** Share of the stand inside supporter blocks, share of a block's people in its colours, and of people elsewhere in a team's colours. */
  blocks: number; loyal: number; scatter: number;
  /** Flags per spectator. */
  flags: number;
  /** Strength of the team dye. */
  strength: number;
}
export const MIX: Mix = { blocks: 0.36, loyal: 0.54, scatter: 0.07, flags: 0.034, strength: 0.95 };

/** Rides in `aDye.w`: team + 1 (3 bits), delay (5), zeal (5), trimmed kit (1). */
export const packTag = (team: number, delay: number, zeal: number, trim: boolean) =>
  (team + 1) + 8 * Math.round(Math.min(1, Math.max(0, delay)) * 31) + 256 * Math.round(Math.min(1, Math.max(0, zeal)) * 31) + (trim ? 8192 : 0);

/**
 * Groups the people of one stand into supporters and hands out flags. Changes only their dye, keenness and tag:
 * each person belongs to a photographed group and keeps their body. `dyes` says whose shirt takes a colour cleanly.
 */
export function dress(id: string, people: Person[], poses: Pose[], M: Mix, dyes: (pose: number) => boolean): Held[] {
  const out: Held[] = [];
  if (!people.length) return out;
  const seed = hashId(id), h0 = people[0]!.h, rx = Math.cos(h0), rz = -Math.sin(h0), bx = Math.sin(h0), bz = Math.cos(h0);
  const U = (p: Person) => p.x * rx + p.z * rz, D = (p: Person) => p.x * bx + p.z * bz;
  let u0 = Infinity, u1 = -Infinity, d0 = Infinity, d1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of people) { u0 = Math.min(u0, U(p)); u1 = Math.max(u1, U(p)); d0 = Math.min(d0, D(p)); d1 = Math.max(d1, D(p)); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const len = Math.max(1, u1 - u0), deep = Math.max(1, d1 - d0);

  // Supporter blocks with ragged edges, spread along the stand. They alternate between the lower and upper tiers,
  // so some are in view from anywhere along the track. The red team is at home in every stand.
  const nb = M.blocks > 0 ? Math.max(2, Math.round(len / 11)) : 0;
  const home = 0;
  let prev = -1;
  const blocks = Array.from({ length: nb }, (_, k) => {
    const r = (c: number) => rnd(seed + k * 977, c);
    const area = (M.blocks * len * deep) / nb, hh = Math.min(deep / 2, Math.sqrt(area / 3.6)), hw = area / (3.4 * hh);
    let team = k % 2 === 0 ? home : pickTeam(r(2));
    if (team === prev || (k % 2 === 1 && team === home)) team = (home + 1 + Math.floor(r(3) * 3)) % TEAMS.length;
    prev = team;
    const low = (k + (seed & 1)) % 2 === 0, room = Math.max(0, deep - 1.6 * hh);
    return { u: ((k + 0.35 + 0.3 * r(4)) / nb) * len, d: hh * 0.8 + room * ((low ? 0.1 : 0.55) + 0.35 * r(5)), hw, hh, team, k };
  });
  const blockAt = (u: number, d: number) => {
    for (const b of blocks) {
      const e = Math.hypot((u - b.u) / b.hw, (d - b.d) / b.hh) + (noise(seed + b.k, u / 1.8, d / 1.5) - 0.5) * 0.9;
      if (e < 1.05) return { b, e };
    }
    return null;
  };

  // Only some shirts take a colour, so scattered parties of those are picked more often to reach the wanted share.
  const able = Math.max(0.4, people.filter((p) => dyes(p.pose)).length / people.length);
  // People arrive group by group; each group starts at zero.
  let group = -1, j = 0, cut = 0, run = 0, last = -1;
  // Each block keeps a running balance of supporters owed, so its share holds locally and chance never packs one patch solid.
  const owed = blocks.map((b) => rnd(seed + b.k, 51));
  const info = people.map((p, i) => {
    if (p.grp[1] === 0 || i === 0) { group++; j = 0; cut = 1 + Math.floor(rnd(seed + group, 50) * 3); } else j++;
    if (i && Math.hypot(p.x - people[i - 1]!.x, p.z - people[i - 1]!.z) > 1.5) run = 0;
    const u = U(p) - u0, d = D(p) - d0, at = blockAt(u, d), r = (c: number) => rnd(seed + i * 7919, c);
    // A photographed group splits into two parties of friends.
    const party = group * 2 + (j >= cut ? 1 : 0), pr = (c: number) => rnd(seed + party * 131, c);
    let team = -1;
    // At most four in a row wear the same colours.
    const open = (t: number) => t !== last || run < 4;
    if (at) {
      // A block thins out toward its edge.
      const k = at.b.k, o = (owed[k] = Math.min(3, owed[k]! + M.loyal * (1.15 - 0.45 * Math.min(1, Math.max(0, (at.e - 0.4) / 0.65)))));
      if (dyes(p.pose) && open(at.b.team) && o + (pr(8) - 0.5) * 1.6 + (r(1) - 0.5) * 0.8 > 0.8) { team = at.b.team; owed[k] = o - 1; }
    } else if (pr(9) < M.scatter / able) {
      const t = pr(10) < 0.45 ? home : pickTeam(pr(11));
      if (open(t)) team = t;
    }
    const worn = team >= 0 && dyes(p.pose) ? team : -1;
    run = worn < 0 ? 0 : worn === last ? run + 1 : 1; last = worn;
    return { p, u, d, b: at?.b ?? null, r, pr, team, j, group };
  });

  // Flags go first to raised hands in the blocks, then to other raised hands, then to anyone holding their hands up.
  const segs = Math.max(1, Math.round(len / 10)), seg = (u: number) => Math.min(segs - 1, Math.floor((u / len) * segs)), quota = new Array<number>(segs).fill(0);
  for (const q of info) quota[seg(q.u)]! += M.flags;
  for (let i = 0; i < segs; i++) quota[i] = Math.floor(quota[i]! + rnd(seed, 60 + i));
  const tierOf = (p: Person) => (y1 > y0 ? (p.y - y0) / (y1 - y0) : 0);
  const rank = (q: (typeof info)[number]) => (HANDS[poses[q.p.pose]!.id] ? 1 : 0) + (q.b ? 1.2 : 0) + (q.team >= 0 ? 0.3 : 0) + 0.7 * tierOf(q.p) + 1.5 * q.r(25) - (q.j > 2 ? 0.6 : 0);
  const bearers = info.filter((q) => HANDS[poses[q.p.pose]!.id] || poses[q.p.pose]!.cls > 0).map((q) => ({ q, k: rank(q) })).sort((a, b) => b.k - a.k);
  const flagsAt: [number, number][] = [], holds = new Set<Person>(), held = new Set<number>();
  for (const { q } of bearers) {
    const { p, u, d, b, r, team } = q, s = seg(u);
    if (quota[s]! <= 0 || held.has(q.group) || !flagsAt.every(([a, c]) => Math.hypot(a - u, (c - d) * 1.5) > (b ? 1.8 : 3))) continue;
    quota[s]!--; flagsAt.push([u, d]); holds.add(p); held.add(q.group);
    const P = poses[p.pose]!, fteam = team >= 0 ? team : b ? b.team : pickTeam(r(20));
    const big = r(26) < 0.22, size = big ? 0.92 + 0.25 * r(24) : 0.62 + 0.26 * r(24);
    // Without a raised hand the pole is held in front of the chest and reaches the same height.
    const a: Pt = HANDS[P.id] ?? [0.16, P.neck[1]! - 0.18], lift = Math.max(0, P.neck[1]! + 0.3 - a[1]);
    out.push({ who: p, a, size, pole: (big ? 1.1 + 0.25 * r(27) : 0.78 + 0.3 * r(27)) + lift * 0.7, team: fteam, design: r(28) < 0.07 ? CHEQUER : TEAMS[fteam]!.flag, seed: r(21) });
  }

  for (const { p, r, pr, team } of info) {
    const wears = team >= 0 && dyes(p.pose), away = r(40) < 0.12;
    if (wears) {
      // A few wear the away shirt in the team's second colour.
      const c = dye(away ? TEAMS[team]!.b : TEAMS[team]!.a, (away ? 0.75 : 0.95) * (0.78 + 0.44 * r(33)));
      p.dye = [c[0], c[1], c[2], M.strength];
    }
    // Companions start together, with a little spread inside the party.
    const delay = 0.65 * pr(12) + 0.35 * r(34);
    const zeal = Math.min(1, p.keen * 0.8 + (team >= 0 ? 0.3 : 0) + (holds.has(p) ? 0.4 : 0) + (r(35) - 0.5) * 0.3);
    if (team >= 0) p.keen = Math.min(1, p.keen + 0.2);
    p.tag = packTag(wears ? team : -1, delay, zeal, wears && !away && r(36) < 0.75);
  }
  return out;
}
