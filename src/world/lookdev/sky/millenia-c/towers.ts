// Modelled shells of both towers at three levels of detail.
import { CELL_AT, CENT_PLAN, CENTENNIAL as C, COLOURS, K, MILLENIA as M, OPEN } from './fit';
import { lin, Mesh, Wall } from './mesh';
import type { Surf, V2, V3 } from './mesh';

export const ORIGIN: V2 = [811, -1108];

const col = Object.fromEntries(Object.entries(COLOURS).map(([k, v]) => [k, lin(v)])) as Record<keyof typeof COLOURS, V3>;
const scale = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

/** Night wash on the stone, relative to LOOK.wash. */
const WASH: V3 = [1.0, 0.9, 0.79];
const CWASH: V3 = [0.95, 0.93, 0.95];

function placer(centre: V2, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle), ox = centre[0] - ORIGIN[0], oz = centre[1] - ORIGIN[1];
  return (u: number, v: number): V2 => [ox + u * c - v * s, oz + u * s + v * c];
}

/** Walls around a ring, each running left to right seen from outside. */
function ringWalls(m: Mesh, ring: V2[], y: number) {
  let area = 0; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; });
  // With +z down the map, a clockwise ring on screen (positive area in x/z) needs reversing.
  const r = area > 0 ? [...ring].reverse() : ring;
  return r.map((a, i) => Wall.between(m, a, r[(i + 1) % r.length], y));
}

/** A grid of windows; at LOD0 each opening is cut into the wall. */
function gridWall(w: Wall, s0: number, h0: number, nx: number, ny: number, cw: number, ch: number, f: Surf, open: { r: number[]; depth: number }, cut: boolean, cx0 = 0, cy0 = 0) {
  const map = (s: number, h: number): V2 => [cx0 + (s - s0) / cw, cy0 + (h - h0) / ch];
  if (!cut) { w.rect(s0, h0, s0 + nx * cw, h0 + ny * ch, 0, f, map); return; }
  const [x0, y0, x1, y1] = open.r, D = open.depth;
  const wall: Surf = { ...f, kind: K.plain }, rev: Surf = { ...wall, ao: 0.7, lit: scale(WASH, 0.55) }, pane: Surf = { ...f, kind: f.kind === K.hood ? K.centPane : K.pane };
  // Spandrels sit a little back from the piers and catch less uplight.
  const back = 0.05, span: Surf = { ...wall, ao: 0.94, lit: scale(WASH, 0.92) }, pier: Surf = { ...wall, lit: scale(WASH, 1.05) };
  for (let i = 0; i <= nx; i++) {
    const sb = s0 + i * cw, sa = i === 0 ? s0 : sb - (1 - x1) * cw, se = i === nx ? sb : sb + x0 * cw;
    w.rect(sa, h0, se, h0 + ny * ch, 0, pier);
    const A = (s: number, h: number, d: number) => w.at(s, h, d), hT = h0 + ny * ch;
    if (i < nx) w.m.face([A(se, h0, 0), A(se, h0, -back), A(se, hT, -back), A(se, hT, 0)], w.dir(1, 0, 0), span);
    if (i > 0) w.m.face([A(sa, h0, 0), A(sa, h0, -back), A(sa, hT, -back), A(sa, hT, 0)], w.dir(-1, 0, 0), span);
  }
  for (let j = 0; j < ny; j++) {
    const hb = h0 + j * ch, ha = hb + y0 * ch, ht = hb + y1 * ch, he = hb + ch;
    for (let i = 0; i < nx; i++) {
      const sb = s0 + i * cw, sa = sb + x0 * cw, se = sb + x1 * cw;
      w.rect(sa, hb, se, ha, -back, span);
      w.rect(sa, ht, se, he, -back, span);
      w.rect(sa, ha, se, ht, -D, pane, map);
      const A = (s: number, h: number, d: number) => w.at(s, h, d);
      w.m.face([A(sa, ha, 0), A(sa, ha, -D), A(sa, ht, -D), A(sa, ht, 0)], w.dir(1, 0, 0), rev);
      w.m.face([A(se, ha, 0), A(se, ha, -D), A(se, ht, -D), A(se, ht, 0)], w.dir(-1, 0, 0), rev);
      w.m.face([A(sa, ha, -back), A(se, ha, -back), A(se, ha, -D), A(sa, ha, -D)], [0, 1, 0], rev);
      w.m.face([A(sa, ht, -back), A(se, ht, -back), A(se, ht, -D), A(sa, ht, -D)], [0, -1, 0], { ...rev, ao: 0.55 });
    }
  }
}

const shift = (w: Wall, d: number, s = 0) => new Wall(w.m, w.at(s, 0, d), w.t, w.len - s);

export function millenia(m: Mesh, ground: number, lod: number) {
  const P = placer(M.centre, M.angle), H = M.half, W = 2 * H, F = M.floor;
  const bay = (W - 2 * M.corner) / M.bays;
  const ring = (h: number): V2[] => [P(-h, -h), P(h, -h), P(h, h), P(-h, h)];
  const walls = ringWalls(m, ring(H), ground);
  const y0 = M.base, y1 = y0 + M.lower * F, y2 = y1 + M.upper * F, y3 = y2 + F + 1.2;
  const stone: Surf = { kind: K.plain, col: col.stone, lit: WASH };
  const side: Surf = { ...stone, ao: 0.8, lit: scale(WASH, 0.7) };
  const cut = lod === 0;

  // Colonnade: paired round piers under each face and a recessed glazed lobby.
  const inset = 7, plinth: Surf = { kind: K.plain, col: col.plinth, lit: scale(WASH, 0.5) };
  m.cap(ring(H), ground + y0, false, { ...stone, ao: 0.6, lit: scale(WASH, 0.6) });
  ringWalls(m, ring(H - inset), ground).forEach((w) => {
    const n = 8; w.rect(0, -3, w.len, y0, 0, { kind: K.lobby, col: col.dark, a: w.len / n, b: y0 / 2, c: 0, ao: 0.7 }, (s, h) => [s / (w.len / n), h / (y0 / 2)]);
  });
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = P(u * (H - 5), v * (H - 5)); m.cyl(p[0], p[1], 4.2, ground - 3, ground + y0, [16, 10, 6][lod], plinth); }

  const pA = M.corner + bay, pB = W - pA; // central panel
  const proj = 1.0, slotW = 1.1, slotD = 2.2;

  walls.forEach((w, fi) => {
    const off = fi * CELL_AT.milleniaFace;
    const grid: Surf = { kind: K.grid, col: col.stone, a: bay, b: F, c: off, lit: WASH };
    const wide: Surf = { ...grid, kind: K.wide, a: M.corner };
    // Lower shaft: wide corner windows, two projecting bays each side, nine between.
    gridWall(w, 0, y0, 1, M.lower, M.corner, F, wide, OPEN.wide, cut, 0, 0);
    gridWall(w, W - M.corner, y0, 1, M.lower, M.corner, F, wide, OPEN.wide, cut, 14, 0);
    const step = lod < 2 ? 0.6 : 0;
    for (const [b0, nb, d] of [[0, 2, step], [2, 9, 0], [11, 2, step]]) {
      const s = M.corner + b0 * bay;
      gridWall(shift(w, d), s, y0, nb, M.lower, bay, F, d ? { ...grid, lit: scale(WASH, 1.15) } : { ...grid, ao: 0.95, lit: scale(WASH, 0.92) }, OPEN.grid, cut, b0 + 1, 0);
    }
    if (step) {
      for (const [s, dir] of [[M.corner + 2 * bay, 1], [M.corner + 11 * bay, -1], [M.corner, -1], [W - M.corner, 1]])
        m.face([w.at(s, y0, 0), w.at(s, y0, step), w.at(s, y1, step), w.at(s, y1, 0)], w.dir(dir, 0, 0), side);
      for (const s of [M.corner, M.corner + 11 * bay]) m.face([w.at(s, y0, 0), w.at(s + 2 * bay, y0, 0), w.at(s + 2 * bay, y0, step), w.at(s, y0, step)], [0, -1, 0], side);
      for (const s of [M.corner, M.corner + 11 * bay]) m.face([w.at(s, y1, 0), w.at(s + 2 * bay, y1, 0), w.at(s + 2 * bay, y1, step), w.at(s, y1, step)], [0, 1, 0], side);
    }
    if (lod < 2) w.box(0, y0 - 1.0, -1, W, y0, 0.15, stone, 'fb');

    // Upper shaft: framed central panel.
    const pw = shift(w, proj);
    gridWall(pw, pA, y1, 11, M.upper, bay, F, grid, OPEN.grid, cut, 2, M.lower);
    const rb = (pB - pA - 1.6) / 22;
    pw.rect(pA, y2, pA + 0.8, y3, 0, stone); pw.rect(pB - 0.8, y2, pB, y3, 0, stone);
    pw.rect(pA + 0.8, y2 + F, pB - 0.8, y3, 0, stone);
    gridWall(pw, pA + 0.8, y2, 22, 1, rb, F, { ...grid, kind: K.ribbon, a: rb }, OPEN.ribbon, false, 0, M.lower + M.upper);
    w.box(pA, y1, -slotD, pB, y3, proj, side, 'lrtb');
    if (lod < 2) {
      // Projecting sill under the ribbon and a lip on the frame.
      pw.box(pA + 0.8, y2 + F * 0.18 - 0.25, 0, pB - 0.8, y2 + F * 0.18, 0.35, stone, 'ftb');
      for (const s of [pA, pB - 0.45]) pw.box(s, y1, 0, s + 0.45, y3 - 0.5, 0.3, stone, 'flr');
      pw.box(pA, y3 - 0.5, 0, pB, y3, 0.25, stone, 'ftb');
    }
    // Recessed glazed slots beside the panel.
    const slot: Surf = { kind: K.slot, col: col.dark, a: slotW, b: F, c: off, ao: 0.6 };
    for (const s of [pA - slotW, pB]) {
      w.rect(s, y1, s + slotW, y2, -slotD, slot, (a, h) => [(a - s) / slotW + 15, (h - y0) / F]);
      w.rect(s, y2, s + slotW, y3, -slotD, { ...side, ao: 0.5 });
      m.face([w.at(s, y1, -slotD), w.at(s + slotW, y1, -slotD), w.at(s + slotW, y1, 0), w.at(s, y1, 0)], [0, 1, 0], side);
    }
  });

  // Faceted glazed corners of the upper shaft.
  const cw = pA - slotW; // extent of the corner along each face
  const facets = lod === 2 ? 3 : 5;
  walls.forEach((w, fi) => {
    // Corner at the right end of this wall and the left end of the next.
    const pts: V2[] = [];
    const R = cw - 0.6;
    const local: V2[] = [[W - cw, 0.3]];
    for (let i = 0; i <= facets - 2; i++) {
      const a = (i / (facets - 2)) * Math.PI / 2;
      local.push([W - 0.3 - R + Math.sin(a) * (R + 0.6) * 1.0 + 0.0, -0.3 - R + Math.cos(a) * (R + 0.6)]);
    }
    local.push([W + 0.3, -cw]);
    // Keep the first and last facet square to the faces.
    local[1] = [W - cw + 1.6, 0.5]; local[local.length - 2] = [W + 0.5, -cw + 1.6];
    for (const [s, d] of local) { const q = w.at(s, 0, d); pts.push([q[0], q[2]]); }
    const off = fi * CELL_AT.milleniaFace;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const f = Wall.between(m, pts[i], pts[i + 1], ground);
      const n = Math.max(1, Math.round(f.len / 1.5)), cwid = f.len / n, a0 = acc;
      f.rect(0, y1, f.len, y2, 0, { kind: K.corner, col: col.band, a: cwid, b: F, c: off, lit: WASH }, (s, h) => [a0 + s / cwid, (h - y1) / F]);
      acc += n;
      if (lod < 2) {
        f.box(-0.05, y1 - 0.5, -0.6, f.len + 0.05, y1, 0.12, { kind: K.metal, col: col.band, lit: WASH }, 'fb');
        f.box(-0.05, y2, -0.6, f.len + 0.05, y2 + 0.5, 0.12, { kind: K.metal, col: col.band, lit: WASH }, 'ft');
      }
      if (lod === 0) {
        for (let j = 0; j < M.upper; j++) f.box(-0.03, y1 + j * F, 0, f.len + 0.03, y1 + j * F + 0.34 * F, 0.1, { kind: K.metal, col: col.band, lit: [6, 5.9, 6.4] }, 'ftb');
        for (let k = 0; k <= n; k++) f.box(k * cwid - 0.08, y1, 0, k * cwid + 0.08, y2, 0.16, { kind: K.metal, col: col.mullion, lit: WASH }, 'flr');
      }
    }
    // Returns into the slots and the ledge under the corner.
    const A = w.at(W - cw, 0, -slotD), B = w.at(W + slotD, 0, -cw);
    const sideS: Surf = { kind: K.metal, col: col.band, ao: 0.7, lit: scale(WASH, 0.7) };
    const ret = (a: V2, b: V3, o: V3) => m.face([[a[0], ground + y1, a[1]], [b[0], ground + y1, b[2]], [b[0], ground + y2, b[2]], [a[0], ground + y2, a[1]]], o, sideS);
    ret(pts[0], A, w.dir(-1, 0, 0)); ret(pts[pts.length - 1], B, w.dir(0, 0, -1));
    m.cap([...pts, [B[0], B[2]], [A[0], A[2]]], ground + y1, true, side);
    m.cap([...pts, [B[0], B[2]], [A[0], A[2]]], ground + y1 - (lod < 2 ? 0.5 : 0), false, side);
    m.cap([...pts, [B[0], B[2]], [A[0], A[2]]], ground + y2, true, side);
  });

  crown(m, walls, ground, y2, y3, pA, pB, lod);
}

/** Truncated pyramid with a notch over each central panel. */
function crown(m: Mesh, walls: Wall[], ground: number, y2: number, y3: number, pA: number, pB: number, lod: number) {
  const H = M.half, W = 2 * H, base = y2 + 0.4, top = M.top, hb = H - 0.2, ht = H * M.crownTop;
  const half = (y: number) => hb + (ht - hb) * ((y - base) / (top - base));
  const notchTop = y3 + 2.2, notchD = 3.2;
  const f: Surf = { kind: K.crown, col: col.crown, a: top - base, b: hb, c: ht };
  walls.forEach((w, fi) => {
    const g: Surf = { ...f, d: fi };
    // Point on this face: x across from the centre, y height.
    const at = (x: number, y: number, d = 0): V3 => w.at(H + x, y, half(y) - H + d);
    const uv = (x: number, y: number): V2 => [x, y - base];
    const q = (pts: V2[], d = 0, s = g) => m.quad(pts.map(([x, y]) => at(x, y, d)) as [V3, V3, V3, V3], pts.map(([x, y]) => uv(x, y)) as [V2, V2, V2, V2], s);
    const nx = pB - H + 0.6;
    // Chamfer the lower corners to follow the glazing.
    const ch = 3.2, chTop = base + 7;
    const edge = (y: number) => half(y) - (y < chTop ? ch * (1 - (y - base) / (chTop - base)) : 0);
    const levels = lod === 2 ? [base, chTop, notchTop, top] : [base, chTop, notchTop, ...Array.from({ length: 6 }, (_, i) => notchTop + ((top - notchTop) * (i + 1)) / 6)];
    for (let i = 0; i < levels.length - 1; i++) {
      const a = levels[i], b = levels[i + 1];
      if (b <= notchTop + 1e-6) {
        q([[-edge(a), a], [-nx, a], [-nx, b], [-edge(b), b]]);
        q([[nx, a], [edge(a), a], [edge(b), b], [nx, b]]);
      } else q([[-edge(a), a], [edge(a), a], [edge(b), b], [-edge(b), b]]);
    }
    // Chamfer between this face and the next.
    const n2 = walls[(fi + 1) % 4];
    const p0 = at(edge(base), base), p1 = n2.at(H - edge(base), base, hb - H), p2 = at(half(chTop), chTop);
    m.quad([p0, p1, p2, p2], [[0, 0], [ch * 1.4, 0], [ch * 0.7, chTop - base], [ch * 0.7, chTop - base]], g);
    // Notch: recessed back wall, cheeks and soffit.
    const back = -notchD - (half(base) - H) + 0.2;
    const B = (x: number, y: number) => w.at(H + x, y, back);
    const inner: Surf = { kind: K.plain, col: scale(col.stone, 0.8), ao: 0.55, lit: [0.5, 0.48, 0.45] };
    m.face([B(-nx, base), B(nx, base), B(nx, notchTop), B(-nx, notchTop)], w.n, inner);
    m.face([at(-nx, notchTop), at(nx, notchTop), B(nx, notchTop), B(-nx, notchTop)], [0, -1, 0], { ...inner, lit: [1.6, 1.55, 1.5] });
    for (const s of [-1, 1]) m.face([at(s * nx, base), at(s * nx, notchTop), B(s * nx, notchTop), B(s * nx, base)], w.dir(-s, 0, 0), inner);
    m.face([at(-nx, base), at(nx, base), B(nx, base), B(-nx, base)], [0, 1, 0], inner);
    // Soffit under the eaves.
    m.face([at(-edge(base), base), at(edge(base), base), w.at(W - 8, base, -8), w.at(8, base, -8)], [0, -1, 0], inner);
    if (lod < 2) {
      // Raised bands between the tiers.
      const rib: Surf = { kind: K.metal, col: col.crownRib, lit: [3.2, 3.15, 3.1] };
      for (let k = 1; k < M.crownBands + 1; k++) {
        const y = base + ((top - base) * k) / (M.crownBands + 0.6);
        if (y < notchTop + 0.5) continue;
        const e0 = half(y), e1 = half(y + 0.7);
        q([[-e0, y], [e0, y], [e1, y + 0.7], [-e1, y + 0.7]], 0.18, rib);
        m.face([at(-e0, y), at(e0, y), at(e0, y, 0.18), at(-e0, y, 0.18)], [0, -1, 0], rib);
      }
    }
    if (lod === 0) {
      const rib: Surf = { kind: K.metal, col: col.crownRib, lit: [2.2, 2.2, 2.2] };
      for (let x = -hb + 1.5; x < hb - 1; x += 3) {
        const yEnd = base + ((hb - Math.abs(x) - 0.3) / (hb - ht)) * (top - base);
        const ya = Math.abs(x) < nx + 0.3 ? notchTop : Math.abs(x) > hb - ch ? chTop : base, yb = Math.min(top, yEnd);
        if (yb - ya < 2) continue;
        q([[x - 0.1, ya], [x + 0.1, ya], [x + 0.1, yb], [x - 0.1, yb]], 0.14, rib);
      }
    }
  });
  const w = walls[0], c = (x: number, d: number): V2 => { const p = w.at(H + x, 0, d - H); return [p[0], p[2]]; };
  m.cap([c(-ht, ht), c(ht, ht), c(ht, -ht), c(-ht, -ht)], ground + top, true, { kind: K.plain, col: col.roof });
}

function bez(p: V2[], n: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    out.push([k.reduce((a, c, j) => a + c * p[j][0], 0), k.reduce((a, c, j) => a + c * p[j][1], 0)]);
  }
  return out;
}
const lengthOf = (p: V2[]) => p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
function resample(p: V2[], n: number): V2[] {
  const L = lengthOf(p), out: V2[] = [p[0]]; let i = 0, acc = 0;
  for (let k = 1; k < n; k++) {
    const target = (L * k) / n;
    for (;;) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); if (acc + l >= target || i === p.length - 2) { const t = (target - acc) / l; out.push([p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]); break; } acc += l; i++; }
  }
  out.push(p[p.length - 1]);
  return out;
}

export function centennial(m: Mesh, ground: number, lod: number) {
  const P = placer(C.centre, C.angle), F = C.floor, y0 = C.base, y1 = y0 + C.floors * F;
  const outline: V2[] = [];
  const wallS: Surf = { kind: K.plain, d: 1, col: col.centWall, lit: scale(CWASH, 0.4) };
  const pierS: Surf = { kind: K.plain, d: 1, col: col.centPier, lit: scale(CWASH, 0.45) };
  const hoodS: Surf = { kind: K.hoodSolid, col: col.hood, lit: scale(CWASH, 0.45) };

  for (const sgn of [1, -1]) {
    const T = (pts: V2[]) => pts.map(([u, v]) => P(u * sgn, v * sgn));
    // Going from -u to +u along +v runs left to right seen from outside.
    const off = CELL_AT.cent + (sgn > 0 ? 0 : 32);
    let cell = 0;
    const arc = (ctrl: V2[]) => {
      const dense = T(bez(ctrl, 64)), L = lengthOf(dense), nb = Math.round(L / C.bay), bw = L / nb;
      const per = lod === 0 ? 1 : lod === 1 ? 2 : 4, segs = Math.ceil(nb / per), pts = resample(dense, segs);
      const f: Surf = { kind: K.hood, col: col.hood, a: bw, b: F, c: off, lit: scale(CWASH, 0.45) };
      const nrm = pts.map((_, i): V3 => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(segs, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l]; });
      for (let i = 0; i < segs; i++) {
        const w = Wall.between(m, pts[i], pts[i + 1], ground), c0 = cell + (nb * i) / segs, c1 = cell + (nb * (i + 1)) / segs;
        const A = (s: number, h: number) => w.at(s, h, 0);
        if (lod === 0) {
          // Recessed pane behind a modelled hood and fin.
          w.rect(0, y0, w.len, y1, -0.1, { ...f, kind: K.centPane }, (s, h) => [c0 + ((c1 - c0) * s) / w.len, (h - y0) / F]);
          for (let j = 0; j < C.floors; j++) {
            const h = y0 + j * F, L0 = 0.12, L1 = w.len - 0.12, d = 0.75, hb = h + 0.1, ht = h + F * 0.42;
            const Q = (s: number, y: number, e: number) => w.at(s, y, e);
            // Solid hoods carry their cell so each can take its own night light.
            const hs: Surf = { ...hoodS, a: c0 + 0.5, b: j + 0.5, c: off, d: 2 };
            const H4 = (p: V3[]) => p.map((q): V2 => [((q[0] - w.o[0]) * w.t[0] + (q[2] - w.o[2]) * w.t[2]) / w.len, (q[1] - ground - h) / F]) as [V2, V2, V2, V2];
            const hood = (p: [V3, V3, V3, V3], o: V3, s: Surf) => m.face(p, o, s, H4(p));
            // Sloped hood front, its top and underside, and the fin that drops on the right.
            hood([Q(L0, hb + 0.3, d), Q(L1, hb, d), Q(L1, ht, d * 0.8), Q(L0, ht + 0.1, d * 0.8)], w.n, hs);
            hood([Q(L0, ht + 0.1, d * 0.8), Q(L1, ht, d * 0.8), Q(L1, ht + 0.2, -0.1), Q(L0, ht + 0.3, -0.1)], [0, 1, 0], hs);
            hood([Q(L0, hb + 0.3, d), Q(L1, hb, d), Q(L1, hb, -0.1), Q(L0, hb + 0.3, -0.1)], [0, -1, 0], { ...hs, ao: 0.6 });
            hood([Q(L1, hb - 1.0, -0.1), Q(L1, hb, d), Q(L1, ht, d * 0.8), Q(L1, ht + 0.6, -0.1)], w.t, { ...hs, ao: 0.85 });
            hood([Q(L1 - 0.15, hb - 1.0, -0.1), Q(L1 - 0.15, hb, d), Q(L1 - 0.15, ht, d * 0.8), Q(L1 - 0.15, ht + 0.6, -0.1)], w.dir(-1, 0, 0), { ...hs, ao: 0.8 });
            hood([Q(L0, hb + 0.3, -0.1), Q(L0, hb + 0.3, d), Q(L0, ht + 0.1, d * 0.8), Q(L0, ht + 0.3, -0.1)], w.dir(-1, 0, 0), { ...hs, ao: 0.85 });
          }
        } else {
          m.quad([A(0, y0), A(w.len, y0), A(w.len, y1), A(0, y1)], [[c0, 0], [c1, 0], [c1, C.floors], [c0, C.floors]], f, [nrm[i], nrm[i + 1], nrm[i + 1], nrm[i]]);
        }
      }
      if (lod === 1) {
        // Continuous fins and a few ledges carry the silhouette.
        const bp = resample(dense, nb);
        for (let i = 0; i < nb; i++) {
          const w = Wall.between(m, bp[i], bp[i + 1], ground);
          w.box(w.len - 0.14, y0, 0, w.len + 0.1, y1, 0.55, { ...hoodS, ao: 0.85 }, 'flr');
        }
        for (let i = 0; i < segs; i++) {
          const w = Wall.between(m, pts[i], pts[i + 1], ground), c0 = cell + (nb * i) / segs, c1 = cell + (nb * (i + 1)) / segs;
          for (let j = 0; j < C.floors; j++) {
            w.rect(0, y0 + j * F + 0.3, w.len, y0 + j * F + F * 0.4, 0.35, { ...hoodS, a: 0, b: j + 0.5, c: off, d: 1 }, (s, h) => [c0 + ((c1 - c0) * s) / w.len, (h - y0) / F - j]);
            w.box(0, y0 + j * F + 0.3, 0, w.len, y0 + j * F + F * 0.4, 0.35, hoodS, 't');
          }
        }
      }
      cell += nb;
    };
    arc(CENT_PLAN.arcA); arc(CENT_PLAN.arcB);
    const notch = T(CENT_PLAN.notch);
    for (let i = 0; i < notch.length - 1; i++) {
      const w = Wall.between(m, notch[i], notch[i + 1], ground), n = Math.max(1, Math.round(w.len / 2.5));
      if (i === 1 || i === 2) w.rect(0, y0, w.len, y1, 0, { kind: K.slot, col: col.dark, a: w.len / n, b: F, c: off, ao: 0.7, d: 1 }, (s, h) => [28 + (s / w.len) * n, (h - y0) / F]);
      else w.rect(0, y0, w.len, y1, 0, { ...wallS, ao: 0.75 });
    }
    // End wall: a grey pier, then the full-height dark glass slot.
    const end = T(CENT_PLAN.end);
    for (let i = 0; i < end.length - 1; i++) {
      const w = Wall.between(m, end[i], end[i + 1], ground);
      if (i < 2) { w.rect(0, y0, w.len, y1, 0, pierS); continue; }
      const n = Math.max(1, Math.round(w.len / 1.6));
      w.rect(0, y0, w.len, y1, 0, { kind: K.slot, col: col.dark, a: w.len / n, b: F, c: off, d: 1 }, (s, h) => [26 + (s / w.len) * n, (h - y0) / F]);
    }
    if (lod < 2) {
      const e = Wall.between(m, end[2], end[3], ground);
      e.box(0, y0, 0, 1.4, y1, 0.5, pierS, 'flr');
    }
    outline.push(...T(bez(CENT_PLAN.arcA, 10)).slice(0, -1), ...T(CENT_PLAN.notch).slice(0, -1), ...T(bez(CENT_PLAN.arcB, 10)).slice(0, -1), ...T(CENT_PLAN.end).slice(0, -1));
  }

  const roof: Surf = { kind: K.plain, col: col.roof };
  m.cap(outline, ground + y1, true, roof);
  m.cap(outline, ground + y0, false, { ...wallS, ao: 0.6 });

  // Crown screen: three open rows of panels around the roof, with plant inside.
  const screen = ringWalls(m, resample([...outline, outline[0]], [64, 48, 24][lod]).slice(0, -1), ground);
  const rows = 3, rh = (C.top - y1) / rows;
  let acc = 0;
  for (const w of screen) {
    const n = Math.max(1, Math.round(w.len / C.bay)), a0 = acc; acc += n;
    const f: Surf = { kind: K.screen, col: col.hood, a: w.len / n, b: rh, c: 0, lit: scale(CWASH, 0.5) };
    const map = (s: number, h: number): V2 => [a0 + (s / w.len) * n, (h - y1) / rh];
    if (lod === 2) { w.rect(0, y1, w.len, C.top, 0.3, f, map); continue; }
    for (let r = 0; r < rows; r++) for (let k = 0; k < n; k++) {
      const s0 = (k / n) * w.len, s1 = ((k + 1) / n) * w.len, h = y1 + r * rh;
      const open = (a0 + k + r * 3) % 7 === 3;
      if (!open) w.rect(s0 + 0.1, h + rh * 0.25, s1 - 0.1, h + rh * 0.95, 0.4, f, map);
      w.box(s0 - 0.08, h, 0, s0 + 0.08, h + rh, 0.45, { ...hoodS, ao: 0.8 }, lod === 0 ? 'flr' : 'f');
      if (!open && lod === 0) w.box(s0 + 0.1, h + rh * 0.25, 0.2, s1 - 0.1, h + rh * 0.95, 0.4, hoodS, 'tb');
    }
    m.face([w.at(0, y1, 0.2), w.at(w.len, y1, 0.2), w.at(w.len, C.top - 1, 0.2), w.at(0, C.top - 1, 0.2)], w.dir(0, 0, -1), { ...wallS, ao: 0.6 });
  }
  const plant = ring(P, 16, 9);
  for (const w of ringWalls(m, plant, ground)) w.rect(0, y1, w.len, y1 + 6, 0, wallS);
  m.cap(plant, ground + y1 + 6, true, roof);

  // Base: round columns and a set-back lobby.
  const c = P(0, 0), inner = outline.map(([x, z]): V2 => [c[0] + (x - c[0]) * 0.78, c[1] + (z - c[1]) * 0.78]);
  for (const w of ringWalls(m, resample([...inner, inner[0]], 24).slice(0, -1), ground)) {
    const n = Math.max(1, Math.round(w.len / 3));
    w.rect(0, -3, w.len, y0, 0, { kind: K.lobby, col: col.dark, a: w.len / n, b: y0 / 2, ao: 0.7 }, (s, h) => [(s / w.len) * n, h / (y0 / 2)]);
  }
  const cols = resample([...outline, outline[0]], 14).slice(0, -1);
  for (const [x, z] of cols) m.cyl(c[0] + (x - c[0]) * 0.92, c[1] + (z - c[1]) * 0.92, 1.3, ground - 3, ground + y0, [10, 8, 4][lod], { kind: K.plain, col: col.plinth, lit: scale(CWASH, 0.6) });
}
const ring = (P: (u: number, v: number) => V2, a: number, b: number): V2[] => [P(-a, -b), P(a, -b), P(a, b), P(-a, b)];

export function buildTowers(lod: number, g1 = 4, g2 = 4) {
  const m = new Mesh();
  millenia(m, g1, lod); centennial(m, g2, lod);
  return m;
}
