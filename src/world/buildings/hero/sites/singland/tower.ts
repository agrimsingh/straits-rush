import { Rng, inset, orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { at } from '../../api';
import type { HeroCtx, HeroFrame, HeroSurface } from '../../api';
import { lettering, tune } from '../../skyface/kit';
import { BAYS, FRAME, MESH, MESH_DARK, RIM, SPARK, louvrePanel, parapetSkin, shaft } from './facade';
import { lobby } from './lobby';
import { BAND0, BAND1, FIN, H, LEDGE, M, SLOT0, SLOT1, TOWER, beam, both, face, facing, frames, kit, louvres, railing, smoothWall, xz } from './kit';
import type { K } from './kit';

const RECESS = 0.12;
/** LOD1 also casts the shadows at LOD0, so it sits just behind the LOD0 glazing. */
const depth = (k: K) => (k.lod === 2 ? 0 : k.lod === 1 ? -0.35 : -RECESS);

/** Mullion with a chamfered nose. */
function fin(m: K['m'], f: HeroFrame, s: number, y0: number, y1: number, d0: number, d1: number, hw = 0.03) {
  const c = hw * 0.45, P = (a: number, y: number, d: number) => at(f, s + a, y, d);
  m.use(M.mullionSide);
  m.quad(P(-hw, y0, d0), P(-hw, y0, d1 - c), P(-hw, y1, d1 - c), P(-hw, y1, d0));
  m.quad(P(hw, y0, d1 - c), P(hw, y0, d0), P(hw, y1, d0), P(hw, y1, d1 - c));
  m.use(M.mullion);
  m.quad(P(-hw, y0, d1 - c), P(-hw + c, y0, d1), P(-hw + c, y1, d1), P(-hw, y1, d1 - c));
  m.quad(P(-hw + c, y0, d1), P(hw - c, y0, d1), P(hw - c, y1, d1), P(-hw + c, y1, d1));
  m.quad(P(hw - c, y0, d1), P(hw, y0, d1 - c), P(hw, y1, d1 - c), P(hw - c, y1, d1));
}
function transom(m: K['m'], f: HeroFrame, s0: number, s1: number, y: number, d0: number, d1: number, hw = 0.03) {
  m.use(M.mullion).box(f, s0, y - hw, d0, s1, y + hw, d1, 1);
  m.use(M.mullionSide).box(f, s0, y - hw, d0, s1, y + hw, d1, 48);
}

/** Mullions and transoms over a patch of curtain wall. */
function grid(k: K, f: HeroFrame, b0: number, b1: number, y0: number, y1: number, rows: number[]) {
  const m = k.m, w = f.len / BAYS;
  if (k.lod > 0) return;
  for (let b = b0; b <= b1; b++) fin(m, f, b * w, y0, y1, -RECESS, 0.04);
  for (const y of rows) transom(m, f, b0 * w, b1 * w, y, -RECESS, 0.01);
}

/** One louvred panel per bay between mullions. */
function panels(k: K, f: HeroFrame, b0: number, b1: number, y0: number, y1: number, pitch: number) {
  const w = f.len / BAYS;
  if (k.lod) { k.m.use(louvrePanel).rect(f, b0 * w, y0, b1 * w, y1, depth(k)); return; }
  for (let b = b0; b < b1; b++) louvres(k, f, b * w + 0.03, (b + 1) * w - 0.03, y0, y1, -0.06, pitch, true);
  k.m.use(M.aluGrey).reveal(f, b0 * w, y0, b1 * w, y1, -0.1, 0);
  grid(k, f, b0, b1, y0, y1, [y0, y1]);
}

function band(k: K, f: HeroFrame, rich: boolean) {
  const y0 = k.g + BAND0, y1 = k.g + BAND1;
  parapetSkin(k, f, 0, 1, y0, y1, depth(k), 5); parapetSkin(k, f, BAYS - 1, BAYS, y0, y1, depth(k), 6);
  panels(k, f, 1, BAYS - 1, y0, y1, rich ? 0.26 : 0.4);
  if (!k.lod) fin(k.m, f, 0, y0, y1, -RECESS, 0.04);
}

/** Level 49: a recessed terrace over bays [b0, b1), parapet glazing elsewhere. */
function terrace(k: K, f: HeroFrame, b0: number, b1: number, fi: number) {
  const m = k.m, w = f.len / BAYS, y0 = k.g + SLOT0, y1 = k.g + SLOT1, yt = k.g + H.top, d = depth(k);
  const skin = (a: number, b: number, ya: number, yb: number) => parapetSkin(k, f, a, b, ya, yb, d, 3000 + a + fi * 31 + Math.round(ya));
  skin(0, BAYS, y1, (y1 + yt) / 2); skin(0, BAYS, (y1 + yt) / 2, yt);
  if (b1 > b0) {
    skin(0, b0, y0, y1); skin(b1, BAYS, y0, y1);
    const s0 = b0 * w, s1 = b1 * w, dep = -4.5;
    m.use(M.shadow);
    if (k.lod === 2) { m.rect(f, s0, y0, s1, y1, 0); return; }
    // The slot wraps the east corner, so the end at the corner stays open.
    const openL = b0 === 0, q0 = openL ? s0 - dep : s0, q1 = openL ? s1 : s1 + dep, e0 = s0, e1 = openL ? s1 : s1 + dep;
    m.use(M.aluDark).box(f, e0, y0 - 0.1, dep, e1, y0, d, 16);
    m.box(f, e0, y1, dep, e1, y1 + 0.1, d, 32);
    if (openL) m.box(f, s1, y0, dep, s1 + 0.1, y1, d, 4); else m.box(f, s0 - 0.1, y0, dep, s0, y1, d, 8);
    m.rect(f, q0, y1 - 0.3, q1, y1, dep);
    const r = new Rng(77 + fi), nc = Math.round((q1 - q0) / 3.3), cw = (q1 - q0) / nc;
    for (let i = 0; i < nc; i++) {
      m.pane(f, q0 + i * cw, y0, q0 + (i + 1) * cw, y1 - 0.3, dep + 0.05, { room: 'office-open', tint: '#6b7a8c', lit: r.chance(0.4) ? 1.4 : 0.1, kelvin: 3800, reflect: 0.4, seed: 300 + i + fi * 20 });
      if (!k.lod) m.use(M.dark).box(f, q0 + i * cw - 0.06, y0, dep, q0 + i * cw + 0.06, y1, dep + 0.2, FIN);
    }
    if (!k.lod) {
      m.use(M.lamp).box(f, e0 + 0.5, y1 - 0.06, -1.2, e1 - 0.5, y1, -1.05, 32);
      for (let i = b0 + 4; i < b1 - 3; i += 5) m.use(M.aluGrey).box(f, i * w - 0.35, y0, -1.6, i * w + 0.35, y1, -0.9, 15);
      m.use(M.aluGrey).box(f, s0, y0 - 0.05, -0.5, s1, y0 + 0.12, 0.04, 49);
    }
    railing(k, [xz(f, s0, -0.3), xz(f, s1, -0.3)], y0);
  } else {
    // A slim louvred strip between two rows of glass.
    skin(0, BAYS, y0, y0 + 2.2);
    skin(0, 1, y0 + 2.2, y1); skin(BAYS - 1, BAYS, y0 + 2.2, y1);
    panels(k, f, 1, BAYS - 1, y0 + 2.2, y1, 0.27);
  }
}

function sign(k: K, f: HeroFrame, s: number) {
  const m = k.m, y = k.g + SLOT1 + 1.5, d = 0.5, h = 2.4, len = 27;
  const front: HeroSurface = { mat: 'emissive', tint: '#34488a', glow: 2.2, glowColor: '#dfe6ff' };
  const side: HeroSurface = { mat: 'emissive', tint: '#27478f', glow: 0.8, glowColor: '#6f86ff' };
  lettering(m, f, k.lod === 2 ? 'SINGAPORELAND@8' : 'SINGAPORELAND@12', s + 4.2, y, len, h, d, front, k.lod ? undefined : side, 0.25);
  const blades: [number, number, HeroSurface][] = [[0, 3.0, front], [1, 4.0, front], [2, 2.3, { mat: 'emissive', tint: '#d9a520', glow: 1.6, glowColor: '#ffe2b0' }]];
  for (const [i, bh, sf] of blades) {
    const x = s + i * 1.2, y0 = y - 0.6;
    const q: [number, number][] = [[x, y0], [x + 1.0, y0], [x + 1.0, y0 + bh - 1.0], [x, y0 + bh]];
    face(m.use(sf), q.map(([a, b]) => at(f, a, b, d)), [f.n[0], 0, f.n[1]]);
  }
  if (!k.lod) for (const yy of [y + 0.4, y + 1.6]) m.use(M.dark).box(f, s, yy, 0.05, s + 4.2 + len, yy + 0.1, d - 0.25, LEDGE);
}

/** Curved mesh screen on a diagrid. `pt(u)` gives plan position, `top(u)` height. */
function screen(k: K, pt: (u: number) => Vec2, inner: (u: number) => Vec2, top: (u: number) => number, y0: number, len: number, seed: number) {
  const m = k.m, r = new Rng(seed), n = Math.max(8, Math.round(len / [1.0, 1.8, 4][k.lod]));
  const P = (u: number, y: number, q = pt): Vec3 => { const p = q(u); return [p[0], y, p[1]]; };
  // The dense skin stops short of the rim, leaving an open fringe of frame.
  const fringe = k.lod === 2 ? 0 : 1.2, skinTop = (u: number) => top(u) - fringe;
  const us = Array.from({ length: n + 1 }, (_, i) => i / n), plan = us.map(pt), tops = us.map(skinTop);
  const maxH = Math.max(...tops), base = k.g + H.top;
  // Winding of the skin depends on the direction of travel.
  const a0 = pt(0.5), b0 = pt(0.51), i0 = inner(0.5), sgn: 1 | -1 = -(b0[1] - a0[1]) * (a0[0] - i0[0]) + (b0[0] - a0[0]) * (a0[1] - i0[1]) > 0 ? 1 : -1;
  const skin = (lo: number[], hi: number[]) => { smoothWall(m, plan, lo, hi, sgn); smoothWall(m, plan, lo, hi, sgn > 0 ? -1 : 1); };
  // Woven mesh skin in courses with narrow gaps, brightest low down where the uplights wash it.
  const pitch = [1.2, 2.4, 6][k.lod], fill = k.lod === 2 ? 1 : tune('sl.fill', 0.8);
  for (let y = y0; y < maxH - 0.05; y += pitch) {
    m.use(MESH[Math.max(0, Math.min(3, Math.floor((y - base) / 4)))]);
    skin(tops.map((t) => Math.min(t, y)), tops.map((t) => Math.min(t, y + pitch * fill)));
  }
  if (k.lod < 2) {
    m.use(FRAME);
    const nv = Math.round(len / (k.lod ? 3.2 : 1.2)), du = (k.lod ? 0.5 : 0.18) / len;
    for (let i = 0; i < nv; i++) { const u = i / nv; both(m, [P(u, y0), P(u + du, y0), P(u + du, top(u + du)), P(u, top(u))]); }
    for (const o of [fringe, fringe / 2]) skin(us.map((u) => top(u) - o), us.map((u) => top(u) - o + 0.2));
    // Diamond lattice laid on the outside of the mesh.
    const out = (u: number): Vec2 => { const a = pt(u), b = inner(u); return [a[0] + (a[0] - b[0]) * 0.15, a[1] + (a[1] - b[1]) * 0.15]; };
    const nc = Math.round(len / (k.lod ? 4.4 : 3.2)), rh = k.lod ? 4.8 : 3.6, dw = (k.lod ? 0.35 : 0.12) / len;
    m.use(MESH_DARK);
    for (let c = 0; c < nc; c++) for (let y = y0; y < maxH; y += rh) {
      const a = c / nc, b = (c + 1) / nc, t = Math.min(y + rh, skinTop(a), skinTop(b));
      if (t < y + 0.5) continue;
      const e = (t - y) / rh;
      for (const [u0, u1] of [[a, a + (b - a) * e], [b, b - (b - a) * e]]) both(m, [P(u0 - dw, y, out), P(u0 + dw, y, out), P(u1 + dw, t, out), P(u1 - dw, t, out)]);
    }
  }
  // Diagrid spaceframe behind the skin.
  m.use(FRAME);
  const cols = Math.round(len / [3, 4, 8][k.lod]), rowH = [3.2, 4, 8][k.lod], w = [0.14, 0.22, 0.4][k.lod], sd = k.lod ? 3 : 4;
  for (let c = 0; c < cols; c++) for (let y = y0, j = 0; y < maxH + fringe; y += rowH, j++) {
    const a = c / cols, b = (c + 1) / cols, flip = (c + j) % 2 === 0, ua = flip ? a : b, ub = flip ? b : a;
    if (y > top(ua) - 0.5) continue;
    beam(m, P(ua, y, inner), P(ub, Math.min(top(ub), y + rowH), inner), w, sd);
    if (!k.lod) beam(m, P(ub, y, inner), P(ua, Math.min(top(ua), y + rowH), inner), w, 3);
    if (y < top(a) && y < top(b)) beam(m, P(a, y, inner), P(b, y, inner), w, 3);
    if (!k.lod) beam(m, P(a, y, inner), P(a, y), 0.08, 3);
  }
  // Edge posts and lit rim.
  for (const u of [0, 1]) beam(m, P(u, y0), P(u, top(u)), 0.5);
  const rim = [0.3, 0.45, 0.7][k.lod];
  m.use(RIM);
  for (let i = 0; i < n; i++) {
    const a = us[i], b = us[i + 1];
    beam(m, P(a, top(a)), P(b, top(b)), rim, k.lod === 2 ? 3 : 4);
  }
  m.use(SPARK);
  const count = Math.round(len / (k.lod === 2 ? 8 : 3.5)), q = [0.15, 0.28, 0.4][k.lod];
  for (let i = 0; i < count; i++) {
    const u = r.range(0.06, 0.94), y = r.range(base + 2, top(u) - 3), du = q / len;
    const p = pt(u), o = inner(u), ox = (p[0] - o[0]) * 0.3, oz = (p[1] - o[1]) * 0.3;
    const S = (uu: number, yy: number, sg: number): Vec3 => { const c = (sg > 0 ? pt : inner)(uu); return [c[0] + ox * sg, yy, c[1] + oz * sg]; };
    for (const sg of [1, -1]) both(m, [S(u - du, y, sg), S(u, y - q * 1.4, sg), S(u + du, y, sg), S(u, y + q * 1.4, sg)]);
  }
}

function crown(k: K, ne: HeroFrame) {
  const m = k.m, g = k.g, deck = g + H.top - 2.5;
  // Plan in the NE frame: u along the face from the east corner, v inward.
  const arc = (cu: number, cv: number, rad: number, a0: number, a1: number) => (u: number) => { const a = ((a0 + (a1 - a0) * u) * Math.PI) / 180; return xz(ne, cu + Math.cos(a) * rad, -(cv + Math.sin(a) * rad)); };
  // Angle 0 points along +u, 90 inward, 180 toward the SE face.
  screen(k, arc(15, 15, 11, 262, 140), arc(15, 15, 10.2, 262, 140), (u) => g + H.crown + 1 - 10 * Math.pow(u, 1.3), deck, 23.4, 11);
  // The drum's opening hides behind the tall screen; its rim dips toward the front.
  const drumTop = (u: number) => g + H.top + 14 + 1.2 * Math.sin(((200 + 330 * u) * Math.PI) / 180);
  screen(k, arc(23.5, 18.5, 11.5, 200, 530), arc(23.5, 18.5, 10.8, 200, 530), drumTop, deck, 66, 12);

  // Roof deck, parapet back and plant.
  const ring = orient(TOWER), inn = inset(ring, 0.5);
  m.use(M.roof).cap(inn, deck);
  m.use(M.aluGrey);
  for (const f of frames(inn)) m.quad(at(f, f.len, deck), at(f, 0, deck), at(f, 0, g + H.top), at(f, f.len, g + H.top));
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, y = g + H.top; face(m, [[ring[i][0], y, ring[i][1]], [ring[j][0], y, ring[j][1]], [inn[j][0], y, inn[j][1]], [inn[i][0], y, inn[i][1]]], [0, 1, 0]); }
  m.use(M.concrete).box(ne, 19, deck, -26, 29, deck + 6, -17);
  if (k.lod === 2) return;
  // Window-cleaning gantry, parked low, and cooling plant.
  m.use(M.dark);
  for (const v of [4, 6]) m.box(ne, 4, deck, -v, 36, deck + 0.3, -v + 0.2);
  m.use(M.alu).box(ne, 28, deck + 0.3, -6.5, 32, deck + 2.4, -3.5, 31);
  beam(m, at(ne, 30, deck + 2.4, -5), at(ne, 30, deck + 3.4, -5), 0.5);
  beam(m, at(ne, 26, deck + 3.4, -5), at(ne, 33, deck + 3.4, -5), 0.4);
  for (let i = 0; i < 3; i++) {
    const u = 21 + i * 3, c = xz(ne, u, -21.5);
    m.use(M.aluGrey).box(ne, u - 1.3, deck + 6, -23, u + 1.3, deck + 7.6, -20);
    m.use(M.dark).cyl(c[0], c[1], 1.1, deck + 7.6, deck + 8.1, k.lod ? 6 : 14);
  }
  m.use(M.aluGrey).box(ne, 8, deck, -36, 16, deck + 3.5, -31, 31);
  if (k.lod) return;
  louvres(k, ne, 19.5, 28.5, deck + 1, deck + 5, -16.75);
  for (let i = 0; i < 4; i++) { const c = xz(ne, 22 + i * 4, -34); m.use(M.steel).cyl(c[0], c[1], 0.5, deck, deck + 2, 8); m.cyl(c[0], c[1], 0.8, deck + 2, deck + 2.4, 8, 0.2); }
  m.use(M.steel).box(ne, 16, deck + 0.8, -34, 22, deck + 1.8, -33, 31);
  m.box(ne, 23, deck + 0.8, -33, 24, deck + 1.8, -26, 31);
  for (const f of frames(inset(ring, 2))) m.use(M.dark).box(f, 0, deck, -0.1, f.len, deck + 0.25, 0.1, FIN);
}

export function buildTower(c: HeroCtx) {
  const k = kit(c, 4659), m = k.m, g = k.g, fs = frames(TOWER);
  const ne = facing(fs, 52), nw = facing(fs, 322), sw = facing(fs, 232), se = facing(fs, 142);
  const slots: [HeroFrame, number, number, boolean][] = [[ne, 0, 13, true], [nw, 0, 0, true], [sw, 0, 0, false], [se, 17, 24, true]];
  slots.forEach(([f, a, b, rich], i) => {
    shaft(k, f, i, g + H.shaft, H.low, 0, depth(k));
    band(k, f, rich);
    shaft(k, f, i, g + BAND1, H.high, H.low, depth(k));
    terrace(k, f, a, b, i);
    if (k.lod === 1) m.use(M.mullion).box(f, 0.3, g + H.shaft, -0.7, 0.7, g + H.top, -0.3, 5);
    if (k.lod === 0) {
      // Corner post and parapet coping.
      m.use(M.mullion).box(f, -0.08, g + H.shaft, -0.3, 0.1, g + (i === 0 ? SLOT0 : H.top), 0.08, 5);
      if (i === 0) m.box(f, -0.08, g + SLOT1, -0.3, 0.1, g + H.top, 0.08, 5);
      m.use(M.alu).box(f, -0.1, g + H.top - 0.25, -0.5, f.len + 0.1, g + H.top + 0.03, 0.1, 49);
    }
  });
  sign(k, ne, 4.5); sign(k, nw, 4.5);
  crown(k, ne);
  lobby(k, { ne, nw, sw, se });
}
