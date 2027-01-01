// Where the fleet lies. Every stock mooring keeps a craft. The rest berth alongside the quay walls as on the real river:
// rafted at the Clarke Quay jetty, and singly with long gaps of open embankment between them downstream.
import type { Track } from '../../../../sim/track';
import { banks } from '../riverbank/layout';
import { BANKS } from '../riverfix/shore';

export interface Size { hl: number; hw: number; top: number }
export interface Item {
  m: string; x: number; y: number; z: number; h: number;
  hl: number; hw: number; top: number;
  /** Tints for the three slots. */
  t: [number, number, number];
  k: number; wear: number; seed: number; lit: number;
  /** Stretch along local z and y. */
  sz?: number; sy?: number;
  /** Distance from the course. */
  out: number;
}
export interface Line { a: [number, number, number]; b: [number, number, number]; sag: number }
export interface World {
  water: number;
  wet(x: number, z: number): boolean;
  /** True where something else already stands. */
  taken(x: number, z: number, r: number): boolean;
  ground(x: number, z: number): number;
  /** True under another layer's moored platform. */
  blocked?(x: number, z: number): boolean;
  /** True when the quays have been rebuilt out from the shore. */
  rebuilt?: boolean;
  /** Height of rebuilt masonry at a point. */
  deck?(x: number, z: number): number | null;
  /** Water kept open before landings and stairs. */
  open?(x: number, z: number): boolean;
}

type Pal = [number, number, number][];
const BUM: Pal = [[0xffb40c, 0x1e8a62, 0x6a7a88], [0xfcae0a, 0x22865e, 0x7a6a58], [0xffba14, 0x248e66, 0x5e7284], [0xfab00c, 0x1c8060, 0x8a7e6a]];
const PAL: Record<string, Pal> = { bumboat: BUM };
const CABIN: Record<string, number> = { bumboat: 1 };

/** A berth by a point in the water off the quay. `n` craft lie abreast; `turn` points the bow upstream; `jetty` puts a landing inshore. */
interface Berth { x: number; z: number; n?: number; turn?: boolean; jetty?: boolean }
const B = (x: number, z: number, o: Partial<Berth> = {}): Berth => ({ x, z, ...o });

const BERTHS: Berth[] = [
  // Clarke Quay, where the cruise fleet berths two abreast.
  B(-780, -751, { n: 2 }), B(-746, -777, { jetty: true, turn: true }), B(-743, -720, { turn: true }), B(-700, -741),
  // Along the Riverside Point wall.
  B(-648, -748, { turn: true }),
  // Between Coleman and Elgin bridges.
  B(-467, -720, { turn: true }), B(-432, -705),
  // The head of Boat Quay.
  B(-391, -583), B(-391, -510, { turn: true }),
  // Boat Quay.
  B(-384, -455, { jetty: true }), B(-372, -424, { turn: true }), B(-348, -381),
  // Civic bank.
  B(-312, -574, { turn: true }), B(-290, -540), B(-266, -510, { turn: true }),
  B(-228, -464, { jetty: true }), B(-206, -435, { turn: true }), B(-176, -400),
  // Off the Fullerton.
  B(-240, -314), B(-200, -307, { turn: true }),
];

/** Berths between the stairs and landings of the rebuilt quays, in metres along the south and north shore lines. */
const ALONG: [bank: 0 | 1, s: number, o?: Partial<Berth>][] = [
  // Clarke Quay.
  [1, 40, { n: 2 }], [1, 100, { jetty: true, turn: true }], [0, 888, { turn: true }],
  // Between the bridges, short of the ferry landing.
  [1, 410, { turn: true }],
  // Below Elgin Bridge and along the head of Boat Quay.
  [0, 498], [0, 464, { turn: true }],
  // Boat Quay, between its stairs.
  [0, 333, { turn: true }], [0, 290], [0, 236, { turn: true }],
  // Civic bank.
  [1, 597, { turn: true }], [1, 632], [1, 672, { turn: true }], [1, 720], [1, 764, { turn: true }], [1, 833],
  // Off the Fullerton.
  [0, 105], [0, 62, { turn: true }],
];
function alongside(): Berth[] {
  const K = banks();
  return ALONG.map(([k, s, o]) => { const p = K[k]!.p(s, -10, 0); return B(p[0], p[2], o); });
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

interface Box { x: number; z: number; h: number; hl: number; hw: number }
const fwd = (h: number): [number, number] => [-Math.sin(h), -Math.cos(h)];
/** World point of local (x right, z back). */
export const at = (b: { x: number; z: number; h: number }, x: number, z: number): [number, number] => {
  const c = Math.cos(b.h), s = Math.sin(b.h);
  return [b.x + c * x + s * z, b.z - s * x + c * z];
};
const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

function overlap(a: Box, b: Box, pad: number) {
  const dx = b.x - a.x, dz = b.z - a.z, R = Math.hypot(a.hl, a.hw) + Math.hypot(b.hl, b.hw) + pad;
  if (dx * dx + dz * dz > R * R) return false;
  const ax = (q: Box) => [[Math.cos(q.h), -Math.sin(q.h)], [Math.sin(q.h), Math.cos(q.h)]] as const;
  const A = ax(a), C = ax(b), ea = [a.hw + pad, a.hl + pad], eb = [b.hw, b.hl];
  for (const [ux, uz] of [...A, ...C]) {
    const ra = ea[0]! * Math.abs(A[0][0] * ux + A[0][1] * uz) + ea[1]! * Math.abs(A[1][0] * ux + A[1][1] * uz);
    const rb = eb[0]! * Math.abs(C[0][0] * ux + C[0][1] * uz) + eb[1]! * Math.abs(C[1][0] * ux + C[1][1] * uz);
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}

interface Bridge { c: [number, number]; d: [number, number]; half: number; width: number; skew?: number }

/** Height of the quay edge nearest a point, where the riverwalks are known. */
function quay(x: number, z: number): number | null {
  let best = 36, y: number | null = null;
  for (const b of BANKS) for (let i = 0; i + 3 < b.line.length; i += 2) {
    const ax = b.line[i]!, az = b.line[i + 1]!, dx = b.line[i + 2]! - ax, dz = b.line[i + 3]! - az;
    const u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = (ax + dx * u - x) ** 2 + (az + dz * u - z) ** 2;
    if (d < best) { best = d; y = b.low; }
  }
  return y;
}

export function layout(t: Track, sizes: Record<string, Size>, W: World) {
  const R = rng(11), rr = (a: number, b: number) => a + (b - a) * R();
  const items: Item[] = [], lines: Line[] = [], boxes: Box[] = [];
  const d = t.data, meta = (d.meta.river ?? {}) as { bridges?: Bridge[]; boats?: [number, number, number][] };
  const keep: Box[] = (meta.bridges ?? []).map((b) => ({ x: b.c[0], z: b.c[1], h: headingOf(b.d[0], b.d[1]), hl: b.half + 20, hw: b.width / 2 + (b.skew ? 7 : 2) }));
  const outside = (x: number, z: number) => t.locate(x, W.water, z).outside;

  const fits = (b: Box, clear: number, pad = 0.3, shy = false) => {
    if (keep.some((k) => overlap(k, b, 0)) || boxes.some((k) => overlap(k, b, pad))) return false;
    const nl = Math.max(1, Math.ceil(b.hl / 2.5));
    for (let i = -nl; i <= nl; i++) for (const j of [-1, 0, 1]) {
      const taper = Math.abs(i) === nl ? 0.6 : 1;
      const [x, z] = at(b, j * b.hw * taper, (i / nl) * b.hl);
      if (!W.wet(x, z) || outside(x, z) < clear || W.taken(x, z, 0.8) || (shy && W.open?.(x, z))) return false;
    }
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const [x, z] = at(b, j * (b.hw + 0.5), i * (b.hl + 0.5)); if (!W.wet(x, z)) return false; }
    return true;
  };
  const put = (m: string, x: number, z: number, h: number, o: Partial<Item> = {}): Item => {
    const S = sizes[m]!, pal = PAL[m] ?? [[0xffffff, 0xffffff, 0xffffff]];
    const it: Item = { m, x, y: W.water, z, h, hl: S.hl, hw: S.hw, top: S.top, t: pal[Math.floor(R() * pal.length)]!, k: rr(0.97, 1.03), wear: rr(0.1, 0.4), seed: Math.floor(rr(0, 80)) / 4, lit: CABIN[m] ?? 0, out: outside(x, z), ...o };
    items.push(it); return it;
  };
  const craft = (b: Box) => { boxes.push(b); return put('bumboat', b.x, b.z, b.h); };
  const P3 = (it: Item, x: number, y: number, z: number): [number, number, number] => { const [a, c] = at(it, x, z); return [a, W.water + y, c]; };
  const tie = (a: Item, b: Item) => {
    // Breast lines between two hulls lying side by side.
    const [fx, fz] = fwd(a.h), rx = -fz, rz = fx, sg = (b.x - a.x) * rx + (b.z - a.z) * rz > 0 ? 1 : -1;
    const same = Math.cos(a.h - b.h) > 0 ? 1 : -1, L = Math.min(a.hl, b.hl) * 0.6;
    for (const e of [-1, 1]) lines.push({ a: P3(a, sg * a.hw * 0.85, 0.9, e * L), b: P3(b, -sg * same * b.hw * 0.85, 0.9, e * L * same + 0.8), sag: 0.2 });
  };
  const boxOf = (m: string, x: number, z: number, h: number): Box => ({ x, z, h, hl: sizes[m]!.hl, hw: sizes[m]!.hw });

  /** Distance to the bank along a direction. */
  const reach = (x: number, z: number, nx: number, nz: number, max: number) => {
    for (let k = 0.5; k <= max; k += 0.5) if (!W.wet(x + nx * k, z + nz * k)) {
      for (let q = k - 0.4; q < k; q += 0.1) if (!W.wet(x + nx * q, z + nz * q)) return q;
      return k;
    }
    return Infinity;
  };
  const edgeY = (x: number, z: number, n: [number, number]) => W.deck?.(x + n[0] * 0.5, z + n[1] * 0.5) ?? quay(x, z) ?? Math.min(W.water + 3.2, Math.max(W.water + 1.2, W.ground(x + n[0] * 2, z + n[1] * 2)));

  /** The stretch of quay nearest a point: a point on its edge and the normal toward land. */
  const shoreAt = (x: number, z: number) => {
    let best = Infinity, n: [number, number] = [0, 0];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2, nx = Math.cos(a), nz = Math.sin(a), k = reach(x, z, nx, nz, Math.min(best, 24));
      if (k < best) { best = k; n = [nx, nz]; }
    }
    if (best === Infinity) return null;
    for (let it = 0; it < 2; it++) {
      const tx = -n[1], tz = n[0], L = 7;
      const ax = x - tx * L - n[0] * 3, az = z - tz * L - n[1] * 3, bx = x + tx * L - n[0] * 3, bz = z + tz * L - n[1] * 3;
      const ka = reach(ax, az, n[0], n[1], 24), kb = reach(bx, bz, n[0], n[1], 24);
      if (ka === Infinity || kb === Infinity || Math.abs(ka - kb) > 8) break;
      const dx = bx + n[0] * kb - ax - n[0] * ka, dz = bz + n[1] * kb - az - n[1] * ka, l = Math.hypot(dx, dz);
      n = [dz / l, -dx / l];
    }
    const k = reach(x, z, n[0], n[1], 24);
    return k === Infinity ? null : { p: [x + n[0] * k, z + n[1] * k] as [number, number], n };
  };

  /** Bow and stern lines led up to the quay edge. */
  const ashore = (it: Item, n: [number, number]) => {
    const sg = Math.cos(it.h) * n[0] - Math.sin(it.h) * n[1] > 0 ? 1 : -1, [fx, fz] = fwd(it.h);
    for (const e of [-1, 1]) {
      const a = P3(it, sg * (e < 0 ? 1.0 : 1.6), e < 0 ? 0.9 : 1.15, e * 5.8), k = reach(a[0], a[2], n[0], n[1], 7);
      if (k === Infinity) continue;
      const x = a[0] + n[0] * k, z = a[2] + n[1] * k;
      lines.push({ a, b: [x + n[0] * 0.2 - fx * e * 1.8, edgeY(x, z, n) + 0.05, z + n[1] * 0.2 - fz * e * 1.8], sag: 0.3 });
    }
  };

  const S = sizes.bumboat!, J = sizes.jetty!;
  const berth = (q: Berth) => {
    const sh = shoreAt(q.x, q.z);
    if (!sh) return false;
    const { p, n } = sh, l = t.locateOn(0, q.x, W.water, q.z), [cx, cz] = fwd(l.heading);
    let h = headingOf(-n[1], n[0]);
    const [fx, fz] = fwd(h);
    if (fx * cx + fz * cz < 0) h += Math.PI;
    if (q.turn) h += Math.PI;
    const off = (k: number, s = 0): [number, number] => [p[0] - n[0] * k - n[1] * s, p[1] - n[1] * k + n[0] * s];
    let k0 = 0, prev: Item | null = null;
    if (q.jetty) {
      // The model's +x is its landward side.
      const hh = Math.cos(h) * n[0] - Math.sin(h) * n[1] > 0 ? h : h + Math.PI;
      for (const back of [3.5, 4.5, 5.5]) {
        const [x, z] = off(back + J.hw), b = boxOf('jetty', x, z, hh);
        if (!fits(b, 2.5, 0.2, true)) continue;
        boxes.push(b);
        prev = put('jetty', x, z, hh, { wear: 0.35 });
        for (const e of [-1, 1]) {
          const [ax, az] = at(prev, 0, e * (J.hl * 2 + 0.25)), c = boxOf('jetty', ax, az, hh), end = fits(c, 2.5, 0.1, true) ? (boxes.push(c), put('jetty', ax, az, hh, { wear: 0.4 })) : prev;
          const [px, pz] = at(end, J.hw + 0.6, e * (J.hl - 1));
          if (W.wet(px, pz) && !W.taken(px, pz, 0.5)) put('pile', px, pz, 0);
        }
        const [gx, gz] = at(prev, J.hw, 0), k = reach(gx, gz, n[0], n[1], 14), g = edgeY(p[0], p[1], n) - W.water - 0.6;
        if (k > 2.5 && k < 14) put('gangway', gx, gz, headingOf(-n[0], -n[1]), { y: W.water + 0.6, sz: (k + 0.3) / 8, sy: g / 2.4, hl: 0, hw: 0 });
        k0 = back + J.hw * 2 + 0.7;
        break;
      }
    }
    let placed = 0;
    for (let i = 0; i < (q.n ?? 1); i++) {
      let got: Item | null = null;
      search: for (const s of i ? [0, 1.2] : [0, 3, -3, 6, -6, 9, -9]) for (let k = k0 + (i || prev ? 0 : 0.9); k < k0 + 5; k += 0.4) {
        const [x, z] = off(k + S.hw, s), b = boxOf('bumboat', x, z, h + (i % 2 ? Math.PI : 0));
        if (!fits(b, 2.2, i || prev ? 0.3 : 1.5, true)) continue;
        got = craft(b); k0 = k + S.hw * 2 + 0.7; break search;
      }
      if (!got) break;
      if (prev) tie(prev, got); else ashore(got, n);
      prev = got; placed++;
    }
    return placed > 0;
  };
  // Stock moorings keep their craft, lying as before.
  (meta.boats ?? []).forEach(([x, z, h0], n) => {
    const h = n % 2 ? h0 + Math.PI : h0;
    for (const r of [0, 1, 2, 3]) for (let a = 0; a < (r ? 8 : 1); a++) for (const turn of [0, 0.12, -0.12]) {
      const b = boxOf('bumboat', x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r, h + turn);
      if (!fits(b, 2.0, 0.2)) continue;
      const it = craft(b), sh = shoreAt(b.x, b.z);
      if (sh) ashore(it, sh.n);
      return;
    }
  });
  for (const q of W.rebuilt ? alongside() : BERTHS) berth(q);
  return { items, lines };
}
