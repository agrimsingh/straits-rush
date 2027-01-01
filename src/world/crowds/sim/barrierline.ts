/** How standing spectators arrange themselves along a barrier. */
import type { Rng } from '../../../core/rng';
import { clamp, hash01 } from './geom';

/**
 * One place in a barrier crowd: `u` along the barrier, `d` back from its front line.
 * `turn` rotates the facing toward +u. `walk` is the half length of a stroll along the barrier.
 */
export interface Place { u: number; d: number; row: number; k: number; party: number; turn: number; rank: number; chat?: boolean; keen?: boolean; walk?: number }

export interface LineShape {
  /** Length of the stretch in metres, from 0 to `len`. */
  len: number;
  /** Below 0.6 quiet, around 1 loose groups, from 1.6 a packed hotspot. */
  busy: number;
  /** Extra rear rows behind the fullest part. */
  rear: number;
  rich: number;
  /** Whether the ends taper off. */
  taper?: boolean;
  /** Largest group outside hotspots. */
  most?: number;
}

function wave(seed: number, t: number) {
  const i = Math.floor(t), f = t - i, a = hash01(seed + i * 7919), b = hash01(seed + (i + 1) * 7919), s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}

/** Size of a party arriving together. */
function partySize(rng: Rng, busy: number) {
  const r = rng.next() + busy * 0.06;
  return r < 0.16 ? 1 : r < 0.52 ? 2 : r < 0.74 ? 3 : r < 0.9 ? 4 : r < 1 ? 5 : 6 + rng.int(0, 3);
}

export function barrierLine(rng: Rng, o: LineShape): Place[] {
  const out: Place[] = [], { len, busy, rear, rich } = o, seed = rng.u32();
  const packed = busy >= 1.6, quiet = busy < 0.6;
  let party = 0, deepest = 0;
  const put = (u: number, d: number, row: number, k: number, turn: number, f: number, extra?: Partial<Place>) => {
    out.push({ u, d, row, k, party, turn, rank: row * 0.3 + (1 - f) * 0.5 + rng.next() * 0.3, ...extra });
    if (row < 6 && d > deepest) deepest = d;
  };
  /** A group standing together, some of them turned to talk. Returns its width. */
  const group = (u0: number, d0: number, n: number, f: number, chatty: number) => {
    party++;
    const pitch = rng.range(0.6, 0.8), lean = rng.range(-0.3, 0.3), chat = n > 1 && rng.chance(chatty);
    if (chat && n > 2 && n <= 6 && d0 > 0.5) {
      // A small circle facing inward.
      const R = 0.45 + n * 0.07, a0 = rng.range(0, 6.28);
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * 6.283, cu = Math.cos(a), cd = Math.sin(a);
        put(u0 + R + cu * R, d0 + R * 0.6 + cd * R, 1, k, Math.atan2(-cu, cd), f, { chat: true });
      }
      return R * 2 + 0.6;
    }
    const across = n <= 2 ? n : n > 6 ? rng.int(4, 7) : rng.int(2, n + 1);
    for (let k = 0; k < n; k++) {
      const c = k % across, row = Math.floor(k / across);
      const u = u0 + (c + (row % 2) * 0.5) * pitch + rng.range(-0.05, 0.05);
      const d = d0 + row * rng.range(0.72, 0.95) + rng.range(0, d0 > 0.3 ? 0.35 : 0.15);
      const pair = chat && row === 0 && c < 2;
      const turn = pair ? (c === 0 ? 1 : -1) * rng.range(0.85, 1.3) : lean + rng.range(-0.4, 0.4);
      put(u, d, d0 < 0.5 && !row ? 0 : 1, k, turn, f, pair ? { chat: true } : undefined);
    }
    return across * pitch;
  };

  if (packed) {
    const taper = o.taper !== false, edge = taper ? Math.min(len * 0.22, rng.range(4, 7)) : 0;
    const full = (u: number) => clamp((edge ? Math.min(u, len - u) / edge : 1) + (wave(seed, u / 5) - 0.3) * 0.3, 0, 1);
    // Front row, shoulder to shoulder through the core.
    for (let u = rng.range(0, 0.6); u < len;) {
      const f = full(u);
      if (f < 0.3) { u += group(u, rng.range(0, 0.9), rng.int(1, 4), f, 0.3) + rng.range(0.6, 2) * (1.2 - f); continue; }
      party++;
      const n = partySize(rng, busy), pitch = rng.range(0.54, 0.6);
      for (let k = 0; k < n && u <= len; k++) {
        put(u, rng.range(0, 0.1), 0, k, rng.range(-0.3, 0.3), f, { keen: true });
        u += pitch * rng.range(0.98, 1.1);
      }
      u += rng.chance(0.04 + (1 - f) * 0.5) ? rng.range(0.5, 1.2) : rng.range(0, 0.1);
    }
    // Rows behind, each shorter than the one in front.
    const rows = 1 + Math.round(rear);
    for (let r = 1; r <= rows; r++) {
      const depth = r * 0.74, need = 0.4 + (r / (rows + 1)) * 0.55;
      for (let u = rng.range(0, 0.6); u < len;) {
        const f = full(u);
        if (f < need) { u += 0.8; continue; }
        party++;
        const n = 2 + rng.int(0, 4), pitch = rng.range(0.6, 0.72) + r * 0.02;
        for (let k = 0; k < n && u <= len; k++) {
          put(u + (r % 2) * 0.28, depth + rng.range(-0.05, 0.15), r, k, rng.range(-0.4, 0.4), f, { keen: true });
          u += pitch;
        }
        u += rng.chance(0.1 + r * 0.06) ? rng.range(0.4, 1.1) : rng.range(0, 0.15);
      }
    }
    // Stragglers drifting off both ends.
    if (taper) for (const e of [-1, 1]) if (rng.chance(0.8)) group(e < 0 ? -rng.range(2.5, 4.5) : len + rng.range(1.5, 3), rng.range(0.2, 1.6), rng.int(1, 4), 0.2, 0.3);
  } else {
    const most = o.most ?? 12;
    for (let u = rng.range(0, quiet ? 5 : 2); u < len - 1;) {
      const f = clamp(0.3 + wave(seed, u / 14) * 0.9, 0, 1), r = rng.next();
      // Uneven sizes: mostly pairs and threes, now and then a larger gathering.
      let n = r < 0.14 ? 1 : r < 0.44 ? 2 : r < 0.62 ? 3 : r < 0.76 ? 4 : r < 0.86 ? 5 : 6 + rng.int(0, 7);
      if (quiet && n > 6) n = 4 + rng.int(0, 4);
      if (n > most) n = most;
      if (o.most && n === 1 && rng.chance(0.8)) n = 2;
      const d0 = rng.chance(quiet ? 0.55 : 0.7) ? rng.range(0, 0.25) : rng.range(0.6, quiet ? 2.2 : 1.4);
      u += group(u, d0, n, f, 0.4);
      const gap = quiet ? rng.range(2.5, 9) : (rng.range(0.4, 3) * (1.5 - f)) / Math.max(0.7, busy);
      u += gap * (1 - rich * 0.3);
    }
    if (!quiet && rear > 0) for (let u = rng.range(1, 5); u < len - 2; u += rng.range(4, 9)) group(u, 1.9, rng.int(2, 5), 0.5, 0.5);
  }
  // A few people scattered behind the line.
  const loose = (quiet ? rng.int(1, 3) : rng.int(1, 4)) + (len > 30 ? 2 : 0);
  for (let i = 0; i < loose; i++) {
    party++;
    const u = rng.range(0, len), d = Math.min(deepest, 4) + rng.range(0.8, 3.5), n = rng.chance(0.4) ? 2 : 1, turn = rng.range(-0.6, 0.6);
    for (let k = 0; k < n; k++) put(u + k * 0.7, d + k * 0.2, 6, k, turn + rng.range(-0.3, 0.3), 0.3);
  }
  const kept = spaced(out);
  // Somebody strolling along behind the crowd.
  if (len >= 10 && rng.chance(quiet ? 0.35 : 0.75)) {
    const half = Math.min(5, len * 0.3), u = rng.range(half, len - half);
    let back = 0;
    for (const p of kept) if (Math.abs(p.u - u) < half + 0.8 && p.d > back) back = p.d;
    const d = back + 1.1, dir = rng.chance(0.5) ? 1 : -1;
    kept.push({ u, d, row: 7, k: 0, party: ++party, turn: dir * Math.PI / 2, rank: 0.1, walk: half });
    if (rng.chance(0.4)) kept.push({ u, d: d + 0.7, row: 7, k: 1, party, turn: dir * Math.PI / 2, rank: 0.1, walk: half });
  }
  return kept;
}

/** Drop anyone standing inside somebody placed earlier. */
function spaced(list: Place[]) {
  const kept: Place[] = [];
  for (const p of list) {
    let ok = true;
    for (let i = 0; i < kept.length && ok; i++) { const q = kept[i], du = q.u - p.u; if (du < 0.56 && du > -0.56) ok = du * du + (q.d - p.d) ** 2 > 0.265; }
    if (ok) kept.push(p);
  }
  return kept;
}
