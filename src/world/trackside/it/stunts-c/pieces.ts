import type { Rail, Ramp } from '../../../../sim/track';
import { Xf } from '../../../lookdev/stretch/dress/geo';
import { barge, cruiser, sailer, yacht } from './boats';
import { GALV, banner, feather, lifebuoy, rail, type Build } from './kit';
import { cabin, clutter, gantry, pile, pontoon, screen, shelter, stand, tower } from './structures';

export function rampShape(K: Build, r: Ramp) {
  const q = K.t.sampleAt(0, r.s - 0.5), full = r.width >= q.halfWidth * 2 - 0.5;
  return { full, s0: r.s - r.length, fly: Math.hypot(r.landing.x - r.lip.x, r.landing.z - r.lip.z) };
}

/** Free depth outside the edge over a span, after what this build already took. */
function free(K: Build, s0: number, s1: number, side: number, gate = false) {
  const hit = ([a, b, sd]: [number, number, number]) => sd === side && s0 < b + 1 && s1 > a - 1;
  if (K.taken.some(hit) || (!gate && K.kept.some(hit))) return 0;
  let m = 99;
  for (let s = s0; s <= s1 + 0.01; s += Math.max(1, (s1 - s0) / 6)) m = Math.min(m, K.room(s, side));
  return m;
}

/** Find a berth near s. Returns [centre s, usable depth]. */
function berth(K: Build, s: number, side: number, L: number, need: number, want: number, gap: number, search = 12): [number, number] | null {
  for (let k = 0; k <= search * 2; k += 3) {
    const c = s + (Math.floor(k / 3) % 2 ? 1 : -1) * Math.ceil(k / 6) * 3;
    const m = free(K, c - L / 2, c + L / 2, side) - gap - 0.6;
    if (m >= need) { K.taken.push([c - L / 2, c + L / 2, side]); return [c, Math.min(want, m)]; }
  }
  return null;
}

type Use = 'stand' | 'tower' | 'cabin' | 'walk' | 'screen' | 'camp';

/** A moored platform carrying one kind of structure. */
export function moored(K: Build, s: number, side: number, use: Use, o: { L?: number; i?: number; gap?: number; search?: number; H?: number } = {}): boolean {
  const gap = o.gap ?? K.gap, i = o.i ?? 0;
  const spec: Record<Use, [number, number, number]> = { stand: [16, 4.2, 7.5], tower: [6, 3.4, 4.5], cabin: [10, 3.6, 5], walk: [14, 2.2, 3.4], screen: [9, 3.6, 5], camp: [12, 3.8, 5.5] };
  const [L0, need, want] = spec[use], L = o.L ?? L0;
  const b = berth(K, s, side, L, need, want, gap, o.search ?? 12);
  if (!b) return use === 'walk' || use === 'tower' ? false : moored(K, s, side, use === 'stand' ? 'camp' : 'walk', { ...o, L: Math.min(L, 10) });
  K.begin(b[0]);
  const [c, D] = b, f = K.side(c, side, gap), fw = K.fwd(side), h = L / 2, g = K.g, d = K.fine;
  const heavy = (use === 'stand' || use === 'screen' || use === 'cabin') && D > 4;
  const y = pontoon(K, f, L, D, { barge: heavy });
  g.f = d.f = f;
  rail(g, [-h + 0.1, -D + 0.1], [h - 0.1, -D + 0.1], y, 1.1, GALV, false);
  for (const sx of [-1, 1]) rail(g, [sx * (h - 0.1), -0.3], [sx * (h - 0.1), -D + 0.1], y);
  lifebuoy(d, -h + 1.2, y + 0.7, -D + 0.16);
  if (use !== 'walk') for (const sx of [-1, 1]) pile(K, f, sx * (h - 1), -D - 0.35, y + 1.6);
  g.f = d.f = f;
  const front = () => {
    g.f = f; rail(g, [-h + 0.1, -0.15], [h - 0.1, -0.15], y, 1.05, GALV, false);
    const n = Math.max(1, Math.round(L / 4)), w = L / n;
    for (let k = 0; k < n; k++) banner(g, K.img('board', K.brand(i + (k % 2))), -h + k * w + 0.15, y + 0.12, -h + (k + 1) * w - 0.15, y + 0.12 + Math.min(0.9, (w - 0.3) / 4), -0.1, 0.03);
  };
  // Turned a little toward oncoming drivers.
  const turn = (x: number, z: number, a = 0.35) => f.at(x, 0, z, -fw * a);
  switch (use) {
    case 'stand': {
      const rows = Math.max(3, Math.min(6, Math.floor((D - 1.6) / 0.85)));
      stand(K, f, 0, y, -0.9, L - 3, rows, { i, roof: rows >= 5, fill: K.baked ? 0.62 : 0.5 });
      g.f = f; for (const sx of [-1, 1]) feather(K, g, sx * (h - 0.7), y, -0.6, i + sx, -fw * 0.6);
      break;
    }
    case 'tower': {
      const w = Math.min(2.8, D - 0.8);
      tower(K, turn(0, -D / 2, 0.25), 0, y, 0, o.H ?? 4.5, { w, i, skin: true, roof: true });
      if (L > 7) clutter(K, f, fw * (h - 2.2), y, -D / 2);
      break;
    }
    case 'cabin': {
      front();
      cabin(K, f, -1.4, y, -Math.max(1.1, D - 2.9), Math.min(5, L - 4), Math.min(2.4, D - 1.5), i);
      clutter(K, f, 2.6, y, -1.3);
      g.f = f; K.person(f, 1.6, y, -0.7, 'watch', { style: 'staff', pinned: true });
      break;
    }
    case 'screen': {
      front();
      screen(K, turn(0, -0.8, 0.2), 0, y, 0, Math.min(5.5, L - 2.5), 2.0);
      break;
    }
    case 'camp': {
      front();
      const w = Math.min(3, D - 1.2);
      shelter(K, f, -L / 4, y, -D / 2 - 0.3, w); shelter(K, f, L / 4, y, -D / 2 - 0.3, w);
      break;
    }
    case 'walk': {
      front();
      g.f = f;
      for (let x = -h + 1; x < h - 0.8; x += K.rng.r(0.8, 1.6)) if (K.rng.p(0.8)) K.fan(f, x, y, -0.65 - K.rng.r(0, Math.min(0.8, D - 1.4)));
      for (let x = -h + 1.5, k = 0; x < h - 1; x += 5.5, k++) feather(K, g, x, y, -D + 0.4, i + k, -fw * 0.5);
      break;
    }
    default: { const never: never = use; return never; }
  }
  g.f = d.f = new Xf();
  return true;
}

type Craft = 'yacht' | 'cruiser' | 'sailer' | 'barge';
const CRAFT: Record<Craft, [number, number]> = { yacht: [13, 3.9], cruiser: [18, 5.8], sailer: [11, 3.5], barge: [20, 7.5] };

/** A spectator craft moored beside the course, turned a little toward oncoming drivers. */
function anchor(K: Build, s: number, side: number, kind: Craft, i: number, o: { off?: number; L?: number; search?: number } = {}): boolean {
  const [L0, W0] = CRAFT[kind], L = o.L ?? L0, W = kind === 'barge' ? W0 : (W0 * L) / L0;
  const gap = K.gap + (o.off ?? 1.5);
  let a = kind === 'barge' ? 0 : 0.18 + ((i * 7) % 3) * 0.07, swing = Math.sin(a) * L;
  let b = berth(K, s, side, L + 2, W + swing, W + swing, gap, o.search ?? 15);
  if (!b && a) { a = swing = 0; b = berth(K, s, side, L + 2, W, W, gap, o.search ?? 15); }
  if (!b) return kind === 'cruiser' || kind === 'barge' ? anchor(K, s, side, 'yacht', i, { ...o, L: 12 }) : false;
  K.begin(b[0]);
  const f = K.side(b[0], side, gap);
  if (kind === 'barge') barge(K, f, L, W, i);
  else {
    const c = f.at(0, 0, -(W + swing) / 2, -K.fwd(side) * a);
    (kind === 'yacht' ? yacht : kind === 'cruiser' ? cruiser : sailer)(K, c, L, i);
  }
  K.g.f = K.fine.f = new Xf();
  return true;
}

/** Gantry over water, standing on its own floats. */
function waterGantry(K: Build, s: number, i: number, search = 14) {
  for (let k = 0; k <= search; k += 2) for (const sg of [1, -1]) {
    const c = s + sg * k;
    const e = K.gap + 1.3;
    if (free(K, c - 3, c + 3, 1) < e + 1.7 || free(K, c - 3, c + 3, -1) < e + 1.7) continue;
    K.begin(c);
    for (const side of [1, -1]) {
      K.taken.push([c - 3, c + 3, side]);
      pontoon(K, K.side(c, side, e - 1.3), 6, 2.6, { barge: true, y: 0.6 });
    }
    gantry(K, c, { e, i, foot: 0.6, H: 7.2, slim: true });
    return true;
  }
  return false;
}

/** Structures built around one ramp on the water. */
export function waterRamp(K: Build, r: Ramp, i: number) {
  const { full, s0, fly } = rampShape(K, r), near = r.offset >= 0 ? 1 : -1, far = -near;
  const wide = K.edge(r.s, 1) > 13;
  // The gate stands beyond the landing, clear of karts in the air.
  const gate = waterGantry(K, r.s + Math.max(fly + 14, wide ? 42 : 26), i);
  // Marina Bay Sands stands behind the far side of the second bay ramp.
  const open = r.id === 'wake-b';
  if (wide && K.L.v === 'fleet') {
    anchor(K, r.s + 6, near, 'cruiser', i, { off: 1, L: 20 });
    anchor(K, r.s + 27, near, 'yacht', i + 1, { off: 2, L: 14, search: 6 });
    anchor(K, r.s + 24, far, open ? 'yacht' : 'cruiser', i + 1, { off: 1, L: open ? 14 : 17 });
    anchor(K, s0 - 14, near, 'yacht', i, { off: 2 });
    anchor(K, s0 - 4, far, 'sailer', i + 1, { off: 2 });
    anchor(K, r.s + (gate ? 64 : 54), far, 'cruiser', i + 2, { search: 20 });
    anchor(K, r.s + 66, near, 'barge', i + 2, { off: 1, search: 20 });
    return;
  }
  if (full) {
    moored(K, s0 + 2, 1, 'tower', { i }); moored(K, s0 + 4, -1, 'camp', { i: i + 1, L: 10 });
    moored(K, r.s + 12, 1, 'stand', { i, L: 14 }); moored(K, r.s + 12, -1, 'walk', { i: i + 2, L: 12 });
    moored(K, r.s + 50, 1, 'cabin', { i: i + 1 });
    return;
  }
  moored(K, s0 + 3, near, 'tower', { i, L: 7 });
  moored(K, r.s + 14, near, 'stand', { i, L: wide ? 18 : 14 });
  moored(K, r.s + (wide ? 16 : 10), far, 'cabin', { i: i + 1 });
  if (wide) {
    moored(K, s0 - 12, near, 'walk', { i: i + 2, L: 16 });
    moored(K, r.s + (gate ? 62 : 52), far, 'stand', { i: i + 2, L: 20, search: 20 });
    if (!open) moored(K, r.s + 30, far, 'screen', { i, search: 10 });
  } else {
    moored(K, r.s + 8, far, 'walk', { i: i + 3, L: 10 });
    moored(K, r.s + 48, near, 'camp', { i: i + 1, L: 10 });
  }
}

/** Platforms alongside a grind rail over the water. */
export function waterRail(K: Build, r: Rail) {
  const side = r.offset > 0 ? 1 : -1;
  const L = r.s1 - r.s0;
  moored(K, r.s0 + 22, side, 'walk', { i: 1, L: 14 });
  moored(K, r.s0 + 44, side, 'tower', { i: 2 });
  moored(K, r.s0 + L * 0.86, side, 'stand', { i: 0, L: 18, search: 12 });
  moored(K, r.s0 + L * 0.7, side, 'walk', { i: 3, L: 10, search: 8 });
  moored(K, r.s0 + L * 0.9, -side, 'walk', { i: 1, L: 14, search: 15 });
  moored(K, r.s1 + 14, side, 'tower', { i: 2, H: 5 });
  moored(K, r.s1 + 28, side, 'cabin', { i: 2 });
  moored(K, r.s1 + 26, -side, 'camp', { i: 3, L: 10, search: 15 });
}

/** Course furniture between the stunts. */
export function bend(K: Build, s: number, side: number, i: number) {
  if (K.L.v === 'fleet' && K.baked) anchor(K, s, side, i % 2 ? 'yacht' : 'cruiser', i, { search: 20 });
  else moored(K, s, side, i % 2 ? 'walk' : 'tower', { i: i + 1, search: 20 });
}
export function entry(K: Build, s: number) {
  if (K.L.v === 'fleet') { anchor(K, s, 1, 'cruiser', 2); anchor(K, s + 10, -1, 'yacht', 1); return; }
  moored(K, s, 1, 'cabin', { i: 2 }); moored(K, s + 10, -1, 'tower', { i: 3 });
}

/** Frame on the ground beside a land course. */
function landFrame(K: Build, s: number, side: number, e: number) {
  const f = K.side(s, side, e); const p = f.o; f.o = [p[0], Math.max(p[1] - 0.5, Math.min(p[1] + 0.3, K.ground(p[0], p[2]))), p[2]]; return f;
}
function claim(K: Build, f: Xf, L: number, D: number) {
  K.clear.push([[-L / 2, 0.5], [L / 2, 0.5], [L / 2, -D - 0.5], [-L / 2, -D - 0.5]].map(([x, z]) => { const p = f.p(x, 0, z); return [p[0], p[2]] as [number, number]; }));
}

export function landRamp(K: Build, r: Ramp, i: number) {
  const { s0, fly } = rampShape(K, r), near = r.offset >= 0 ? 1 : -1;
  const put = (s: number, side: number, L: number, need: number, want: number, fn: (f: Xf, D: number) => void, search = 10) => {
    const b = berth(K, s, side, L, need, want, 1.6, search);
    if (!b) return false;
    K.begin(b[0]);
    const f = landFrame(K, b[0], side, 1.6); claim(K, f, L, b[1]); fn(f, b[1]); return true;
  };
  for (let k = 0; k < 16; k += 3) {
    const c = r.s + fly + 10 + k;
    if (free(K, c - 2.5, c + 2.5, 1, true) > 3 && free(K, c - 2.5, c + 2.5, -1, true) > 3) {
      K.begin(c); gantry(K, c, { e: 2.0, i, H: 7.5 }); K.taken.push([c - 2.5, c + 2.5, 1], [c - 2.5, c + 2.5, -1]); break;
    }
  }
  put(s0 + 4, near, 4, 3.2, 3.6, (f, D) => tower(K, f, 0, 0, -D / 2, 4.5, { w: 2.6, i, skin: true }));
  put(r.s + 14, near, 12, 3.6, 5.5, (f, D) => stand(K, f, 0, 0, -0.4, 11, Math.min(5, Math.floor((D - 0.6) / 0.85)), { i, fill: 0.7 }));
  put(r.s + 12, -near, 4, 3.2, 3.6, (f, D) => tower(K, f, 0, 0, -D / 2, 4, { w: 2.6, i: i + 1, skin: true }));
  put(r.s + 55, -near, 8, 3.4, 4, (f) => screen(K, f, 0, 0, -0.5, 5, 2.4));
}
