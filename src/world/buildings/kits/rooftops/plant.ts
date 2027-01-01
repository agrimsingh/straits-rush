// Mechanical and access equipment.
import { clamp, mixHex, shadeHex } from '../../core/geom';
import type { Hex } from '../../core/types';
import type { R, Score } from './deck';
import type { Pen } from './pen';
import { add, left } from './types';
import type { Kit } from './types';

const DARK = '#34373a', PLINTH = '#77746e', RED = '#ff2a18';

const ao = (p: Pen, r: R, w = 0.9, ins = 0) => p.ao(-r.hu + ins, -r.hv + ins, r.hu - ins, r.hv - ins, w);
const far = (p: Pen, r: R, h: number, ins = 0) => p.box(-r.hu + ins, -r.hv + ins, 0, r.hu - ins, r.hv - ins, h);
const fan = (p: Pen, a: number, b: number, h: number, r: number) => { p.C(DARK); p.disc(a, b, h + 0.03, r, 6, 1, '#484b4e', '#2c2e30'); };

// ---------- access cores ----------
export function core(k: Kit, h: number, w: number, dep: number, score: Score | null, tankOn = false, mast = 0): R | null {
  const r = k.d.fit(w, dep, 0.6, k.rng, score, true);
  if (!r) return null;
  const P = k.pal, side = k.rng.chance(0.5) ? 1 : -1, lit = k.rng.chance(0.35), annex = r.hu > 3 && !tankOn && k.rng.chance(0.6);
  // main body leaves 0.5 m for canopy and ladder
  const A = annex ? r.hu * 0.62 : r.hu - 0.45, ac = annex ? -r.hu + A + 0.45 : 0, B = r.hv - 0.45;
  add(k, r, (p, r, q) => {
    if (!q) { p.S(P.coreMat, mixHex(P.core, P.coreTop, 0.4)); far(p, r, h, 0.4); return; }
    ao(p, r, 1.1, 0.45);
    const a0 = ac - A, a1 = ac + A;
    p.S(P.coreMat, P.core); p.sides(a0, -B, a1, B, 0, h, 0.5);
    if (q > 1) { p.C(mixHex(P.core, '#4d4f48', 0.45)); p.sides(a0 - 0.02, -B - 0.02, a1 + 0.02, B + 0.02, 0, 0.5, 0.5, 15, 0.8); }
    p.S('concrete', shadeHex(P.core, 0.82));
    if (q > 1) { p.sides(a0 - 0.1, -B - 0.1, a1 + 0.1, B + 0.1, h - 0.35, h, 0.9); p.band(a0, -B, a1, B, 0.25, h); p.sides(a0 + 0.25, -B + 0.25, a1 - 0.25, B - 0.25, h - 0.3, h, 0.5, 47); }
    p.S('membrane', P.coreTop); const ins = q > 1 ? 0.25 : 0;
    p.top(a0 + ins, -B + ins, a1 - ins, B - ins, q > 1 ? h - 0.25 : h, q > 1 ? 0.85 : 1);
    const fb = side * (B + 0.03), dc = ac + A * 0.3;
    p.S('paint', '#4f5456'); p.q([dc - 0.5, fb, 0], [dc + 0.5, fb, 0], [dc + 0.5, fb, 2.1], [dc - 0.5, fb, 2.1], [0, side, 0]);
    p.S('concrete', P.core); p.box(dc - 0.8, side * B, 2.35, dc + 0.8, side * (B + 0.45), 2.5, side > 0 ? 94 : 93);
    if (lit) { p.L(P.lamp, 2.5); p.q([dc - 0.3, fb * 1.0 + side * 0.02, 2.15], [dc + 0.3, fb + side * 0.02, 2.15], [dc + 0.3, fb + side * 0.02, 2.3], [dc - 0.3, fb + side * 0.02, 2.3], [0, side, 0]); }
    p.S('louvre', '#5c6062'); p.q([a0 + 0.5, fb, 0.6], [Math.min(dc - 0.9, a0 + 2.6), fb, 0.6], [Math.min(dc - 0.9, a0 + 2.6), fb, 2.4], [a0 + 0.5, fb, 2.4], [0, side, 0]);
    if (q > 1 && !annex) { p.S('metal', P.steel); for (const o of [-0.25, 0.25]) p.tube([a1 + 0.18, o, 0], [a1 + 0.18, o, h + 0.9], 0.04); }
    if (annex) { p.S(P.coreMat, shadeHex(P.core, 0.95)); p.box(a1, -B, 0, r.hu - 0.45, B * 0.5, h * 0.72, 11); p.S('membrane', P.coreTop); p.top(a1, -B, r.hu - 0.45, B * 0.5, h * 0.72); }
  }, annex ? 45 : 38, 10, 0.4);
  const body: R = sub(r, ac, 0, A - 0.4, B - 0.4), top = h - 0.25;
  if (tankOn) tank(k, body, Math.min(2.6, r.hv * 0.9), top);
  else if (mast > 0) mastAt(k, sub(body, -body.hu * 0.4, 0, 0.9, 0.9), mast, top);
  else if (body.hu > 1.5) add(k, sub(body, -body.hu * 0.3, body.hv * 0.2, 0.6, 0.6), vent(0.9), 20, 0, -1, top);
  return r;
}

/** Sub-rectangle in an item's frame. */
export function sub(r: R, a: number, b: number, hu: number, hv: number): R {
  const c = r.c ?? 1, s = r.s ?? 0;
  return { u: r.u + a * c - b * s, v: r.v + a * s + b * c, hu, hv, c: r.c, s: r.s };
}

const vent = (h: number) => (p: Pen, r: R, q: number) => {
  if (!q) return;
  const w = Math.min(r.hu, 0.5);
  p.S('concrete', PLINTH); p.cbox(0, 0, 0, w * 1.2, w * 1.2, h, 15);
  p.S('metal', '#8a8c8a'); p.taper(0, 0, h, w, w, h + w * 0.7, w * 0.3, w * 0.3);
};

export function mastAt(k: Kit, r: R, h: number, base = 0, beacon = k.height > 80) {
  const panels = k.rng.chance(0.6), m = Math.min(r.hu, r.hv, 1);
  add(k, r, (p, _r, q) => {
    if (!q) { p.S('paint', '#8d6f66'); p.tube([0, 0, 0], [0, 0, h], 0.28); if (beacon) { p.L(RED, 6); p.disc(0, 0, h, 0.8, 4); } return; }
    const bands = q > 1 ? 3 : 1, lattice = h > 9 && q > 1 && m > 0.7;
    if (lattice) {
      const leg = (i: number, t: number): [number, number, number] => { const a = i * 2.094, rr = m * (0.9 - 0.6 * t); return [Math.cos(a) * rr, Math.sin(a) * rr, t * h * 0.85]; };
      p.S('metal', '#8c8e8c'); for (let i = 0; i < 3; i++) p.tube(leg(i, 0), leg(i, 1), 0.1);
      for (let s = 0; s < 4; s++) for (let i = 0; i < 3; i++) p.tube(leg(i, s / 4), leg(i + 1, (s + 1) / 4), 0.05);
      p.tube([0, 0, h * 0.8], [0, 0, h], 0.1);
    } else for (let i = 0; i < bands; i++) {
      p.S('paint', bands > 1 && i % 2 === 0 ? '#9a4a3e' : '#b4b2ac');
      p.tube([0, 0, (h * i) / bands], [0, 0, (h * (i + 1)) / bands], 0.2 - i * 0.04);
    }
    p.S('concrete', PLINTH); p.cbox(0, 0, -0.3, 0.7, 0.7, 0.6);
    if (panels) {
      p.S('paint', '#b8b8b2');
      const o = Math.min(0.55, m - 0.2);
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 1; p.cbox(Math.cos(a) * o, Math.sin(a) * o, h * 0.62, 0.28, 0.28, 1.7, 31, 0.9); }
      if (q > 1 && !lattice && h > 7) { p.S('metal', '#7c7e7e'); p.tube([-o, 0, h * 0.62 + 0.8], [o, 0, h * 0.62 + 0.8], 0.05); p.tube([0, 0, h * 0.62 + 0.8], [0, o, h * 0.62 + 0.8], 0.05); }
    }
    if (beacon) p.lamp(0, 0, h - 0.15, 0.22, RED, 7);
  }, 60, beacon ? 10 : 6, base ? -1 : 0.5, base);
}

export function beacon(k: Kit, u: number, v: number, h: number) {
  add(k, { u, v, hu: 0.3, hv: 0.3 }, (p, _r, q) => {
    if (!q) { p.L(RED, 7); p.tube([0, 0, h - 0.5], [0, 0, h + 0.6], 0.29); return; }
    p.S('metal', '#55585a'); p.tube([0, 0, 0], [0, 0, h], 0.05);
    p.lamp(0, 0, h, 0.22, RED, 7);
  }, 10, 6, -1);
}

// ---------- tanks ----------
export function tank(k: Kit, r: R, h: number, base = 0) {
  const col = k.rng.chance(0.8) ? k.pal.tank : '#9a9890', lift = base ? 0.25 : 0.5, ext = !base && r.hu > 1.8;
  add(k, r, (p, r, q) => {
    const A = r.hu - (ext ? 0.35 : 0.08), B = r.hv - (ext ? 0.2 : 0.08), t = lift + h;
    if (!q) { p.S('paint', shadeHex(col, 0.95)); p.box(-A, -B, base ? -0.3 : 0, A, B, t); return; }
    if (!base) ao(p, r, 0.8, 0.3);
    p.S('concrete', '#5e5c58'); p.box(-A + 0.2, -B + 0.2, base ? -0.3 : 0, A - 0.2, B - 0.2, lift, 15, 0.4);
    // granite's 1 m-ish panel grid reads as sectional GRP panels
    p.S('granite', col, 0, 0.3); p.k = 1.5;
    p.box(-A, -B, lift, A, B, t, 15, 0.6);
    p.C(shadeHex(col, 0.9)); p.top(-A, -B, A, B, t); p.k = 1;
    const na = Math.max(1, Math.round(A * 2)), nb = Math.max(1, Math.round(B * 2));
    p.S('paint', shadeHex(col, 0.78));
    if (q > 1) {
      for (let i = 1; i < na && i < 8; i++) { const a = -A + (2 * A * i) / na; p.top(a - 0.05, -B, a + 0.05, B, t + 0.02); }
      for (let i = 1; i < nb && i < 6; i++) { const b = -B + (2 * B * i) / nb; p.top(-A, b - 0.05, A, b + 0.05, t + 0.025); }
      const m = lift + h / 2; p.sides(-A - 0.03, -B - 0.03, A + 0.03, B + 0.03, m - 0.05, m + 0.05, 1);
    }
    p.S('metal', '#6c7072'); p.cbox(-A * 0.5, 0, t, 0.7, 0.7, 0.12);
    if (ext) {
      p.S('metal', k.pal.steel);
      p.tube([A + 0.18, 0.3, 0], [A + 0.18, 0.3, t * 0.85], 0.1); p.tube([A, 0.3, t * 0.82], [A + 0.25, 0.3, t * 0.82], 0.1);
      if (q > 1) for (const o of [-0.8, -0.4]) p.tube([A + 0.2, o, 0], [A + 0.2, o, t + 0.5], 0.035);
    }
  }, 44, 10, base ? -1 : 0.8, base);
}

export function cylTanks(k: Kit, score: Score | null, n = 1, rad = 0.9) {
  const r = k.d.fit(n * rad * 2.3 + 0.2, rad * 2.3, 0.6, k.rng, score, true); if (!r) return null;
  const col = k.rng.pick(['#a7aaa8', '#4f6f86', '#6f8a78', '#b5b1a6']), h = k.rng.range(1.5, 2.4), lift = k.rng.chance(0.5) ? 0.9 : 0.25;
  return add(k, r, (p, r, q) => {
    const rr = Math.min(r.hv, r.hu / n) * 0.88;
    for (let i = 0; i < n; i++) {
      const a = -r.hu + ((i + 0.5) * 2 * r.hu) / n;
      if (!q) { if (i === 0) { p.S('paint', col); p.box(-r.hu + 0.2, -rr * 0.8, 0, r.hu - 0.2, rr * 0.8, lift + h); } return; }
      p.ao(a - rr * 0.8, -rr * 0.8, a + rr * 0.8, rr * 0.8, 0.6);
      p.S(lift > 0.5 ? 'metal' : 'concrete', '#55585a');
      if (lift > 0.5) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.tube([a + x * rr * 0.7, y * rr * 0.7, 0], [a + x * rr * 0.7, y * rr * 0.7, lift], 0.07); p.cbox(a, 0, lift - 0.1, rr * 1.6, rr * 1.6, 0.1, 80); }
      else p.cyl(a, 0, 0, rr * 0.8, lift, 6, rr * 0.8, false, 0.45);
      const seg = q > 1 ? 10 : 7;
      p.S(col === '#a7aaa8' ? 'metal' : 'paint', col); p.cyl(a, 0, lift, rr, h, seg, rr, false, 0.6);
      p.C(shadeHex(col, 0.92)); p.cyl(a, 0, lift + h, rr, rr * 0.35, seg, rr * 0.3, true, 1);
    }
  }, n * 60, 10);
}

export function hatch(k: Kit, score: Score | null) {
  const r = k.d.find(1.8, 1.6, k.rng, score, true); if (!r) return;
  add(k, r, (p, r, q) => {
    if (!q) return;
    ao(p, r, 0.45, 0.2);
    p.S('concrete', PLINTH); p.box(-0.65, -0.55, 0, 0.65, 0.55, 0.4, 15, 0.5);
    p.S('metal', '#8e9294'); p.box(-0.72, -0.62, 0.4, 0.72, 0.62, 0.5, 31, 1);
    if (q > 1) { p.C('#5a5d5f'); p.top(0.4, -0.15, 0.5, 0.15, 0.52); }
  }, 28);
}

// ---------- HVAC ----------
export function coolingTowers(k: Kit, score: Score | null, cells: number, size: number): R | null {
  let rows = cells > 3 && k.rng.chance(0.6) ? 2 : 1, cols = Math.ceil(cells / rows);
  let r = k.d.find(cols * size + 1.2, rows * size + 1.4, k.rng, score, true);
  while (!r && cells > 1) { cells--; rows = 1; cols = cells; r = k.d.find(cols * size + 1.2, size + 1.4, k.rng, score, true); }
  if (!r) return null;
  const H = size * k.rng.range(0.75, 1), P = k.pal, body = P.plant2;
  return add(k, r, (p, r, q) => {
    const A = r.hu - 0.6, B = (rows * size) / 2, b1 = r.hv - 0.3, b0 = b1 - 2 * B, top = 0.6 + H;
    if (!q) { p.S('paint', mixHex(body, DARK, 0.22)); p.box(-A, b0, 0, A, b1, top + 0.4); return; }
    p.ao(-A, b0, A, b1, 1.2);
    p.S('concrete', '#4f4e4b'); p.box(-A + 0.3, b0 + 0.3, 0, A - 0.3, b1 - 0.3, 0.6, 15, 0.4);
    const mid = 0.6 + H * 0.55;
    p.S('louvre', shadeHex(body, 0.7)); p.sides(-A, b0, A, b1, 0.6, mid, 0.6);
    p.S('paint', body); p.sides(-A, b0, A, b1, mid, top, 0.95);
    p.C(shadeHex(body, 0.86)); p.top(-A, b0, A, b1, top);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = -A + (i + 0.5) * size, b = b0 + (j + 0.5) * size, fr = size * 0.36, n = q > 1 ? 12 : 8;
      p.S('paint', body); p.cyl(a, b, top, fr * 1.1, 0.8, n, fr, false, 0.7);
      p.S('metal', DARK); p.disc(a, b, top + 0.68, fr * 0.99, n, 1, '#45484a', '#2c2e30');
      if (q > 1) { p.C('#5c5f61'); p.top(a - 0.1, b - fr * 0.95, a + 0.1, b + fr * 0.95, top + 0.72); p.disc(a, b, top + 0.75, fr * 0.25, 6); }
    }
    if (q > 1) { p.S('metal', shadeHex(body, 0.7)); for (let i = 1; i < cols; i++) { const a = -A + i * size; p.box(a - 0.06, b0 - 0.04, 0.6, a + 0.06, b1 + 0.04, top + 0.04, 19, 0.8); } }
    // condenser water header along one side
    const pb = b0 - 0.5, pr = Math.min(0.28, size * 0.07);
    p.S('metal', '#7d8584'); p.tube([-A - 0.3, pb, 1.3], [A - 0.5, pb, 1.3], pr, 4);
    for (let i = 0; i < cols; i += q > 1 ? 1 : 2) { const a = -A + (i + 0.5) * size; p.tube([a, pb, 1.3], [a, b0, 1.3], pr * 0.8); p.tube([a, pb, 0], [a, pb, 1.3], 0.08); }
    if (q > 1) { p.S('metal', P.steel); for (const o of [-0.25, 0.25]) p.tube([A + 0.25, o, 0], [A + 0.25, o, top + 1], 0.04); }
  }, 60 + cells * 30, 10, 1);
}

/** Air-cooled chillers, `rows` side by side. */
export function chiller(k: Kit, score: Score | null, n = 4, rows = 1): R | null {
  const r = k.d.fit(n * 2 + 0.6, rows * 3.2 - 0.4, 0.55, k.rng, score, true); if (!r) return null;
  const P = k.pal, nr = Math.max(1, Math.round((r.hv * 2 + 0.4) / 3.2)), m = Math.max(1, Math.floor((2 * r.hu - 0.5) / 1.3));
  return add(k, r, (p, r, q) => {
    const A = r.hu - 0.25, B = r.hv - 0.2, H = 2.3, pitch = (2 * B + 0.8) / nr, w = pitch - 0.8;
    if (!q) { p.S('paint', mixHex(P.plant, DARK, 0.3)); far(p, r, H, 0.25); return; }
    ao(p, r, 0.8, 0.25);
    p.S('paint', P.plant);
    for (let j = 0; j < nr; j++) {
      const b0 = -B + j * pitch, b1 = b0 + w, st = (2 * A) / m;
      p.C(shadeHex(P.plant, 0.72)); p.sides(-A, b0, A, b1, 0, H - 0.5, 0.45, 15, 0.85);
      p.C(P.plant); p.box(-A, b0, H - 0.5, A, b1, H, 31, 0.95);
      for (let i = 0; i < m; i++) {
        const a = -A + (i + 0.5) * st;
        if (q > 1 && w > 1.8) for (const s of [-1, 1]) fan(p, a, (b0 + b1) / 2 + s * w * 0.25, H, Math.min(st, w / 2) * 0.45);
        else fan(p, a, (b0 + b1) / 2, H, Math.min(st, w) * 0.45);
      }
    }
  }, 10 + nr * (20 + m * 6), 10, 0.9);
}

export function ahu(k: Kit, score: Score | null, w = 5, dep = 2.6): R | null {
  const r = k.d.fit(w, dep, 0.65, k.rng, score, true); if (!r) return null;
  const P = k.pal, H = clamp(r.hv * 1.5, 1.3, 2.5), col = k.rng.chance(0.3) ? mixHex(P.plant, '#8a7d68', 0.35) : P.plant, split = k.rng.range(0.45, 0.7);
  return add(k, r, (p, r, q) => {
    const A = r.hu - 0.2, B = r.hv - 0.2, m = -A + 2 * A * split;
    if (!q) { p.S('paint', col); far(p, r, H + 0.3, 0.2); return; }
    ao(p, r, 0.8, 0.2);
    p.S('concrete', PLINTH); p.box(-A - 0.1, -B - 0.1, 0, A + 0.1, B + 0.1, 0.3, 31, 0.5);
    p.S('paint', col); p.sides(-A, -B, m, B, 0.3, H + 0.3, 0.65, 7);
    p.C(shadeHex(col, 0.9)); p.top(-A, -B, m, B, H + 0.3);
    p.C(col); p.sides(m, -B, A, B, 0.3, H - 0.3, 0.65, 11); p.sides(m, -B, m, B, H - 0.3, H + 0.3, 0.7, 8);
    p.C(shadeHex(col, 0.88)); p.top(m, -B, A, B, H - 0.3);
    p.S('louvre', shadeHex(col, 0.75)); p.q([A + 0.03, -B * 0.75, 0.6], [A + 0.03, B * 0.75, 0.6], [A + 0.03, B * 0.75, H - 0.6], [A + 0.03, -B * 0.75, H - 0.6], [1, 0, 0]);
    if (q > 1) {
      p.S('metal', shadeHex(col, 0.6));
      for (let a = -A + 1.1; a < m - 0.2; a += 1.1) p.top(a - 0.04, -B, a + 0.04, B, H + 0.32);
      p.cbox(-A + (m + A) / 2, 0, H + 0.3, (m + A) * 0.4, B * 0.8, 0.35);
    }
    p.S('paint', DARK); fan(p, (m + A) / 2, 0, H - 0.3, Math.min(B, (A - m) / 2) * 0.8);
  }, 45, 10, 0.8);
}

/** Outdoor condensing units on shared plinths. */
export function condensers(k: Kit, score: Score | null, n = 5, rows = 1): R | null {
  const r = k.d.fit(n * 1.5 + 0.4, rows * 2.6 - 0.6, 0.5, k.rng, score, true); if (!r) return null;
  const m = Math.max(1, Math.floor((2 * r.hu - 0.2) / 1.5)), nr = Math.max(1, Math.round((r.hv * 2 + 0.6) / 2.6)), col = k.pal.plant;
  return add(k, r, (p, r, q) => {
    const A = r.hu - 0.1, B = r.hv - 0.1, pitch = (2 * B + 1.2) / nr, w = pitch - 1.2, st = (2 * A) / m;
    if (!q) { p.S('paint', mixHex(col, DARK, 0.3)); p.box(-A + 0.1, nr > 1 ? -B : -B * 0.3, 0, A, B, 1.8); return; }
    ao(p, r, 0.6, 0.1);
    for (let j = 0; j < nr; j++) {
      const b0 = -B + j * pitch + 0.5, b1 = -B + j * pitch + w;
      p.S('louvre', shadeHex(col, 0.9));
      if (q > 1) for (let i = 0; i < m; i++) p.sides(-A + i * st + 0.1, b0, -A + (i + 1) * st - 0.1, b1, 0, 1.7, 0.5);
      else p.sides(-A, b0, A, b1, 0, 1.7, 0.5);
      p.S('paint', col);
      if (q < 2) p.top(-A, b0, A, b1, 1.7); else for (let i = 0; i < m; i++) p.top(-A + i * st + 0.1, b0, -A + (i + 1) * st - 0.1, b1, 1.7);
      for (let i = 0; i < m; i++) fan(p, -A + (i + 0.5) * st, (b0 + b1) / 2, 1.7, Math.min(st - 0.2, b1 - b0) * 0.42);
    }
    p.S('metal', k.pal.duct);
    const tb = -B + 0.2;
    p.box(-A + 0.2, tb - 0.15, 0, A - 0.2, tb + 0.15, 0.3, 19, 0.6);
  }, 20 + nr * (12 + m * 6), 10, 0.6);
}

/** One-storey plant room with equipment standing on its roof. */
export function hall(k: Kit, score: Score | null, w: number, dep: number): R | null {
  let r = k.d.fit(w, dep, 0.5, k.rng, score, false); if (!r) return null;
  if (r.hv > r.hu) r = { u: r.u, v: r.v, hu: r.hv, hv: r.hu, c: 0, s: 1 };
  const P = k.pal, H = k.rng.range(2.8, 3.8), lv = k.rng.chance(0.5), nU = clamp(Math.floor(r.hu / 2.5), 1, 5), along = k.rng.range(-0.5, 0.5), ducted = r.hu > 5;
  return add(k, r, (p, r, q) => {
    const A = r.hu - 0.3, B = r.hv - 0.3;
    if (!q) { p.S('concrete', mixHex(P.core, P.coreTop, 0.5)); far(p, r, H, 0.3); return; }
    ao(p, r, 1.2, 0.3);
    p.S(P.coreMat, P.core); p.sides(-A, -B, A, B, 0, H, 0.5);
    if (lv) { p.S('louvre', P.screen); p.sides(-A - 0.04, -B - 0.04, A + 0.04, B + 0.04, 0.7, H - 0.6, 0.8); }
    else { p.S('louvre', '#5c6062'); for (let a = -A + 1; a < A - 3.5; a += 6) p.sides(a, -B - 0.04, a + 3, B + 0.04, 0.8, H - 0.7, 0.9, 3); }
    p.S('membrane', P.coreTop);
    if (q > 1) { p.C(shadeHex(P.core, 0.95)); p.band(-A, -B, A, B, 0.3, H); p.sides(-A + 0.3, -B + 0.3, A - 0.3, B - 0.3, H - 0.35, H, 0.5, 47); p.C(P.coreTop); p.top(-A + 0.3, -B + 0.3, A - 0.3, B - 0.3, H - 0.35); }
    else p.top(-A, -B, A, B, H);
    const z = H - 0.35, span = 2 * A - 2, st = span / nU, ub = B * along * 0.8, d = Math.min(1.1, B * 0.4);
    p.S('paint', P.plant);
    for (let i = 0; i < nU; i++) {
      const a = -A + 1 + (i + 0.5) * st, ua = Math.min(1.8, st * 0.38);
      p.C(P.plant); p.cbox(a, ub, z, ua * 2, d * 2, 2.1);
      fan(p, a - ua * 0.45, ub, z + 2.1, Math.min(d, ua / 2) * 0.8); fan(p, a + ua * 0.45, ub, z + 2.1, Math.min(d, ua / 2) * 0.8);
    }
    if (ducted && B > d * 2.2) { p.S('metal', P.duct); const db = ub + (along > 0 ? -1 : 1) * (d + 0.7); p.box(-A + 1, db - 0.45, z, A - 1, db + 0.45, z + 1.1); }
  }, 70 + nU * 22, 10, 1.2);
}

export function exhaust(k: Kit, score: Score | null, w = 2.4, h = 1.6): R | null {
  const r = k.d.find(w, w, k.rng, score); if (!r) return null;
  return add(k, r, (p, r, q) => {
    const A = r.hu - 0.3;
    if (!q) { p.S('louvre', '#6c7072'); far(p, r, h, 0.2); return; }
    ao(p, r, 0.6, 0.3);
    p.S('louvre', '#777b7c'); p.sides(-A, -A, A, A, 0, h, 0.5);
    p.S('metal', '#8b8d8b'); p.taper(0, 0, h, A + 0.2, A + 0.2, h + 0.5, A * 0.6, A * 0.6);
  }, 26, 10);
}

// ---------- distribution ----------
/** Duct or pipe run along the item's a axis. */
export function run(r: R, k: Kit, kind: 'duct' | 'pipe', gap = 0.3) {
  const w = r.hv, h = kind === 'duct' ? 0.45 : 0.55, T = kind === 'duct' ? Math.min(0.9, w * 1.5) : 0, col = kind === 'pipe' && k.rng.chance(0.25) ? mixHex(k.pal.duct, '#5d7a6a', 0.6) : k.pal.duct;
  add(k, r, (p, r, q) => {
    const A = r.hu, n = Math.max(1, Math.min(q > 1 ? 10 : 4, Math.round((2 * A) / 4)));
    if (!q) { p.S('metal', col); p.box(-A, -w, 0, A, w, h + (T || 0.3), 19); return; }
    p.ao(-A, -w, A, w, 0.45, k.ground, 0.06, 0.7);
    if (kind === 'duct') {
      p.S('metal', col); p.k = 1.5; p.box(-A, -w, h, A, w, h + T, 31, 0.7);
      p.S('metal', shadeHex(col, 0.7));
      for (let a = -A + 1.5; q > 1 && a < A - 0.5 && a < -A + 30; a += 1.5) p.top(a - 0.05, -w, a + 0.05, w, h + T + 0.02);
      p.S('concrete', PLINTH); for (const a of [-A, A - 1]) p.box(a, -w, 0, a + 1, w, h, 15, 0.5);
      for (let i = 1; i < n; i++) { const a = -A + (2 * A * i) / n; p.box(a - 0.15, -w * 0.8, 0, a + 0.15, w * 0.8, h, 3, 0.5); }
    } else {
      const pr = Math.min(0.2, w * 0.4);
      p.S('metal', col, 0, -0.3);
      for (const s of [-1, 1]) p.tube([-A, s * w * 0.5, h], [A, s * w * 0.5, h], pr, q > 1 ? 4 : 3);
      p.S('concrete', '#6a6864');
      for (let i = 0; i <= n; i++) { const a = -A + 0.2 + ((2 * A - 0.4) * i) / n; p.box(a - 0.15, -w, 0, a + 0.15, w, h - pr * 0.6, q > 1 ? 19 : 3, 0.5); }
    }
  }, 44, 6, gap);
}

const ext = (r: R): [number, number] => (r.s ? [r.hv, r.hu] : [r.hu, r.hv]);

/** Connect two items with a straight run when they face each other across free deck. */
export function link(k: Kit, s: R, t: R, kind: 'duct' | 'pipe' = 'duct', w = 1) {
  const [su, sv] = ext(s), [tu, tv] = ext(t);
  // pipes leave from just outside the reserved gap; stub stays inside that gap
  for (const ax of [0, 1]) {
    const [sa, sb, ha, hb, ta, tb, ka, kb] = ax ? [s.v, s.u, sv, su, t.v, t.u, tv, tu] : [s.u, s.v, su, sv, t.u, t.v, tu, tv];
    const lo = Math.max(sb - hb, tb - kb) + 0.4, hi = Math.min(sb + hb, tb + kb) - 0.4;
    if (hi - lo < w) continue;
    const dir = ta > sa ? 1 : -1, from = sa + dir * ha, to = ta - dir * ka, len = (to - from) * dir;
    if (len < 2.5 || len > 40) continue;
    const c = k.rng.range(lo + w / 2, hi - w / 2), m = (from + to) / 2, inner = len / 2 - 1.8;
    const R0: R = ax ? { u: c, v: m, hu: len / 2, hv: w / 2, c: 0, s: 1 } : { u: m, v: c, hu: len / 2, hv: w / 2 };
    if (inner > 0 && !(ax ? k.d.fits(c, m, w / 2, inner) : k.d.fits(m, c, inner, w / 2))) continue;
    if (!k.d.exact(R0, 0.5)) continue;
    run(R0, k, kind, 0.3); return true;
  }
  return false;
}

// ---------- screened compound and BMU ----------
export function compound(k: Kit, score: Score, scale: number): R | null {
  const r = k.d.fit(22 * scale, 13 * scale, 0.45, k.rng, score, true); if (!r) return null;
  const P = k.pal, H = clamp(r.hv * 0.7, 2.6, 4.4);
  const ia = r.hu - 1.2, ib = r.hv - 1.2;
  const size = clamp(ib * 0.9, 2.2, 4.2), rows = ib * 2 > size * 2 + 1 ? 2 : 1, cols = clamp(Math.floor((ia * (ia > 7 ? 1.25 : 2)) / size), 1, 6);
  const sg = k.rng.chance(0.5) ? 1 : -1, ta = Math.min(ia, (cols * size) / 2), tb = Math.min(ib, (rows * size) / 2), shift = sg * (ia - ta);
  const slats = k.rng.chance(0.4);
  add(k, r, (p, r, q) => {
    const A = r.hu, B = r.hv, wb = (2 * tb) / rows, wa = (2 * ta) / cols;
    if (!q) { p.S('louvre', mixHex(P.screen, P.plant2, 0.2)); far(p, r, H); p.C(mixHex(P.plant2, DARK, 0.35)); p.top(shift - ta, -tb, shift + ta, tb, H + 0.15); return; }
    ao(p, r, 1.1);
    p.S('louvre', P.screen); p.sides(-A, -B, A, B, 0, H, 0.6); p.C(shadeHex(P.screen, 0.8)); p.sides(-A + 0.2, -B + 0.2, A - 0.2, B - 0.2, 0, H, 0.4, 47);
    p.S('metal', shadeHex(P.screen, 1.1)); p.band(-A, -B, A, B, 0.2, H);
    p.S('gravel', '#5d5b57'); p.top(-A + 0.2, -B + 0.2, A - 0.2, B - 0.2, 0.08, 0.45);
    const T = H + 0.3, n = q > 1 ? 10 : 6;
    p.S('paint', shadeHex(P.plant2, 0.8)); p.box(shift - ta, -tb, 0, shift + ta, tb, T - 0.3, 31, 0.5);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = shift - ta + (i + 0.5) * wa, b = -tb + (j + 0.5) * wb, fr = Math.min(wa, wb) * 0.37;
      p.C(shadeHex(P.plant2, 0.95)); p.cbox(a, b, T - 0.3, wa - 0.25, wb - 0.25, 0.3, q > 1 ? 31 : 16, 0.9);
      p.C(P.plant2); p.cyl(a, b, T, fr * 1.1, 0.7, n, fr, false, 0.7);
      p.disc(a, b, T + 0.6, fr, n, 1, '#4a4d50', '#2a2c2e');
    }
    const spare = 2 * ia - 2 * ta - 1.4;
    if (spare > 2) {
      const c = -sg * (ia - spare / 2), m = Math.max(1, Math.round((2 * ib) / 3.4)), pb = (2 * ib) / m;
      for (let j = 0; j < m; j++) {
        const b = -ib + (j + 0.5) * pb, uh = H * (j % 2 ? 0.7 : 0.9);
        p.C(j % 2 ? P.plant : P.duct); p.cbox(c, b, 0, spare, pb - 0.9, uh, 31, 0.5);
        const f = Math.max(1, Math.floor(spare / 1.8));
        for (let i = 0; i < f; i += q > 1 ? 1 : 2) fan(p, c - spare / 2 + ((i + 0.5) * spare) / f, b, uh, Math.min(spare / f, pb - 0.9) * 0.36);
        if (slats && q > 1) { p.C(P.screen); p.box(c - spare / 2, b - 0.15, H - 0.3, c + spare / 2, b + 0.15, H, 19, 1); }
      }
      if (q > 1) { const pa = shift - sg * (ta + 0.7); p.S('metal', '#7f8685'); p.tube([pa, -ib, 1.6], [pa, ib, 1.6], 0.3); }
    }
  }, 120 + cols * rows * 24 + r.hu * r.hv * 0.5, 12, 1.5);
  return r;
}

export function bmu(k: Kit): boolean {
  const runs = k.d.edgeRuns(1.1, 3, 9, 60, 1, [0], 1);
  if (!runs.length) return false;
  const r = runs[0], pos = k.rng.range(-0.7, 0.7) * (r.hu - 3), col = k.rng.pick(['#a9a8a2', '#94845c', '#858b8e']);
  add(k, r, (p, r, q) => {
    const A = r.hu;
    if (!q) { p.S('paint', col); p.cbox(pos, 0, 0, 4, 2.4, 2.4); return; }
    p.S('metal', '#5f6264');
    for (const b of [-0.9, 0.9]) p.rail(-A, A, b, 0.28, 0.2, 0.28);
    if (q > 1) { p.S('concrete', PLINTH); for (let a = -A + 0.5; a < A; a += Math.max(3, A / 8)) p.top(a - 0.2, -1.2, a + 0.2, 1.2, 0.05); }
    p.ao(pos - 1.8, -1.2, pos + 1.8, 1.2, 0.6);
    p.S('paint', col); p.cbox(pos, 0, 0.2, 3.6, 2.4, 0.8, 95, 0.7);
    p.C(shadeHex(col, 0.85)); p.cbox(pos + 1, 0.5, 1, 1.4, 1.4, 1.2);
    // parked jib lies along the track
    p.C(col); p.cbox(pos, 0, 1, 0.8, 0.8, 2.6); p.box(pos - 2.8, -0.3, 3.2, pos + 1.6, 0.3, 3.7, 95, 0.85);
    if (q > 1) {
      // cradle parked outside the rails
      p.S('metal', '#a3a6a8'); p.box(pos - 2.6, -1.48, 0.3, pos + 0.6, -1.25, 1.3, 31);
    }
    p.S('paint', '#c0a040'); for (const e of [-A, A - 0.3]) p.box(e, -1.1, 0, e + 0.3, 1.1, 0.4, 31);
  }, 90, 10, -1);
  return true;
}

// ---------- solar and helipad ----------
export function solar(k: Kit, coverage: number, maxRows: number, raised = 0) {
  const d = k.d, wide = k.area > 900 && d.V > 22, depth = wide ? 4.8 : d.V > 12 ? 3.4 : 2.4, pitch = depth + (raised ? 1.2 : 1), col = k.pal.pv, H0 = raised || 0.45;
  // On broad decks rows run east-west; on narrow ones they follow the long axis.
  const across = d.V > 40 && Math.abs(d.ux) < Math.SQRT1_2;
  const span = across ? d.U : d.V, cap = k.d.free0 * coverage; let used = 0, n = 0;
  const jit = k.rng.range(-0.4, 0.4), tilt = raised ? 0.35 : 0.4, nRow = Math.max(1, Math.floor((span - 2.4 + pitch - depth) / pitch)), start = (span - (nRow - 1) * pitch - depth) / 2 + jit, ph = k.rng.range(0, 24);
  const flip = k.rng.chance(0.5) ? 1 : -1;
  for (let m = start + depth / 2; m < span && n < maxRows && used < cap; m += pitch) {
    for (const [a0, a1] of d.rows(m, depth, 3.3, across)) {
      // break long rows into tables with walkways
      let a = a0;
      while (a < a1 - 3.29 && n < maxRows && left(k) > 20) {
        let cut = (Math.floor((a - ph) / 24) + 1) * 24 + ph - 1.4;
        if (cut - a < 6) cut += 24;
        const e = a + Math.floor((Math.min(a1, cut) - a) / 1.1 + 1e-6) * 1.1;
        if (e - a >= 3.29) {
          const c = (a + e) / 2, r: R = across ? { u: m, v: c, hu: (e - a) / 2, hv: depth / 2, c: 0, s: 1 } : { u: c, v: m, hu: (e - a) / 2, hv: depth / 2 };
          solarTable(k, r, col, H0, tilt, flip, raised > 0);
          d.take(r, 0.5, true); used += (e - a) * pitch; n++;
        }
        a = cut + 1.4;
      }
    }
  }
  d.rebuild();
  return n;
}

function solarTable(k: Kit, r: R, col: Hex, lo: number, tilt: number, flip: number, raised: boolean) {
  add(k, r, (p, r, q) => {
    const A = r.hu, D = r.hv * 2, B = r.hv * flip, hi = lo + tilt, U = A * 3.64, V = Math.round(D / 1.2) * 1.2;
    p.S('solar', col);
    p.q([-A, -B, lo], [A, -B, lo], [A, B, hi], [-A, B, hi], [0, 0, 1], undefined, [0, 0, U, 0, U, V, 0, V]);
    if (!q) return;
    if (raised && q > 1) p.q([-A, -B, lo], [A, -B, lo], [A, B, hi], [-A, B, hi], [0, 0, -1], [0.4, 0.4, 0.4, 0.4]);
    p.S('metal', '#8a8e92');
    p.q([-A, B, hi - 0.1], [A, B, hi - 0.1], [A, B, hi], [-A, B, hi], [0, flip, 0]);
    if (raised || q > 1) {
      p.S('metal', '#6f7376');
      const posts = Math.max(1, Math.min(5, Math.round((2 * A) / (raised ? 5 : 4)))), t = raised ? 0.08 : 0.06;
      for (let i = 0; i <= posts; i++) {
        const x = -A + 0.4 + ((2 * A - 0.8) * i) / posts;
        p.tube([x, B * 0.8, 0], [x, B * 0.8, lo + tilt * 0.9], t);
        if (raised) p.tube([x, -B * 0.8, 0], [x, -B * 0.8, lo + tilt * 0.1], t);
      }
    }
  }, raised ? 36 : 4, 2, -1);
}

export function helipad(k: Kit, score: Score): boolean {
  let size = 24, r: R | null = null;
  for (; size >= 12; size -= 2) if ((r = k.d.find(size, size, k.rng, score))) break;
  if (!r) return false;
  const pad = k.rng.pick(['#4d6a58', '#5c6063', '#6a6a66']), H = 1.2;
  add(k, r, (p, r, q) => {
    const R0 = r.hu * 0.94, n = q > 1 ? 16 : 8, s = q ? R0 * 0.7071 : R0 * 0.8;
    // safety net walkway and deck
    p.S('metal', '#3f4244');
    if (q) { p.cyl(0, 0, 0, R0 * 0.8, H - 0.1, 8, R0, false, 0.5); p.C('#55585a'); p.disc(0, 0, H, R0 * 1.06, 16); }
    else { p.S('concrete', pad); p.box(-s, -s, 0, s, s, H); }
    if (q) { p.S('rubber', pad); p.disc(0, 0, H + 0.02, R0 * 0.98, 16); }
    const z = H + 0.04, ring = R0 * 0.55;
    p.S('paint', '#b59a3c'); p.ring(0, 0, z, ring, ring + 0.7, q ? n : 8);
    p.C('#cfcdc6');
    const hh = R0 * 0.25, hw = R0 * 0.16, t = R0 * 0.045;
    if (q) p.ring(0, 0, z, R0 * 0.86, R0 * 0.89, 16);
    p.top(-hw - t, -hh, -hw + t, hh, z); p.top(hw - t, -hh, hw + t, hh, z); p.top(-hw + t, -t, hw - t, t, z);
    if (!q) return;
    p.S('metal', '#5d6062');
    if (q > 1) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; p.tube([Math.cos(a) * R0 * 0.8, Math.sin(a) * R0 * 0.8, 0], [Math.cos(a) * R0 * 0.8, Math.sin(a) * R0 * 0.8, H], 0.15); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; p.lamp(Math.cos(a) * R0 * 0.93, Math.sin(a) * R0 * 0.93, z, 0.15, '#6fbf85', 5); }
  }, 200, 34, 1.5);
  return true;
}
