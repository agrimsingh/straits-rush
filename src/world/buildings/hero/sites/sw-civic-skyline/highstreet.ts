// High Street Plaza: pale aluminium block with ribbon windows, a raised core on the river side and stepped shoulders.
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { cells, clad, hash, paint, Plan, ROOF, shift, TUNE } from './kit';
import type { Kit } from './kit';

const FL = 3.9, GL = 1.85, BASE = 10.2, NF = 7;   // seven ribbon floors above the podium
const TOP = 42.6, CORE = TOP + 6.2, LOW = TOP - 1.8;
const GREY = '#cfd2d6';

const wall = clad('clad', GREY, { bounce: 0.55, glow: 0.012, glowColor: '#dfe4ee', metal: 0.1 });
const wall2: HeroSurface = { ...wall, tint: '#c3c6cb' };
const reveal: HeroSurface = paint('#a9acb1', { ao: 0.8, bounce: 0.5 });
const groove: HeroSurface = paint('#7c8086', { ao: 0.8, bounce: 0.3 });
const screen: HeroSurface = { mat: 'paint', tint: '#c4c7cb', sculpt: 'screen', bounce: 0.7, fill: 0.06, rough: 0.5 };
const post: HeroSurface = paint('#b8bcc0', { bounce: 0.6, metal: 0.15, rough: 0.45 });

const glass = (seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office-open', tint: '#46627a', lit: 0.8, litShare: 0.4, kelvin: 5000, depth: 7, seed, reflect: 0.7, blind: 0.1,
  frameColor: '#2c3238', grade: { gain: 0.9 * TUNE.glass, chroma: 0.25, steady: 0.75, bar: 0.08 }, ...o,
});
const sill = (i: number) => TOP - TUNE.blank - GL - (NF - 1 - i) * FL;

/** Column of ribbon windows between s0 and s1, from `h0` to `top`. */
function ribbons(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, seed: number, h0 = BASE, first = 0, d = 0) {
  const w = s1 - s0, dep = 0.2;
  if (k.far) {
    k.pane(f, s0, sill(first) - (FL - GL), s1, sill(NF - 1) + GL, d, cells({ cell: [3, FL], frame: [0, 0.55], frameColor: GREY, tint: '#3f5a72', reflect: 0.75 }));
    k.use(wall); k.rect(f, s0, h0, s1, sill(first) - (FL - GL), d); k.rect(f, s0, sill(NF - 1) + GL, s1, top, d);
    return;
  }
  let h = h0;
  for (let i = first; i < NF; i++) {
    const a = sill(i), b = a + GL;
    k.use(wall); k.rect(f, s0, h, s1, a, d);
    k.use(reveal); k.reveal(f, s0, a, s1, b, d - dep, d);
    const n = Math.max(1, Math.round(w / 4));
    k.pane(f, s0, a, s1, b, d - dep, glass(seed * 31 + i, { cell: [w / n, GL], bars: [Math.max(1, Math.round(w / n / 1.5)), 1], frameColor: '#5a6a7a', grade: { gain: 1.0 * TUNE.glass, chroma: 0.28, steady: 0.8, bar: 0.1, recess: [0, 0.25] } }));
    h = b;
  }
  k.use(wall); k.rect(f, s0, h, s1, top, d);
}

/** Pier with a dark groove on each side. */
function pier(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, h0 = BASE) {
  const g = 0.3;
  k.use(wall);
  if (k.far) { k.rect(f, s0, h0, s1, top); return; }
  k.box(f, s0 + g, h0, -0.3, s1 - g, top, 0.12, 1 | 4 | 8 | 16);
  k.use(groove); k.rect(f, s0, h0, s0 + g, top, -0.3); k.rect(f, s1 - g, h0, s1, top, -0.3);
  k.cheek(f, s0, -0.3, 0, h0, top, 1); k.cheek(f, s1, -0.3, 0, h0, top, -1);
}

/** Full-height glazed slot. */
function slot(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, seed: number, across = 1) {
  const n = Math.max(1, Math.round((h1 - h0) / FL));
  if (!k.far) { k.use(reveal); k.reveal(f, s0, h0, s1, h1, d - 0.3, d); }
  k.pane(f, s0, h0, s1, h1, k.far ? d + 0.05 : d - 0.3, glass(seed, { cell: [s1 - s0, (h1 - h0) / n], bars: [across, 2], litShare: 0.5, lit: 0.5, frameColor: '#a8aeb4', blind: 0, grade: { gain: 1.0 * TUNE.glass, chroma: 0.28, steady: 0.8, bar: 0.16 } }));
  if (k.far) return;
  // transoms, one per floor, heavy enough to read from the river
  k.use(paint('#7e8894', { bounce: 0.6 }));
  for (let i = 1; i < n; i++) { const h = h0 + (h1 - h0) * i / n; k.rect(f, s0, h - 0.12, s1, h + 0.12, d - 0.25); }
}

function solid(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d = 0, m = wall) { k.use(m); k.rect(f, s0, h0, s1, h1, d); }

export function highStreet(k: Kit) {
  const part = k.b[0].parts[0];
  const dir = part.obb.u[0] < 0 ? [-part.obb.u[0], -part.obb.u[1]] as [number, number] : part.obb.u;
  const P = new Plan(part.obb.c, dir);
  const hu = part.obb.hu - 2.2, hv = part.obb.hv - 1.6;

  // podium fills the plot
  const pod = P.ring(-part.obb.hu, -part.obb.hv, part.obb.hu, part.obb.hv);
  for (const f of P.faces(-part.obb.hu, -part.obb.hv, part.obb.hu, part.obb.hv)) {
    k.pane(f, 0, 0, f.len, 4.2, -0.6, { room: 'shop', tint: '#3a3836', lit: 0.7, litShare: 0.8, kelvin: 3400, cell: [5, 4.2], frame: [0.12, 0.08], frameColor: '#8a8c90' });
    k.use(reveal); k.slab(f, 0, f.len, -0.6, 0, 4.2, true);
    solid(k, f, 0, f.len, 4.2, BASE, 0, wall2);
  }
  k.use(wall2); k.cap(pod, BASE);

  // the northern shoulder steps down
  const step = -hv + 8;
  const [sw, nw, ne, se] = P.faces(-hu, -hv, hu, hv);
  const L = sw.len;

  // ---- river face (south-west)
  const X = (t: number) => t * L;
  const c0 = X(0.42), c1 = X(0.735);
  ribbons(k, sw, 0, X(0.13), TOP, 1);
  pier(k, sw, X(0.13), X(0.175), TOP);
  ribbons(k, sw, X(0.175), c0, TOP, 2);
  ribbons(k, sw, c1, X(0.87), TOP, 3);
  pier(k, sw, X(0.87), X(0.915), TOP);
  ribbons(k, sw, X(0.915), L, TOP, 4);

  // raised core
  const out = 1.2, cw = c1 - c0, s0 = c0 + cw * 0.28, s1 = s0 + 2.4;
  k.use(wall);
  k.rect(sw, c0, BASE, s0, CORE, out); k.rect(sw, s1, BASE, c1, CORE, out); k.rect(sw, s0, CORE - 1.2, s1, CORE, out);
  slot(k, sw, s0, s1, BASE, CORE - 1.2, out, 11);
  k.use(wall2); k.box(sw, c0, BASE, -9, c1, CORE, out, 2 | 4 | 8);
  k.use(ROOF); k.slab(sw, c0, c1, -9, out, CORE);
  if (!k.far) { k.use(groove); k.rect(sw, c0 - 0.2, BASE, c0, TOP, 0.03); k.rect(sw, c1, BASE, c1 + 0.2, TOP, 0.03); }

  // ---- north-west face, left = north-east end
  const W = nw.len, a = 6.4, wrap = 3.0, b = W - wrap - 6.6;
  solid(k, nw, 0, 0.8, BASE, LOW);
  ribbons(k, nw, 0.8, a - 0.4, LOW, 5, BASE, 0);
  solid(k, nw, a - 0.4, a, BASE, LOW);
  solid(k, nw, a, b, BASE, TOP);
  // stair blade with a ladder slot, a strip of small windows, then ribbons wrapping the corner
  const r0 = b + 3.3, r1 = W - wrap, o = 0.4;
  k.use(wall); k.box(nw, b, BASE, -1.2, b + 1.2, TOP + 2, o, 29);
  k.box(nw, b + 1.2, TOP + 1.2, -1.2, b + 2.8, TOP + 2, o, 29);
  k.box(nw, b + 2.8, BASE, -1.2, r0, TOP + 2, o, 29);
  slot(k, nw, b + 1.2, b + 2.8, BASE, TOP + 1.2, o - 0.05, 12);
  const rec = shift(nw, -0.2);
  if (k.far) solid(k, rec, r0, r1, BASE, TOP);
  else {
    let h = BASE;
    for (let i = 0; i < NF; i++) {
      const y = sill(i);
      solid(k, rec, r0, r1, h, y, 0, wall);
      solid(k, rec, r0, r0 + 0.7, y, y + GL, 0, wall);
      k.pane(rec, r0 + 0.7, y, r1 - 0.6, y + GL, 0, glass(60 + i, { lit: hash(i, 7) < 0.4 ? 0.7 : 0, litShare: undefined, grade: { gain: 1.15 * TUNE.glass, chroma: 0.25, steady: 0.8 } }));
      solid(k, rec, r1 - 0.6, r1, y, y + GL, 0, wall);
      h = y + GL;
    }
    solid(k, rec, r0, r1, h, TOP, 0, wall);
  }
  k.use(wall); k.cheek(nw, r1, -0.2, 0, BASE, TOP, -1);
  ribbons(k, nw, r1, W, TOP, 14);

  // ---- High Street face (north-east)
  const m = L / 2;
  ribbons(k, ne, 0, m - 3.2, LOW, 6);
  pier(k, ne, m - 3.2, m - 1.6, LOW);
  slot(k, ne, m - 1.6, m + 1.6, 4.2, LOW - 3.5, 0.85, 13, 2);
  solid(k, ne, m - 1.6, m + 1.6, BASE, LOW);
  k.use(wall); k.cheek(ne, m - 1.6, 0, 1.1, 4.2, LOW - 3.5, -1); k.cheek(ne, m + 1.6, 0, 1.1, 4.2, LOW - 3.5, 1);
  pier(k, ne, m + 1.6, m + 3.2, LOW);
  ribbons(k, ne, m + 3.2, L, LOW, 7);
  // projecting crown over the entrance
  k.use(wall); k.box(ne, m - 8, LOW - 3.5, -6, m + 8, TOP + 2.5, 1.8, 61);
  if (!k.far) k.use({ mat: 'paint', tint: GREY, sculpt: 'hsign', glow: 0.4, glowColor: '#e8ecf4', bounce: 0.6 }).rect(ne, m - 6, TOP - 1.5, m + 6, TOP - 0.1, 1.85);

  // ---- south-east face, left = river end
  const e = W - 8;
  ribbons(k, se, 0, 4, TOP, 8);
  solid(k, se, 4, e - 6, BASE, TOP);
  ribbons(k, se, e - 6, e, TOP, 9);
  ribbons(k, se, e, W, LOW, 10);

  // step wall and roofs
  const [, , back] = P.faces(-hu, step, hu, hv);
  solid(k, back, 0, L, LOW, TOP, 0, wall2);
  k.use(ROOF); k.cap(P.ring(-hu, step, hu, hv), TOP); k.cap(P.ring(-hu, -hv, hu, step), LOW);

  // rooftop plant screen left of the core
  const q0 = 0.6, q1 = c0 - 0.3, d0 = -12, d1 = -0.5, sh = TOP + 4.8;
  k.use(screen);
  k.box(sw, q0, TOP, d0, q1, sh, d1, 15);
  k.use(ROOF); k.slab(sw, q0, q1, d0, d1, sh - 0.6);
  if (!k.far) {
    k.use(post);
    k.box(sw, q0 - 0.1, sh - 0.3, d1 - 0.2, q1, sh + 0.05, d1 + 0.1, 1 | 16);
    k.box(sw, q0 - 0.1, sh - 0.3, d0, q0 + 0.2, sh + 0.05, d1 + 0.1, 4 | 16);
    const br = (f: HeroFrame, s0: number, s1: number, h: number, d: number) => {
      for (let s = s0 + 1; s < s1 - 0.5; s += 2.2) k.box(f, s, h - 0.9, d, s + 0.22, h - 0.68, d + 1.1, 61);
    };
    br(sw, 0, c0, TOP, 0); br(sw, c0, s0 - 0.2, CORE, out); br(sw, s1, c1, CORE, out); br(sw, c1, L, TOP, 0);
    br(nw, 0, a, LOW, 0); br(nw, a, b, TOP, 0);
  }
}
