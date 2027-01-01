// Low and open edges laid along the wall lines of a branch.
import type { SpeciesId } from '../../../vegetation/core/api';
import { Frame, lerp, mul, rng, shade, type Mat, type V3 } from '../../geo';
import { M, OCHRE, facing, sect, unit, type B, type Line, type Works } from './kit';

const split = (l: Line, step: number) => { const n = Math.max(1, Math.round(l.length / step)); return { n, w: l.length / n }; };
const clampD = (l: Line, d: number, m = 0.08) => Math.min(l.length - m, Math.max(m, d));

export function footing(b: B, l: Line, d: number, k = 0.9) {
  b.strip(l.samples(4, 0), l.samples(4, -0.8), k);
  b.strip(l.samples(4, d), l.samples(4, d + 0.7), k * 0.8);
}

/** Kerb stones laid one by one, optionally painted in alternate colours. */
export function kerb(b: B, l: Line, o: { h?: number; d?: number; a?: number; c?: number; len?: number; foot?: number; painted?: boolean; e?: number } = {}) {
  const h = o.h ?? 0.16, d = o.d ?? 0.28, e = o.e ?? 0, foot = o.foot ?? -0.4, { n, w } = split(l, o.len ?? 1.2);
  const mk = (c: number) => (o.painted ? M.render(c) : M.stone(c, 0));
  const A = mk(o.a ?? 0x9c9890), C = mk(o.c ?? o.a ?? 0x9c9890);
  if (!e) b.strip(l.samples(4, 0), l.samples(4, -0.5), 0.6);
  if (!b.fine) { unit(b, l, 0, l.length, sect(e, e + d, foot, h), o.c !== undefined && o.painted ? shade(A, 0.6) : A, { step: 4 }); return; }
  for (let i = 0; i < n; i++) {
    b.use(0, 0, i * 1.3);
    const m = shade(i % 2 ? C : A, 0.92 + b.R() * 0.14);
    unit(b, l, i * w + 0.006, (i + 1) * w - 0.006, sect(e, e + d, foot, h + (b.R() - 0.5) * 0.008, 0.03), m, { caps: i === 0 || i === n - 1, ao: [0.55, 0.95, 1, 1, 0.9, 0.6] });
  }
  b.use();
}
/** The black and white kerb of Singapore's streets. */
export const streetKerb = (b: B, l: Line, h = 0.2, len = 1.0) => kerb(b, l, { a: 0xd0cec8, c: 0x2a2a2a, painted: true, h, d: 0.3, len });

/** Small caged lantern standing on f. */
export function lanternHead(b: B, f: Frame, col: number, r = 0.12, k = 1.8) {
  const iron = M.paint(0x2a2b2d);
  b.box(f, 0, 0.02, 0, r * 2.2, 0.05, r * 2.2, iron, 0, true);
  b.box(f, 0, r * 1.2, 0, r * 1.5, r * 2.2, r * 1.5, M.lamp(col, k));
  b.turn(f, [[r * 1.6, r * 2.3, r * 0.3, r * 3.1, iron], [r * 0.3, r * 3.1, 0.01, r * 3.3, iron]], 4);
  if (b.fine) for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.g.tube(f.p(x! * r * 0.85, 0, z! * r * 0.85), f.p(x! * r * 0.85, r * 2.35, z! * r * 0.85), 0.015, 0.015, iron, 3);
}

export interface WallOpts { h?: number; d?: number; e?: number; stone?: number; cap?: number; course?: number; pier?: number; piers?: boolean; rail?: Mat; seat?: number; seed?: number; foot?: number; lamp?: number; onLamp?: (p: V3) => void }

/** Low stone wall with a dressed coping or a timber seat, optionally broken by piers carrying lanterns. */
export function stoneWall(b: B, l: Line, o: WallOpts = {}) {
  const h = o.h ?? 0.5, d = o.d ?? 0.42, e = o.e ?? 0, foot = o.foot ?? -0.6, { n, w } = split(l, o.pier ?? 6);
  const st = M.stone(o.stone ?? 0x8c867c, o.course ?? 0.22), cap = M.stone(o.cap ?? 0xa8a296, 0);
  footing(b, l, e + d);
  for (let i = 0; i < n; i++) {
    const d0 = i * w, d1 = d0 + w;
    b.use(0, 0, (i + (o.seed ?? 0)) * 1.7);
    unit(b, l, d0, d1, sect(e + 0.04, e + d, foot, h - 0.08), st, { step: 2.5, caps: i === 0 || i === n - 1, ao: [0.5, 0.95, 0.95, 0.5] });
    if (o.seat !== undefined) {
      unit(b, l, d0, d1, sect(e, e + d + 0.06, h - 0.1, h - 0.06), cap, { step: 2.5 });
      unit(b, l, d0 + 0.02, d1 - 0.02, sect(e - 0.03, e + d + 0.09, h - 0.06, h), shade(M.wood(o.seat), 0.92 + b.R() * 0.16), { step: 2.5 });
    } else {
      const k = b.fine ? Math.max(1, Math.round(w / 1.5)) : 1;
      for (let j = 0; j < k; j++) unit(b, l, lerp(d0, d1, j / k) + 0.008, lerp(d0, d1, (j + 1) / k) - 0.008, sect(e, e + d + 0.04, h - 0.09, h, b.fine ? 0.02 : 0), shade(cap, 0.93 + b.R() * 0.12), { step: 2.5 });
    }
    if (o.rail) {
      const top = h + 0.45, m = e + d / 2;
      b.t(l.at(d0, m, top), l.at(d1, m, top), 0.032, o.rail, 6);
      for (let x = d0 + 0.4; x < d1 - 0.2; x += (w - 0.8) / Math.max(1, Math.round((w - 0.8) / 1.6))) b.t(l.at(x, m, h), l.at(x, m, top), 0.024, o.rail, 4);
      if (b.fine) b.t(l.at(d0, m, h + 0.22), l.at(d1, m, h + 0.22), 0.018, o.rail, 4);
    }
    if (o.lamp !== undefined && !o.piers && b.fine) {
      // Recessed strip under the coping.
      const c = (d0 + d1) / 2;
      unit(b, l, c - 0.3, c + 0.3, sect(e + 0.02, e + 0.05, h - 0.17, h - 0.12), M.lamp(o.lamp, 1.4));
      o.onLamp?.(l.at(c, e - 0.6, h));
    }
  }
  b.use();
  if (!o.piers) return;
  for (let i = 0; i <= n; i++) {
    const f = facing(l, clampD(l, i * w, 0.28), e + d / 2 + 0.04), top = h + (o.rail ? 0.55 : 0.2);
    b.use(0, 0, i * 2.3);
    b.box(f, 0, (top + foot) / 2, 0, 0.52, top - foot, d + 0.12, st);
    b.box(f, 0, top + 0.05, 0, 0.62, 0.1, d + 0.22, cap, 0.03, true);
    b.use();
    if (o.lamp !== undefined && (i + (o.seed ?? 0)) % 2 === 0 && i < n) {
      lanternHead(b, f.child(0, top + 0.1, 0), o.lamp, 0.14);
      if (b.fine) o.onLamp?.(f.p(0, top + 0.4, 0.5));
    }
  }
}

export interface Bed { h: number; d: number; stone?: number; cap?: number; course?: number; foot?: number; lamp?: number; onLamp?: (p: V3) => void; seed?: number; e?: number; seat?: Mat; wall?: Mat; t?: number }

/** Raised planter: a jointed front wall, an overhanging coping or seat, soil and closed ends. */
export function planter(b: B, l: Line, o: Bed) {
  const { h, d } = o, e = o.e ?? 0, foot = o.foot ?? -0.6, t = o.t ?? (o.seat ? 0.42 : 0.2), { n, w } = split(l, 2.4);
  const st = o.wall ?? M.stone(o.stone ?? 0x8e8a82, o.course ?? 0.25), cap = o.seat ?? M.stone(o.cap ?? 0xa8a49a, 0);
  footing(b, l, e + d, 0.8);
  for (let i = 0; i < n; i++) {
    const d0 = i * w, d1 = d0 + w;
    b.use(0, 0, (i + (o.seed ?? 0)) * 1.9);
    unit(b, l, d0, d1, [[e + 0.05, foot], [e + 0.05, h - 0.08]], shade(st, 0.94 + b.R() * 0.1), { step: 2.5, caps: false, ao: [0.5, 0.92] });
    unit(b, l, d0 + 0.008, d1 - 0.008, [[e + 0.05, h - 0.09], [e, h - 0.09], [e, h - 0.02], [e + 0.02, h], [e + t, h], [e + t, h - 0.14]], shade(cap, 0.93 + b.R() * 0.12), { step: 2.5, caps: false, ao: [0.5, 0.6, 0.95, 1, 1, 0.6] });
    if (o.lamp !== undefined && b.fine && i % 2 === 0) {
      const c = (d0 + d1) / 2;
      unit(b, l, c - 0.25, c + 0.25, sect(e + 0.035, e + 0.06, h - 0.18, h - 0.13), M.lamp(o.lamp, 1.3));
      o.onLamp?.(l.at(c, e - 0.6, h));
    }
  }
  b.use();
  unit(b, l, 0, l.length, [[e + d - 0.16, h - 0.14], [e + d - 0.16, h], [e + d, h], [e + d, foot]], st, { step: 3, caps: false, ao: [0.6, 1, 1, 0.6] });
  unit(b, l, 0.05, l.length - 0.05, [[e + t, h - 0.1], [e + d - 0.16, h - 0.1]], M.soil(), { step: 3, caps: false, ao: [0.6, 0.6] });
  for (const x of [0, l.length - 0.16]) {
    unit(b, l, x + 0.02, x + 0.16, sect(e + 0.05, e + d - 0.1, foot, h - 0.09), st);
    unit(b, l, x, x + 0.18, sect(e, e + d, h - 0.09, h), cap);
  }
}

/** A strip of ground cover or paving beside the edge. */
export function verge(b: B, l: Line, e0: number, e1: number, y: number, m: Mat, foot = -0.5) {
  unit(b, l, 0, l.length, [[e0, foot], [e0, y], [e1, y], [e1, foot]], m, { step: 3, ao: [0.6, 0.9, 1, 0.6] });
}

export type Sowing = 'hedge' | 'mixed' | 'bloom';

/** Planting for a planter. */
export function sow(w: Works, l: Line, o: Bed, kind: Sowing, hh: number, mix: SpeciesId[] = ['ixora', 'fern-clump'], seed = 0, bed = 0) {
  const e = o.e ?? 0, i0 = e + (o.t ?? (o.seat ? 0.42 : 0.2)), i1 = e + o.d - 0.16, W = i1 - i0, y = o.h - 0.14, a = 0.2, c = l.length - 0.2, mid = (i0 + i1) / 2;
  if (kind === 'hedge' || W < 0.9) {
    const d = Math.min(1.0, Math.max(0.6, W + 0.05));
    w.hedge('hedge-low', l, a, c, W > 1.5 ? i0 + d / 2 : mid, y, hh, d, seed % 2);
    if (W > 1.5) w.hedge('bed-layered', l, a + 0.2, c - 0.2, lerp(i0 + d, i1, 0.5), y, hh * 1.3, Math.min(1.8, W - d + 0.3), bed);
    return;
  }
  if (kind === 'bloom') {
    w.hedge('hedge-low', l, a, c, i0 + 0.3, y, hh * 0.7, 0.7, 1);
    drift(w, l, a, c, i0 + 0.7, i1, () => y, hh * 1.15, mix, seed, null);
    for (let d = a + 0.6; d < c - 0.3; d += 1.3) w.plant('groundcover', l.at(d, mid + 0.2, y), 0.4, Math.min(2.2, W));
    return;
  }
  w.hedge('bed-layered', l, a, c, mid, y, hh, Math.min(2, W + 0.3), bed);
}

/** Rounded clipped shrubs in a loose row over ground cover. */
export function balls(w: Works, l: Line, a: number, c: number, e: number, y: (d: number, e: number) => number, hh: number, seed = 0) {
  const R = rng(seed * 17 + 3);
  for (let d = a + 0.5; d < c - 0.3; d += hh * 1.25 + R() * 0.3) {
    const k = hh * (0.85 + R() * 0.3), q = e + (R() - 0.5) * 0.2;
    w.plant('hero-shrub', l.at(d, q, y(d, q)), k, k * 1.5);
    w.plant('groundcover', l.at(d + 0.5, q - 0.3, y(d, q)), 0.3, 1.1);
  }
}

/** Loose drifts of shrubs between two offsets, taller toward the back. */
export function drift(w: Works, l: Line, a: number, c: number, e0: number, e1: number, y: (d: number, e: number) => number, hh: number, mix: SpeciesId[], seed = 0, front: SpeciesId | null = 'groundcover') {
  const R = rng(seed * 31 + 7);
  let k = Math.abs(Math.round(seed)), left = 0;
  const step = w.hi ? 0.6 : 0.75;
  for (let d = a + 0.3; d < c - 0.2; d += step * (0.85 + R() * 0.3)) {
    if (left-- <= 0) { k++; left = 3 + Math.floor(R() * 4); }
    const sp = mix[k % mix.length]!;
    if (front) w.plant(front, l.at(d, e0, y(d, e0)), 0.32 + R() * 0.12, 1.0);
    const s0 = front ? Math.min(e0 + 0.45, (e0 + e1) / 2 + 0.1) : e0 + 0.1;
    for (let e = s0; e <= Math.max(s0, e1) + 0.01; e += 0.75) {
      const q = e + (R() - 0.5) * 0.25, u = Math.min(c, d + (R() - 0.5) * 0.4);
      w.plant(R() < 0.8 ? sp : mix[Math.floor(R() * mix.length)]!, l.at(u, q, y(u, q)), hh * (0.8 + R() * 0.35) + (e - e0) * 0.15, 1.25);
    }
  }
}

/** Open railing of horizontal tubes on slim posts. */
export function rails(b: B, l: Line, o: { m?: Mat; h?: number; n?: number; bay?: number; e?: number; y?: number; r?: number; top?: Mat; low?: number; post?: number; lean?: number; square?: boolean } = {}) {
  const { n, w } = split(l, o.bay ?? 2.4), h = o.h ?? 1.0, e = o.e ?? 0.18, y = o.y ?? 0, r = o.r ?? 0.03, m = o.m ?? M.paint(0x8a8e92), k = o.n ?? 3, low = o.low ?? 0.3;
  const pr = o.post ?? r * 1.1, lean = o.lean ?? 0, E = (q: number) => e + (lean * q) / h;
  for (let i = 0; i <= n; i++) {
    const d = clampD(l, i * w, 0.05);
    if (o.square) b.bar(l.at(d, e, y - 0.05), l.at(d, E(h), y + h), pr * 2, pr * 2, m, l.o(d));
    else b.t(l.at(d, e, y - 0.05), l.at(d, E(h), y + h), pr, m, 6);
    if (b.fine) b.g.tube(l.at(d, e, y), l.at(d, e, y + 0.04), pr * 2, pr * 1.8, m, 6, true);
  }
  for (let i = 0; i < n; i++) {
    const d0 = i * w, d1 = d0 + w;
    b.t(l.at(d0, E(h), y + h), l.at(d1, E(h), y + h), r * 1.3, o.top ?? m, 6);
    for (let j = 0; j < k - 1; j++) {
      if (!b.fine && j % 2) continue;
      const q = lerp(low, h, j / (k - 1));
      b.t(l.at(d0, E(q), y + q), l.at(d1, E(q), y + q), r * 0.8, m, 4);
    }
  }
}

/** Round bollard, lit under its cap when `lamp` is given. */
export function bollard(b: B, p: V3, o: { m?: Mat; h?: number; r?: number; lamp?: number; band?: Mat; drop?: number } = {}) {
  const f = Frame.at(p, 0), h = o.h ?? 0.9, r = o.r ?? 0.1, m = o.m ?? M.steel(0xa8acb0, 0.6, 0.35), drop = o.drop ?? 0.2;
  if (o.lamp !== undefined) b.turn(f, [[r, -drop, r, h - 0.26, m], [r * 0.8, h - 0.26, r * 0.8, h - 0.1, M.lamp(o.lamp, 1.8)], [r * 1.05, h - 0.1, r * 1.05, h - 0.03, m], [r * 1.05, h - 0.03, 0.01, h, m]], 10);
  else b.turn(f, [[r, -drop, r, h - 0.06, m], [r, h - 0.06, r * 0.6, h, m], [r * 0.6, h, 0.01, h + 0.01, m]], 12);
  if (o.band && b.fine) b.turn(f, [[r * 1.04, h - 0.3, r * 1.04, h - 0.2, o.band]], 12);
  b.shadow(p, r * 3, 0.7);
}

/** Precast concrete barrier units, plain or painted in muted diagonal stripes, for the outside of bends. */
export function precast(b: B, l: Line, o: { h?: number; c?: number; stripes?: number; seed?: number } = {}) {
  const { n, w } = split(l, 3), h = o.h ?? 0.8;
  footing(b, l, 0.55);
  for (let i = 0; i < n; i++) {
    const d0 = i * w + 0.015, d1 = (i + 1) * w - 0.015, m = shade(M.concrete(o.c ?? 0xa09c94, 3), 0.92 + b.R() * 0.14);
    b.use(0, 0, (i + (o.seed ?? 0)) * 2.3);
    unit(b, l, d0, d1, [[0, -0.1], [0, 0.1], [0.16, 0.32], [0.2, h - 0.03], [0.23, h], [0.35, h], [0.38, h - 0.03], [0.42, 0.32], [0.56, 0.1], [0.56, -0.1]], m, { bev: 0.03, ao: [0.5, 0.8, 0.95, 1, 1, 1, 1, 0.9, 0.8, 0.5] });
    if (o.stripes !== undefined) {
      const E = (y: number) => lerp(0.16, 0.2, (y - 0.32) / (h - 0.35)) - 0.01, y0 = 0.34, y1 = h - 0.05;
      b.use(d1 - d0, y1 - y0, i);
      b.quad(l.at(d0 + 0.05, E(y0), y0), l.at(d1 - 0.05, E(y0), y0), l.at(d1 - 0.05, E(y1), y1), l.at(d0 + 0.05, E(y1), y1), mul(l.o(d0), -1), M.hazard(o.stripes, 0.7), [0, 0, d1 - d0 - 0.1, 0, d1 - d0 - 0.1, y1 - y0, 0, y1 - y0]);
    }
  }
  b.use();
}

/** Small corner board on two posts. */
export function chevronBoard(w: Works, b: B, f: Frame, dir: number, o: { w?: number; y?: number; post?: Mat; drop?: number; col?: number } = {}) {
  const W = o.w ?? 2.2, h = W / 3.6, y = o.y ?? 1.5, post = o.post ?? M.paint(0x5a5e62);
  for (const s of [-0.32, 0.32]) {
    b.t(f.p(s * W, -(o.drop ?? 0.3), -0.07), f.p(s * W, y + h / 2, -0.07), 0.045, post, 6);
    if (b.fine) b.box(f, s * W, 0.03, -0.07, 0.3, 0.12, 0.3, M.concrete(0x8e8a82, 1), 0.02);
  }
  b.box(f, 0, y, 0, W + 0.08, h + 0.08, 0.06, b.k.iron, 0, true);
  b.panel(f, 0, y, 0.042, W, h, M.arrows(o.col ?? OCHRE, w.night ? 0.5 : 0.3), dir > 0);
}
