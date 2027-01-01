// Overlapping shell roofs, the curtain walls beneath them and the faceted ends.
import type { Surface, Vec2 } from '../../_kit/kit';
import { AMBER, WHITE, chain, cladding, curtain, downlight, ledLine, letters, louvre, panel, spill, strip, uplight, type Ctx } from './facade';
import { CLAD, CLAD_FULL, DROP, HOSE_WALL, L, LEAN, PORTALS, PORTAL_H, RIDGE_O, ROOF_T, ROOMS, SHELLS, SOUTH_BASE_LINE, VENT_BAY, endLine, leadS, lerp, offsetLine, roofY, tailS, underY, type Room, type Shell } from './layout';
import { DOWN, UP, at, face, fn, type Face, type Mesh, type P } from './mesh';

/** Where each shell's enclosure starts and ends along s at o. */
const inset = 2.2;
export const startS = (sh: Shell, o: number) => (sh.end ? (o < 3 ? endLine(sh.end)[sh.end < 0 ? 0 : endLine(1).length - 1][0] : endLine(sh.end)[sh.end < 0 ? endLine(-1).length - 1 : 0][0]) : leadS(sh, o) + inset);
export const stopS = (sh: Shell, o: number) => (sh === SHELLS[2] ? -19 : sh === SHELLS[3] ? 21 : tailS(sh, o) - 0.8);
/** Height of the enclosure's roof underside at (s, o). */
export function ceilAt(s: number, o: number): number {
  let y = 0;
  for (const sh of SHELLS) {
    const a = sh.end ? -sh.dir * 200 : startS(sh, o), b = stopS(sh, o);
    if ((s - a) * sh.dir >= -0.01 && (b - s) * sh.dir >= -0.01) y = Math.max(y, underY(sh, s, o));
  }
  return y;
}

const os = (n: number) => {
  // Samples across the roof, keeping one on the ridge.
  const k = Math.round(n * 0.46), out: number[] = [];
  for (let i = 0; i < k; i++) out.push(lerp(L.roofW, RIDGE_O, i / k));
  for (let i = 0; i <= n - k; i++) out.push(lerp(RIDGE_O, L.roofE, i / (n - k)));
  return out;
};

function roof(c: Ctx, sh: Shell) {
  const { m, M } = c, nu = m.pick(16, 8, 3), nv = m.pick(16, 8, 4), O = os(nv);
  const pt = (u: number, v: number, dy = 0): P => {
    const o = O[Math.round(v * nv)], s = lerp(leadS(sh, o), tailS(sh, o), u);
    return [s, roofY(sh, s, o) + dy, o];
  };
  const uv = (p: P): Vec2 => [p[0], p[2]];
  // Two halves so the ridge stays crisp.
  const k = O.indexOf(RIDGE_O);
  for (const [i0, i1] of [[0, k], [k, nv]]) {
    const g = (dy: number) => (u: number, v: number) => pt(u, lerp(i0, i1, v) / nv, dy);
    m.with({ phase: (x, _y, z) => Math.abs(x - leadS(sh, z)) + 0.01 }, () => m.patch(M.roof, nu, i1 - i0, g(0), UP, uv));
    m.patch(M.soffit, nu, i1 - i0, g(-ROOF_T), DOWN, uv);
  }
  // Gutter line inset from the eaves and the leading edge.
  if (m.lod < 2) {
    const g0 = L.roofW + 3.4, g1 = L.roofE - 3.4, back = sh.end ? 6.5 : 4.5, gw = 0.22;
    const G = (s: number, o: number): P => [s, roofY(sh, s, o) + 0.06, o];
    const head = (o: number) => leadS(sh, o) + sh.dir * back;
    for (const o of [g0, g1]) m.patch(M.gutter, nu, 1, (u, v) => G(lerp(head(o), tailS(sh, o) - sh.dir * 0.5, u), o + (v - 0.5) * gw), UP, uv);
    const cross = [g0, ...O.filter((o) => o > g0 + 0.5 && o < g1 - 0.5), g1];
    m.patch(M.gutter, cross.length - 1, 1, (u, v) => { const o = cross[Math.round(u * (cross.length - 1))]; return G(head(o) + sh.dir * v * gw, o); }, UP, uv);
  }
  const edge = (n: number, f: (t: number) => P, out: (p: P) => P, lit: boolean) => {
    const pts = Array.from({ length: n + 1 }, (_, i) => f(i / n));
    const lo = (p: P, d: number): P => [p[0], p[1] - d, p[2]];
    m.patch(lit ? M.fasciaLit : M.fascia, n, 1, (u, v) => lo(pts[Math.round(u * n)], ROOF_T * (1 - v)), out);
    if (lit) ledLine(c, pts.map((p): P => { const d = out(p); return [p[0] + d[0] * 0.04, p[1] - ROOF_T + 0.1, p[2] + d[2] * 0.04]; }), out);
  };
  const along = (side: number) => (t: number) => pt(t, side);
  edge(nu, along(0), () => [0, 0, -1], true);
  edge(nu, along(1), () => [0, 0, 1], true);
  edge(nv, (t) => pt(0, t), () => [-sh.dir, 0, 0], true);
  edge(nv, (t) => pt(1, t), () => [sh.dir, 0, 0], false);

  // Separate downlights under the eaves.
  const len = Math.abs(tailS(sh, L.glassW) - leadS(sh, L.glassW));
  for (const [o, sg] of [[L.glassW - 1.3, 1], [L.glassE + 0.9, -1]]) {
    const a = leadS(sh, o) + sh.dir * 3, n = Math.floor((len - 6) / 6.5);
    for (let i = 0; i <= n; i++) {
      const s = a + sh.dir * i * 6.5, y = underY(sh, s, o);
      if (ceilAt(s, o + sg * 1.5) > y + 0.5) continue;
      downlight(c, [s, y, o], { i: 0.55, reach: 4.5, range: 13, cone: 44, dir: [0, -1, sg * 0.35], halo: 0.8, soft: true });
    }
  }
}

/** Upper wall along one side of a shell, with openings for modelled rooms. */
function sideWall(c: Ctx, sh: Shell, o: number, s0: number, s1: number, y0: number, seed: number) {
  const { m, M } = c;
  if (s1 - s0 < 0.3) return;
  const west = o < 0;
  const f = west ? face([s1, o], [s0, o], 0, 0, -s1) : face([s0, o], [s1, o], 0, 0, s0);
  const S = (u: number) => (west ? s1 - u : s0 + u);
  const top = (u: number) => underY(sh, S(u), o) + 0.1;
  const rooms = m.lod < 2 ? ROOMS.filter((r) => r.y !== undefined && (west ? r.o0 === o : r.o1 === o) && r.s0 >= s0 - 0.01 && r.s1 <= s1 + 0.01) : [];
  const glass = west ? M.glassUp : M.glassBay;
  const cuts = [s0, s1, ...rooms.flatMap((r) => [r.s0, r.s1])].sort((a, b) => a - b);
  m.with({ phase: seed }, () => {
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1];
      if (b - a < 0.05) continue;
      const [u0, u1] = west ? [s1 - b, s1 - a] : [a - s0, b - s0];
      const r: Room | undefined = rooms.find((q) => q.s0 === a && q.s1 === b);
      const band = 7.2;
      if (r && !m.near) {
        // Keep the modelled rooms lit from a distance.
        const y1 = r.y! + r.h!;
        panel(m, M.glassRoom, f, u0, u1, y0, y1);
        curtain(c, f, u0, u1, y1, top, { bay: 2.7, glass });
        continue;
      }
      curtain(c, f, u0, u1, y0, top, {
        glass, bay: 2.7, row: 1.2, grid: 0, heavy: 3, depth: 0.18,
        pane: (k, j, y) => {
          if (r && y >= r.y! - 0.01 && y + 1.2 <= r.y! + r.h! + 0.01) return M.clearUp;
          if (Math.abs(y - band) < 0.3 || (!west && j === 0 && k % 6 === 5)) return M.spandrel;
          return glass;
        },
      });
      if (r) spill(c, f, u0 + 0.5, u1 - 0.5, r.y! + 0.5, r.y! + r.h! - 0.5, 0.3, 2);
    }
  });
}

/** Clerestory under the raised leading edge of an inner shell. */
function clerestory(c: Ctx, sh: Shell, prev: Shell) {
  const { m, M } = c, n = m.pick(10, 5, 3);
  const pts: Vec2[] = Array.from({ length: n + 1 }, (_, i) => { const o = lerp(L.glassW, L.glassE, i / n); return [startS(sh, o), o]; });
  m.with({ phase: sh.lead * 0.1 }, () => chain(pts).forEach((f, i) => {
    const P0 = (u: number) => at(f, u, 0);
    const lo = (u: number) => { const p = P0(u); return underY(prev, p[0], p[2]); };
    const hi = (u: number) => { const p = P0(u); return underY(sh, p[0], p[2]) + 0.1; };
    const y = Math.min(lo(0), lo(f.L));
    if (m.near) curtain(c, f, 0, f.L, y, hi, { bay: 3, row: 1.2, grid: 0, open: i < n - 1, pane: (_, j) => (j === 0 ? M.spandrel : M.glassUp) });
    else panel(m, M.glassUp, f, 0, f.L, lo, hi);
  }));
}

function endWall(c: Ctx, sh: Shell) {
  const { m, M } = c, side = sh.end!, line = endLine(side);
  const south = side < 0;
  const faces = chain(line, south ? LEAN : 0.1, 3.6);
  // Mitred corners: stretch each face's ends with height.
  const mitre = (i: number, end: 0 | 1) => {
    const f = faces[i], g = faces[i + (end ? 1 : -1)];
    if (!g) return 0;
    const cs = f.n[0] * g.n[0] + f.n[1] * g.n[1];
    return Math.sqrt((1 - cs) / (1 + cs)) * f.lean;
  };
  const topAt = (f: Face, u: number) => {
    let y = 12;
    for (let k = 0; k < 3; k++) { const p = at(f, u, y); y = underY(sh, p[0], p[2]) + 0.15; }
    return y;
  };
  const litFace = south ? 2 : 1;
  faces.forEach((f, i) => {
    const row = 1.05, base = 3.6;
    const clear = m.near && i === litFace;
    m.with({ phase: 0.3 + i * 0.21 + side, glow: 0.5 }, () => curtain(c, f, 0, f.L, base, (u) => topAt(f, u), {
      bay: 3.0, row, depth: 0.16, heavy: 1, open: i < faces.length - 1,
      blades: (j) => (j >= 1 && j <= 5 ? (south ? 0.75 : 0.55) : 0),
      pane: (_, j) => (south && j < 2 ? M.void : clear && j >= 2 && j <= 4 ? M.clearUp : j === 2 || j === 6 ? M.spandrel : M.glassUp),
    }));
    if (south && m.near) for (let j = 0; j < 2; j++) louvre(c, f, 0, f.L, base + j * row + 0.06, base + (j + 1) * row - 0.06, 0.005, 0.17);
    if (clear) endRoom(c, f, base + 2 * row, base + 5 * row, i);
    // Downlights in the overhang.
    if (m.lod < 2) for (const t of [0.25, 0.75]) {
      const p = at(f, f.L * t, 12, 1.3);
      downlight(c, [p[0], underY(sh, p[0], p[2]), p[2]], { i: 0.5, reach: 3.5, range: 10, cone: 28, halo: 0.8 });
    }
  });
  if (south) southBase(c, line); else northBase(c, faces);
}

/** Shallow furnished room behind one end facet. */
function endRoom(c: Ctx, f: Face, y0: number, y1: number, i: number) {
  const { m, M } = c, g: Face = { ...f, lean: 0, o: [f.o[0] + f.n[0] * f.lean * (y0 - f.y0), f.o[1] + f.n[1] * f.lean * (y0 - f.y0)] };
  const D = 4.5, k = 1.6, W = f.L;
  const q = (u: number, y: number, d: number) => at(g, u, y, -d);
  const ring = (y: number): P[] => [at(f, 0, y), at(f, W, y), q(W - k, y, D), q(k, y, D)];
  const lo = ring(y0), hi = ring(y1);
  m.with({ glow: y0 > 3 ? 0.9 : 0.8, phase: y0 > 3 ? y0 : 0 }, () => {
    m.poly(M.inFloor, lo, UP); m.poly(y0 > 3 ? M.upCeil : M.inCeil, hi, DOWN);
    m.quad(M.inWalls[i % 4], lo[3], lo[2], hi[2], hi[3], fn(g));
    m.quad(M.inWalls[3], lo[0], lo[3], hi[3], hi[0], fn(g, 1, 0, 0.3));
    m.quad(M.inWalls[3], lo[1], lo[2], hi[2], hi[1], fn(g, -1, 0, 0.3));
    if (i % 2 === 0) {
      m.rect(M.inShelf, g, k + 0.4, W - k - 0.4, y0 + 1.1, y0 + 2.4, -(D - 0.05));
      m.fbox(M.inWood, g, k + 0.6, W - k - 0.6, y0, y0 + 1.05, -(D - 0.9), -(D - 1.4), 'd');
    } else {
      m.fbox(M.inSeat[i % 4], g, k + 0.3, W - k - 0.3, y0, y0 + 0.45, -D, -(D - 0.6), 'bd');
      m.fbox(M.inSeat[i % 4], g, k + 0.3, W - k - 0.3, y0 + 0.45, y0 + 1.1, -D, -(D - 0.18), 'bd');
      for (let u = k + 0.6; u < W - k - 1.4; u += 1.8) { m.fbox(M.inWood, g, u, u + 1.0, y0 + 1.4, y0 + 2.4, -D, -(D - 0.05), 'b'); m.rect(M.inSeat[(i + 1) % 4], g, u + 0.08, u + 0.92, y0 + 1.48, y0 + 2.32, -(D - 0.06)); }
    }
    for (let u = 1.2; u < W - 1; u += 1.6) m.fbox(M.inWood, g, u, u + 0.1, y1 - 0.3, y1, -D + 0.5, 0, 't');
    for (let u = 1.8; u < W - 1.5; u += 2.6) {
      const p = q(u, y0, 1.4);
      m.seat(p[0], y0, p[2], Math.atan2(-g.t[1], g.t[0]), (i + Math.round(u)) % 3);
      m.bulb(M.inLamp, [p[0], y1 - 0.8, p[2]], 0.16);
      m.box(M.inDark, p[0] - 0.01, p[0] + 0.01, y1 - 0.7, y1, p[2] - 0.01, p[2] + 0.01, 'td');
    }
  });
}

/** Horizontal slab following a polyline, from `inner` to `outer` offset. */
export function slabAlong(m: Mesh, top: Surface, under: Surface, edge: Surface, line: readonly Vec2[], inner: number, outer: number, y0: number, y1: number, taper = 0) {
  const A = offsetLine(line, inner), B = offsetLine(line, outer);
  if (taper) B[0] = offsetLine(line, taper)[0];
  for (let i = 0; i + 1 < line.length; i++) {
    const q = (p: Vec2, y: number): P => [p[0], y, p[1]];
    m.quad(top, q(A[i], y1), q(A[i + 1], y1), q(B[i + 1], y1), q(B[i], y1), UP);
    m.quad(under, q(A[i], y0), q(A[i + 1], y0), q(B[i + 1], y0), q(B[i], y0), DOWN);
    const f = face(B[i], B[i + 1]);
    m.rect(edge, f, 0, f.L, y0, y1);
  }
  for (const [i, j] of [[0, 1], [line.length - 1, line.length - 2]]) {
    const d: P = [B[i][0] - B[j][0], 0, B[i][1] - B[j][1]];
    m.quad(edge, [A[i][0], y0, A[i][1]], [B[i][0], y0, B[i][1]], [B[i][0], y1, B[i][1]], [A[i][0], y1, A[i][1]], d);
  }
}


function southBase(c: Ctx, line: Vec2[]) {
  const { m, M } = c;
  const ext: Vec2[] = [[line[0][0] + 0.01, line[0][1]], ...line.slice(1)];
  slabAlong(m, M.fascia, M.soffit, M.fascia, ext, -1.8, 2.3, 3.3, 3.62, 0.9);
  if (m.lod < 2) {
    const e = offsetLine(ext, 2.33); e[0] = offsetLine(ext, 0.93)[0];
    for (const f of chain(e)) m.rect(M.led, f, 0, f.L, 3.36, 3.42);
  }
  const base = chain(SOUTH_BASE_LINE);
  base.forEach((f, i) => {
    m.rect(M.pier, f, 0, f.L, -1.5, 3.3);
    if (m.near) {
      const n = Math.round(f.L / 1.8);
      for (let k = 1; k < n; k++) m.rect(M.groove, f, (k * f.L) / n - 0.02, (k * f.L) / n + 0.02, 0, 3.3, 0.01);
      m.rect(M.groove, f, 0, f.L, 1.6, 1.64, 0.01);
      if (i === 3) { m.fbox(M.dark, f, f.L / 2 - 1, f.L / 2 + 1, 0, 2.4, 0, 0.05, 'bd'); m.rect(M.steel, f, f.L / 2 - 0.01, f.L / 2 + 0.01, 0, 2.4, 0.06); }
      // Angled brackets carrying the slab.
      const nb = Math.max(1, Math.round(f.L / 5));
      for (let k = 0; k < nb; k++) {
        const u = ((k + 0.5) * f.L) / nb;
        m.fbox(M.pier, f, u - 0.4, u + 0.4, 0, 3.3, 0, 0.35, 'btd');
        const reach = i === 0 ? 2.1 : 2.8;
        for (const d of [-0.2, 0.2]) {
          // Tapered haunch.
          const pr: [number, number][] = [[1.8, 0.3], [3.3, 0.3], [3.3, reach], [3.05, reach]];
          const side3 = (o: number) => pr.map(([y, z]) => at(f, u + d + o, y, z));
          const A = side3(-0.07), B = side3(0.07);
          m.poly(M.frame, A, fn(f, -1, 0, 0)); m.poly(M.frame, B, fn(f, 1, 0, 0));
          m.quad(M.frame, A[0], B[0], B[3], A[3], fn(f, 0, -1, 1)); m.quad(M.frame, A[3], B[3], B[2], A[2], fn(f));
        }
      }
    }
    const nl = Math.max(1, Math.round(f.L / 3.2));
    for (let k = 0; k < nl; k++) downlight(c, at(f, ((k + 0.5) * f.L) / nl, 3.3, i === 0 ? 1.5 : 2.2), { i: 1.5, reach: 2.4, range: 7, cone: 32, halo: 1.2, share: k === 0 && i === 2 });
  });
  // Returns to the side walls.
  const a = SOUTH_BASE_LINE[0], b = SOUTH_BASE_LINE[SOUTH_BASE_LINE.length - 1];
  m.box(M.cladBlock, a[0] - 0.56, a[0] - 0.4, -1.5, 3.3, L.clad + 0.2, a[1], 'd');
  m.box(M.pier, b[0] - 0.3, b[0] + 1.6, -1.5, 3.62, L.shopE - 0.5, b[1] + 0.2, 'd');
  // Name on the slab edge of the bay-facing facet.
  const e = chain(offsetLine(ext, 2.3))[3];
  if (m.lod < 2) letters(c, 'ONE FULLERTON', 0.62, (u, y, d) => at(e, e.L / 2 + u, 3.66 + y, d - 0.3), 0.12);
}

function northBase(c: Ctx, faces: Face[]) {
  const { m, M } = c;
  faces.forEach((f0, i) => {
    const f: Face = { ...f0, lean: 0 };
    const clear = m.near && i < 3;
    curtain(c, f, 0, f.L, 0, 3.6, { bay: 3.0, row: 1.2, depth: 0.16, heavy: 1, open: i < faces.length - 1, glass: M.glassLow, pane: (_, j) => (clear ? M.clear : j === 2 ? M.spandrel : M.glassLow) });
    m.fbox(M.stone, f, 0, f.L, -1.5, 0.12, -0.2, 0.2, 'bd');
    if (clear) { endRoom(c, f, L.floor, 3.6, i + 1); spill(c, f, 0.5, f.L - 0.5, 0.4, 3, 0.8, 2.5); }
  });
  // Entrance canopy carrying the name.
  const line = endLine(1).slice(0, 4);
  slabAlong(m, M.fascia, M.soffit, M.fascia, line, -0.2, 2.6, 3.55, 3.85);
  for (const f of chain(line)) for (let u = 1.5; u < f.L; u += 3) downlight(c, at(f, u, 3.55, 1.6), { i: 2, reach: 2.8, range: 8, cone: 40, halo: 1.5 });
  const e = chain(offsetLine(line, 2.6))[1];
  if (m.lod < 2) letters(c, 'ONE FULLERTON', 0.95, (u, y, d) => at(e, e.L / 2 + u, 3.9 + y, d - 0.35), 0.18);
}

function roadSide(c: Ctx) {
  const { m, M } = c;
  const top = (s: number) => ceilAt(s, L.clad) + 0.15;
  CLAD.forEach(([s0, s1, h], ci) => {
    // Road-side faces run southward.
    const F = (a: number, b: number) => face([b, L.clad], [a, L.clad], 0, 0, -b);
    const full = CLAD_FULL.find(([a]) => a >= s0 && a < s1)!;
    const [a, b] = full[0] === s0 ? [full[1], s1] : [s0, full[0]];
    const f = F(a, b);
    const holes = PORTALS.filter(([p, q]) => p > a && q < b).map(([p, q]): [number, number, number] => [b - q, b - p, PORTAL_H]);
    cladding(c, f, 0, f.L, h, holes, ci + 1);
    // Coping.
    m.fbox(M.cladBlock, f, -0.05, f.L + 0.05, h - 0.02, h + 0.1, L.clad - L.glassW - 0.05, 0.08, 'b');
    m.fbox(M.cladBlock, f, 0, f.L, -1.5, h, L.clad - L.glassW - 0.05, -0.14, 'fbtd');
    const g = F(full[0], full[1]);
    cladding(c, g, 0, g.L, (u) => top(full[1] - u), [], ci + 5);
    for (const [u, sg] of [[0, -1], [g.L, 1]]) {
      const y = top(full[1] - u);
      m.quad(M.cladBlock, at(g, u, -1.5, -1.2), at(g, u, -1.5, 0), at(g, u, y, 0), at(g, u, y, -1.2), fn(g, sg, 0, 0));
    }
    if (m.lod < 2) {
      const n = Math.max(1, Math.round((b - a) / 9));
      for (let k = 0; k < n; k++) {
        const s = lerp(a, b, (k + 0.5) / n);
        if (!PORTALS.some(([p, q]) => s > p - 1.5 && s < q + 1.5)) uplight(c, [s, 0.6, L.clad - 0.62], [s, 5.5, L.clad + 0.6], 0.22, 3.5, 60, WHITE, true);
      }
    }
    // Broad fill from the street and the footway, so the wall between fittings stays readable.
    strip(c, [[s0 + 1, 3.2, L.clad - 3.5], [s1 - 1, 3.2, L.clad - 3.5]], 0.2, 3.5, [0, 0, 1]);
  });
  ventBay(c);
  dropOff(c);
}

/** Tall pale louvre in a metal frame, just past the south end of the cladding. */
function ventBay(c: Ctx) {
  const { m, M } = c, [s0, s1, h] = VENT_BAY;
  const f = face([s1, L.clad], [s0, L.clad], 0, 0, -s1), y0 = 1.2, e = 0.12;
  m.fbox(M.cladBlock, f, 0, f.L, -1.5, h, L.clad - L.glassW - 0.05, -0.14, 'fbtd');
  m.rect(M.cladBlock, f, 0, f.L, -1.5, y0);
  m.fbox(M.cladBlock, f, 0, f.L, h - 0.02, h + 0.1, L.clad - L.glassW - 0.05, 0.06, 'b');
  if (!m.near) { louvre(c, f, 0, f.L, y0, h, -0.02, 0.13, M.bladePale); return; }
  m.reveal(M.frame, f, e, f.L - e, y0 + e, h - e, -0.14, 0);
  m.fbox(M.frame, f, 0, f.L, y0, y0 + e, -0.14, 0.03);
  m.fbox(M.frame, f, 0, f.L, h - e, h, -0.14, 0.03);
  for (const u of [0, f.L - e]) m.fbox(M.frame, f, u, u + e, y0 + e, h - e, -0.14, 0.03, 'btd');
  louvre(c, f, e, f.L - e, y0 + e, h - e, -0.13, 0.12, M.bladePale, 2);
}

function dropOff(c: Ctx) {
  const { m, M } = c, { s0, s1, back } = DROP, H = PORTAL_H, w = L.clad;
  for (const [p, q] of PORTALS) {
    const f = face([q, w], [p, w]);
    m.reveal(M.cladBlock, f, 0, f.L, 0, H, -0.8, 0, 'd');
    if (m.near) {
      m.fbox(M.frame, f, -0.12, f.L + 0.12, H, H + 0.12, 0, 0.06);
      for (const u of [0.5, f.L - 0.5]) { m.post(M.steel, ...xz(at(f, u, 0, 0.5)), 0, 0.9, 0.09, 8, true); }
    }
  }
  if (m.lod === 2) { m.quad(M.void, [s0, 0, w + 3], [s1, 0, w + 3], [s1, H, w + 3], [s0, H, w + 3], [0, 0, -1]); return; }
  m.floor(M.asphalt, s0, s1, w, back, L.floor);
  m.floor(M.soffit, s0, s1, w + 0.8, back, H, true);
  m.quad(M.concrete, [s0, 0, w + 0.1], [s0, 0, back], [s0, H, back], [s0, H, w + 0.1], [1, 0, 0]);
  m.quad(M.concrete, [s1, 0, w + 0.1], [s1, 0, back], [s1, H, back], [s1, H, w + 0.1], [-1, 0, 0]);
  // Inner face of the front wall.
  const inner = face([s0, w + 0.8], [s1, w + 0.8]);
  const cuts = [s0, ...PORTALS.flat(), s1];
  for (let i = 0; i < cuts.length; i += 2) m.rect(M.concrete, inner, cuts[i] - s0, cuts[i + 1] - s0, 0, H);
  // Lobby front.
  const f = face([s1, back], [s0, back]);
  m.rect(M.concrete, f, 0, f.L, 3.6, H);
  m.box(M.stone, s0, s1, 0, 0.18, back - 1.6, back, 'e');
  m.with({ glow: 1.0, phase: 0.6 }, () => curtain(c, f, 0, f.L, 0.18, 3.6, { glass: M.glassLobby, row: 1.2, grid: 0, pane: (i) => (i % 5 === 4 ? M.spandrel : M.glassLobby) }));
  spill(c, f, 3, f.L - 3, 0.5, 3.2, 0.5, 2.5, AMBER);
  if (m.near) {
    // Hose cabinets on the wall between the portals.
    const wall = face([HOSE_WALL[1], w], [HOSE_WALL[0], w]);
    for (let i = 0; i < 5; i++) {
      const u = 1.6 + i * 0.85, y1 = 1.5, y0 = i === 4 ? 0.55 : 0.85;
      m.fbox(M.red, wall, u, u + 0.7, y0, y1, 0, 0.06, 'b');
      m.rect(M.dark, wall, u + 0.13, u + 0.57, y0 + 0.13, y1 - 0.13, 0.07);
      for (let k = 0; k < 3; k++) m.rect(M.frame, wall, u + 0.22, u + 0.48 - k * 0.05, y1 - 0.25 - k * 0.09, y1 - 0.21 - k * 0.09, 0.08);
    }
    m.floor(M.paint, s0 + 2, s1 - 2, back - 1.9, back - 1.78, L.floor + 0.01);
    for (let s = s0 + 3; s < s1 - 3; s += 3) m.floor(M.white, s, s + 1.5, -5.6, -5.5, L.floor + 0.01);
    for (const s of [-50.5, -44.5]) m.box(M.concrete, s - 0.35, s + 0.35, 0, H, -6.2, -5.5, 'td');
  }
  for (let s = s0 + 2.5; s < s1 - 1; s += 4.2) for (const o of [-7, -3.8]) downlight(c, [s, H, o], { i: 1.0, reach: 3.5, range: 9, cone: 38, halo: 1.0, color: WHITE });
}
const xz = (p: P): [number, number] => [p[0], p[2]];

export function shells(c: Ctx) {
  const { m, M } = c;
  SHELLS.forEach((sh, i) => {
    roof(c, sh);
    if (sh.end) endWall(c, sh); else clerestory(c, sh, SHELLS[i - 1]);
    const next = SHELLS[i + 1] && SHELLS[i + 1].dir === sh.dir ? SHELLS[i + 1] : undefined;
    for (const o of [L.glassW, L.glassE]) {
      let a = startS(sh, o), b = next ? startS(next, o) : stopS(sh, o);
      if (a > b) [a, b] = [b, a];
      if (o > 0) { sideWall(c, sh, o, a, b, L.slab, i * 0.7 + 0.2); continue; }
      // Split at cladding changes.
      const cuts = [a, b, ...CLAD.flatMap((k) => [k[0], k[1]]), ...CLAD_FULL.flat()].filter((s) => s >= a && s <= b).sort((x, y) => x - y);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const mid = (cuts[k] + cuts[k + 1]) / 2;
        if (CLAD_FULL.some(([p, q]) => mid > p && mid < q)) continue;
        const cl = CLAD.find(([p, q]) => mid > p && mid < q);
        sideWall(c, sh, o, cuts[k], cuts[k + 1], cl ? cl[2] : 3.6, i * 0.7 + 0.5);
      }
    }
  });
  roadSide(c);
  // Walls closing the inner ends of the shells toward the drum.
  for (const [s, sg] of [[-19, 1], [21, -1]]) {
    const f = sg > 0 ? face([s, L.glassE], [s, L.clad]) : face([s, L.clad], [s, L.glassE]);
    const sh = sg > 0 ? SHELLS[2] : SHELLS[3];
    const top = (u: number) => underY(sh, s, at(f, u, 0)[2]) + 0.1;
    curtain(c, f, 0, f.L, L.slab, top, { bay: 3, row: 1.2, grid: 0, pane: (_, j) => (j % 2 ? M.glassUp : M.spandrel) });
  }
}
