// Clifford Pier: white arcades with pierced spandrels, red lanterns, a standing-seam roof and the gabled east front.
import type { Vec3 } from '../_kit/kit';
import { arc, archivolt, back, bx, cb, chamfer, facet, fan, flat, front, intrados, ledge, mould, panel, q4, side, spandrel, type G } from './geo';
import { M } from './look';
import { DECK, faceOf, hash, P, PIER, PZ, TAIL, type Face } from './plan';
import { armchair, dining, onFace, table } from './props';

export interface Arcade extends Face { bays: number; pitch: number; rx: number; light: number }
const arcade = (s: 'n' | 's' | 'e', bays: number, light: number): Arcade => {
  const f = faceOf(PIER, s), pitch = f.L / bays;
  return { ...f, bays, pitch, rx: pitch / 2 - 0.55, light };
};
export const ARCADES = [arcade('n', P.sideBays, 1), arcade('e', P.endBays, 1), arcade('s', P.sideBays, 0.8)];
const T = 0.5; // wall thickness
const isDoor = (a: Arcade, i: number) => (a.side === 'e' ? i === 2 : a.side === 'n' ? i === 0 || i === 3 || i === 6 : i === 3 || i === 6 || i === 8);
/** Bays with pale roller blinds let down. */
const hasBlind = (a: Arcade, i: number) => a.side === 'n' && (i === 4 || i === 8 || i === 9);

/** One side of a spandrel, split so that three slots stay open. */
function piercedSpandrel(b: G, cx: number, rx: number, dir: 1 | -1, n: number) {
  const yAt = (u: number) => P.spring + P.rise * Math.sqrt(Math.max(0, 1 - (u / rx) ** 2));
  const top = P.wall - 0.3, slots: [number, number][] = [[0.62, 0.7], [0.78, 0.86], [0.93, 0.99]].map(([a, c]) => [a * rx, c * rx]);
  const cuts = [...new Set([...Array.from({ length: n + 1 }, (_, i) => (rx * i) / n), ...slots.flat()])].sort((a, c) => a - c);
  const strip = (u0: number, u1: number, lo0: number, lo1: number, hi0: number, hi1: number) => {
    if (hi0 - lo0 < 1e-3 && hi1 - lo1 < 1e-3) return;
    let xa = cx + dir * u0, xb = cx + dir * u1;
    if (dir < 0) { [xa, xb] = [xb, xa]; [lo0, lo1] = [lo1, lo0]; [hi0, hi1] = [hi1, hi0]; }
    for (const [z, s] of [[0, 1], [-T, -1]]) {
      b.begin(M.wall);
      const v = (x: number, y: number) => b.vert(x, y, z, 0, 0, s, x * s, y);
      const A = v(xa, lo0), B = v(xb, lo1), C = v(xb, hi1), D = v(xa, hi0);
      if (s > 0) q4(b, A, B, C, D); else q4(b, B, A, D, C);
    }
  };
  const band = 0.4;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const u0 = cuts[i], u1 = cuts[i + 1], a = yAt(u0), c = yAt(u1), m = (u0 + u1) / 2;
    if (slots.some(([p, q]) => m > p && m < q)) {
      strip(u0, u1, a, c, Math.min(a + band, top), Math.min(c + band, top));
      strip(u0, u1, top, top, P.wall, P.wall);
      facet(b, M.wall, [[cx + dir * u0, a + band, 0], [cx + dir * u1, c + band, 0], [cx + dir * u1, c + band, -T], [cx + dir * u0, a + band, -T]], (p) => [p[0], p[2]]);
      flat(b, M.wall, Math.min(cx + dir * u0, cx + dir * u1), Math.max(cx + dir * u0, cx + dir * u1), top, -T, 0, false);
    } else strip(u0, u1, a, c, P.wall, P.wall);
  }
  for (const [p, q] of slots) {
    side(b, M.wall, cx + dir * p, yAt(p) + band, top, -T, 0, dir);
    side(b, M.wall, cx + dir * q, yAt(q) + band, top, -T, 0, dir === 1 ? -1 : 1);
  }
}

export function lantern(b: G, x: number, y: number, z: number) {
  // red-framed lantern with pale panes
  b.shade({ glow: 1 }, () => cb(b, M.red, x, y + 0.1, z + 0.14, 0.4, 0.55, 0.22, 'flr'));
  cb(b, M.redFrame, x, y, z + 0.15, 0.52, 0.1, 0.3, 'flrtb'); cb(b, M.redFrame, x, y + 0.65, z + 0.15, 0.52, 0.12, 0.3, 'flrtb');
  cb(b, M.redFrame, x, y + 0.77, z + 0.12, 0.3, 0.08, 0.22, 'flrt');
  for (const i of [-0.22, 0.22]) cb(b, M.redFrame, x + i, y + 0.1, z + 0.26, 0.08, 0.55, 0.08, 'flr');
}

function arcadeWall(b: G, a: Arcade) {
  onFace(b, a, () => {
    if (b.lod === 2) { panel(b, M.farArcade, [[0, DECK], [a.L, DECK], [a.L, P.eave], [0, P.eave]], 0, 0, 0, 1 / a.pitch); return; }
    const near = b.lod === 0, n = near ? 16 : 6;
    b.shade({ glow: a.light, phase: (x) => x / a.pitch }, () => {
      for (let i = 0; i < a.bays; i++) {
        const cx = (i + 0.5) * a.pitch;
        if (near) { piercedSpandrel(b, cx, a.rx, 1, 10); piercedSpandrel(b, cx, a.rx, -1, 10); archivolt(b, M.bit, cx, P.spring, a.rx, P.rise, 0.22, 0, 0.06, n); }
        else { spandrel(b, M.wall, cx, P.spring, a.rx, P.rise, P.wall, 0, n); spandrel(b, M.wall, cx, P.spring, a.rx, P.rise, P.wall, -T, n, true); }
        intrados(b, M.trim, cx, P.spring, a.rx, P.rise, -T, 0, n);
        // low grey plinth across the bays that are not entrances
        if (!isDoor(a, i)) bx(b, M.grey, cx - a.rx, cx + a.rx, DECK, DECK + 0.75, -T + 0.1, -0.12, near ? 'fkt' : 'ft');
      }
      for (let i = 0; i <= a.bays; i++) {
        const x = i * a.pitch, x0 = a.side === 's' ? x - 0.55 : Math.max(0, x - 0.55), x1 = a.side === 'n' ? x + 0.55 : Math.min(a.L, x + 0.55);
        front(b, M.wall, x0, x1, P.spring, P.wall, 0); back(b, M.wall, x0, x1, P.spring, P.wall, -T);
        if (near) {
          chamfer(b, M.wall, x0, x1, DECK, P.spring, -T, 0, 0.05, ''); back(b, M.wall, x0, x1, DECK, P.spring, -T);
          bx(b, M.greyBit, x0 - 0.05, x1 + 0.05, DECK, DECK + 0.4, -T, 0.05, 'flrt');
        } else bx(b, M.wall, x0, x1, DECK, P.spring, -T, 0, 'flrk');
        if ((i > 0 || a.side === 's') && (i < a.bays || a.side === 'n')) {
          if (near) {
            lantern(b, x, P.spring - 0.1, 0);
            // grey looped bracket under the eave and the finial above it
            bx(b, M.greyBit, x - 0.13, x + 0.13, P.wall - 1.7, P.wall, 0, 0.16, 'flrb');
            bx(b, M.greyBit, x - 0.13, x + 0.13, P.wall - 0.2, P.wall, 0.16, 0.85, 'flrb');
            b.tube(M.greyBit, [[x, P.wall - 1.0, 0.12], [x, P.wall - 0.85, 0.45], [x, P.wall - 0.55, 0.68], [x, P.wall - 0.15, 0.72]], 0.1, { radial: 4 });
            b.tube(M.greyBit, [[x, P.wall - 0.6, 0.14], [x, P.wall - 0.5, 0.38], [x, P.wall - 0.18, 0.42]], 0.06, { radial: 4 });
            chamfer(b, M.grey, x - 0.22, x + 0.22, P.wall - 0.1, P.eave + 0.3, P.over - 0.35, P.over + 0.08, 0.04, 'b');
            b.cylinder(M.greyBit, x, P.eave + 0.3, P.over - 0.13, 0.24, 0.4, 6, { rTop: 0.04 });
            b.shade({ glow: 1 }, () => cb(b, M.bulb, x, DECK, 0.6, 0.25, 0.1, 0.25));
          } else {
            b.shade({ glow: 1 }, () => front(b, M.red, x - 0.17, x + 0.17, P.spring, P.spring + 0.55, 0.1));
            bx(b, M.grey, x - 0.2, x + 0.2, P.eave, P.eave + 0.5, P.over - 0.35, P.over + 0.05, 'flr');
          }
        }
      }
      // eaves
      const e0 = a.side === 's' ? 0 : 1, e1 = a.side === 'n' ? 0 : 1;
      if (near) {
        mould(b, M.eaveSoffit, 0, a.L, [[0, P.wall], [P.over - 0.05, P.wall], [P.over, P.wall + 0.05]], e0, e1);
        mould(b, M.flute, 0, a.L, [[P.over, P.wall + 0.05], [P.over, P.eave - 0.05]], e0, e1);
        mould(b, M.grey, 0, a.L, [[P.over, P.eave - 0.05], [P.over - 0.05, P.eave], [P.over - 0.3, P.eave], [P.over - 0.3, P.eave - 0.25]], e0, e1);
      } else mould(b, M.grey, 0, a.L, [[0, P.wall], [P.over, P.wall], [P.over, P.eave], [-0.5, P.eave]], e0, e1);
      if (near) {
        for (const y of [0.1, 0.58]) mould(b, M.greyBit, 0, a.L, [[P.over, P.wall + y], [P.over + 0.04, P.wall + y + 0.03], [P.over + 0.04, P.wall + y + 0.09], [P.over, P.wall + y + 0.12]], e0, e1);
        flat(b, M.aisle, 0, a.L, P.wall - 0.01, -P.aisle, 0, false);
      }
    });
    b.shade({ glow: a.light }, () => front(b, M.cove, 0.3, a.L - 0.3, P.wall - 0.1, P.wall - 0.02, 0.03));
    // glazing set back behind the arcade
    const g0 = a.side === 's' ? 0 : P.aisle, g1 = a.side === 'n' ? a.L : a.L - P.aisle;
    if (near) {
      front(b, M.clear, g0, g1, DECK, P.wall, -P.aisle, [0, DECK]);
      for (let x = g0; x <= g1 + 0.01; x += (g1 - g0) / Math.round((g1 - g0) / 1.55)) bx(b, M.bronze, x - 0.04, x + 0.04, DECK, P.wall, -P.aisle, -P.aisle + 0.08, 'flr');
      for (const y of [DECK, 2.8, P.wall - 0.1]) bx(b, M.bronze, g0, g1, y, y + 0.1, -P.aisle, -P.aisle + 0.08, 'ftb');
      b.shade({ glow: 0.8, phase: 0.2 }, () => {
        for (let i = 0; i < a.bays; i++) if (hasBlind(a, i)) {
          const x = i * a.pitch, drop = i === 4 ? 2.9 : DECK + 0.8;
          front(b, M.inBlind, x + 0.1, x + a.pitch - 0.1, drop, P.wall - 0.1, -P.aisle - 0.1);
        }
      });
      b.shade({ glow: 0.8, phase: 0.5 }, () => back(b, M.inFar, g0, g1, DECK, P.wall, -P.aisle - 0.3));
    } else front(b, M.pierFar, g0, g1, DECK, P.wall, -P.aisle, [0, DECK]);
  });
}

const slope = (P.ridge - P.roofEave) / P.half;
function roof(b: G) {
  const x0 = P.roof0, x1 = P.gable - 0.3, h = P.half, e = P.roofEave, r = P.ridge;
  b.shade({ glow: -0.03 }, () => {
    for (const s of [-1, 1]) {
      facet(b, M.roof, [[x0, e, PZ + s * h], [x1, e, PZ + s * h], [x1, r, PZ], [x0, r, PZ]], (p) => [p[0], Math.hypot(p[2] - (PZ + s * h), p[1] - e)]);
      // clerestory band under the eaves, washed warm at night
      bx(b, M.eaveWash, x0, x1, P.eave - 0.3, e, PZ + s * h - 0.15, PZ + s * h + 0.15, 'fk');
      if (!b.lod) {
        bx(b, M.frame, x0, x1, e - 0.12, e, PZ + s * (h + 0.2) - 0.08, PZ + s * (h + 0.2) + 0.08, 'fkt');
        const pitch = ARCADES[0].pitch;
        for (let i = 0; PIER.x0 + i * pitch < x1 - 2; i++) {
          const x = PIER.x0 + i * pitch, z = PZ + s * (h + 0.16);
          cb(b, M.bit, x, P.eave - 0.25, z, 0.5, e - P.eave + 0.15, 0.2, 'flrk');
          const zz = PZ + s * (h + 0.17);
          if (s > 0) front(b, M.grille, x + 0.8, x + pitch - 0.8, P.eave - 0.2, P.eave + 0.2, zz); else back(b, M.grille, x + 0.8, x + pitch - 0.8, P.eave - 0.2, P.eave + 0.2, zz);
        }
      }
    }
    if (!b.lod) b.beam(M.ridge, [x0, r + 0.05, PZ], [x1, r + 0.05, PZ], 0.35, 0.18);
  });
}

function gable(b: G) {
  const half = 12.2, sh = 6.9, foot = 10.8, base = P.eave - 0.3;
  b.at(P.gable, 0, PZ, Math.PI / 2, () => {
    const out: [number, number][] = [[-half, base], [half, base], [half, sh], [foot, sh], [0, P.apex], [-foot, sh], [-half, sh]];
    b.shade({ glow: -0.55 }, () => {
      front(b, M.wall, -half, half, base, sh, 0); back(b, M.wall, -half, half, base, sh, -0.5);
      for (const z of [0, -0.5]) facet(b, M.wall, [[-foot, sh, z], [foot, sh, z], [0, P.apex, z]], (p) => [p[0], p[1]], [0, 0, z ? -1 : 1]);
      for (let i = 1; i < out.length; i++) {
        const [xa, ya] = out[i], [xb, yb] = out[(i + 1) % out.length];
        facet(b, M.trim, [[xa, ya, 0], [xb, yb, 0], [xb, yb, -0.5], [xa, ya, -0.5]], (p) => [p[0], p[2]], [yb - ya, xa - xb, 0]);
      }
      if (b.lod === 2) return;
      for (const s of [-1, 1]) {
        b.beam(M.trim, [s * (foot + 0.2), sh - 0.05, 0.05], [0, P.apex, 0.05], 0.3, 0.3);
        ledge(b, M.trim, s < 0 ? -half - 0.1 : foot, s < 0 ? -foot : half + 0.1, sh - 0.1, sh + 0.15, -0.6, 0.15, 0.04, true);
        if (!b.lod) bx(b, M.bit, s * 5.6 - 0.35, s * 5.6 + 0.35, 8.3, 8.6, 0, 0.35, 'flrtb');
      }
    });
    const n = b.pick(18, 8, 4);
    b.shade({ glow: 0.8, phase: 0.9 }, () => fan(b, M.fanlight, 0, P.eave - 0.3, 4.8, 1.9, 0.03, n));
    if (b.lod === 2) return;
    b.shade({ glow: -0.55 }, () => {
      archivolt(b, M.trim, 0, P.eave - 0.3, 4.8, 1.9, 0.3, 0, 0.15, n);
      for (let i = 1; i < 9; i++) {
        const [x, y] = arc(0, P.eave - 0.3, 4.8, 1.9, i / 9);
        b.beam(M.bit, [x * 0.8, P.eave - 0.3, 0.08], [x, y, 0.08], 0.14);
      }
    });
  });
}

/** Concrete arched truss spanning the hall. */
function truss(b: G, x: number) {
  const h = P.half - 0.4, n = 10, top = (u: number) => P.roofEave - 0.55 + (P.half - Math.abs(u)) * slope;
  const low = (u: number) => 3.6 + (top(0) - 4.8) * Math.sqrt(Math.max(0, 1 - (u / h) ** 2));
  const up: Vec3[] = [], dn: Vec3[] = [];
  for (let i = 0; i <= n; i++) { const u = -h + (2 * h * i) / n; up.push([x, top(u), PZ + u]); dn.push([x, Math.min(low(u), top(u) - 0.5), PZ + u]); }
  for (let i = 0; i < n; i++) {
    b.beam(M.inTruss, up[i], up[i + 1], 0.35, 0.4); b.beam(M.inTruss, dn[i], dn[i + 1], 0.35, 0.45);
    if (i) b.beam(M.inTruss, dn[i], up[i], 0.25, 0.25);
    b.beam(M.inTruss, i < n / 2 ? dn[i] : up[i], i < n / 2 ? up[i + 1] : dn[i + 1], 0.2, 0.22);
  }
  for (const s of [-1, 1]) cb(b, M.inTruss, x, DECK, PZ + s * h, 0.5, P.roofEave - 0.6, 0.5, 'flrk');
}
export function chandelier(b: G, x: number, y: number, z: number, r: number) {
  b.cylinder(M.inGold, x, y + 1.5, z, 0.03, r > 1.3 ? 2.5 : 1.2, 4, { top: false });
  b.cylinder(M.inDark, x, y + 0.2, z, r * 0.12, 1.6, 6, { top: false });
  for (let i = 0; i < 2; i++) {
    const rr = r * (1 - i * 0.45), n = r > 1 ? 10 : 5, yy = y + 0.5 + i * 0.7;
    b.cylinder(M.inDark, x, yy, z, rr, 0.08, n, { bottom: true });
    for (let k = 0; k < n; k++) { const a = (k / n) * 6.283; cb(b, M.pendant, x + Math.cos(a) * rr, yy + 0.08, z + Math.sin(a) * rr, 0.16, 0.24, 0.16, 'flrkb'); }
  }
}

function interior(b: G) {
  const x0 = PIER.x0, x1 = PIER.x1 - P.aisle, z0 = PIER.z0 + P.aisle, z1 = PIER.z1 - P.aisle, h = P.half;
  b.shade({ glow: 1.7, phase: (_x, _y, z) => 0.25 + 0.4 * (1 - Math.min(1, Math.abs(z - PZ) / 11)) }, () => {
    flat(b, M.inFloor, x0, x1, DECK + 0.03, z0, z1);
    flat(b, M.inMarble, x0, x1, DECK + 0.05, PZ - 2.2, PZ + 2.2);
    side(b, M.inWall, x0 + 0.05, DECK, P.wall, z0, z1, 1);
    side(b, M.inWood, x0 + 0.1, DECK, 3.6, PZ - 3, PZ + 3, 1);
    for (const [a, c] of [[z0, PZ - h], [PZ + h, z1]]) flat(b, M.inCeil, x0, x1, P.wall, a, c, false);
    const xe = P.gable - 0.6;
    flat(b, M.inCeil, xe, x1, P.wall, PZ - h, PZ + h, false);
    for (const s of [-1, 1]) {
      const zz = PZ + s * h;
      if (s > 0) back(b, M.inWall, x0, xe, P.wall, P.roofEave, zz); else front(b, M.inWall, x0, xe, P.wall, P.roofEave, zz);
      facet(b, M.inCeil, [[x0, P.roofEave - 0.1, zz], [xe, P.roofEave - 0.1, zz], [xe, P.ridge - 0.1, PZ], [x0, P.ridge - 0.1, PZ]], (p) => [p[0], p[2]], [0, -1, 0]);
    }
    for (const [x, d] of [[xe, -1], [x0, 1]]) facet(b, M.inWall, [[x, P.wall, PZ - h], [x, P.wall, PZ + h], [x, P.roofEave - 0.1, PZ + h], [x, P.ridge - 0.1, PZ], [x, P.roofEave - 0.1, PZ - h]], (p) => [p[2], p[1]], [d, 0, 0]);
    const pitch = ARCADES[0].pitch;
    for (let i = 1; x0 + i * pitch < xe; i++) truss(b, x0 + i * pitch);
    for (let i = 0; i < 3; i++) chandelier(b, x0 + (1.5 + i * 2) * pitch, 5.2, PZ, 1.5);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
      const x = x0 + (i + 0.5) * pitch, k = i * 2 + s;
      if (i < 4) { armchair(b, x, DECK, PZ + s * 6.5, s > 0 ? Math.PI : 0, M.inSeat, M.inCloth, 2.4); table(b, x, DECK, PZ + s * 5, 1.2, 0.42, M.inWood, M.inWood, 0.7); }
      else { dining(b, x - 1.2, DECK, PZ + s * 5.5, k, true); dining(b, x + 1.3, DECK, PZ + s * 8.5, k + 20, true, 2); }
      chandelier(b, x + (hash(k) - 0.5), 3.4, PZ + s * 7.5, 0.35);
    }
  });
}

/** Blank wall with two louvred shutters beyond the last arch. */
function tail(b: G) {
  for (const s of ['n', 's'] as const) {
    const f = faceOf(TAIL, s), [a, c] = s === 'n' ? [0.55, f.L] : [0, f.L - 0.55];
    onFace(b, f, () => b.shade({ glow: -0.3 }, () => {
      front(b, M.wall, a, c, DECK, b.lod === 2 ? P.eave : P.wall, 0);
      if (b.lod === 2) return;
      mould(b, M.grey, 0, f.L, [[0, P.wall], [P.over, P.wall], [P.over, P.eave], [-0.5, P.eave]]);
      for (const d of [1.5, 2.9]) {
        const x = s === 'n' ? d : f.L - d;
        front(b, M.blind, x - 0.45, x + 0.45, 1.3, 3.1, 0.03);
        if (b.lod) continue;
        for (const o of [-0.52, 0.45]) bx(b, M.bit, x + o, x + o + 0.07, 1.23, 3.17, 0, 0.08, 'flr');
        for (const y of [1.23, 2.2, 3.1]) bx(b, M.bit, x - 0.45, x + 0.45, y, y + 0.07, 0, 0.08, 'ftb');
      }
    }));
  }
}

export function pier(b: G) {
  for (const a of ARCADES) arcadeWall(b, a);
  tail(b);
  const o = b.lod === 2 ? 0 : P.over - 0.3;
  flat(b, M.membrane, TAIL.x0, PIER.x1 + o, P.eave - 0.25, PIER.z0 - o, PIER.z1 + o);
  roof(b); gable(b);
  if (!b.lod) interior(b);
}
