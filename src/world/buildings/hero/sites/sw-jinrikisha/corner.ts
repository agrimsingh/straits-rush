// The entrance front at the point of the wedge and the domed tower behind it.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { DEPTH, EAVE, FLOOR_H, SILL, SPRING, STRING } from './front';
import { F, OUTB, W, faces, rectR, ring } from './kit';
import type { Kit } from './kit';
import { BRICK, COPPER, FLOOR, IRON, JOINERY, LAMP, PLINTH, REVEAL, RIB, TRIM, TRIM2, TRIM_IN, WARM, WHITE, glass, tile, trim } from './look';
import { CORNER, CW, L0, MITRE, U0, side } from './plan';

const LIT = trim(WHITE, 0.025);
const xz = (p: Vec3): Vec2 => [p[0], p[2]];
const ellipse = (c: number, y: number, rx: number, ry: number, n = 16): [number, number][] => Array.from({ length: n }, (_, i) => [c + Math.cos((i / n) * 2 * Math.PI) * rx, y + Math.sin((i / n) * 2 * Math.PI) * ry]);

/** Louvred opening: slats over a dark backing. */
export function louvres(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.16) {
  k.use({ mat: 'paint', tint: '#3b3835', rough: 0.9 }); k.rect(f, s0, h0, s1, h1, d);
  k.use(JOINERY);
  if (!k.near) { k.use({ mat: 'louvre', tint: '#b5b2aa' }); k.rect(f, s0, h0, s1, h1, d + 0.03); return; }
  const n = Math.max(2, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    k.quad(k.p(f, s0, y, d + 0.1), k.p(f, s1, y, d + 0.1), k.p(f, s1, y + p * 0.9, d + 0.02), k.p(f, s0, y + p * 0.9, d + 0.02));
  }
}

function column(k: Kit, f: HeroFrame, s: number, d: number, y0: number, y1: number) {
  const [x, z] = xz(k.p(f, s, 0, d));
  k.use(LIT);
  if (!k.near) { k.cyl(x, z, 0.19, y0, y1, 5, 0.17, false); return; }
  k.box(f, s - 0.26, y0, d - 0.26, s + 0.26, y0 + 0.08, d + 0.26);
  k.shaft(x, z, [[0.25, y0 + 0.08], [0.25, y0 + 0.13], [0.21, y0 + 0.17], [0.22, y0 + 0.21], [0.2, y0 + 0.26], [0.2, y0 + 0.7], [0.19, y0 + 1.1], [0.175, y1 - 0.3], [0.2, y1 - 0.27], [0.22, y1 - 0.18]], 14);
  k.box(f, s - 0.3, y1 - 0.1, d - 0.26, s + 0.3, y1, d + 0.26, OUTB);
  k.box(f, s - 0.24, y1 - 0.2, d - 0.2, s + 0.24, y1 - 0.1, d + 0.2, 45);
  for (const sg of [-1, 1]) {
    k.rod(k.p(f, s + sg * 0.22, y1 - 0.2, d - 0.22), k.p(f, s + sg * 0.22, y1 - 0.2, d + 0.22), 0.09, 8);
    k.shape(f, ellipse(s + sg * 0.22, y1 - 0.2, 0.09, 0.09, 8), d + 0.22);
  }
}

export function corner(k: Kit) {
  const f = CORNER, L = f.len, c = L / 2, r = 1.3, ry = 0.92, deep = -1.4;
  if (k.far) {
    k.use(TRIM); k.rect(f, 0, -0.4, L, STRING + 0.3);
    k.use(BRICK); k.rect(f, 0, STRING + 0.3, L, EAVE);
    k.use(TRIM); k.shape(f, [[0, EAVE], [L, EAVE], [c, 10.1]], 0.2);
    k.use({ mat: 'paint', tint: '#3a302a' }); k.rect(f, c - r, 0, c + r, 3.6, 0.05);
    return;
  }
  const seg = k.near ? 16 : 6;
  // rusticated base
  k.use(TRIM2); k.rect(f, 0, -0.4, c - r, STRING, 0.06); k.rect(f, c + r, -0.4, L, STRING, 0.06); k.spandrel(f, c, SPRING, r, STRING, 0.06, seg, undefined, ry);
  k.use(LIT);
  if (k.near) {
    k.courses(f, 0, 0.3, c - r, SPRING - 0.15, 0.12, 0.4); k.courses(f, c + r, 0.3, L, SPRING - 0.15, 0.12, 0.4);
    // radiating voussoirs that run out to the edges of the front
    const n = 13, reach = (a: number): [number, number] => {
      const dx = Math.cos(a), dy = Math.sin(a) * ry, t = Math.min((STRING - SPRING) / Math.max(dy, 1e-6), c / Math.max(Math.abs(dx), 1e-6));
      return [c + dx * t, SPRING + dy * t];
    };
    for (let i = 0; i < n; i++) {
      if (i === 6) continue;
      const a0 = (Math.PI * (i + 0.04)) / n, a1 = (Math.PI * (i + 0.96)) / n, P = (a: number): [number, number] => [c + Math.cos(a) * r, SPRING + Math.sin(a) * r * ry];
      const q: [number, number][] = [P(a0), reach(a0)];
      const ac = Math.atan2((STRING - SPRING) / ry, c);
      for (const t of [ac, Math.PI - ac]) if (t > a0 && t < a1) q.push(reach(t));
      q.push(reach(a1), P(a1));
      k.slab(f, q, 0.04, 0.11);
    }
    k.slab(f, [[c - 0.16, SPRING + r * ry - 0.05], [c + 0.16, SPRING + r * ry - 0.05], [c + 0.26, STRING + 0.1], [c - 0.26, STRING + 0.1]], 0.04, 0.24);
    for (const [a, e] of [[0, c - r], [c + r, L]]) { k.ledge(f, a - 0.06, SPRING - 0.16, 0, e + 0.06, SPRING + 0.02, 0.22); }
    for (const [a, e] of [[0, 0.04], [L - 0.04, L]]) k.box(f, a, -0.4, -0.3, e, STRING, 0.1, 12);
    k.use(PLINTH); k.ledge(f, 0, -0.4, 0, c - r + 0.04, 0.3, 0.15); k.ledge(f, c + r - 0.04, -0.4, 0, L, 0.3, 0.15);
    // brass plate on the left pier
    k.use({ mat: 'bronze', tint: '#8c7448', rough: 0.4 }); k.box(f, 0.55, 0.75, 0.1, 1.1, 2.05, 0.15);
    k.use(tile('plaque', '#8c7448', { metal: 0.5 })); k.rect(f, 0.58, 0.78, 1.07, 2.02, 0.155);
  } else { k.rect(f, 0, 0, c - r, STRING, 0.08); k.rect(f, c + r, 0, L, STRING, 0.08); k.spandrel(f, c, SPRING, r, STRING, 0.08, seg, undefined, ry); }
  // vestibule
  k.use(TRIM_IN); k.soffit(f, c, SPRING, r, deep, 0.11, seg, ry);
  k.quad(k.p(f, c - r, 0, 0.12), k.p(f, c - r, 0, deep), k.p(f, c - r, SPRING, deep), k.p(f, c - r, SPRING, 0.12));
  k.quad(k.p(f, c + r, 0, deep), k.p(f, c + r, 0, 0.12), k.p(f, c + r, SPRING, 0.12), k.p(f, c + r, SPRING, deep));
  k.use(FLOOR); k.cap([xz(k.p(f, c - r, 0, 0.1)), xz(k.p(f, c + r, 0, 0.1)), xz(k.p(f, c + r, 0, deep)), xz(k.p(f, c - r, 0, deep))], FLOOR_H);
  k.use(PLINTH); k.rect(f, c - r, -0.4, c + r, FLOOR_H, 0.1);
  k.use({ mat: 'timber', tint: '#3e3028', rough: 0.5, bounce: 0.4 }); k.rect(f, c - r, 0, c + r, 3.9, deep);
  k.pane(f, c - 0.85, 0.5, c - 0.1, 2.5, deep + 0.02, glass(7, 0.5, { room: 'lobby', depth: 6 }));
  k.pane(f, c + 0.1, 0.5, c + 0.85, 2.5, deep + 0.02, glass(7, 0.5, { room: 'lobby', depth: 6 }));
  k.pane(f, c - 0.9, 2.8, c + 0.9, 3.5, deep + 0.02, glass(8, 0.4, { room: 'lobby' }));
  if (k.near) {
    k.use({ mat: 'timber', tint: '#4a382c', rough: 0.45, bounce: 0.4 });
    for (const x of [c - 0.95, c - 0.1, c + 0.85]) k.box(f, x, FLOOR_H, deep, x + (x === c - 0.1 ? 0.2 : 0.1), 2.7, deep + 0.08);
    k.box(f, c - r, 2.55, deep, c + r, 2.8, deep + 0.1, OUTB); k.box(f, c - 0.9, 0.4, deep, c + 0.9, 0.5, deep + 0.08);
    for (const x of [c - 0.3, c + 0.3]) k.box(f, x - 0.03, 2.8, deep, x + 0.03, 3.5, deep + 0.07, 13);
    for (const x of [c - 0.475, c + 0.475]) k.bevel(f, x - 0.28, 0.2, deep, x + 0.28, 0.36, deep + 0.05, 0.02);
    // skirting and impost carried into the vestibule
    for (const [y0, y1, o, s] of [[0, 0.4, 0.04, PLINTH], [SPRING - 0.14, SPRING + 0.02, 0.06, TRIM_IN]] as const) {
      k.use(s); k.box(f, c - r, y0, deep, c - r + o, y1, 0.1, 57); k.box(f, c + r - o, y0, deep, c + r, y1, 0.1, 53);
    }
    k.use({ mat: 'bronze', tint: '#a88a50', rough: 0.3 }); for (const x of [c - 0.2, c + 0.17]) k.box(f, x, 1.0, deep + 0.02, x + 0.03, 1.6, deep + 0.12);
    k.use(LAMP); k.blob(k.p(f, c, 3.55, -0.8), 0.14, 0.14, 0.14, 8);
    k.use(IRON); k.rod(k.p(f, c, 3.6, -0.8), k.p(f, c, 3.8, -0.8), 0.02, 4);
  }
  k.light(k.p(f, c, 3.2, -0.7), WARM, 0.6, 5);
  k.light(k.p(f, c, 2.6, 2.0), WARM, 0.4, 10, undefined, undefined, true);

  // upper storey
  const hw = 0.7, top = 7.35;
  k.use(BRICK); k.wall(f, 0, 4.6, L, 8.3, 0, [[c - hw, SILL, c + hw, top]]);
  k.use(REVEAL); k.reveal(f, c - hw, SILL, c + hw, top, -DEPTH, 0.12);
  k.pane(f, c - hw, SILL, c + hw, top, -DEPTH, glass(3, 0.15, { room: 'hotel', grade: { gain: 0.75, recess: [DEPTH, DEPTH] } }));
  k.use(LIT);
  k.mould(f, 0, L, k.near ? [[0, STRING - 0.1], [0.2, STRING - 0.04], [0.2, STRING + 0.08], [0.42, STRING + 0.18], [0.46, STRING + 0.22], [0.46, STRING + 0.36], [0.42, STRING + 0.4], [0, STRING + 0.42]] : [[0, STRING + 0.06], [0.4, STRING + 0.24], [0.4, STRING + 0.34], [0, STRING + 0.38]], MITRE, MITRE);
  if (k.near) {
    k.use({ mat: 'fabric', tint: '#5f9a96', wear: 0.1, rough: 0.95 }); k.rect(f, c - hw, 6.7, c + hw, top, -DEPTH + 0.01);
    k.use(JOINERY);
    const d = -DEPTH, e = d + 0.07;
    k.box(f, c - hw, SILL, d, c - hw + 0.08, top, e, 9); k.box(f, c + hw - 0.08, SILL, d, c + hw, top, e, 5);
    k.box(f, c - hw, 6.6, d, c + hw, 6.72, e + 0.03, 49); k.box(f, c - hw, top - 0.08, d, c + hw, top, e, 33);
    k.box(f, c - 0.05, SILL, d, c + 0.05, top, e, 13);
  }
  k.use(LIT);
  k.box(f, c - hw - 0.26, SILL, 0, c - hw, top, 0.12); k.box(f, c + hw, SILL, 0, c + hw + 0.26, top, 0.12);
  k.ledge(f, c - hw - 0.34, top, 0, c + hw + 0.34, top + 0.45, 0.14);
  if (k.near) k.slab(f, [[c - 0.18, top - 0.05], [c + 0.18, top - 0.05], [c + 0.3, top + 0.55], [c - 0.3, top + 0.55]], 0, 0.24);

  // paired columns on pedestals
  for (const sg of [-1, 1]) {
    const m = c + sg * 2.1, a = m - 0.72, e = m + 0.72;
    k.use(LIT);
    k.ledge(f, a - 0.06, 4.6, 0, e + 0.06, 4.78, 0.62);
    if (k.near) {
      k.use(TRIM2); k.box(f, a, 4.78, 0, e, 5.45, 0.51, 13); k.use(LIT);
      k.box(f, a, 4.78, 0.5, a + 0.14, 5.45, 0.56, 13); k.box(f, e - 0.14, 4.78, 0.5, e, 5.45, 0.56, 13);
      k.box(f, a + 0.14, 4.78, 0.5, e - 0.14, 4.9, 0.56, 17); k.box(f, a + 0.14, 5.33, 0.5, e - 0.14, 5.45, 0.56, 33);
    } else k.box(f, a, 4.78, 0, e, 5.45, 0.55);
    k.ledge(f, a - 0.06, 5.45, 0, e + 0.06, 5.56, 0.62);
    column(k, f, m - 0.34, 0.3, 5.56, 7.55); column(k, f, m + 0.34, 0.3, 5.56, 7.55);
    k.use(LIT);
    k.box(f, a, 7.55, 0, e, 7.8, 0.55, OUTB);
    k.use(TRIM2); k.box(f, a + 0.03, 7.8, 0, e - 0.03, 8.05, 0.52);
    k.use(LIT); k.ledge(f, a - 0.14, 8.05, 0, e + 0.14, 8.4, 0.78, 0.05);
    k.dentils(f, a - 0.05, e + 0.05, 7.93, 8.05, 0.52, 0.66, 0.2);
  }
  // bowed balustrade
  const bw = 1.38, bow = (t: number) => 0.22 + 0.32 * Math.sin(t * Math.PI), N = k.near ? 10 : 4;
  k.use(LIT);
  const band = (y0: number, y1: number, th: number) => {
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N, s0 = c - bw + 2 * bw * t0, s1 = c - bw + 2 * bw * t1, d0 = bow(t0), d1 = bow(t1);
      k.quad(k.p(f, s0, y0, d0 + th), k.p(f, s1, y0, d1 + th), k.p(f, s1, y1, d1 + th), k.p(f, s0, y1, d0 + th));
      k.quadT(k.p(f, s0, y1, d0 + th), k.p(f, s1, y1, d1 + th), k.p(f, s1, y1, d1 - th), k.p(f, s0, y1, d0 - th), [0, 1, 0]);
      k.quadT(k.p(f, s0, y0, d0 + th), k.p(f, s1, y0, d1 + th), k.p(f, s1, y0, d1 - th), k.p(f, s0, y0, d0 - th), [0, -1, 0]);
    }
  };
  band(4.62, 4.82, 0.13); band(5.42, 5.56, 0.13);
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9, [x, z] = xz(k.p(f, c - bw + 2 * bw * t, 0, bow(t)));
    if (k.near) k.shaft(x, z, [[0.08, 4.82], [0.06, 4.92], [0.1, 5.05], [0.1, 5.12], [0.05, 5.3], [0.05, 5.38], [0.08, 5.45]], 8);
    else { const s = c - bw + 2 * bw * t; k.rect(f, s - 0.07, 4.82, s + 0.07, 5.42, bow(t)); }
  }
  k.cap([xz(k.p(f, c - bw, 0, 0)), xz(k.p(f, c + bw, 0, 0)), xz(k.p(f, c + bw, 0, 0.3)), xz(k.p(f, c, 0, 0.6)), xz(k.p(f, c - bw, 0, 0.3))], 4.66);

  // broken pediment and crest
  k.ledge(f, c - 1.3, 8.0, 0, c + 1.3, 8.25, 0.34, 0.04);
  k.dentils(f, c - 1.2, c + 1.2, 7.88, 8.0, 0.1, 0.26, 0.18);
  k.slab(f, [[c - 1.2, 8.25], [c + 1.2, 8.25], [c + 0.4, 8.9], [c - 0.4, 8.9]], 0, 0.1);
  for (const sg of [-1, 1]) {
    k.bar(f, c + sg * 1.3, 8.3, c + sg * 0.42, 8.95, 0.2, 0, 0.36);
    if (k.near) k.bar(f, c + sg * 1.15, 8.25, c + sg * 0.42, 8.8, 0.1, 0, 0.24);
  }
  k.slab(f, ellipse(c, 8.62, 0.3, 0.36, k.near ? 14 : 6), 0, 0.2);
  if (k.near) {
    k.use(tile('crest', WHITE, { glow: 0.1, glowColor: WARM }));
    k.mapped(f, ellipse(c, 8.62, 0.25, 0.3, 14), 0.21, [c - 0.3, 8.27, c + 0.3, 8.97]);
    k.use(LIT); k.slab(f, [[c - 0.16, 8.95], [c + 0.16, 8.95], [c + 0.2, 9.12], [c, 9.2], [c - 0.2, 9.12]], 0, 0.2);
  }
  // segmental pediment
  const half = CW + 0.1, rise = 1.55, base = 8.35, R = (half * half + rise * rise) / (2 * rise), cy = base + rise - R, a0 = Math.acos(half / R), a1 = Math.PI - a0;
  const tymp: [number, number][] = [[c - half + 0.1, 8.2], [c + half - 0.1, 8.2]];
  for (let i = 0; i <= seg; i++) { const a = a0 + ((a1 - a0) * i) / seg; tymp.push([c + Math.cos(a) * (R - 0.05), cy + Math.sin(a) * (R - 0.05)]); }
  k.use(trim('#e6e1d7', 0.04)); k.shape(f, tymp, 0.03);
  k.use(LIT);
  k.arc(f, c, cy, R - 0.12, R + 0.16, a0 - 0.03, a1 + 0.03, -1.0, 0.8, seg, 1, true);
  k.polyT(tymp.map(([s, h]) => k.p(f, s, h, -0.4)), [-f.n[0], 0, -f.n[1]]);
  if (k.near) {
    k.arc(f, c, cy, R - 0.3, R - 0.12, a0, a1, 0, 0.5, seg, 1, true);
    k.arc(f, c, cy, R + 0.08, R + 0.22, a0 - 0.04, a1 + 0.04, 0.6, 0.9, seg, 1, true);
    for (const sg of [-1, 1]) k.slab(f, [[c + sg * 1.6, 8.4], [c + sg * 2.3, 8.4], [c + sg * 2.3, 8.55], [c + sg * 1.7, 9.0], [c + sg * 1.6, 8.9]], 0.03, 0.3);
  }
  // close the sides of the base where it meets the wings
  k.use(TRIM);
  for (const sd of [1, -1] as const) {
    const a = side(sd, L0, 0), b = side(sd, L0, 2.6);
    for (const dirn of [1, -1]) k.quadT(k.wp(...a, 0), k.wp(...b, 0), k.wp(...b, 4.1), k.wp(...a, 4.1), [f.n[0] * dirn, 0, f.n[1] * dirn]);
  }
  if (k.near) for (const sg of [-1, 1]) k.light(k.p(f, c + sg * 1.3, 5.0, 1.3), WARM, 0.35, 5, [-f.n[0] * 0.4, 1, -f.n[1] * 0.4], 0.9);
}

/** Square brick tower with parapet, octagonal drum and copper dome. */
export function tower(k: Kit) {
  const h = 2.25, u0 = U0 + 1.1, u1 = u0 + 2 * h, uc = u0 + h, y1 = 11.7, y2 = 12.75;
  const fc = faces(u0, -h, u1, h), seg = k.near ? 14 : 6;
  k.use(BRICK); k.prism(rectR(u0, -h, u1, h), 8.2, y1, false);
  k.use(LIT);
  k.mouldRing(rectR(u0, -h, u1, h), k.near ? [[0, y1 - 0.2], [0.1, y1 - 0.15], [0.1, y1 - 0.05], [0.24, y1 + 0.02], [0.26, y1 + 0.16], [0.05, y1 + 0.2]] : [[0, y1 - 0.2], [0.26, y1], [0.26, y1 + 0.2], [0, y1 + 0.2]]);
  k.use(TRIM); k.prism(rectR(u0 + 0.02, -h + 0.02, u1 - 0.02, h - 0.02), y1 + 0.15, y2, true);
  k.use(LIT); k.mouldRing(rectR(u0, -h, u1, h), [[0, y2 - 0.1], [0.1, y2 - 0.05], [0.1, y2 + 0.08], [-0.3, y2 + 0.08]]);
  if (!k.far) for (const [du, dv] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    const u = uc + du * (h - 0.2), v = dv * (h - 0.2), [x, z] = W(u, v);
    k.block(u - 0.24, v - 0.24, u + 0.24, v + 0.24, y2, y2 + 0.3);
    if (k.near) k.blob([x, k.g + y2 + 0.48, z], 0.2, 0.2, 0.2, 10); else k.cyl(x, z, 0.18, y2 + 0.3, y2 + 0.66, 5, 0.08);
  }
  // oculus panel on the front
  if (!k.far) {
    const f = fc.F, c = f.len / 2, y = 11.2;
    k.use(LIT);
    k.box(f, c - 0.85, 10.55, 0, c + 0.85, y2 - 0.1, 0.3, OUTB);
    k.ledge(f, c - 0.95, 10.45, 0, c + 0.95, 10.61, 0.4);
    k.slab(f, [[c - 0.85, y2 - 0.1], [c + 0.85, y2 - 0.1], [c + 0.7, y2 + 0.75], [c - 0.7, y2 + 0.75]], -0.7, 0.2);
    if (k.near) { k.use({ mat: 'paint', tint: '#6a6e70', rough: 0.35 }); k.rect(f, c - 0.36, y2 + 0.2, c - 0.06, y2 + 0.62, 0.21); k.rect(f, c + 0.06, y2 + 0.2, c + 0.36, y2 + 0.62, 0.21); k.use(LIT); for (const [p, q] of [[-0.46, -0.36], [-0.06, 0.06], [0.36, 0.46]]) k.box(f, c + p, y2 + 0.18, 0.2, c + q, y2 + 0.66, 0.28, 13); k.ledge(f, c - 0.5, y2 + 0.66, 0.2, c + 0.5, y2 + 0.76, 0.32); k.ledge(f, c - 0.46, y2 + 0.1, 0.2, c + 0.46, y2 + 0.18, 0.3); }
    k.arc(f, c, y, 0.42, 0.6, 0, 2 * Math.PI, 0.3, 0.42, seg, 0.9, true);
    k.arc(f, c, y + 0.15, 0.62, 0.8, 0.15, Math.PI - 0.15, 0.2, 0.46, seg >> 1, 1, k.near);
    if (k.near) {
      k.slab(f, [[c - 0.12, y + 0.35], [c + 0.12, y + 0.35], [c + 0.2, y + 1.0], [c - 0.2, y + 1.0]], 0.3, 0.52);
      for (const sg of [-1, 1]) k.box(f, c + sg * 0.7 - 0.1, 10.25, 0, c + sg * 0.7 + 0.1, 10.45, 0.3, OUTB);
    }
    k.use({ mat: 'paint', tint: '#3b3835', rough: 0.9 }); k.shape(f, ellipse(c, y, 0.43, 0.39, seg), 0.31);
    if (k.near) {
      k.use(JOINERY);
      for (let i = -3; i <= 3; i++) { const dy = i * 0.1, w = 0.42 * Math.sqrt(1 - (dy / 0.38) ** 2); k.quad(k.p(f, c - w, y + dy - 0.04, 0.38), k.p(f, c + w, y + dy - 0.04, 0.38), k.p(f, c + w, y + dy + 0.04, 0.32), k.p(f, c - w, y + dy + 0.04, 0.32)); }
    }
  }
  if (k.near) k.light(k.p(fc.F, h, 10.5, 1.4), WARM, 0.3, 5, [-fc.F.n[0] * 0.5, 1, -fc.F.n[1] * 0.5], 0.9);

  // drum and dome
  const oct = (r: number, i: number): [number, number] => { const a = ((i + 0.5) / 8) * 2 * Math.PI; return [uc - Math.cos(a) * r, Math.sin(a) * r]; };
  const O = (r: number) => ring(Array.from({ length: 8 }, (_, i) => oct(r, i)));
  const rd = 1.9, y3 = 14.1;
  k.use(TRIM); k.prism(O(rd), y2, y3, false);
  k.use(LIT); k.mouldRing(O(rd), k.near ? [[0, y3 - 0.25], [0.08, y3 - 0.2], [0.08, y3 - 0.12], [0.2, y3 - 0.06], [0.22, y3 + 0.08], [0, y3 + 0.1]] : [[0, y3 - 0.2], [0.22, y3], [0, y3 + 0.1]]);
  if (k.near) for (let i = 2; i < 8; i += 2) {
    const o = 0.12;
    const a = oct(rd, i + 7), b = oct(rd, i), f = F(...a, ...b), c = f.len / 2;
    k.use(LIT); k.box(f, c - 0.42, 12.85 + o, 0, c + 0.42, 13.7 + o, 0.06); k.ledge(f, c - 0.5, 13.66 + o, 0, c + 0.5, 13.76 + o, 0.14); k.ledge(f, c - 0.48, 12.8 + o, 0, c + 0.48, 12.9 + o, 0.12);
    k.use({ mat: 'paint', tint: '#55585a', rough: 0.3 }); k.rect(f, c - 0.3, 12.95 + o, c - 0.05, 13.58 + o, 0.065); k.rect(f, c + 0.05, 12.95 + o, c + 0.3, 13.58 + o, 0.065);
    k.use(LIT); for (const [p, q] of [[-0.42, -0.3], [-0.05, 0.05], [0.3, 0.42]]) k.box(f, c + p, 12.9 + o, 0.06, c + q, 13.66 + o, 0.13, 13);
    k.box(f, c - 0.3, 13.58 + o, 0.06, c + 0.3, 13.66 + o, 0.13, 33); k.box(f, c - 0.3, 12.9 + o, 0.06, c + 0.3, 12.95 + o, 0.13, 17);
  }
  const prof: [number, number][] = k.near ? [[1.88, 14.18], [1.86, 14.5], [1.76, 14.85], [1.54, 15.17], [1.2, 15.42], [0.75, 15.6], [0.25, 15.7]] : [[1.88, 14.18], [1.76, 14.85], [1.2, 15.42], [0.25, 15.7]];
  for (let i = 0; i < 8; i++) for (let j = 0; j + 1 < prof.length; j++) {
    const [ra, ha] = prof[j], [rb, hb] = prof[j + 1], m = oct(1, i + 0.5), o: Vec3 = [W(m[0], m[1])[0] - W(uc, 0)[0], 0.6, W(m[0], m[1])[1] - W(uc, 0)[1]];
    k.use(COPPER); k.quadT(k.wp(...oct(ra, i), ha), k.wp(...oct(ra, i + 1), ha), k.wp(...oct(rb, i + 1), hb), k.wp(...oct(rb, i), hb), o);
    if (k.near) { k.use(RIB); k.rod(k.wp(...oct(ra + 0.03, i), ha), k.wp(...oct(rb + 0.03, i), hb), 0.06, 4); }
  }
  k.use(RIB); k.cap(O(0.26), 15.7);
  const [x, z] = W(uc, 0);
  if (k.near) k.shaft(x, z, [[0.28, 15.68], [0.2, 15.82], [0.1, 15.9], [0.16, 16.05], [0.1, 16.2], [0.07, 16.3], [0.05, 17.8], [0.005, 18.0]], 8);
  else k.cyl(x, z, 0.12, 15.6, 18.0, 4, 0.02, false);
}
