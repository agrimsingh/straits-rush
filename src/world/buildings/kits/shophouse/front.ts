import { bevelBox, closeSwap, emitModelled, modelKind, revealBox, sillLip } from '../../core/detail';
import { facadeLayout } from '../../core/facade';
import { Rng, clamp, hexToRgb, mixHex, shadeHex } from '../../core/geom';
import { wallWithHoles } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import { at, frameBetween } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Material, Vec2 } from '../../core/types';
import { arc, archivolt, band, bar, boss, canopy, disc, dm, fine, flip, hash, intrados, jm, m, mould, post, ring, spandrel, stand, streak, tintRange, wall } from './draw';
import type { Job } from './draw';
import { CORNICE, CORNICE_LO, COURSE, COURSE_LO, HOOD, SILL, baluster, capital, console_, dentils, dressing, fanlight, farLeaves, festoon, flutes, grille, hoodPediment, keystone, louvreLeaf, majolica, panelFrame, pilasterBase, railing, rosette, sash, urn, vent } from './ornament';
import { letters } from './shop';
import { knob, partUnit } from './styles';
import type { Unit } from './styles';

export const timberStyle = (u: Unit) => u.pattern === 'shutter' || (!u.house?.pattern && (u.style === 'late' || u.style === 'transitional' || u.style === 'early'));
const lum = (c: Hex) => { const [r, g, b] = hexToRgb(c); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };

/** Window layout in one unit, expressed so the facade shader reproduces it. */
export function grid(u: Unit, W: number, F: number) {
  let n = u.group;
  if (W < 3.4 && n > 2) n = 2;
  if (W < 2.4) n = 1;
  if (u.style !== 'modern' && !u.house && W / n > 4.2) n = Math.min(8, Math.round(W / 1.9));
  // tall glazed openings stay in narrow bays
  else if (n === 2 && !u.house && W >= 4.4 && (u.style === 'transitional2' || u.style === 'deco')) n = 3;
  const span = clamp(u.win[0], 0.2, 0.98);
  const hh = Math.max(0.8, clamp(u.win[1], 0.2, 0.85) * F);
  const sill = clamp(u.sill * F, 0.15, Math.max(0.15, F - hh - 0.3));
  if (n === 2) {
    // one window per shader bay so a pair spreads across the front
    const c = W / 2, w = clamp(span * c * 0.62, Math.min(0.9, c * 0.7), Math.min(u.style === 'riverside' ? 2.6 : u.house && W > 6 ? 2.1 : u.house && u.zone === 'quay' ? 1.9 : 1.5, c - 0.7));
    const wins: [number, number][] = [0.5, 1.5].map((k) => [k * c - w / 2, k * c + w / 2]);
    return { n, cell: c, x0: 0, wins, sill, hh, bay: c, group: 1, fw: w / c };
  }
  const cell = (span * W) / n, x0 = (W - span * W) / 2;
  const wins: [number, number][] = Array.from({ length: n }, (_, i) => (n === 1 ? [x0, x0 + cell] : [x0 + cell * (i + 0.14), x0 + cell * (i + 0.86)]));
  return { n, cell, x0, wins, sill, hh, bay: W, group: n, fw: span };
}

/** Frame of one leaf hinged at (s, d), swung by angle a (0 = closed toward dir). */
function leafFrame(f: Frame, s: number, d: number, dir: number, w: number, a: number): Frame {
  const A = at(f, s, 0, d), B = at(f, s + dir * w * Math.cos(a), 0, d + w * Math.sin(a));
  // keep the modelled face toward the street
  if (a > Math.PI / 2) dir = -dir;
  return dir > 0 ? frameBetween([A[0], A[2]], [B[0], B[2]], f.y) : frameBetween([B[0], B[2]], [A[0], A[2]], f.y);
}

function leafBase(g: Sink, lf: Frame, h0: number, h1: number, c: Hex) {
  const w = lf.len;
  farLeaves(g, lf, 0, h0, w, h1, -0.05, c, 0.3, 0, 1);
  dm(g, 'paint', c);
  g.rect(flip(lf), 0, h0, w, h1, 0.065, [0, -h0, 0.5 / w]);
  dm(g, 'paint', c); g.box(lf, 0, h0, -0.065, w, h1, -0.045, 4 | 8 | 32, 1);
}

/** Moulding whose coarse section is swapped for a finer one up close. */
function course(j: Job, f: Frame, s0: number, s1: number, h: number, c: Hex, big: boolean, ends = false, k = 1) {
  const d = big || j.rich ? fine(j) : null;
  m(j, 'plaster', c);
  stand(j, d, () => mould(j.g, f, s0, s1, h, big ? CORNICE_LO : COURSE_LO, 0, ends, k));
  if (d) { dm(d, 'plaster', c); mould(d, f, s0, s1, h, big ? CORNICE : COURSE, 0, ends, k); }
}

/** Draw `floors` storeys of one unit's facade on frame f (h = 0 at the first upper floor). */
export function facade(j: Job, f: Frame, u: Unit, floors: number, F: number, lean = false) {
  const up = u.house?.top;
  if (up && floors > 1 && !u.house!.back) {
    facade(j, f, u, floors - 1, F, lean);
    facade(j, { ...f, y: f.y + (floors - 1) * F }, partUnit(u, { sign: 'none', upper: undefined, panel: undefined, ...up }, 977), 1, F, lean);
    return;
  }
  const g = j.g, W = f.len, G = grid(u, W, F), slot = j.slot(u, W), H = floors * F, spent = g.triCount > j.cap;
  lean ||= spent;
  if (!j.q || lean || W < 2.2 || u.pattern === 'blank') {
    if (u.pattern === 'blank' || W < 2.2) { m(j, 'plaster', u.wall); g.rect(f, 0, 0, W, H); }
    else {
      const sw = j.span(slot), uv: [number, number, number] = [0, 0, (Math.max(1, Math.round(W / sw)) * sw) / W];
      const flatQ = (s: Sink) => { s.facade(slot); s.rect(f, 0, 0, W, H, 0, uv, j.q ? 0.85 : 1, 1); };
      if (j.q && fine(j) && modelKind(facadeLayout(g.raw().fac, slot))) {
        g.baseSlot = j.wash;
        closeSwap(j.ctx, flatQ, (s) => emitModelled(s, f, slot, 0, 0, W, H, 0, uv, { depth: 0.2, frame: { mat: 'paint', color: u.frame }, budget: j.rich ? 900 : 400 }, 0.95));
      } else flatQ(g);
    }
    if (j.q && lean && !spent && W >= 2.2) { g.baseSlot = j.wash; m(j, 'plaster', u.trim); for (let k = 0; k < floors; k++) band(g, f, 0, W, k * F - 0.08, k * F + 0.14, 0.1); post(g, f, 0, 0.3, 0, H, 0.08); post(g, f, W - 0.3, W, 0, H, 0.08); }
    return;
  }
  g.baseSlot = j.wash;
  const r = new Rng(u.seed), st = u.style, orn = u.ornament, hi = j.q > 1, P = j.part.p;
  const timber = timberStyle(u);
  const archP = st === 'late' ? (u.zone === 'telok' ? 0.6 : 0.45) : st === 'transitional' ? 0.2 : st === 'godown' ? 0.4 : st === 'riverside' ? 0.2 : 0;
  const S = u.house, rollA = r.chance(archP);
  const arched = S ? (!!S.arch || u.pattern === 'arched') && G.hh > 1.6 : (u.pattern === 'arched' || rollA) && G.hh > 1.8;
  const seg = S ? S.arch === 'seg' : arched && r.chance(0.25);
  const openness = knob(P, 'open'), lit = P.lit;
  const rec = clamp(P.recess, 0.08, 0.5), relief = orn > 0.3, rich = st === 'late' && orn > 0.6;
  const tiled = (st === 'late' || st === 'transitional') && orn > 0.45 && r.chance(u.zone === 'blair' || u.zone === 'chinatown' ? 0.75 : 0.45) && !S && u.row !== 'bridge' && u.row !== 'ayer', tk = r.int(0, 5);
  const shade = (st === 'late' || st === 'transitional') && r.chance(0.22) && !S;
  const motif = r.int(0, 3), fold = r.chance(0.5), balcony = (st === 'transitional2' || st === 'deco') && r.chance(0.3) && !S;
  const wallC = u.wall, wallM: Material = P.mat === 'brick' || P.mat === 'stone' || P.mat === 'concrete' || P.mat === 'tile' ? P.mat : 'plaster';
  const mono = Math.abs(lum(u.trim) - lum(wallC)) < 0.06;
  const ornC = mono && lum(u.accent) > 0.5 ? u.trim : mixHex(u.accent, u.trim, 0.25);
  const joinC = timber && !S ? (lum(u.frame) > 0.7 ? shadeHex(u.frame, 0.95) : mixHex(u.frame, '#6a5a4a', 0.2)) : u.frame;
  const iron = '#2e2e2c', wear = P.wear;
  const pw = st === 'transitional2' || st === 'deco' ? 0.36 : st === 'early' ? 0.2 : 0.28;
  const eaved = u.crown === 'eave' || u.crown === 'gable';
  const eco = j.rich < 0.5, seg2 = eco ? 12 : 16;
  const dirt = clamp(0.1 + wear * 0.25, 0.08, 0.28), quay = u.zone === 'quay';
  // the street face of a surveyed house carries its lettering
  const street = !!S && f.nx * j.L.front.n[0] + f.nz * j.L.front.n[1] > 0.9;

  for (let k = 0; k < floors; k++) {
    const y = k * F, h0 = y + G.sill, h1 = h0 + G.hh, seed = ((u.seed >>> 3) % 240) + k * 17;
    // whole floors tend to be lit together
    const on = r.chance(lit), tone = r.int(0, 2), room = j.room(on ? tone : -1);
    const ops: Opening[] = G.wins.map(([a, b]) => ({ s0: a, s1: b, h0, h1 }));
    const top = k === floors - 1, head = y + F - h1;
    const v0 = g.vertexCount;
    m(j, wallM, wallC);
    const crownAo = top ? (eaved ? 0.5 : 0.65) : 0.72;
    wallWithHoles(j.ctx, f, 0, y, W, y + F, ops, 0, (a, b, c, d) => {
      if (b === h1) wall(g, f, a, b, c, d, 0, 1, 1, crownAo);
      else if (d === h0) wall(g, f, a, b, c, d, 0, 0.88, 0.88, 0.8);
      else wall(g, f, a, b, c, d, 0, 0.95, 0.95, top && eaved ? 0.7 : 0.88);
    });
    // rain staining under sills
    tintRange(g, v0, (_x, yy, _z, o) => { const t = yy - f.y; if (Math.abs(t - h0) < 0.01) { const q = 1 - (quay ? 0.05 : 0.12) * wear; o[0] = q; o[1] = q * 0.99; o[2] = q * 0.95; } });
    // rain runoff below sills and from the parapet
    if (hi && !quay) {
      ops.forEach((o, i) => {
        const q = hash(u.seed, k + 40, i);
        if (q < 0.1 + wear * 0.6 && G.sill > 0.4) streak(g, f, q < 0.3 ? o.s0 + 0.05 : o.s1 - 0.05, h0 - 0.08, 0.45, Math.min(G.sill - 0.1, 0.5 + wear * 1.5), 0.005, wallC, dirt, 0.88, (q - 0.3) * 0.2);
      });
      if (top && !eaved) for (let i = 0; i < 2; i++) { const q = hash(u.seed, 50, i); if (q < 0.1 + wear * 0.7) streak(g, f, pw + 0.4 + (W - 2 * pw - 0.8) * hash(u.seed, 51, i), H - 0.4, 0.6 + q, Math.min(1.2 + wear * 2, Math.max(0.4, head - 0.3)), 0.005, wallC, dirt, 0.85); }
    }

    const loggia = !!S?.loggia && top && (floors > 1 || f.y > j.gy + j.L.gf + 1);
    const arc1 = arched && !loggia;
    const open = timber && (loggia || r.chance(openness * 1.25));
    const rad0 = (G.wins[0][1] - G.wins[0][0]) / 2;
    const transom = (timber && st !== 'early') || arc1 ? (arc1 ? Math.min(rad0 * (seg ? 0.55 : 1), 0.65) : clamp((h1 - h0) * 0.2, 0.35, 0.55)) : 0;
    const spring = h1 - transom;
    const signed = street && k === 0 && (S!.sign === 'apron' || S!.sign === 'wall'), lettered = street && k === 0 && !!S!.upper;
    m(j, 'plaster', mixHex(u.trim, wallC, 0.5));
    for (const o of ops) revealBox(g, f, arc1 ? { ...o, h1: spring } : o, rec, { ao: 0.55, head: !arc1 });
    if (street && k === 0) {
      const y0 = h1 + (S!.hood || st === 'deco' ? 0.3 : 0.2), y1 = y + F - (top ? 0.45 : 0.2);
      if (S!.panel) { m(j, 'plaster', S!.panel); wall(g, f, pw, h1 + 0.16, W - pw, y + F, 0.012, 0.95, 0.95, top ? 0.75 : 0.9); }
      if (S!.upper && y1 - y0 > 0.3) letters(g, f, pw + 0.3, y0 + 0.08, W - pw - 0.3, Math.min(y1 - 0.05, y0 + (S!.panel || S!.pane ? 1.3 : 0.85)), 0.04, S!.upper, S!.upperInk ?? '#3a3a3a', 0.3, S!.face ?? 'serif', undefined, false, true);
    }
    if (S?.hood) for (const o of ops) { m(j, 'plaster', u.trim); g.box(f, o.s0 - 0.2, h1 + 0.08, 0, o.s1 + 0.2, h1 + 0.2, 0.4, 61); }
    if (S?.shade) {
      const a = Math.max(0.2, G.wins[0][0] - 0.25), b = Math.min(W - 0.2, G.wins[G.n - 1][1] + 0.25), y2 = Math.min(h1 + 0.4, y + F - 0.05);
      if (S.shade === 'tile') canopy(j, f, a, b, y2, 0.6, 0.28, 'clay', '#3e6656', 0.1, 0, '#5a4638');
      else if (S.shade === 'stripe') {
        canopy(j, f, a, b, y2, 0.9, 0.4, 'fabric', '#2a2a2c', 0.18, 0.05);
        const n = Math.round((b - a) / 0.4);
        for (let i = 0; i < n; i++) { const x = a + ((b - a) * i) / n, w = (b - a) / n; m(j, 'fabric', i % 2 ? '#2a2a2c' : '#e4e2dc'); g.rect(f, x, y2 - 1.2, x + w, y2 - 0.4, 0.92); }
      } else canopy(j, f, a, b, y2, 0.9, 0.4, 'fabric', S.shade, 0.18, 0.05);
    }
    if (loggia) {
      // balustraded balcony across the top floor
      const a = 0.1, b = W - 0.1, D = 0.7, yb = y + 0.1, n = Math.round((b - a) / 0.28);
      m(j, 'plaster', u.trim); g.box(f, a, yb - 0.2, 0, b, yb + 0.12, D, 61); g.box(f, a, yb + 0.95, D - 0.2, b, yb + 1.07, D, 63);
      for (const x of [a, b - 0.2]) g.box(f, x, yb + 0.95, 0, x + 0.2, yb + 1.07, D - 0.2, 4 | 8 | 16 | 32);
      for (const x of [a, W / 2 - 0.12, b - 0.24]) g.box(f, x, yb + 0.12, D - 0.22, x + 0.24, yb + 0.95, D, 15);
      const dd = fine(j), bc = S?.rail ?? u.trim;
      m(j, 'plaster', bc);
      stand(j, dd, () => { for (let i = 0; i < n; i++) { const x = a + ((i + 0.5) * (b - a)) / n; g.box(f, x - 0.04, yb + 0.12, D - 0.14, x + 0.04, yb + 0.95, D - 0.06, 13); } });
      if (dd) { dm(dd, 'plaster', bc); for (let i = 0; i < n; i++) baluster(dd, f, a + ((i + 0.5) * (b - a)) / n, yb + 0.12, D - 0.1, 0.83, 0.06); }
    }

    ops.forEach((o, i) => {
      const w = o.s1 - o.s0, cx = (o.s0 + o.s1) / 2, rad = w / 2;
      const isOpen = open && (r.chance(0.85) || i === 1 || !!S);
      const swing = r.range(1.1, 1.9);
      const glowOn = on ? hash(u.seed, k, i) >= 0.12 : hash(u.seed, k, i + 9) < lit * 0.12;
      const own = glowOn ? (on ? room : j.room(tone)) : j.room(-1);
      // one room behind neighbouring windows, so its corners show through
      const rv = hash(u.seed, k, 77), rm: [number, number, number, number] = [Math.max(-1, o.s0 - 0.6 - rv * 1.2), y, o.s1 + 0.5 + (1 - rv) * 1.2, y + F];
      const ps = (seed + i * 31) % 256;
      const d = fine(j);
      if (S?.surround && !loggia) {
        // painted surround framing the opening
        const e2 = G.n === 1 ? S.rim ?? 0.12 : Math.min(0.16, G.n > 2 ? G.cell * 0.13 : 0.16), top2 = arc1 ? spring : h1 + e2;
        m(j, 'plaster', S.surround);
        const lo3 = h0 - (G.n === 1 && S.rim ? e2 : 0.1);
        g.rect(f, o.s0 - e2, lo3, o.s0, top2, 0.008); g.rect(f, o.s1, lo3, o.s1 + e2, top2, 0.008); g.rect(f, o.s0, lo3, o.s1, h0, 0.008);
        if (!arc1) g.rect(f, o.s0, h1, o.s1, top2, 0.008);
      }
      if (S?.pane) {
        m(j, 'plaster', S.pane); g.rect(f, o.s0, h0, o.s1, h1, -0.1);
        m(j, 'paint', shadeHex(S.pane, 0.8)); sash(g, f, o.s0, h0, o.s1, h1, -0.095, u.split[0], u.split[1], 0.06, false, true);
      } else if (!timber || isOpen) {
        stand(j, d, () => g.pane(f, own, o.s0, h0, o.s1, spring, -rec, { bars: true, seed: ps }));
        if (d) {
          d.pane(f, own, o.s0, h0, o.s1, spring, -rec, { seed: ps, room: rm });
          dressing(d, f, o.s0, h0, o.s1, spring, -rec, u.seed + k * 13 + i, glowOn, !timber);
          if (timber) jm(d, joinC); else dm(d, 'metal', joinC);
          const nx = timber ? 2 : clamp(Math.round(u.split[0] * (S ? 1 : Math.max(1, Math.floor(w / 1.5)))), 1, 8), ny = timber ? 3 : clamp(Math.round(u.split[1]), 1, 5);
          if (S) for (let q = 1; q < nx; q++) { const x = o.s0 + (w * q) / nx; d.rect(f, x - 0.04, h0, x + 0.04, spring, -rec + 0.05); }
          sash(d, f, o.s0, h0, o.s1, spring, -rec + 0.005, nx, ny, timber ? 0.06 : S ? 0.08 : 0.045, st === 'transitional2' && !S, eco);
        }
      }
      if (transom) {
        stand(j, d, () => g.pane(f, own, o.s0, spring, o.s1, h1, -rec, { bars: !arc1, seed: ps }));
        if (d) d.pane(f, own, o.s0, spring, o.s1, h1, -rec, { seed: ps, room: rm });
        m(j, 'paint', joinC); g.box(f, o.s0, spring - 0.05, -rec, o.s1, spring + 0.05, -rec + 0.07, 1 | 32);
        if (d) { dm(d, 'paint', joinC); if (arc1) { fanlight(d, f, cx, spring + 0.04, rad, transom - 0.04, -rec + 0.04, rich && !eco ? 6 : 4); if (!eco) archivolt(d, f, cx, spring, rad - 0.05, transom - 0.05, 0.05, -rec, -rec + 0.04, 10, false); } else sash(d, f, o.s0, spring + 0.04, o.s1, h1, -rec + 0.005, 3, 1, 0.04, false, eco); }
      }
      if (arc1) {
        const n = hi ? 8 : 6;
        const rc = mixHex(u.trim, wallC, 0.5);
        stand(j, d, () => { m(j, wallM, wallC); spandrel(g, f, cx, spring, rad, transom, h1, 0, n, 0.92); m(j, 'plaster', rc); intrados(g, f, cx, spring, rad, transom, -rec, 0, n); });
        if (d) { dm(d, wallM, wallC); spandrel(d, f, cx, spring, rad, transom, h1, 0, seg2, 0.92); dm(d, 'plaster', rc); intrados(d, f, cx, spring, rad, transom, -rec, 0, seg2); }
        if (relief) {
          const t = S?.surround ? 0.15 : Math.min(0.12, G.n > 2 ? G.cell * 0.1 : 0.12);
          stand(j, d, () => {
            m(j, 'plaster', ornC); archivolt(g, f, cx, spring, rad, transom, t, 0, 0.04, n, false);
            m(j, 'plaster', u.trim); g.box(f, cx - 0.07, h1 - 0.08, 0, cx + 0.07, Math.min(h1 + 0.16, y + F), 0.08, 1 | 4 | 8 | 32);
          });
          if (d) {
            dm(d, 'plaster', ornC); archivolt(d, f, cx, spring, rad, transom, t, 0, 0.06, seg2, eco ? 'inner' : true);
            dm(d, 'plaster', u.trim); archivolt(d, f, cx, spring, rad + t, transom + t, 0.04, 0, 0.09, seg2, eco ? 'inner' : true);
            keystone(d, f, cx, h1 - 0.1, Math.min(h1 + 0.2, y + F), 0.2, 0.12);
            if (G.n <= 2 || st !== 'late') for (const x of [o.s0 - t / 2, o.s1 + t / 2]) d.box(f, x - t / 2 - 0.03, spring - 0.08, 0, x + t / 2 + 0.03, spring, 0.1, 1 | 4 | 8 | 32);
          }
        }
      } else if (relief && st !== 'modern' && st !== 'deco' && head > 0.25 && !S?.hood && !S?.shade) {
        m(j, 'plaster', u.trim); stand(j, d, () => g.box(f, o.s0 - 0.1, h1, 0, o.s1 + 0.1, h1 + 0.14, 0.1, 1 | 32 | 4 | 8));
        if (d) {
          dm(d, 'plaster', u.trim); mould(d, f, o.s0 - 0.12, o.s1 + 0.12, h1, HOOD, 0, true);
          if (rich && head > 0.75 && motif === 0) hoodPediment(d, f, o.s0 - 0.08, o.s1 + 0.08, h1 + 0.2, 0.25);
          else if (rich) for (const x of [o.s0 - 0.06, o.s1 + 0.06]) console_(d, f, x, h1, 0.08, 0.22, 0.09);
        }
      }
      // architrave around the jambs
      if (d && relief && !isOpen && st !== 'modern' && st !== 'deco' && st !== 'riverside') {
        dm(d, 'plaster', u.trim);
        const jt = arc1 ? spring - 0.08 : h1, jb = { bevel: 0.012, faces: 13 };
        if (eco) { d.box(f, o.s0 - 0.08, h0, 0, o.s0, jt, 0.035, 13); d.box(f, o.s1, h0, 0, o.s1 + 0.08, jt, 0.035, 13); }
        else { bevelBox(d, f, o.s0 - 0.08, h0, 0, o.s0, jt, 0.035, jb); bevelBox(d, f, o.s1, h0, 0, o.s1 + 0.08, jt, 0.035, jb); }
      }
      if (timber) {
        const panel = st === 'early' ? 0 : 0.3;
        if (isOpen) {
          // leaves fold back against the wall where there is room, otherwise stand ajar in pairs
          const room0 = G.n === 2 ? G.wins[0][0] - pw : 0;
          const flat = room0 > w / 2 - 0.05;
          const lw = flat ? w / 2 : fold ? w / 4 : w / 2;
          const a = flat ? 3.0 : fold ? 1.75 + swing * 0.2 : swing;
          const hd = flat ? 0.1 : -0.06;
          for (const [s, dir] of [[o.s0, 1], [o.s1, -1]] as const) {
            const lf = leafFrame(f, s, hd, dir, lw, a);
            stand(j, d, () => leafBase(g, lf, h0 + 0.02, spring - 0.05, u.frame));
            if (d) louvreLeaf(d, lf, 0, h0 + 0.02, lw, spring - 0.05, 0, u.frame, { panel, back: !flat, seed: i, flat: eco && k > 1 });
          }
          if (G.sill < F * 0.22) {
            const rc = st === 'late' ? iron : joinC;
            m(j, 'paint', rc);
            stand(j, d, () => { g.rect(f, o.s0, h0 + 0.86, o.s1, h0 + 0.91, -0.13); for (let b = 1; b <= 4; b++) { const x = o.s0 + (w * b) / 5; g.rect(f, x - 0.015, h0, x + 0.015, h0 + 0.86, -0.14); } });
            if (d) { dm(d, st === 'late' ? 'metal' : 'paint', rc); railing(d, f, o.s0, o.s1, h0, 0.92, -0.1, st === 'late', eco ? 0.18 : 0.14); }
          }
        } else {
          const sd = -rec * 0.75;
          stand(j, d, () => {
            farLeaves(g, f, o.s0, h0, o.s1, spring, sd, on ? mixHex(u.frame, '#a88050', 0.2) : u.frame, panel, on ? 0.14 : 0);
          });
          if (d) for (const s of [o.s0, cx]) louvreLeaf(d, f, s, h0, s + w / 2, spring - (transom ? 0.05 : 0), Math.min(-0.005, sd + 0.06), u.frame, { panel, glow: on ? 0.35 : 0, seed: i + k * 5, flat: eco && k > 1 });
        }
      }
      // projecting sill
      if (st !== 'modern' && !(S && orn <= 0.2)) {
        m(j, 'plaster', st === 'early' ? shadeHex(wallC, 0.9) : u.trim);
        stand(j, d, () => g.box(f, o.s0 - 0.07, h0 - 0.1, 0, o.s1 + 0.07, h0, 0.08, 1 | 16 | 32));
        if (d) {
          dm(d, 'plaster', st === 'early' ? shadeHex(wallC, 0.9) : u.trim);
          if (!eco && (st === 'late' || st === 'transitional')) mould(d, f, o.s0 - 0.09, o.s1 + 0.09, h0 - 0.125, SILL, 0, true);
          else if (eco) d.box(f, o.s0 - 0.08, h0 - 0.1, 0, o.s1 + 0.08, h0, 0.1, 1 | 4 | 8 | 32);
          else sillLip(d, f, o.s0, o.s1, h0, 0, 0.1, 0.1, 0.08);
        }
      }
      // apron below the sill
      const a0 = y + 0.26, a1 = h0 - 0.17;
      if (a1 - a0 > 0.14 && relief && st !== 'modern' && !signed && !loggia) {
        if (tiled) {
          stand(j, d, () => majolica(g, f, o.s0 + 0.04, a0, o.s1 - 0.04, a1, tk, 0.01, false, true, u.trim));
          if (d) majolica(d, f, o.s0 + 0.04, a0, o.s1 - 0.04, a1, tk, 0.015, true, eco, u.trim);
        } else if (st !== 'deco') {
          const pc = mixHex(u.accent, wallC, mono ? 0.6 : 0.35);
          m(j, 'plaster', pc); g.rect(f, o.s0 + 0.1, a0, o.s1 - 0.1, a1, 0.012, undefined, 0.9, 0.8);
          if (d) {
            dm(d, 'plaster', u.trim); panelFrame(d, f, o.s0 + 0.06, a0 - 0.03, o.s1 - 0.06, a1 + 0.03, 0.045, 0.045);
            if (rich && a1 - a0 > 0.2) { dm(d, 'plaster', ornC); if (motif % 2 && !eco) rosette(d, f, cx, (a0 + a1) / 2, Math.min(0.12, (a1 - a0) / 2 - 0.02), 0.012); else boss(d, f, o.s0 + 0.18, a0 + 0.05, o.s1 - 0.18, a1 - 0.05, 0.012, 0.025, 0.04); }
          }
        }
      }
      // relief or vent over the opening
      const free = lettered || S?.shade ? 0 : head - (top ? 0.45 : 0.12) - 0.25;
      if (d && free > 0.2 && relief) {
        const cy = h1 + 0.25 + free / 2;
        if (rich && !(motif === 0 && !arc1 && head > 0.75)) {
          dm(d, 'plaster', mixHex(ornC, u.trim, 0.5));
          if (motif === 1 || motif === 0) festoon(d, f, cx, cy + Math.min(0.08, free / 3), w * 0.8, Math.min(0.16, free * 0.6));
          else if (motif === 2) rosette(d, f, cx, cy, Math.min(0.16, free / 2));
          else vent(d, f, cx - w * 0.3, cy - 0.09, cx + w * 0.3, cy + 0.09, u.trim);
        } else if (st === 'transitional' || st === 'transitional2') vent(d, f, cx - w * 0.3, cy - 0.08, cx + w * 0.3, cy + 0.08, u.trim);
      }
      if (rich && free > 0.2 && motif === 2) { m(j, 'plaster', ornC); disc(g, f, cx, h1 + 0.25 + free / 2, Math.min(0.12, free / 2.5), 0.008, 6); }
    });

    const d = fine(j);
    // pilasters between windows
    if (relief && G.n > 1 && (st === 'late' || st === 'transitional' || st === 'transitional2')) {
      if (G.n === 2 && G.wins[1][0] - G.wins[0][1] > 1.6 && !S) {
        const e = Math.min(0.5, (G.wins[1][0] - G.wins[0][1]) / 2 - 0.75);
        if (e > 0.15) {
          m(j, 'plaster', mixHex(u.accent, wallC, 0.45)); g.rect(f, W / 2 - e, h0 + 0.25, W / 2 + e, h1 - 0.25, 0.012);
          if (tiled) stand(j, d, () => majolica(g, f, W / 2 - e, h0 + 0.25, W / 2 + e, h1 - 0.25, tk, 0.015, false, true, u.trim));
          if (d) {
            if (tiled) majolica(d, f, W / 2 - e, h0 + 0.25, W / 2 + e, h1 - 0.25, tk, 0.02, true);
            else { dm(d, 'plaster', ornC); rosette(d, f, W / 2, (h0 + h1) / 2, Math.min(e * 0.8, 0.22), 0.012); }
            dm(d, 'plaster', u.trim); panelFrame(d, f, W / 2 - e - 0.07, h0 + 0.18, W / 2 + e + 0.07, h1 - 0.18, 0.07, 0.06);
          }
        }
      }
      for (let i = 1; i < G.n && G.n > 2; i++) {
        const x = G.x0 + G.cell * i, q = Math.min(0.12, G.cell * 0.08);
        const c = st === 'transitional2' ? mixHex(u.accent, u.trim, 0.5) : u.trim;
        m(j, 'plaster', c); post(g, f, x - q, x + q, h0, spring - 0.1, 0.07);
        if (st === 'late') { m(j, 'plaster', ornC); stand(j, d, () => g.box(f, x - q - 0.04, spring - 0.25, 0, x + q + 0.04, spring - 0.1, 0.1, 1 | 32)); }
        if (d) {
          if (st === 'late') { capital(d, f, x, spring - 0.08, q * 2, 0.08, rich, u.trim, ornC); dm(d, 'plaster', u.trim); pilasterBase(d, f, x, h0, q * 2, 0.07); if (rich && motif !== 3 && (!eco || k === 0)) flutes(d, f, x, h0 + 0.2, spring - 0.35, q * 2, 0.07); }
          else { dm(d, 'plaster', c); d.box(f, x - q - 0.03, spring - 0.2, 0, x + q + 0.03, spring - 0.1, 0.1, 45); }
        }
      }
    }
    // string course
    if (st !== 'early' && st !== 'modern' && !(S && orn <= 0.2)) course(j, f, 0, W, y - 0.08, u.trim, false, false, st === 'late' ? 1.15 : 0.85);
    if (shade && k > 0 && head > 0.35) canopy(j, f, G.x0, W - G.x0, h1 + 0.32, 0.5, 0.22, 'clay', u.roof, 0.06);

    if (st === 'deco' && S && !S.shade) {
      m(j, 'plaster', u.frame); g.box(f, G.wins[0][0] - 0.3, h1 + 0.06, 0, G.wins[G.n - 1][1] + 0.3, h1 + 0.18, 0.4, 61);
    } else if (st === 'deco') {
      const L = P.ledge || 0.35;
      m(j, 'plaster', u.trim); g.box(f, 0.15, h1 + 0.04, 0, W - 0.15, h1 + 0.14, L, 61);
      m(j, 'paint', u.accent);
      for (let s = 0; s < 3; s++) { const yy = y + 0.24 + s * 0.13; if (yy + 0.06 < h0 - 0.14) g.box(f, 0.3, yy, 0, W - 0.3, yy + 0.06, 0.04, 1 | 16 | 32); }
      if (d) { dm(d, 'plaster', u.trim); d.box(f, 0.2, h1 - 0.02, 0, W - 0.2, h1 + 0.04, L * 0.6, 1 | 4 | 8 | 32); }
    }
    if (balcony && k === 0 && W > 3.5) {
      const a = G.wins[0][0] - 0.1, b = G.wins[G.n - 1][1] + 0.1;
      m(j, 'concrete', u.trim); g.box(f, a, h0 - 0.14, 0, b, h0, 0.45, 61);
      m(j, 'metal', iron);
      stand(j, d, () => { g.box(f, a, h0 + 0.85, 0.4, b, h0 + 0.9, 0.44, 61); for (let x = a + 0.05; x < b; x += 0.3) g.rect(f, x - 0.015, h0, x + 0.015, h0 + 0.85, 0.41); });
      if (d) { dm(d, 'metal', iron); railing(d, f, a, b, h0, 0.91, 0.45, true, eco ? 0.2 : 0.14); dm(d, 'concrete', u.trim); for (const x of [a + 0.2, b - 0.2]) console_(d, f, x, h0 - 0.14, 0.14, 0.3, 0.38); }
    }
    if (st === 'modern') {
      const L = P.ledge || 0.6;
      m(j, 'concrete', u.trim); g.box(f, 0.2, h1, 0, W - 0.2, h1 + 0.1, L, 61);
      g.box(f, 0.2, h0 - 0.1, 0, W - 0.2, h0, L * 0.7, 61);
      m(j, 'concrete', mixHex(u.trim, u.accent, 0.35));
      const fins = motif % 2 ? 4 : 3, fd = Math.min(0.45, P.fins[1] || 0.4), a = G.wins[0][0], e = G.wins[G.n - 1][1];
      for (let i = 0; i <= fins; i++) { const x = a + ((e - a) * i) / fins; post(g, f, x - 0.04, x + 0.04, h0, h1, fd, -rec); }
      const vb = Math.min(h0 - 0.2, y + 0.6);
      if (vb > y + 0.35) {
        m(j, 'louvre', shadeHex(u.wall, 0.6)); stand(j, d, () => g.rect(f, a, y + 0.22, e, vb, 0.012, [0, 0, 1]));
        if (d) grille(d, f, a, y + 0.22, e, vb, shadeHex(u.trim, 0.8));
      }
    }
    if (st === 'riverside') {
      if (k === 0 && motif === 0) canopy(j, f, G.x0, W - G.x0, h1 + 0.28, 0.55, 0.25, 'clay', '#4f7a5c', 0.1);
      else if (motif === 1 && G.n > 1) for (const o of ops) {
        // louvred shutters folded back beside the glazing
        const lw = Math.min(0.45, G.wins[0][0] - pw - 0.05, (G.wins[1][0] - G.wins[0][1]) / 2 - 0.05);
        if (lw < 0.25) break;
        for (const x of [o.s0 - lw - 0.03, o.s1 + 0.03]) {
          stand(j, d, () => { farLeaves(g, f, x, h0, x + lw, h1, 0.03, u.frame, 0.25, 0, 1); dm(g, 'paint', u.frame); g.box(f, x, h0, 0, x + lw, h1, 0.03, 4 | 8); });
          if (d) louvreLeaf(d, f, x, h0, x + lw, h1, 0.05, u.frame, { panel: 0.25, seed: k, flat: eco && k > 1 });
        }
      } else if (motif >= 2) for (const o of ops) {
        m(j, 'concrete', u.trim); g.box(f, o.s0 - 0.12, h0 - 0.12, 0, o.s1 + 0.12, h0, 0.24, 61);
        m(j, 'metal', iron);
        stand(j, d, () => { g.box(f, o.s0 - 0.1, h0 + 0.8, 0.18, o.s1 + 0.1, h0 + 0.85, 0.22, 61); for (let x = o.s0; x < o.s1; x += 0.25) g.rect(f, x, h0, x + 0.025, h0 + 0.8, 0.19); });
        if (d) { dm(d, 'metal', iron); railing(d, f, o.s0 - 0.1, o.s1 + 0.1, h0, 0.86, 0.23, motif === 3, eco ? 0.2 : 0.14); }
      }
    }
    if (st === 'godown' && j.L.W > 12) {
      m(j, 'timber', shadeHex(u.trim, 0.8)); g.box(f, 0, y - 0.05, 0, W, y + 0.1, 0.7, 1 | 16 | 32);
      m(j, 'paint', u.frame);
      stand(j, d, () => { g.rect(f, 0, y + 0.95, W, y + 1.03, 0.66); for (let x = 0.15; x < W; x += hi ? 0.3 : 0.5) g.rect(f, x - 0.025, y + 0.1, x + 0.025, y + 0.95, 0.66); });
      if (d) { dm(d, 'paint', u.frame); railing(d, f, 0, W, y + 0.1, 0.95, 0.7, false, 0.25); }
    }
    // capitals on the party-wall pilasters
    if (d && relief && (st === 'late' || st === 'transitional')) for (const x of [pw / 2, W - pw / 2]) {
      const ct = y + F - (top ? 0.42 : 0.1);
      capital(d, f, x, ct, pw, 0.12, rich, u.trim, ornC);
      dm(d, 'plaster', u.trim); pilasterBase(d, f, x, y + 0.18, pw, 0.12);
      if (rich && (!eco || k === 0)) { if (motif < 2) flutes(d, f, x, y + 0.4, ct - 0.35, pw, 0.12); else panelFrame(d, f, x - pw / 2 + 0.05, y + 0.45, x + pw / 2 - 0.05, ct - 0.4, 0.03, 0.025, 0.12); }
    }
  }
  // party-wall pilasters
  m(j, 'plaster', st === 'early' ? shadeHex(wallC, 0.93) : u.trim);
  const pd = st === 'early' ? 0.06 : 0.12;
  post(g, f, 0, pw, 0, H, pd); post(g, f, W - pw, W, 0, H, pd);
  if (P.glowMode === 'wash' && hi) for (const x of [pw / 2, W - pw / 2]) { g.light('#ffd8b0', 1.0); g.box(f, x - 0.06, 0.2, pd, x + 0.06, 0.28, pd + 0.08, 1 | 16); }
  if ((st === 'late' || st === 'deco' || st === 'transitional' || st === 'transitional2' || st === 'riverside') && !(S && orn <= 0.2)) {
    const big = st === 'late' || (!eaved && st !== 'transitional2');
    course(j, f, 0, W, big ? H - 0.42 : H - 0.24, u.trim, big);
  }
  const d = fine(j);
  if (rich) {
    m(j, 'plaster', ornC); g.rect(f, pw, H - 0.52, W - pw, H - 0.42, 0.01, undefined, 0.6, 0.5);
    if (d) { dm(d, 'plaster', ornC); dentils(d, f, pw + 0.05, W - pw - 0.05, H - 0.42); }
  } else if (d && st === 'transitional' && !eaved) { dm(d, 'plaster', u.trim); for (let x = 0.6; x < W - 0.4; x += 0.8) console_(d, f, x, H - 0.4, 0.12, 0.25, 0.16); }
  if (st === 'deco' && !S) {
    m(j, 'plaster', u.accent); const x = G.n === 3 ? G.x0 + G.cell : W / 2;
    if (G.n >= 2) { post(g, f, x - 0.08, x + 0.08, 0, H, 0.2); if (G.n === 3) post(g, f, W - x - 0.08, W - x + 0.08, 0, H, 0.2); }
    if (d) { dm(d, 'plaster', u.trim); for (const xx of G.n === 3 ? [x, W - x] : [x]) d.box(f, xx - 0.03, 0, 0.2, xx + 0.03, H, 0.26, 13); }
  }
}

/** Parapet work above the eave. f has h = 0 at eave level. */
export function crown(j: Job, f: Frame, u: Unit, flat: boolean) {
  const g = j.g, W = f.len, c = u.crown, k = u.style;
  if (c === 'eave' || c === 'gable') return;
  g.baseSlot = j.wash;
  const T = j.q ? 0.25 : 0, base = (flat ? 1 : 0.95) + (k === 'riverside' ? (u.seed % 4) * 0.25 : 0);
  const d = j.q ? fine(j) : null;
  const slab = (s0: number, s1: number, h0: number, h1: number, col: Hex) => {
    m(j, 'plaster', col);
    if (j.q) g.box(f, s0, h0, -T, s1, h1, 0, 1 | 2 | 16 | 4 | 8, 0.9); else { g.rect(f, s0, h0, s1, h1); }
  };
  const outline = (pts: Vec2[], col: Hex) => { m(j, 'plaster', col); if (j.q) { g.extrude(f, pts, -T, 0); g.shape(flip(f), pts.map(([s, h]) => [W - s, h] as Vec2), T); } else g.shape(f, pts, 0); };
  const cx = W / 2;
  if (c === 'balustrade' && j.q) {
    slab(0, W, 0, 0.25, u.trim); slab(0, W, 0.95, 1.12, u.trim);
    g.box(f, 0, 0.95, -T, W, 1.12, 0, 32);
    for (const x of [0, cx - 0.18, W - 0.36]) slab(x, x + 0.36, 0.25, 0.95, u.wall);
    const bc = u.house?.rail ?? (k === 'late' ? mixHex(u.accent, u.trim, 0.4) : u.trim);
    m(j, 'plaster', bc);
    const n = Math.round(W / 0.3);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * W) / n; if (x < 0.45 || x > W - 0.45 || Math.abs(x - cx) < 0.28) continue;
      stand(j, d, () => g.box(f, x - 0.03, 0.25, -0.15, x + 0.03, 0.95, -0.1, 1 | 2 | 4 | 8));
      if (d) { dm(d, 'plaster', bc); baluster(d, f, x, 0.25, -0.125, 0.7, 0.06); }
    }
    for (const x of [0.18, cx, W - 0.18]) {
      const p = at(f, x, 1.12, -0.12); m(j, 'plaster', u.trim);
      if (j.q > 1) stand(j, d, () => g.blob(p[0], p[1] + 0.2, p[2], 0.1, 0.16, 0.1, 6));
      if (d) { dm(d, 'plaster', u.trim); urn(d, f, x, 1.12, -0.12, 1.1); }
    }
    if (d) { dm(d, 'plaster', u.trim); mould(d, f, 0, W, 0.93, COURSE, 0, true, 0.8); }
  } else if (c === 'stepped' && u.house) {
    // plain stepped gable edged in the accent colour
    const a = W * 0.36, b = W * 0.22, col = u.house.panel ?? u.wall;
    const pts: Vec2[] = [[0, 0], [W, 0], [W, 0.5], [cx + a, 0.5], [cx + a, 1.0], [cx + b, 1.0], [cx + b, 1.4], [cx - b, 1.4], [cx - b, 1.0], [cx - a, 1.0], [cx - a, 0.5], [0, 0.5]];
    outline(pts, col);
    if (j.q) {
      m(j, 'plaster', u.house.panel ? u.trim : u.accent);
      for (let i = 2; i < pts.length; i++) { const [p0, q0] = pts[i], [p1, q1] = pts[(i + 1) % pts.length]; if (q0 === 0 || q1 === 0) continue; g.box(f, Math.min(p0, p1) - 0.05, Math.min(q0, q1) - 0.05, -0.3, Math.max(p0, p1) + 0.05, Math.max(q0, q1) + 0.05, 0.06, 61); }
      m(j, 'plaster', u.trim); for (const x of [0, W - 0.36]) g.box(f, x, 0, -0.36, x + 0.36, 1.0, 0.12, 63);
    }
  } else if (c === 'stepped') {
    const a = W * 0.3;
    outline([[0, 0], [W, 0], [W, 0.8], [cx + a, 0.8], [cx + a, 1.3], [cx + a * 0.5, 1.3], [cx + a * 0.5, 1.8], [cx - a * 0.5, 1.8], [cx - a * 0.5, 1.3], [cx - a, 1.3], [cx - a, 0.8], [0, 0.8]], u.wall);
    if (j.q) {
      m(j, 'plaster', u.accent);
      for (const o of [-0.22, 0, 0.22]) post(g, f, cx + o - 0.05, cx + o + 0.05, 0.85, o ? 1.6 : 1.95, 0.12);
      band(g, f, 0, W, 0.68, 0.8, 0.1);
      g.sign(f, cx - 0.6, 0.25, cx + 0.6, 0.62, 0.03, { text: String(1928 + (u.seed % 18)), bg: u.trim, fg: shadeHex(u.accent, 0.6), glow: 0, face: 'sans' });
      if (u.seed % 2) { const p = at(f, cx, 1.6, -0.12); m(j, 'metal', '#8a8a88'); g.cyl(p[0], p[1], p[2], 0.04, 2.6, 4); }
      if (d) {
        dm(d, 'plaster', u.trim);
        for (const [hw, hh] of [[a, 1.3], [a * 0.5, 1.8]]) bevelBox(d, f, cx - hw - 0.05, hh - 0.1, -0.3, cx + hw + 0.05, hh + 0.03, 0.07, { bevel: 0.02, faces: 63 });
        panelFrame(d, f, cx - 0.66, 0.2, cx + 0.66, 0.66, 0.05, 0.05);
        dm(d, 'plaster', u.accent); for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) { const x0 = sg < 0 ? 0.3 : cx + a + 0.1, x1 = sg < 0 ? cx - a - 0.1 : W - 0.3; if (x1 - x0 > 0.2) d.box(f, x0, 0.2 + i * 0.14, 0, x1, 0.26 + i * 0.14, 0.04, 33); }
      }
    }
  } else if (c === 'pediment') {
    const a = Math.min(W * 0.42, 3), n = j.q ? 8 : 3, tri = u.house ? true : u.seed % 2 === 1;
    if (tri) outline([[0, 0], [W, 0], [W, 0.7], [cx + a, 0.7], [cx, 1.9], [cx - a, 0.7], [0, 0.7]], u.wall);
    else outline([[0, 0], [W, 0], [W, 0.75], ...arc(cx, 0.75, a, n, 1.0), [0, 0.75]], u.wall);
    if (j.q) {
      course(j, f, 0, W, 0.55, u.trim, false);
      m(j, 'plaster', u.trim);
      stand(j, d, () => { if (!tri) ring(g, f, cx, 0.75, a - 0.12, 0.12, 0.03, n, 0.88); else { bar(g, f, cx - a, 0.68, cx, 1.86, 0.1, 0.03); bar(g, f, cx, 1.86, cx + a, 0.68, 0.1, 0.03); } });
      m(j, 'plaster', u.accent); stand(j, d, () => disc(g, f, cx, 1.12, 0.22, 0.02, 8));
      for (const x of [0, W - 0.35]) slab(x, x + 0.35, 0.7, 1.2, u.trim);
      if (d) {
        dm(d, 'plaster', u.trim);
        if (!tri) archivolt(d, f, cx, 0.75, a - 0.14, 0.86, 0.15, 0, 0.1, 12); else { bar(d, f, cx - a, 0.68, cx, 1.86, 0.13, 0.1, 0.1); bar(d, f, cx, 1.86, cx + a, 0.68, 0.13, 0.1, 0.1); }
        for (const x of [0.18, W - 0.18]) urn(d, f, x, 1.2, -0.12);
        dm(d, 'plaster', u.accent); rosette(d, f, cx, 1.12, 0.26, 0.025);
        dm(d, 'plaster', mixHex(u.accent, u.wall, 0.5)); boss(d, f, 0.6, 0.15, W - 0.6, 0.45, 0, 0.03, 0.05);
      }
    }
  } else {
    slab(0, W, 0, base, u.wall);
    if (j.q) {
      m(j, 'plaster', u.trim); g.box(f, 0, base - 0.14, -0.3, W, base + 0.04, 0.08, 1 | 16 | 32 | 2);
      if (u.ornament > 0.3 && k !== 'modern') {
        m(j, 'plaster', mixHex(u.accent, u.wall, 0.5)); g.rect(f, 0.5, 0.25, W - 0.5, base - 0.3, 0.012);
        if (d) { dm(d, 'plaster', u.trim); panelFrame(d, f, 0.45, 0.2, W - 0.45, base - 0.25, 0.06, 0.05); for (const x of [0.2, W - 0.2]) bevelBox(d, f, x - 0.18, 0, 0, x + 0.18, base - 0.14, 0.08, { bevel: 0.02, faces: 13 }); }
      }
      if (d) { dm(d, 'plaster', u.trim); mould(d, f, 0, W, base - 0.2, COURSE, 0, true, 1.1); }
    }
  }
  if (u.house?.crest && j.q && f.nx * j.L.front.n[0] + f.nz * j.L.front.n[1] > 0.9) letters(g, f, 0.6, 0.12, W - 0.6, 0.62, 0.1, u.house.crest, u.house.upperInk ?? '#3a3a3a', 0.2, u.house.face ?? 'serif', undefined, false, true);
  const label = j.part.p.label;
  if (label && j.q && W > 3) g.sign(f, 0.5, 0.2, W - 0.5, 0.7, 0.08, { text: label, bg: u.trim, fg: '#3a302a', glow: 0.4, face: 'serif' });
}
