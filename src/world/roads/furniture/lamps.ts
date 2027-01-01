import type { Lod } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { arc, bar, bend, bevel, extrudeX, front, back, lathe, pipe, spike, turned, under, walls } from './shape';
import { LAMPS, type LampKind, type LampSpec } from './specs';

const GALV = 0xb4b9bb, GLOW = 7;

/** LED head pointing toward dir * -Z with its lens at height y: spigot, tapered housing, cooling fins and lens. */
function head(m: MeshBuilder, y: number, z: number, dir: number, body: number, col: number, len = 0.75, w = 0.3, fine = false) {
  const c = z - (dir * len) / 2;
  m.use('paint', body);
  if (fine) {
    // housing in (z, y), tapering toward the nose
    const prof: [number, number][] = [[0, 0.02], [0.12, 0.1], [0.4, 0.13], [0.85, 0.1], [1, 0.03], [1, 0], [0, 0]];
    const P = prof.map(([u, v]) => [z - dir * u * len, y + v] as [number, number]);
    const ring = dir > 0 ? P.slice().reverse() : P;
    extrudeX(m, [...ring, ring[0]], -w / 2, w / 2);
    for (const s of [-1, 1]) {
      const X = s * w / 2, i0 = m.v(X, y + 0.05, c, s, 0, 0);
      for (const [pz, py] of P) m.v(X, py, pz, s, 0, 0, pz, py);
      for (let i = 0; i < P.length; i++) {
        const a = i0 + 1 + i, b = i0 + 1 + ((i + 1) % P.length);
        if (s * dir < 0) m.tri(i0, a, b); else m.tri(i0, b, a);
      }
    }
    m.use('paint', body, 0.7);
    m.box(0, y + 0.1, z - dir * len * 0.5, w * 0.4, 0.04, len * 0.45);
    m.use('steelDark'); m.tube([0, y + 0.06, z + dir * 0.12], [0, y + 0.06, z - dir * 0.05], 0.065, 0.065, 8);
    m.use('paint', body);
  } else {
    bevel(m, 0, y, c, w, 0.11, len, 0.04);
    under(m, 0, y, c, w, len);
  }
  m.use('nightGlow', col, 1, GLOW);
  // lens protrudes slightly so it reads from kerb level
  walls(m, 0, y - 0.035, c - dir * 0.05, w * 0.8, 0.035, len * 0.72);
  under(m, 0, y - 0.035, c - dir * 0.05, w * 0.8, len * 0.72);
}

function column(m: MeshBuilder, h: number, r0: number, r1: number, col: number, seg = 8, fine = false) {
  const from = m.vertexCount, mid = r0 - (r0 - r1) * 0.3;
  if (fine) {
    seg = 10;
    m.use('concreteWeathered', 0xb0aca4); lathe(m, 0, 0, [[r0 * 2.3, -0.4], [r0 * 2.2, 0.1], [0, 0.1]], 8);
    // bolted base flange
    m.use('steelDark'); m.cyl(0, 0.1, 0, r0 * 1.75, r0 * 1.75, 0.035, 8);
    m.use('steel', 0x9a9a9a);
    for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785; m.cyl(Math.cos(a) * r0 * 1.5, 0.13, Math.sin(a) * r0 * 1.5, 0.025, 0, 0.06, 3, false); }
    m.use('paintWorn', col); turned(m, 0, 0, [[r0 * 1.25, 0.13, 0.7], [r0 * 1.2, 0.5, 0.9], [r0 * 1.15, 1.3], [r0, 1.42]], seg);
  } else {
    m.use('concrete', 0xb0aca4); m.cyl(0, -0.4, 0, r0 * 2, r0 * 1.8, 0.48, seg);
    m.use('paintWorn', col); m.cyl(0, 0.08, 0, r0 * 1.25, r0, 1.3, seg, true);
  }
  m.groundAO(from, 0, 1.0, 0.6);
  // weathered lower shaft fading into cleaner paint
  m.use('paintWorn', col); m.cyl(0, 1.38, 0, r0, mid, 2.2, seg, false);
  m.use('paint', col); m.cyl(0, 3.58, 0, mid, r1, h - 3.58, seg, true);
  if (fine) {
    // recessed service door with a lock, a collar and a column number plate
    const f = r0 * 1.17;
    m.use('steelDark'); back(m, 0, 0.55, f + 0.004, 0.13, 0.46);
    m.use('paint', col, 0.85); back(m, 0, 0.565, f + 0.008, 0.1, 0.43);
    m.use('stainless'); back(m, 0, 0.9, f + 0.012, 0.03, 0.03);
    m.use('paint', col, 0.8); m.cyl(0, 1.4, 0, r0 * 1.1, r0 * 1.1, 0.05, seg, false);
    m.use('paint', 0x2c3034); front(m, 0, 2.3, -r0 - 0.006, 0.1, 0.24);
    m.use('paint', 0xe8e8e0); for (let i = 0; i < 3; i++) front(m, 0, 2.34 + i * 0.065, -r0 - 0.01, 0.05, 0.035);
  } else {
    m.use('steelDark'); m.box(0, 0.55, r0 * 1.15, 0.09, 0.36, 0.04);
    m.use('paint', 0xf0f0e8); m.cyl(0, 2.0, 0, r0, r0, 0.16, seg, false);
  }
}

function far(m: MeshBuilder, k: LampKind, L: LampSpec, lod: Lod, col: number) {
  const arms = L.arms === 0 ? [0] : L.arms === 1 ? [1] : [1, -1];
  if (lod === 1) {
    m.use('paint', col);
    spike(m, 0, -0.3, 0, L.arms ? 0.13 : 0.1, L.h + 0.3, 0.08);
    if (L.arms) {
      const z0 = -L.reach - 0.3, z1 = L.arms === 2 ? L.reach + 0.3 : 0;
      m.quad([0, L.h - 0.1, z0], [0, L.h - 0.1, z1], [0, L.h + 0.05, z1], [0, L.h + 0.05, z0]);
      m.quad([0, L.h - 0.1, z1], [0, L.h - 0.1, z0], [0, L.h + 0.05, z0], [0, L.h + 0.05, z1]);
    }
  }
  m.use('nightGlow', L.color, 1, lod === 2 ? 6 : k === 'promenade' ? 8 : GLOW);
  // open inverted tetrahedron: visible from every side
  const g = lod === 2 ? 0.9 : (k === 'foot' || k === 'lantern' ? 0.22 : k === 'promenade' ? 0.45 : 0.32);
  for (const d of lod === 2 || k === 'promenade' ? [L.arms === 1 ? 1 : 0] : arms) {
    const z = -d * (L.reach + (d ? 0.2 : 0)), y = L.h;
    const i = m.v(-g, y, z - g * 0.6, 0, -1, 0); m.v(g, y, z - g * 0.6, 0, -1, 0); m.v(0, y, z + g * 1.2, 0, -1, 0); m.v(0, y - g * 0.9, z, 0, -1, 0);
    m.tri(i, i + 2, i + 1); m.tri(i, i + 1, i + 3); m.tri(i + 1, i + 2, i + 3); m.tri(i + 2, i, i + 3);
  }
}

const BODY: Partial<Record<LampKind, number>> = { bayBraced: 0xc4c8ca, bayTwin: 0xc4c8ca, curved: 0xa8acae, curvedTwin: 0xa8acae, crank: 0x9c9e9c, crankTwin: 0x9c9e9c, civic: 0x3a4540, heritage: 0x2c3330, lantern: 0x2c3330, foot: 0x6a6e70, promenade: 0x9c9a94 };

export function buildLamp(m: MeshBuilder, k: LampKind, lod: Lod): void | false {
  const L: LampSpec = LAMPS[k], col = BODY[k] ?? GALV, small = L.h < 7;
  if (lod === 2 && small) return false;
  if (lod > 0) return far(m, k, L, lod, col);
  const dirs = L.arms === 2 ? [1, -1] : [1];
  const { h, reach: R, color } = L;
  switch (k) {
    case 'ltaSingle': case 'ltaTwin': case 'ltaCombo': case 'ltaSmall': {
      const s = h / 10;
      column(m, h - 0.5, 0.1 * Math.max(s, 0.85), 0.06, col);
      for (const d of dirs) {
        m.use('paint', col);
        pipe(m, arc([0, h - 1.1, 0], [0, h + 0.08, -d * 0.25], [0, h + 0.1, -d * (R - 0.3)], 4), 0.05, 0.04, 5);
        head(m, h + 0.04, -d * (R - 0.35), d, 0x9aa0a2, color, 0.75 * Math.max(s, 0.8), 0.3 * Math.max(s, 0.85));
      }
      m.use('paint', 0x2f5d8a); m.cyl(0, 2.4, 0, 0.1, 0.1, 0.08, 8, false);
      if (L.low) {
        m.use('paint', col); m.tube([0, 5.2, 0], [0, 5.3, 0.8], 0.035, 0.03, 5);
        m.use('paint', 0x8a9092); m.cyl(0, 5.25, 0.95, 0.26, 0.2, 0.09, 8); 
        m.use('nightGlow', 0xffe2bc, 1, 5); under(m, 0, 5.245, 0.95, 0.34, 0.34);
      }
      break;
    }
    case 'bayBraced': case 'bayTwin': {
      column(m, h + 1.3, 0.12, 0.05, col, 8, true);
      for (const d of dirs) {
        m.use('paint', col);
        bar(m, [0, h + 0.08, 0], [0, h + 0.12, -d * (R - 0.3)], 0.07, 0.09);
        m.tube([0, h + 1.0, 0], [0, h + 0.15, -d * (R - 0.7)], 0.02, 0.02, 4);
        m.tube([0, h - 0.8, 0], [0, h + 0.06, -d * (R - 0.9)], 0.025, 0.025, 4);
        if (d > 0) { m.cyl(0, h - 0.05, 0, 0.085, 0.085, 0.28, 10); m.cyl(0, h + 0.95, 0, 0.07, 0.07, 0.1, 8); }
        head(m, h + 0.06, -d * (R - 0.35), d, 0xb8bcbe, color, 0.7, 0.32, true);
      }
      // red collar on the downtown columns
      const red = m.vertexCount;
      m.use('paintWorn', 0xb42c38); turned(m, 0, 0, [[0.2, -0.2], [0.2, 0.3, 0.85], [0.18, 0.36], [0.175, 1.72], [0.15, 1.8], [0.1, 1.82]], 10);
      m.groundAO(red, 0, 0.8, 0.6);
      break;
    }
    case 'mast': case 'mastTwin': {
      column(m, h, 0.14, 0.08, col);
      for (const d of dirs) {
        m.use('paint', col);
        pipe(m, [[0, h - 0.6, 0], [0, h, -d * 0.8], [0, h + 0.15, -d * (R - 0.3)]], 0.065, 0.045, 5);
        head(m, h + 0.08, -d * (R - 0.35), d, 0xa8acae, color, 0.9, 0.38);
      }
      m.use('steelDark'); m.box(0, 2.6, 0.14, 0.12, 0.2, 0.05);
      break;
    }
    case 'curved': case 'curvedTwin': {
      // tall bowed columns of the Esplanade and Fullerton frontage
      column(m, h - 4, 0.13, 0.1, col, 8, true);
      m.use('paint', col, 0.85); m.cyl(0, h - 4.15, 0, 0.115, 0.115, 0.12, 12);
      for (const d of dirs) {
        m.use('paint', col);
        bend(m, arc([0, h - 4.05, 0], [0, h + 0.4, -d * 0.4], [0, h + 0.15, -d * (R - 0.3)], 9), 0.1, 0.055, 8);
        head(m, h + 0.08, -d * (R - 0.35), d, col, color, 0.9, 0.34, true);
      }
      break;
    }
    case 'crank': case 'crankTwin': {
      column(m, h - 1.2, 0.12, 0.085, col, 8, true);
      m.use('paint', col, 0.85); bevel(m, 0, h - 1.45, 0, 0.2, 0.3, 0.2, 0.02);
      for (const d of dirs) {
        m.use('paint', col);
        bend(m, [[0, h - 1.25, 0], [0, h - 0.2, -d * 0.72], [0, h - 0.06, -d * 0.86], [0, h + 0.01, -d * 1.05], [0, h + 0.12, -d * (R + 0.5)]], 0.085, 0.06, 8);
        m.tube([0, h + 0.12, -d * (R + 0.49)], [0, h + 0.12, -d * (R + 0.52)], 0.06, 0.05, 8, true);
        m.use('nightGlow', color, 1, GLOW);
        bar(m, [0, h - 0.01, -d * (R - 0.6)], [0, h + 0.04, -d * (R + 0.45)], 0.13, 0.07, [1, 0, 0], true);
      }
      if (L.low) {
        m.use('paint', col, 0.85); m.cyl(0, 4.5, 0, 0.115, 0.115, 0.2, 12);
        m.use('paint', col); bar(m, [0, 4.6, 0], [0, 5.0, 1.1], 0.08, 0.08, [1, 0, 0], true);
        m.use('nightGlow', 0xffdcb0, 1, 5); bar(m, [0, 4.79, 0.65], [0, 4.94, 1.06], 0.07, 0.05, [1, 0, 0], true);
      }
      break;
    }
    case 'civic': {
      column(m, h + 0.2, 0.11, 0.07, col);
      m.use('paint', 0x9c8452); m.cyl(0, 1.38, 0, 0.125, 0.125, 0.06, 8, false);
      m.use('paint', col);
      m.tube([0, h - 0.1, 0.5], [0, h + 0.25, -R - 0.3], 0.05, 0.04, 6, true);
      m.tube([0, h - 1.2, 0], [0, h + 0.1, -R * 0.6], 0.03, 0.03, 4);
      m.tube([0, h + 0.22, -R], [0, h - 0.05, -R], 0.02, 0.02, 4);
      m.cyl(0, h - 0.3, -R, 0.34, 0.1, 0.26, 10);
      m.use('nightGlow', color, 1, GLOW); m.cyl(0, h - 0.42, -R, 0.2, 0.26, 0.12, 10, false); under(m, 0, h - 0.42, -R, 0.3, 0.3);
      break;
    }
    case 'heritage': {
      const from = m.vertexCount;
      m.use('paintWorn', col);
      m.cyl(0, -0.3, 0, 0.16, 0.14, 1.1, 8); m.cyl(0, 0.8, 0, 0.14, 0.08, 0.35, 8, false);
      m.groundAO(from, 0, 1, 0.6);
      m.use('paint', col); m.cyl(0, 1.15, 0, 0.08, 0.055, h - 1.9, 6, false);
      pipe(m, arc([0, h - 0.8, 0], [0, h + 0.45, 0], [0, h + 0.25, -R], 5), 0.05, 0.035, 5);
      m.tube([0, h - 1.1, 0], [0, h + 0.05, -R * 0.5], 0.02, 0.02, 4);
      lanternHead(m, h - 0.35, -R, col, color);
      break;
    }
    case 'lantern': {
      const from = m.vertexCount;
      m.use('paintWorn', col);
      m.cyl(0, -0.3, 0, 0.14, 0.12, 0.9, 8); m.cyl(0, 0.6, 0, 0.12, 0.065, 0.3, 8, false);
      m.groundAO(from, 0, 0.9, 0.6);
      m.use('paint', col); m.cyl(0, 0.9, 0, 0.06, 0.045, h - 1.3, 6, false); m.cyl(0, h - 0.42, 0, 0.05, 0.1, 0.12, 6, false);
      lanternHead(m, h - 0.3, 0, col, color);
      break;
    }
    case 'foot': {
      const from = m.vertexCount;
      m.use('paintWorn', col); m.cyl(0, -0.3, 0, 0.075, 0.065, 1.3, 8, false);
      m.groundAO(from, 0, 0.9, 0.6);
      m.use('paint', col); m.cyl(0, 1.0, 0, 0.065, 0.065, h - 1.4, 8, false);
      m.use('nightGlow', color, 1, 5); m.cyl(0, h - 0.4, 0, 0.075, 0.14, 0.4, 8, false);
      m.use('paint', col); m.cyl(0, h, 0, 0.24, 0.16, 0.07, 10); under(m, 0, h, 0, 0.34, 0.34);
      break;
    }
    case 'promenade': {
      const from = m.vertexCount;
      m.use('steelDark'); m.box(0, -0.3, 0, 0.24, 0.34, 0.28);
      m.use('paintWorn', col); m.box(0, 0, 0, 0.16, 1.5, 0.2); m.use('paint', col); m.box(0, 1.5, 0, 0.16, h - 1.8, 0.2);
      m.use('steelDark'); m.box(0, 0.6, 0.1, 0.1, 0.4, 0.012);
      m.groundAO(from, 0, 1, 0.65);
      m.use('paint', col);
      const p: [number, number][] = [[-R - 0.3, h + 0.12], [0, h - 0.2], [R + 0.3, h + 0.12]];
      const q: [number, number][] = [[R + 0.3, h + 0.06], [0, h - 0.4], [-R - 0.3, h + 0.06]];
      extrudeX(m, [...p, ...q, p[0]], -0.09, 0.09);
      for (const s of [-1, 1]) {
        const A = [s * 0.09, p[0][1], p[0][0]], B = [s * 0.09, p[1][1], 0], C = [s * 0.09, p[2][1], p[2][0]], D = [s * 0.09, q[0][1], q[0][0]], E = [s * 0.09, q[1][1], 0], F = [s * 0.09, q[2][1], q[2][0]];
        if (s > 0) { m.quad(F, E, B, A); m.quad(E, D, C, B); } else { m.quad(E, F, A, B); m.quad(D, E, B, C); }
      }
      m.use('nightGlow', color, 1, 3.5);
      for (const d of [1, -1]) bar(m, [0, h - 0.18, -d * 0.55], [0, h + 0.0, -d * (R + 0.25)], 0.2, 0.1, [1, 0, 0], true);
      m.glow = 1.5; m.box(0, 3.5, -0.1, 0.04, h - 4.2, 0.02); m.box(0, 3.5, 0.1, 0.04, h - 4.2, 0.02);
      break;
    }
  }
}

function lanternHead(m: MeshBuilder, y: number, z: number, col: number, light: number) {
  m.use('paint', col); m.cyl(0, y - 0.06, z, 0.08, 0.13, 0.08, 6, false); under(m, 0, y - 0.06, z, 0.12, 0.12);
  m.use('nightGlow', light, 1, 5); m.cyl(0, y + 0.02, z, 0.13, 0.21, 0.42, 6, false);
  m.use('paint', col); m.cyl(0, y + 0.44, z, 0.26, 0.05, 0.2, 6); under(m, 0, y + 0.44, z, 0.36, 0.36);
  m.cyl(0, y + 0.62, z, 0.03, 0.01, 0.12, 4, false);
}

/** Oversized warm point for distant low lights. */
export function glint(m: MeshBuilder, x: number, y: number, z: number, g = 0.75, col = 0xffb868, glow = 8) {
  m.use('nightGlow', col, 1, glow);
  const i = m.v(x - g, y - g * 0.5, z - g * 0.6, 0, 1, 0);
  m.v(x + g, y - g * 0.5, z - g * 0.6, 0, 1, 0); m.v(x, y - g * 0.5, z + g * 1.2, 0, 1, 0); m.v(x, y + g, z, 0, 1, 0);
  m.tri(i, i + 1, i + 2); m.tri(i + 1, i, i + 3); m.tri(i + 2, i + 1, i + 3); m.tri(i, i + 2, i + 3);
}
