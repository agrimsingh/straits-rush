// Remodelled tower of OCBC Centre. Each storey of the sun screen reads, from the bottom, parapet, opening, thin head beam
// and a shadow slot (commons-137279433, commons-1335786). Corners stay open and every tier sits in a pocket of the core wall.
import type { MeshBuilder, Surface, Vec3 } from '../_kit/kit';
import type { Mats } from './mats';
import { CORNER, DEPTH, FIN, FIN_D, GBAY, GCAPS, GW, PIER, POCKET, PROF, RIBBON, SLOT_D, type GeoMats } from './ocbc-geo-look';
import { F, FLOORS, H, HALF, HALL, R, TD, TIERS, stadium, tierTop } from './plan';

const gTop = (i: number) => tierTop(i) + GCAPS[i];
type Q = (s: Surface, a: Vec3, b: Vec3, c: Vec3, d: Vec3) => void;

/** Skin of the cores with a pocket cut for every tier. */
function cores(b: MeshBuilder, m: Mats) {
  const n = b.pick(24, 12, 5);
  const cols: number[][] = [];
  const arc = Math.PI * R;
  let u = 0;
  const push = (x: number, z: number, nx: number, nz: number, ph: number, du: number) => { u += du; cols.push([x, z, nx, nz, ph, u]); };
  const xs = [HALF, HALL.hw, -HALL.hw, -HALF];
  xs.forEach((x, i) => push(x, -R, 0, -1, x, i ? xs[i - 1] - x : 0));
  for (let i = 1; i < n; i++) {
    const a = (i / n) * Math.PI, s = (i / n) * arc;
    push(-HALF - R * Math.sin(a), -R * Math.cos(a), -Math.sin(a), -Math.cos(a), -HALF - Math.min(s, arc - s), arc / n);
  }
  [-HALF, HALF].forEach((x, i) => push(x, R, 0, 1, x, i ? 2 * HALF : arc / n));
  for (let i = 1; i <= n; i++) {
    const a = (i / n) * Math.PI, s = (i / n) * arc;
    push(HALF + R * Math.sin(a), R * Math.cos(a), Math.sin(a), Math.cos(a), HALF + Math.min(s, arc - s), arc / n);
  }
  const cut = b.lod < 2;
  const rows = [-3, HALL.top];
  const holes = new Set<number>();
  if (cut) for (let i = 0; i < 3; i++) { holes.add(rows.length); rows.push(TIERS[i] - POCKET.below, gTop(i) + POCKET.above); }
  rows.push(H);
  let ph = 0;
  b.shade({ glow: 1, phase: () => ph }, () => {
    b.begin(m.core);
    const V = (c: number[], y: number) => { ph = c[4]; return b.vert(c[0], y, c[1], c[2], 0, c[3], c[5], y); };
    for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j + 1 < rows.length; j++) {
      if (i === 1 && j === 0 && cut) continue;
      const flatRun = cols[i][2] === 0 && cols[i + 1][2] === 0;
      if (flatRun && holes.has(j)) continue;
      const p = V(cols[i], rows[j]), q = V(cols[i + 1], rows[j]), r = V(cols[i + 1], rows[j + 1]), s = V(cols[i], rows[j + 1]);
      b.tri(p, q, r); b.tri(p, r, s);
    }
  });
  const ring = stadium(n);
  const deck = H - 2.4;
  b.cap(m.roof, ring, cut ? deck : H);
  if (cut) {
    b.extrude(m.clad, ring, deck, H, { holes: [stadium(n, R - 0.5)], smooth: 30 });
    b.block(m.plant, -8, deck, 2, 14, 2.2, 8, { top: m.roof });
    b.block(m.plant, 10, deck, 4, 8, 1.8, 5, { top: m.roof });
    if (b.near) {
      b.box(m.metal, [-16, H - 0.5, -5], [16, H, -4.2], { bottom: true });
      for (const x of [-10, 10]) b.box(m.metal, [x - 0.4, deck, -5], [x + 0.4, H - 0.5, -4.2]);
      for (const x of [-22, 22]) b.cylinder(m.concrete, x, deck, 0, 3, 1.4, 12);
    }
  }
}

/** Faces in the facade frame. */
function pen(b: MeshBuilder) {
  const q: Q = (s, a, c, d, e) => { b.quad(s, a, c, d, e); };
  return {
    /** Facing +z. */
    fz: (s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) => q(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]),
    /** Facing -z. */
    bz: (s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) => q(s, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]),
    /** Facing +x (d > 0) or -x. */
    fx: (s: Surface, x: number, y0: number, y1: number, z0: number, z1: number, d: number) =>
      d > 0 ? q(s, [x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]) : q(s, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]),
    up: (s: Surface, x0: number, x1: number, y: number, z0: number, z1: number) => q(s, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]),
    dn: (s: Surface, x0: number, x1: number, y: number, z0: number, z1: number) => q(s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]),
  };
}
type Pen = ReturnType<typeof pen>;

function pocket(b: MeshBuilder, p: Pen, G: GeoMats, i: number) {
  const y0 = TIERS[i], y2 = gTop(i), lo = y0 - POCKET.below, hi = y2 + POCKET.above, w = POCKET.hw, z = R - POCKET.depth;
  p.fx(G.reveal, -w, lo, hi, z, R, 1); p.fx(G.reveal, w, lo, hi, z, R, -1);
  p.up(G.reveal, -w, w, lo, z, R); p.dn(G.reveal, -w, w, hi, z, R);
  b.shade({ glow: 0.8 }, () => {
    p.fz(G.reveal, -w, -GW, y0, y2, z); p.fz(G.reveal, GW, w, y0, y2, z);
  });
  // six louvred openings between piers above and below the tier
  const pitch = (2 * w) / 6;
  for (const [a, c] of [[lo, y0], [y2, hi]]) {
    p.fz(G.louvre, -w, w, a, c, z + 0.3);
    for (let k = 0; k <= 6; k++) {
      const x = -w + k * pitch, x0 = Math.max(-w, x - 0.28), x1 = Math.min(w, x + 0.28);
      b.shade({ glow: 1.0 }, () => {
        p.fz(G.reveal, x0, x1, a, c, z + 0.6);
        if (b.near) { if (k) p.fx(G.reveal, x0, a, c, z + 0.3, z + 0.6, -1); if (k < 6) p.fx(G.reveal, x1, a, c, z + 0.3, z + 0.6, 1); }
      });
    }
  }
}

function tier(b: MeshBuilder, p: Pen, m: Mats, G: GeoMats, i: number) {
  const y0 = TIERS[i], y1 = tierTop(i), y2 = gTop(i);
  const back = b.lod < 2 ? R - POCKET.depth : R - 0.3;
  const [P0, P1, P2] = PROF, fw = FIN, D = DEPTH, FD = FIN_D;
  const zp = TD - PIER;           // front of the side piers
  const gx = GW - D, gz = TD - D; // glazing
  const ret = (fn: () => void) => b.shade({ phase: 1 }, fn);

  if (b.lod < 2) pocket(b, p, G, i);

  // soffit
  p.dn(G.soffit, -GW, GW, y0, back, TD);

  // solid piers closing the returns
  ret(() => { p.fx(G.face, GW, y0, y1, back, zp, 1); p.fx(G.face, -GW, y0, y1, back, zp, -1); });

  // Beyond the nearest LOD the thin members are traced in the shader, where they stay steady.
  if (!b.near) {
    p.fz(G.trace, -GW, GW, y0, y1, TD);
    ret(() => { p.fx(G.trace, GW, y0, y1, zp, TD, 1); p.fx(G.trace, -GW, y0, y1, zp, TD, -1); });
  } else {
    p.fz(G.glass, -gx, gx, y0, y1, gz);
    ret(() => {
      p.fx(G.glass, gx, y0, y1, zp, gz, 1); p.fx(G.glass, -gx, y0, y1, zp, gz, -1);
      b.shade({ glow: 0.55 }, () => { p.fz(G.inner, gx, GW, y0, y1, zp); p.fz(G.inner, -GW, -gx, y0, y1, zp); });
    });
    const sd = SLOT_D; // depth of the slot
    for (let k = 0; k < FLOORS; k++) {
      const y = y0 + k * F, a = y + P0, c = y + P1, d = y + P2;
      p.fz(G.face, -GW, GW, y, a, TD);
      p.fz(G.face, -GW, GW, c, d, TD);
      p.fz(G.slot, -GW + sd, GW - sd, d, y + F, TD - sd);
      p.dn(G.inner, -GW, GW, c, gz, TD);
      p.up(G.inner, -GW, GW, a, gz, TD);
      p.dn(G.inner, -GW, GW, y + F, TD - sd, TD);
      p.up(G.slot, -GW, GW, d, TD - sd, TD);
      ret(() => {
        for (const s of [-1, 1]) {
          const x0 = s < 0 ? -GW : gx, x1 = s < 0 ? -gx : GW;
          p.fx(G.face, s * GW, y, a, zp, TD, s);
          p.fx(G.face, s * GW, c, d, zp, TD, s);
          p.fx(G.slot, s * (GW - sd), d, y + F, zp, TD - sd, s);
          p.dn(G.inner, x0, x1, c, zp, gz);
          p.up(G.inner, x0, x1, a, zp, gz);
          const o0 = s < 0 ? -GW : GW - sd;
          p.dn(G.inner, o0, o0 + sd, y + F, zp, TD - sd);
          p.up(G.slot, o0, o0 + sd, d, zp, TD - sd);
        }
      });
      for (let j = 0; j <= 11; j++) {
        const x = -GW + CORNER + j * GBAY, z1 = TD - 0.03, z0 = TD - FD;
        p.fz(G.fin, x - fw, x + fw, a, c, z1);
        p.fx(G.inner, x - fw, a, c, z0, z1, -1); p.fx(G.inner, x + fw, a, c, z0, z1, 1);
      }
      ret(() => {
        for (const s of [-1, 1]) {
          const z = TD - CORNER, xo = s * (GW - 0.03), xi = s * (GW - FD);
          const x0 = Math.min(xo, xi), x1 = Math.max(xo, xi);
          p.fx(G.fin, xo, a, c, z - fw, z + fw, s);
          p.fz(G.inner, x0, x1, a, c, z + fw); p.bz(G.inner, x0, x1, a, c, z - fw);
        }
      });
    }
  }

  // closing band
  const wrap = (s: Surface, a: number, c: number, inset = 0) => {
    p.fz(s, -GW + inset, GW - inset, a, c, TD - inset);
    ret(() => { p.fx(s, GW - inset, a, c, back, TD - inset, 1); p.fx(s, -GW + inset, a, c, back, TD - inset, -1); });
  };
  if (i < 2) wrap(G.face, y1, y2);
  else {
    const a = y1 + RIBBON[0], c = y1 + RIBBON[1], t = b.lod < 2 ? 0.3 : 0;
    wrap(G.face, y1, a); wrap(G.face, c, y2); wrap(G.ribbon, a, c, t);
    if (t) { p.up(G.inner, -GW, GW, a, TD - t, TD); p.dn(G.inner, -GW, GW, c, TD - t, TD); }
  }
  p.up(m.roof, -GW, GW, y2, back, TD);
  if (b.near && i < 2) for (const x of [-12, -4, 5, 13]) b.block(m.plant, x, y2, R + 1.5, 4, 1.2, 2, { top: m.roof });
}

/** Cores and tiers. `emblem` draws the lettering on the crown in the facade frame. */
export function geoTower(b: MeshBuilder, m: Mats, emblem: (north: boolean, y: number, r: number) => void) {
  const G = m.geo, p = pen(b);
  cores(b, m);
  for (const north of [true, false]) b.at(0, 0, 0, north ? Math.PI : 0, () => {
    for (let i = 0; i < 3; i++) tier(b, p, m, G, i);
    emblem(north, (gTop(2) + POCKET.above + H) / 2, 1.7);
  });
}
