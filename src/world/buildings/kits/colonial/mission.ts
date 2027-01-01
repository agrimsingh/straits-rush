// Tall white church block with four square corner towers, arcaded flanks and a Chinese roof over the front.
import { louvres, railing } from '../../core/detail';
import { obbCorners, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameOf, subFrame } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex, Material, Part, Vec3 } from '../../core/types';
import { M, faces, frontOf, obbIn, ringOf } from './fitted';
import { HORZ, VERT, annulus, archivolt, bar, blk, columnRings, dentils } from './relief';
import { BACK, TOPCAP, UNDER, bx, disc, hz, side, spandrel } from './kit';
import { pitched, slope } from './roof';

export const isMission = (part: Part) => part.p.x.hall === 'mission' && part.onGround && part.obb.hv > 6 && part.area > 250;
const AMBER = '#c08a3a';

export function mission(ctx: BuildCtx, part: Part, front: number) {
  const m = new M(ctx, part, { grime: 0.6, autoRelief: false }), g = m.g, lod = m.lod, gy = m.gy, p = m.p;
  // the Chinese roof crowns a short end
  let f = frontOf(part, front, gy);
  if (f.len > part.obb.hu + part.obb.hv) f = frontOf(part, front + 90, gy);
  // a tapered site keeps the width and line of its mapped front
  const box0 = f, e0 = part.edges.find((e) => e.len < box0.len && e.len > box0.len * 0.7 && e.len > 10 && e.n[0] * box0.nx + e.n[1] * box0.nz > 0.95);
  if (e0) f = frameOf(e0, gy);
  const W = f.len, D = Math.min(2 * part.obb.hu, -Math.min(...part.poly.map((q) => (q[0] - f.x) * f.nx + (q[1] - f.z) * f.nz)) - 0.3), k = part.top / 21;
  const T = Math.min(4.2, W * 0.26), TD = Math.min(5.4, D * 0.19), TT = 15.8 * k, G = 4.0 * k, MID = 10.4 * k, TOP = 13.2 * k, UP = 17.8 * k, REC = 2.6;
  m.deep = 0.35;
  const red = m.frame, tile = p.roof;
  const [F, R, Bk, L] = faces(f, 0, W, -D, 0);
  const look = { roof: () => m.s('clay', tile, 0.04), ridge: () => m.s('plaster', shadeHex(tile, 0.75), 0.04), gable: () => m.w(0.1), under: () => m.s('timber', red, 0.12, 0.7), fascia: () => m.s('paint', red, 0.1), vent: () => m.s('louvre', red, 0) };

  // main roof along the length
  const body = { ...obbIn(f, 0.6, W - 0.6, -D + 1, -1) }, along = { c: body.c, u: body.v, v: body.u, hu: body.hv, hv: body.hu };
  const pav = obbIn(f, T, W - T, -7.5, -1.2), foot = ringOf(f, 0, W, -D, 0);

  if (lod === 2) {
    m.w(0.12); g.walls(foot, ctx.skirtY, gy + TOP);
    pitched(g, along, gy + TOP, 3 * k, 'hip', 0, 2, look);
    for (const [s, d] of [[0, 0], [W - T, 0], [0, -D + TD], [W - T, -D + TD]]) { m.w(0.12); g.walls(ringOf(f, s, s + T, d - TD, d), gy + TOP, gy + TT); }
    m.w(0.12); g.walls(obbCorners(pav), gy + TOP, gy + UP); chinese(m, f, T - 0.6, W - T + 0.6, -8, -0.4, UP, part.top - UP, tile);
    return;
  }
  const door = m.spec({ interior: 'civic', rooms: 'lobby', glass: '#5a5048', frame: red, split: [2, 3], lit: 0.9, warm: 0.9, emit: 0.9, blinds: 0, depth: 8 });
  const louv: [Material, Hex, number] = ['shutter', red, 0.06];
  const amber: [Material, Hex, number] = ['paint', AMBER, 0.4];

  m.wash(0, 1.6);
  pitched(g, along, gy + TOP, 3.2 * k, 'hip', lod ? 0 : 0.7, lod, look, 0, !lod, 0.8);
  m.w(0.1); g.cap(foot, gy + TOP);

  /** Slatted vent cut into the wall, with blades that read from the street. */
  const vent = (q: Frame, s0: number, h0: number, s1: number, h1: number, pitch = 0.2) => {
    m.win(q, s0, h0, s1, h1, { fill: ['paint', '#2a1e1c', 0.02], sw: 0, depth: 0.22 });
    if (lod) return;
    m.s('paint', shadeHex(red, 1.25), 0.05); louvres(g, q, { s0, h0, s1, h1 }, -0.06, pitch, 0.08, false, true);
  };
  const slots = (q: Frame, s0: number, s1: number, h: number, n: number, H = 0.9) => {
    for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; vent(q, s - 0.15, h + 0.02, s + 0.15, h + H, H > 1.2 ? 0.22 : 0.3); }
  };
  /** Canopy with rolled tile courses down its slope. */
  const canopy = (q: Frame, s0: number, s1: number, h: number, D: number, rise: number, d = 0, hip = 0.5) => {
    m.hood(q, s0, s1, h, D, rise, tile, d, hip);
    if (lod) return;
    m.s('clay', shadeHex(tile, 0.82), 0.04);
    const n = Math.round((s1 - s0) / 0.32);
    for (let i = 1; i < n; i++) { const t = i / n, a = s0 + (s1 - s0) * t, b = s0 + hip + (s1 - s0 - 2 * hip) * t; g.beam(at(q, a, h + 0.03, d + D), at(q, b, h + rise + 0.03, d), 0.07, 3); }
    m.s('clay', shadeHex(tile, 0.7), 0.04);
    g.beam(at(q, s0, h, d + D), at(q, s0 + hip, h + rise + 0.05, d), 0.09, 3); g.beam(at(q, s1, h, d + D), at(q, s1 - hip, h + rise + 0.05, d), 0.09, 3);
  };
  /** Fitted lettering: long lines are set word by word so the atlas keeps their proportions. */
  const letter = (q: Frame, c: number, h: number, H: number, max: number, text: string, fg: Hex, d = 0) => {
    if (!text) return;
    const cw = Math.min(H * 0.6, max / text.length), hh = Math.min(H, cw / 0.5);
    let s = c - (text.length * cw) / 2;
    for (const w of text.split(' ')) { m.sign(q, s, h, s + w.length * cw, h + hh, d, { text: w, face: 'condensed', fg, glow: 0.3 }); s += (w.length + 1) * cw; }
  };
  /** Notice case, bench or gate furnishing a ground-floor recess. */
  const furnish = (q: Frame, s0: number, s1: number, d: number, kind: number) => {
    if (lod) return;
    const c = (s0 + s1) / 2, w = Math.min(0.8, (s1 - s0) / 2 - 0.2);
    m.lamp(q, c, 2.95, d + 1.0, 0.3);
    if (kind % 3 !== 1) { m.s('paint', '#2a2a2c', 0.04); railing(g, q, c, s1 - 0.25, 0.15, -0.9, { height: 1.2, gap: 0.25 }); }
    if (kind % 3 === 0) {
      m.s('paint', '#e2ded4', 0.1); bx(g, q, s0 + 0.3, 0.15, s1 - 0.3, 1.1, d, d + 1.0, TOPCAP);
      m.s('timber', '#6a4a36', 0.08); bx(g, q, c - w, 1.5, c + w, 2.5, d, d + 0.08, TOPCAP);
      m.s('paint', '#d8ccb0', 0.12); g.rect(q, c - w + 0.08, 1.58, c + w - 0.08, 2.42, d + 0.09);
      m.s('paint', '#a04a40', 0.1); g.rect(q, c - w + 0.2, 1.8, c - 0.1, 2.3, d + 0.1); m.s('paint', '#4a6a8a', 0.1); g.rect(q, c + 0.1, 1.75, c + w - 0.2, 2.2, d + 0.1);
    } else if (kind % 3 === 1) {
      m.s('timber', '#6a4a36', 0.08); bx(g, q, c - w, 0.55, c + w, 0.63, d + 0.1, d + 0.55, TOPCAP | UNDER); bx(g, q, c - w, 0.75, c + w, 1.1, d + 0.08, d + 0.14);
      for (const o of [-1, 1]) bx(g, q, c + o * (w - 0.1) - 0.04, 0.15, c + o * (w - 0.1) + 0.04, 0.55, d + 0.15, d + 0.5);
      m.s('paint', '#2a2a2c', 0.04); railing(g, q, s0 + 0.25, c + 0.2, 0.15, -0.4, { height: 1.7, gap: 0.25 });
      m.s('metal', '#a8874a', 0.1); disc(g, q, (s0 + 0.45 + c) / 2, 1.0, 0.25, 10, -0.36);
    } else {
      m.s('timber', red, 0.08); bx(g, q, c - w, 0.15, c + w, 2.5, d, d + 0.06);
      m.s('timber', shadeHex(red, 0.75), 0.06); for (const o of [-1, 1]) for (const y of [0.4, 1.5]) blk(g, q, c + o * w / 2 - w * 0.35, y, c + o * w / 2 + w * 0.35, y + 0.8, d + 0.06, d + 0.1);
      m.s('stone', '#8a6a58', 0.05); bx(g, q, s0 + 0.3, 0.15, s0 + 0.8, 0.6, d + 0.6, d + 1.1, TOPCAP | BACK);
    }
  };
  const course = (q: Frame, s0: number, s1: number, h: number) => { if (lod) return; m.s('brick', '#8a4a40', 0.08); bx(g, q, s0, h - 0.18, s1, h, 0, 0.2, TOPCAP | UNDER); };
  const roundel = (q: Frame, s: number, h: number, cross: boolean) => {
    if (lod) { m.roundel(q, s, h, 0.95, 0, '#5e3a3a', cross ? '#8a5a50' : AMBER, cross ? 0.1 : 0.4, 0.38); return; }
    m.s('paint', cross ? '#6a4a44' : AMBER, cross ? 0.1 : 0.4, 0.8); disc(g, q, s, h, 0.6, 16, 0.05);
    // ring of radial bricks
    m.s('plaster', '#9a8a80', 0.08); annulus(g, q, s, h, 0.58, 0.4, 16, 0, 0.1);
    for (let i = 0; i < 24; i++) {
      const t0 = (i / 24) * Math.PI * 2, t1 = t0 + 0.2, P = (r: number, t: number): [number, number] => [s + Math.cos(t) * r, h + Math.sin(t) * r];
      m.s('brick', i % 3 ? '#6e3c36' : '#5a322e', 0.08); g.extrude(q, [P(0.6, t0), P(0.98, t0), P(0.98, t1), P(0.6, t1)], 0.08, 0.15);
    }
    if (cross) { m.w(0.15); m.cross(q, s, h - 0.8, 1.6, 0.06, 0.3, 0.12); }
    else { m.s('paint', '#e0dcd2', 0.2); for (const sg of [-1, 1]) { bar(g, q, [s - 0.5 * sg, h - 0.32], [s + 0.5 * sg, h + 0.32], 0.1, 0.04); bar(g, q, [s + 0.25 * sg, h - 0.54], [s + 0.25 * sg, h + 0.54], 0.1, 0.04); bar(g, q, [s - 0.5, h + 0.32 * sg], [s + 0.5, h + 0.32 * sg], 0.1, 0.04); } }
  };
  const trio = (q: Frame, c: number, h: number, n = 3) => {
    for (let i = 0; i < n; i++) { const s = c + (i - (n - 1) / 2) * 0.95; m.win(q, s - 0.32, h, s + 0.32, h + 1.4 * k, { fill: louv, sw: 0, leaves: 1 }); m.win(q, s - 0.32, h + 1.6 * k, s + 0.32, h + 2.3 * k, { fill: louv, sw: 0, leaves: 1 }); }
    if (!lod) { m.w(0.12); blk(g, q, c - n * 0.5, h + 2.3 * k + 0.05, c + n * 0.5, h + 2.3 * k + 0.22, 0, 0.16); }
    course(q, c - n * 0.5, c + n * 0.5, h);
  };
  const vents = (q: Frame, c: number) => { if (lod) return; for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) vent(q, c - 1.3 + i * 0.56, TT - 1.7 + j * 0.5, c - 0.95 + i * 0.56, TT - 1.4 + j * 0.5, 0.15); };
  const towerFace = (q: Frame, kind: 'front' | 'left' | 'right', mir = false) => {
    const c = q.len / 2;
    m.wash(0, 1.2); m.w(0.1);
    if (kind === 'front') {
      // open corner passage
      const a = mir ? q.len - 2.2 : 0, w = mir ? q.len - 3.5 : 2.7;
      m.arcade(q, a, a + 2.2, 1, 3.4, 0.5, 3.0, 0.7, 'round', 0, 0.01);
      if (mir) g.rect(q, 0, m.sk, a, 3.4); else g.rect(q, 2.2, m.sk, q.len, 3.4);
      m.face(q, 0, 3.4, q.len, TT);
      m.walk(q, a, a + 2.2, 3.0, 2.4, m.wall, '#a59c90', 0.15); m.w(0.1, 0.8); g.rect(q, a, m.sk, a + 2.2, 3.0, -2.4);
      furnish(q, a, a + 2.2, -2.4, mir ? 2 : 0);
      m.win(q, w, 3.45, w + 0.8, 4.9 * k, { fill: louv, sw: 0 });
    } else {
      m.arcade(q, 0.6, q.len - 0.6, 1, 3.3, 0.3, 3.0, 0.7, 'round', 0, 0.01);
      g.rect(q, 0, m.sk, 0.6, 3.3); g.rect(q, q.len - 0.6, m.sk, q.len, 3.3); m.face(q, 0, 3.3, q.len, TT);
      m.walk(q, 0.6, q.len - 0.6, 3.0, 2.4, m.wall, '#a59c90', 0.15);
      g.pane(q, door, 0.6, 0.1, q.len - 0.6, 3.0, -2.4, { bars: true, seed: 31 + q.x });
      if (!lod) { m.bars(q, 0.6, 0.15, q.len - 0.6, 3.0, -2.4, 4, 2, red, 0.1); furnish(q, 0.6, q.len - 0.6, -2.3, kind === 'left' ? 2 : 1); }
      canopy(q, 0.4, q.len - 0.4, 3.4, 1.3, 0.9);
      if (!lod) { m.s('timber', red, 0.08); for (const s of [0.8, q.len - 1.0]) bx(g, q, s, 2.5, s + 0.2, 3.3, 0, 0.8, UNDER); }
      m.lamp(q, c, 3.3, 0.6);
      slots(q, c - 2, c - 0.9, 5.6 * k, 2); slots(q, c + 0.9, c + 2, 5.6 * k, 2);
      for (const s of [c - 1.45, c + 1.45]) m.win(q, s - 0.3, 6.7 * k, s + 0.3, 7.5 * k, { fill: louv, sw: 0 });
      if (kind === 'left') letter(q, c, 4.95 * k, 0.45 * k, q.len - 1.2, p.label, red);
    }
    roundel(q, c, 8.6 * k, kind === 'left');
    trio(q, c, 10.9 * k, kind === 'front' ? 2 : 3);
    vents(q, c);
    m.w(0.12); if (!lod) { m.cornice(q, -0.1, q.len + 0.1, TT + 0.05, 0, 0.35, 0.4); for (const e of [0, q.len - 0.3]) blk(g, q, e, 3.4, e + 0.3, TT - 0.35, 0, 0.12, VERT); blk(g, q, 0.3, 10.2 * k, q.len - 0.3, 10.2 * k + 0.2, 0, 0.16, HORZ); }
  };

  // ---- flanks
  for (const [q, frontRight] of [[L, true], [R, false]] as [Frame, boolean][]) {
    const a = TD, b = q.len - TD, n = 3, bw = (b - a) / n;
    towerFace(subFrame(q, 0, 0, 0, TD), frontRight ? 'left' : 'right');
    towerFace(subFrame(q, b, 0, 0, TD), frontRight ? 'right' : 'left');
    m.wash(0, 1.2);
    m.walk(q, a, b, G - 0.3, REC, m.wall, '#a59c90', 0.14);
    m.w(0.1, 0.85); m.face(q, a, m.sk, b, G, -REC);
    for (let i = 0; i < n * 2; i++) { const c = a + ((i + 0.5) * bw) / 2; if (i % 2) m.win(q, c - 0.8, 0.15, c + 0.8, 3.2, { slot: door, d: -REC, sw: 0, bars: [2, 3], seed: 40 + i }); else m.win(q, c - 0.7, 1, c + 0.7, 3.1, { fill: louv, d: -REC, sw: 0 }); m.lamp(q, c, G - 0.3, -1.1); }
    m.spill(q, q.len / 2, 3, -0.5);
    m.w(0.14);
    const { hs } = m.arcade(q, a, b, n * 2, G, 0.8, G - 0.6, 0.8, 'round', 0, 9, !lod);
    if (!lod) { m.cornice(q, a, b, G + 0.3, 0, 0.3, 0.35); for (let i = 0; i < n * 2; i++) { const l = a + i * bw / 2 + 0.4; archivolt(g, q, 'round', l, l + bw / 2 - 0.8, hs, G - 0.6, 0.16, 8, 0, 0.08); } }
    if (!lod) for (let i = 1; i < n * 2; i++) { const s = a + (i * bw) / 2, P = at(q, s, 0, -0.25); m.w(0.16); g.cyl(P[0], P[1], P[2], 0.36, hs - 0.3, 12, 0.32, false); columnRings(g, P[0], P[1] + 0.5, gy + hs - 0.42, P[2], 0.36); bx(g, q, s - 0.5, hs - 0.35, s + 0.5, hs, -0.8, 0.25, TOPCAP | UNDER); m.s('stone', '#b4aea4', 0.06); bx(g, q, s - 0.48, 0, s + 0.48, 0.5, -0.8, 0.2, TOPCAP); }
    m.wash(G, 1.1); m.w(0.1); m.face(q, a, G, b, MID, 0, 0.9, 0.8);
    const RA = 0.45;
    for (let i = 0; i < n; i++) {
      const c = a + (i + 0.5) * bw, hw = bw / 2 - 0.45, h0 = 6.0 * k, top = MID - 0.5;
      if (!lod) {
        // shallow relieving arch
        m.w(0.12); spandrel(g, q, 'round', c - hw, c + hw, top - hw, top, 10, RA, RA);
        g.rect(q, c - bw / 2, G, c - hw, top, RA); g.rect(q, c + hw, G, c + bw / 2, top, RA); g.rect(q, c - bw / 2, top, c + bw / 2, MID, RA);
        side(g, q, c - hw, G, top - hw, 0, RA, 1, 0.55); side(g, q, c + hw, G, top - hw, 0, RA, -1, 0.55);
        blk(g, q, c - bw / 2 - 0.1, top - hw - 0.25, c - hw + 0.1, top - hw, RA, RA + 0.12); blk(g, q, c + hw - 0.1, top - hw - 0.25, c + bw / 2 + 0.1, top - hw, RA, RA + 0.12);
        archivolt(g, q, 'round', c - hw, c + hw, top - hw, top, 0.18, 10, RA, 0.08);
        // balcony set back inside the arch behind a dark rail
        m.s('metal', '#2e2a2a', 0.04); railing(g, q, c - hw, c + hw, h0 - 1.35, 0.15, { height: 1.1, post: 1.2, gap: 0.4 });
      }
      for (const o of [-1, 0, 1]) { const s = c + o * hw * 0.6, w = Math.min(0.36, hw * 0.17); m.arched(q, s - w, h0, s + w, top - (o ? 1.3 : 0.45) * k, { fill: louv, sw: 0 }); }
      course(q, c - hw, c + hw, h0);
      slots(q, c - hw, c + hw, h0 - 1.15, lod ? 3 : 7, 0.95);
    }
    // clerestory
    m.wash(MID, 1.0); m.w(0.1); m.face(q, a, MID, b, TOP, -0.7); hz(g, q, a, b, MID, -0.7, RA);
    if (!lod) { m.cornice(q, a, b, MID + 0.1, RA, 0.25, 0.3); m.s('timber', red, 0.06); m.fine(q, q.len / 2, () => dentils(g, q, a, b, TOP, -0.7, 0.6, 0.12, 0.15, 0.6)); }
    for (let i = 0; i < n; i++) {
      const s0 = a + i * bw; m.win(q, s0 + 0.5, MID + 0.4, s0 + bw - 0.5, TOP - 0.3, { fill: louv, d: -0.7, sw: 0, leaves: 4, bars: [4, 1], barCol: shadeHex(red, 0.7) });
      if (i && !lod) { m.w(0.14); bx(g, q, s0 - 0.25, MID, s0 + 0.25, TOP, -0.7, -0.2); }
    }
    { const c = frontRight ? a + bw : b - bw; chinese(m, q, c - 2.8, c + 2.8, -7.5, -3.2, TOP + 2.4 * k, 1.8 * k, tile); m.w(0.1); bx(g, q, c - 2.2, TOP, c + 2.2, TOP + 2.5 * k, -7, -3.7, BACK); m.s('shutter', red, 0.05); g.rect(q, c - 1.6, TOP + 1.6 * k, c + 1.6, TOP + 2.2 * k, -3.66); }
  }

  // ---- front
  towerFace(subFrame(F, 0, 0, 0, T), 'front');
  towerFace(subFrame(F, W - T, 0, 0, T), 'front', true);
  const q = subFrame(F, T, 0, -0.6, W - 2 * T), C = q.len, c = C / 2;
  m.wash(0, 1.3); m.w(0.12); m.face(q, 0, m.sk, C, TOP - 0.6);
  for (const o of [-1, 0, 1]) {
    const s = c + o * Math.min(2.3, C / 3.2);
    m.win(q, s - 0.75, 0.15, s + 0.75, 2.6, { slot: door, sw: 0.15, sd: 0.15, sc: m.wall, depth: 0.5, bars: [2, 2], seed: 70 + o, sill: false });
    vent(q, s - 0.75, 2.8, s + 0.75, 3.35, 0.18);
    if (!lod && o) { m.s('timber', red, 0.08); for (const e of [-1, 1]) bx(g, q, s + e * 0.55 - 0.18, 0.2, s + e * 0.55 + 0.18, 2.55, -0.45, 0.05); }
  }
  canopy(q, 0.3, C - 0.3, 3.6, 1.7, 1.1, 0, 0.9);
  m.lamp(q, c - 1.5, 3.5, 0.9); m.lamp(q, c + 1.5, 3.5, 0.9); m.spill(q, c, 3, 1);
  m.wash(G, 1.2);
  for (let i = 0; i < 4; i++) {
    const s = c + (i - 1.5) * (C / 4.3);
    slots(q, s - 0.6, s + 0.6, 5.3 * k, 2, 1.7 * k);
    m.arched(q, s - 0.45, 7.4 * k, s + 0.45, 8.9 * k, { fill: amber, sw: 0.12, sd: 0.12, sc: red, sill: false, bars: [1, 2], barCol: red });
  }
  // the name panel stands forward of the recess so the towers do not hide its ends
  m.w(0.12); m.box(q, 0.5, 9.3 * k, C - 0.5, 10.75 * k, 0, 0.35);
  letter(q, c, 9.98 * k, 0.62 * k, C - 1.8, p.label, '#4a2c2c', 0.35);
  const ch = Math.min(0.7, C / 4.3 - 1.15);
  [...'堂拜禮'].forEach((t, i) => { const s = c + (i - 1) * (C / 4.3); m.sign(q, s - ch / 2, 8.1 * k, s + ch / 2, 8.1 * k + ch, 0, { text: t, face: 'bold', fg: '#4a2c2c', glow: 0.3 }); });
  letter(q, c, 9.45 * k, 0.42 * k, C * 0.6, 'ESTABLISHED 1889', '#4a2c2c', 0.35);
  if (!lod) for (let i = 0; i < 8; i++) vent(q, 0.5 + (i * (C - 1.3)) / 7, 10.9 * k, 0.8 + (i * (C - 1.3)) / 7, 11.2 * k, 0.15);
  // upper loggia set back behind a dark rail
  const LB = 1.1;
  m.win(q, 0.4, 11.5 * k, C - 0.4, TOP - 0.8, { fill: louv, sw: 0, depth: LB, leaves: 6 });
  if (!lod) {
    m.s('metal', '#2e2a2a', 0.04); railing(g, q, 0.4, C - 0.4, 11.5 * k, -0.2, { height: 0.9 * k, post: 1.2, gap: 0.3 });
    m.w(0.12); for (const o of [-1, 1]) bx(g, q, c + (o * C) / 6 - 0.18, 11.5 * k, c + (o * C) / 6 + 0.18, TOP - 0.8, -0.45, -0.05, BACK);
  }
  canopy(q, -0.1, C + 0.1, TOP - 0.7, 1.3, 1.0, -0.6, 0.3);
  // upper pavilion
  m.wash(TOP, 1.1);
  const pf = faces(f, T, W - T, -7.5, -1.2);
  pf.forEach((e, i) => {
    m.w(0.12); m.face(e, 0, TOP - 0.6, e.len, UP + 0.3);
    if (i === 0) for (const o of [-1, 1]) m.arched(e, e.len / 2 + o * 1.4 - 0.75, TOP + 0.3, e.len / 2 + o * 1.4 + 0.75, UP - 0.5, { fill: louv, sw: 0.15, sd: 0.15, sc: m.wall, depth: 0.45, sill: false, bars: [2, 3], barCol: shadeHex(red, 0.7) });
    else if (i !== 2) m.win(e, 1.5, TOP + 2, e.len - 1.5, UP - 0.6, { fill: louv, sw: 0 });
  });
  chinese(m, f, T - 1.2, W - T + 1.2, -8.6, 0, UP, part.top - UP, tile);

  // ---- back
  m.wash(0, 1.1); m.w(0.1); m.face(Bk, 0, m.sk, W, TOP);
  for (const s of [0, W - T]) { g.rect(Bk, s, TOP, s + T, TT); }
  m.s('louvre', red, 0.06); bx(g, Bk, W - 1.8, 4.4 * k, W - 0.2, TT, 0, 0.12, TOPCAP);
  m.arched(Bk, W - 2.6, 0.1, W - 0.6, 3.6, { fill: ['paint', '#4a4642'], sw: 0.15, sc: m.wall, sill: false });
  m.s('paint', '#a33a34', 0.3); m.cross(Bk, T + 2.5, 5 * k, 6.5 * k, 0, 0.4, 0.2);
  m.sign(Bk, W - T - 5, 12 * k, W - T + 1.5, 12.8 * k, 0, { text: '上帝是愛', face: 'bold', fg: '#a33a34', glow: 0.3 });
  m.sign(Bk, W - T - 5, 11 * k, W - T + 1.5, 11.8 * k, 0, { text: 'God Is Love', face: 'serif', fg: '#a33a34', glow: 0.3 });

  // tower inner faces and caps
  for (const [s, d] of [[0, 0], [W - T, 0], [0, -D + TD], [W - T, -D + TD]]) {
    const i = lod ? 0.02 : 0.45; m.w(0.1); g.prism(ringOf(f, s + i, s + T - i, d - TD + i, d - i), gy + MID, gy + TT - (lod ? 0 : 0.3));
    if (!lod) g.cap(ringOf(f, s, s + T, d - TD, d), gy + TT);
  }
}

/** Hipped roof with concave slopes and upturned corners. */
function chinese(m: M, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, rise: number, col: string) {
  const g = m.g, lod = m.lod, w = s1 - s0, dp = d1 - d0, c = (s0 + s1) / 2, cd = (d0 + d1) / 2, rl = Math.max(0.5, (w - dp) / 2 + 0.8), lift = rise * 0.35;
  const N = lod ? 1 : 4;
  // four sides as (u along, v outward) mappings
  const sides: ((u: number, t: number) => Vec3)[] = [0, 1, 2, 3].map((i) => (u: number, t: number) => {
    const hx = w / 2 + (rl - w / 2) * t, hz2 = (dp / 2) * (1 - t) + 0.01;
    const [x, z] = i === 0 ? [u * hx, hz2] : i === 1 ? [hx, -u * hz2] : i === 2 ? [-u * hx, -hz2] : [-hx, u * hz2];
    const y = h + rise * (0.35 * t + 0.65 * t * t) + lift * Math.pow(Math.abs(u), 3) * (1 - t) * (1 - t);
    return at(f, c + x, y, cd + z);
  });
  m.s('clay', col, 0.05);
  for (const S of sides) for (let i = 0; i < N * 2; i++) for (let j = 0; j < N; j++) {
    const u0 = -1 + i / N, u1 = -1 + (i + 1) / N, t0 = j / N, t1 = (j + 1) / N;
    slope(g, S(u0, t0), S(u1, t0), S(u1, t1), S(u0, t1));
  }
  if (lod === 2) return;
  m.s('timber', m.frame, 0.12, 0.7);
  for (const S of sides) for (let i = 0; i < N * 2; i++) { const a = S(-1 + i / N, 0), b = S(-1 + (i + 1) / N, 0), o = at(f, c, h + 0.3, cd); g.face3(b, a, o); }
  m.s('plaster', shadeHex(col, 0.8), 0.06);
  const r = Math.max(0.1, rise * 0.06);
  g.beam(at(f, c - rl, h + rise + 0.05, cd), at(f, c + rl, h + rise + 0.05, cd), r * 1.3, 4);
  if (lod) return;
  for (const sg of [-1, 1]) g.beam(at(f, c + sg * rl, h + rise, cd), at(f, c + sg * (rl + 0.5), h + rise + 0.6, cd), r, 4);
  for (const S of sides) for (let j = 0; j < N; j++) g.beam(S(1, j / N), S(1, (j + 1) / N), r * 0.8, 3);
}
