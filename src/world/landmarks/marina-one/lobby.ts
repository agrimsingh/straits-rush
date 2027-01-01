// Street-level glazing with real rooms behind it.
import { rng, type MeshBuilder, type Surf } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { GROUND } from './layout';
import { mark, T } from './marina-one-mat-tags';
import { M } from './mats';
import { cheek, deck, edge, face, fin, glazed, normals, panel, sheet, slabOn, strip, type Side } from './shapes';

export interface Lobby {
  u0: number; u1: number;
  /** Depth of the glass line and of the room behind it. */
  o: number; depth: number;
  /** Top of the glazing. */
  top: number;
  /** Height of a mezzanine inside, 0 for none. */
  mezz?: number;
  /** Centres of recessed entrances along the side. */
  doors?: number[];
  kind: 'office' | 'shop' | 'home';
  /** Opaque stand-in for distant LODs. */
  far: Surf;
  seed: string;
  /** Mullion spacing. */
  bay?: number;
}

const FLOOR = GROUND + 0.03;

/** Run fn with interior light falling off from the glass toward the back wall. */
function inside(b: MeshBuilder, f: Side, o: number, depth: number, floor: number, k: number, fn: () => void) {
  const p0 = f.p(0, 0, o);
  b.shade({ phase: floor, glow: (x, y, z) => {
    const d = -((x - p0[0]) * f.out[0] + (z - p0[2]) * f.out[2]);
    return k * (1.05 - 0.35 * Math.min(1, Math.max(0, d / depth))) * (0.85 + 0.25 * Math.min(1, (y - floor) / 4));
  } }, fn);
}

function sofa(b: MeshBuilder, f: Side, u: number, o: number, y: number, s: Surf, w = 2.4) {
  slabOn(b, s, f, u - w / 2, u + w / 2, y, y + 0.45, o - 0.9, o, 'b');
  slabOn(b, s, f, u - w / 2, u + w / 2, y + 0.45, y + 0.85, o - 0.9, o - 0.65, 'b');
}
function table(b: MeshBuilder, f: Side, u: number, o: number, y: number, w = 1.2, h = 0.75, top: Surf = M.inWood) {
  slabOn(b, top, f, u - w / 2, u + w / 2, y + h - 0.05, y + h, o - 0.4, o + 0.4, '', true);
  slabOn(b, M.inDark, f, u - 0.05, u + 0.05, y, y + h - 0.05, o - 0.05, o + 0.05, 'tb');
}
function chair(b: MeshBuilder, f: Side, u: number, o: number, y: number, s: Surf) {
  slabOn(b, s, f, u - 0.22, u + 0.22, y + 0.4, y + 0.46, o - 0.22, o + 0.22, 'b');
  slabOn(b, s, f, u - 0.22, u + 0.22, y + 0.46, y + 0.85, o - 0.24, o - 0.18, 'b');
  slabOn(b, M.inDark, f, u - 0.03, u + 0.03, y, y + 0.4, o - 0.03, o + 0.03, 'tb');
}
function planter(b: MeshBuilder, f: Side, u: number, o: number, y: number) {
  const [x, , z] = f.p(u, y, o);
  b.cylinder(M.inStone, x, y, z, 0.4, 0.7, 8, { rTop: 0.45 });
  b.ellipsoid(M.inLeaf, [x, y + 1.5, z], [0.6, 0.9, 0.6], 6, 4);
}
function pendant(b: MeshBuilder, f: Side, u: number, o: number, y: number, ceil: number) {
  const [x, , z] = f.p(u, y, o);
  b.cylinder(M.inLamp, x, y, z, 0.28, 0.35, 6, { rTop: 0.12, bottom: true });
  slabOn(b, M.inDark, f, u - 0.015, u + 0.015, y + 0.35, ceil, o - 0.015, o + 0.015, 'tb');
}

/** Recessed entrance: portal, pair of glass doors and a mat. */
function entrance(b: MeshBuilder, f: Side, a: number, c: number, o: number, h: number, rec: number, frame: Surf) {
  const g = o - rec;
  cheek(b, M.plinth, f, a, 0, h, g, o, 1);
  cheek(b, M.plinth, f, c, 0, h, g, o, -1);
  deck(b, M.soffit, f, a, c, h, g, o, true);
  deck(b, M.forecourt, f, a, c, FLOOR, g, o);
  // Portal surround.
  slabOn(b, frame, f, a - 0.3, a, 0, h + 0.3, o, o + 0.6, 'b');
  slabOn(b, frame, f, c, c + 0.3, 0, h + 0.3, o, o + 0.6, 'b');
  slabOn(b, frame, f, a - 0.3, c + 0.3, h, h + 0.4, o, o + 0.7);
  deck(b, M.lampSoft, f, a + 0.3, c - 0.3, h - 0.02, o + 0.3, o + 0.4, true);
  const n = Math.max(2, Math.round((c - a) / 1.3)), w = (c - a) / n, dh = Math.min(3, h - 0.5);
  panel(b, M.clear, f, a, c, FLOOR, h, g);
  slabOn(b, frame, f, a, c, dh, dh + 0.25, g - 0.05, g + 0.1, 'lr');
  for (let i = 0; i <= n; i++) slabOn(b, frame, f, a + i * w - 0.05, a + i * w + 0.05, FLOOR, h, g - 0.05, g + 0.06, 'tb');
  for (let i = 0; i < n; i++) {
    const p = a + i * w;
    slabOn(b, M.steel, f, p + 0.05, p + w - 0.05, FLOOR, FLOOR + 0.2, g - 0.03, g + 0.04, 'lrb');
    const hu = i % 2 ? p + 0.2 : p + w - 0.2;
    slabOn(b, M.steel, f, hu - 0.02, hu + 0.02, 0.7, 2.0, g + 0.06, g + 0.12, 'tb');
  }
  deck(b, M.darkM, f, a + 0.4, c - 0.4, FLOOR + 0.01, g + 0.2, o - 0.1);
  b.detail('high', (d) => {
    // Glazed door canopy on tie rods, and a lit reveal.
    slabOn(d, frame, f, a - 0.4, c + 0.4, h + 0.35, h + 0.5, o, o + 1.6);
    deck(d, M.lampSoft, f, a, c, h - 0.02, g + 0.6, g + 0.75, true);
    for (const u of [a, c]) d.strut(M.steel, f.p(u, h + 0.5, o + 1.5), f.p(u, h + 2.2, o + 0.1), 0.025, 4);
    for (const u of [a - 0.9, c + 0.9]) {
      slabOn(d, M.plinth, f, u - 0.4, u + 0.4, GROUND, 0.7, o + 0.5, o + 1.3, 'b', true);
      slabOn(d, M.hedge, f, u - 0.35, u + 0.35, 0.7, 1.2, o + 0.55, o + 1.25, 'b', true);
    }
  });
}

export function lobby(b: MeshBuilder, f: Side, L: Lobby) {
  const { u0, u1, o, depth, top } = L, len = u1 - u0;
  if (!b.near) { glazed(b, L.far, f, 0, top, o, 2, u0, u1); return; }
  const r = rng(L.seed);
  const n = Math.max(2, Math.round(len / (L.bay ?? 2.2))), bw = len / n;
  const frame = L.kind === 'home' ? M.frameDark : M.darkM;
  const backO = o - depth, ceil = top - 0.3;
  const doorH = 3.8, rec = 2.0;
  // Door spans snapped to mullion bays.
  const doors = (L.doors ?? []).map((c) => {
    const span = Math.max(1, Math.round(4.4 / bw));
    const i = Math.min(n - span - 1, Math.max(1, Math.round((c - u0) / bw - span / 2)));
    return [i, i + span];
  });
  const isDoor = (i: number) => doors.some(([a, c]) => i >= a && i < c);

  // Glazing, plinth, mullions and transoms.
  const rows = top > 10 ? [doorH, 7.2, 10.8].filter((y) => y < top - 1) : [doorH, ...(top > 8 ? [6.6] : [])];
  for (let i = 0; i < n;) {
    let j = i; const d = isDoor(i);
    while (j < n && isDoor(j) === d) j++;
    const a = u0 + i * bw, c = u0 + j * bw;
    if (d) entrance(b, f, a, c, o, doorH, rec, frame);
    else {
      panel(b, M.clear, f, a, c, 0.35, doorH, o);
      slabOn(b, M.plinth, f, a, c, -0.5, 0.35, o - 0.1, o + 0.12, 'b');
    }
    i = j;
  }
  panel(b, top > 10 ? M.clearUp : M.clear, f, u0, u1, doorH, top, o);
  mark(T.hide, () => {
  for (let i = 0; i <= n; i++) {
    const u = u0 + i * bw, y = isDoor(i) && isDoor(i - 1) ? doorH : 0.3;
    const major = i % 4 === 0;
    slabOn(b, frame, f, u - (major ? 0.1 : 0.05), u + (major ? 0.1 : 0.05), y, top, o - 0.05, o + (major ? 0.65 : 0.35), 'tb');
  }
  for (const y of rows) slabOn(b, frame, f, u0, u1, y - 0.1, y + 0.1, o - 0.05, o + 0.3, 'lr');
  slabOn(b, M.beam, f, u0, u1, top - 0.7, top, o - 0.1, o + 0.8, 'lr');
  });

  // Rooms.
  const count = L.kind === 'office' ? 1 : Math.max(1, Math.round(len / 11));
  const rw = len / count;
  for (let k = 0; k < count; k++) {
    const a = u0 + k * rw, c = a + rw, mid = (a + c) / 2;
    const level = L.kind === 'office' ? 1 : 0.55 + 0.6 * r();
    const pick = Math.floor(r() * 4);
    const wall = L.kind === 'office' ? M.inWall : M.inWalls[pick];
    inside(b, f, o, depth, FLOOR, level, () => {
      // Floor in strips so the falloff reads.
      for (let s = 0; s < 3; s++) deck(b, L.kind === 'shop' ? M.inWoodFloor : M.inFloor, f, a, c, FLOOR, o - (depth * (s + 1)) / 3, o - (depth * s) / 3);
      deck(b, L.kind === 'home' ? M.inSlat : M.inCeil, f, a, c, ceil, backO, o, true);
      panel(b, wall, f, a, c, FLOOR, ceil, backO);
      cheek(b, wall, f, a, FLOOR, ceil, backO, o, 1);
      cheek(b, wall, f, c, FLOOR, ceil, backO, o, -1);
      const mezz = L.mezz ?? 0, low = mezz || ceil;

      if (L.kind === 'office') {
        const bays = Math.max(1, Math.round(rw / 9)), w = rw / bays;
        for (let i = 0; i < bays; i++) {
          const m = a + (i + 0.5) * w;
          // Columns inside the hall.
          if (i > 0) slabOn(b, M.inWall, f, m - w / 2 - 0.45, m - w / 2 + 0.45, FLOOR, ceil, o - 4.4, o - 3.5, 'tb');
          if (i % 3 === 1) {
            // Feature wall and reception desk.
            slabOn(b, M.inFeature, f, m - w * 0.42, m + w * 0.42, FLOOR, low - 0.2, backO, backO + 0.3, 'tb');
            slabOn(b, M.inStone, f, m - 2.4, m + 2.4, FLOOR, 1.1, backO + 2.2, backO + 3.0, 'b');
            slabOn(b, M.inTop, f, m - 2.5, m + 2.5, 1.1, 1.18, backO + 2.1, backO + 3.1);
            panel(b, M.inCove, f, m - 2.3, m + 2.3, 0.15, 0.22, backO + 3.01);
            panel(b, M.inCove, f, m - w * 0.4, m + w * 0.4, low - 0.5, low - 0.4, backO + 0.31);
          } else if (i % 3 === 2) {
            // Lift lobby.
            slabOn(b, M.inStone, f, m - w * 0.4, m + w * 0.4, FLOOR, 4.2, backO, backO + 0.2, 'b');
            for (const s of [-1.6, 1.6]) {
              panel(b, M.inTop, f, m + s - 0.7, m + s + 0.7, FLOOR, 2.8, backO + 0.22);
              panel(b, M.inDark, f, m + s - 0.02, m + s + 0.02, FLOOR, 2.8, backO + 0.23);
              panel(b, M.inCove, f, m + s - 0.8, m + s + 0.8, 2.9, 3.0, backO + 0.23);
            }
            planter(b, f, m, o - 2.6, FLOOR);
          } else {
            // Lounge.
            deck(b, M.inCarpet, f, m - 2.6, m + 2.6, FLOOR + 0.015, o - 8, o - 4.6);
            sofa(b, f, m, o - 6.8, FLOOR, M.inSeat[(i + 1) % 4], 3);
            table(b, f, m, o - 5.8, FLOOR, 1.6, 0.42, M.inTop);
            slabOn(b, M.inFeature, f, m - 2, m + 2, 1.2, 3.4, backO, backO + 0.1, 'tb');
          }
          // Linear ceiling lights.
          for (const s of [-2, 2]) deck(b, M.inLamp, f, m + s - 0.12, m + s + 0.12, ceil - 0.02, backO + 1, o - 1, true);
        }
      } else {
        slabOn(b, M.inWood, f, a + 1, a + rw * 0.55, FLOOR, 1.05, backO + 1.6, backO + 2.3, 'b');
        slabOn(b, M.inTop, f, a + 0.95, a + rw * 0.55 + 0.05, 1.05, 1.12, backO + 1.55, backO + 2.35);
        panel(b, M.inCove, f, a + 1.2, c - 1.2, Math.min(low, 4.5) - 0.6, Math.min(low, 4.5) - 0.5, backO + 0.03);
        for (let s = 0; s < 3; s++) slabOn(b, M.inWood, f, a + 1.2, a + rw * 0.5, 1.5 + s * 0.5, 1.55 + s * 0.5, backO, backO + 0.35);
        const seat = M.inSeat[(pick + 1) % 4];
        if (L.kind === 'home' || pick % 2) {
          sofa(b, f, c - 2.6, o - 4.2, FLOOR, seat);
          table(b, f, c - 2.6, o - 3.4, FLOOR, 1.2, 0.42);
          planter(b, f, a + 1.2, o - 2.4, FLOOR);
        } else for (let t = 0; t < 3; t++) {
          const u = a + rw * (0.25 + 0.25 * t);
          table(b, f, u, o - 2.8, FLOOR, 1.1);
          chair(b, f, u, o - 3.6, FLOOR, seat);
        }
        for (let t = 0; t < 3; t++) pendant(b, f, a + rw * (0.25 + 0.25 * t), o - 3, 3.0, low);
        slabOn(b, M.inDark, f, c - 0.15, c, FLOOR, top, o - 0.4, o - 0.05, 'tb');
      }

      if (mezz) {
        const edgeO = o - (L.kind === 'office' ? 4.5 : 2.5);
        slabOn(b, M.inCeil, f, a, c, mezz - 0.45, mezz, backO, edgeO, 'lr');
        panel(b, M.inCove, f, a + 0.5, c - 0.5, mezz - 0.3, mezz - 0.2, edgeO + 0.01);
        deck(b, M.inLamp, f, a + 1, c - 1, mezz - 0.47, backO + 1.5, backO + 1.8, true);
        if (L.kind === 'office') {
          // Desks on the mezzanine.
          for (let u = a + 3; u < c - 2; u += 4.5) {
            table(b, f, u, edgeO - 1.8, mezz, 2.4, 0.75, M.inTop);
            panel(b, M.inScreen, f, u - 0.4, u + 0.4, mezz + 0.9, mezz + 1.35, edgeO - 2.0);
          }
        } else {
          slabOn(b, M.inWood, f, mid - 2, mid + 2, mezz, mezz + 2.2, backO, backO + 0.5, 'b');
          sofa(b, f, mid, edgeO - 2, mezz, M.inSeat[pick]);
        }
      }
    });
    if (L.mezz) {
      const edgeO = o - (L.kind === 'office' ? 4.5 : 2.5);
      panel(b, M.railGlass, f, a, c, L.mezz, L.mezz + 1.1, edgeO - 0.1);
      slabOn(b, M.steel, f, a, c, L.mezz + 1.1, L.mezz + 1.16, edgeO - 0.14, edgeO - 0.06, 'lr');
    }
    // High tier: more furniture, shelves and fittings.
    b.detail('high', (d) => inside(d, f, o, depth, FLOOR, level, () => {
      const q = rng(L.seed + k);
      const low = L.mezz || ceil;
      for (let u = a + 2; u < c - 1.5; u += 3.2) {
        const v = q();
        if (L.kind === 'office') {
          if (v < 0.5) { chair(d, f, u, o - 5.2, FLOOR, M.inSeat[2]); chair(d, f, u + 0.9, o - 5.2, FLOOR, M.inSeat[2]); }
          else planter(d, f, u, backO + 1.2, FLOOR);
          if (L.mezz) { chair(d, f, u, o - 7.2, L.mezz, M.inDark); slabOn(d, M.inWall, f, u - 1.2, u + 1.2, L.mezz, L.mezz + 1.3, o - 8.2, o - 8.1, 'b'); }
        } else {
          table(d, f, u, o - depth * 0.62, FLOOR, 0.9);
          chair(d, f, u - 0.3, o - depth * 0.62 - 0.8, FLOOR, M.inSeat[pick]);
          chair(d, f, u + 0.3, o - depth * 0.62 - 0.8, FLOOR, M.inSeat[pick]);
        }
        pendant(d, f, u + 1, o - 1.6, Math.min(3.4, low - 0.8), low);
      }
      for (let s = 0; s < 12; s++) {
        const u = a + 1.3 + q() * (rw * 0.5 - 1.6), y = 1.55 + (s % 3) * 0.5;
        if (L.kind !== 'office') slabOn(d, M.inSeat[s % 4], f, u, u + 0.25, y, y + 0.2 + q() * 0.15, backO + 0.05, backO + 0.3, 'b');
      }
      // Ceiling baffles.
      for (let u = a + 0.8; u < c - 0.4; u += 1.2) slabOn(d, M.inWood, f, u, u + 0.08, ceil - 0.4, ceil, backO + 0.5, o - 0.5, 't');
    }));
  }
  // High tier: pressure caps and spider fittings on the glass.
  b.detail('high', (d) => mark(T.hide, () => {
    for (let i = 0; i < n; i++) {
      const u = u0 + (i + 0.5) * bw;
      for (const y of rows) slabOn(d, M.steel, f, u - 0.12, u + 0.12, y - 0.12, y + 0.12, o, o + 0.05, 'tb');
    }
    for (let i = 0; i <= n; i += 2) fin(d, M.steel, f, u0 + i * bw, doorH, top - 0.7, o + (i % 4 ? 0.35 : 0.65), 0.06, 0.08);
  }));
  b.detail('ultra', (d) => {
    // Glass fins inside each mullion and a fritted manifestation band.
    for (let i = 1; i < n; i++) {
      const u = u0 + i * bw;
      if (!isDoor(i) && !isDoor(i - 1)) cheek(d, M.railGlass, f, u, 0.4, top - 0.5, o - 0.5, o - 0.05, 1);
      if (!isDoor(i)) panel(d, M.railGlass, f, u, u + bw, 1.0, 1.5, o + 0.01);
    }
  });
}

/** Opaque upper glazing given modelled mullions and floor bands. */
export function framedGlass(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, y0: number, y1: number, o: number, storey: number, cw = 2) {
  glazed(b, s, f, y0, y1, o, cw, u0, u1);
  if (b.lod === 2) return;
  const n = Math.max(1, Math.round((u1 - u0) / cw)), w = (u1 - u0) / n;
  mark(T.hide, () => {
  for (let i = 0; i <= n; i += b.near ? 1 : 4) fin(b, M.mullion, f, u0 + i * w, y0, y1, o, i % 4 ? 0.14 : 0.3, i % 4 ? 0.3 : 0.7);
  // Each floor edge projects as a ledge over the spandrel.
  for (let y = Math.ceil(y0 / storey - 0.01) * storey; y < y1 - 0.5; y += storey) {
    if (y < 1) continue;
    if (b.near) strip(b, M.spandrel, f, u0, u1, Math.max(y0, y - 0.45), y + 0.45, o, 0.14);
    slabOn(b, M.beam, f, u0, u1, y - 0.18, y + 0.18, o, o + 1.0, b.near ? 'lr' : 'lrt');
  }
  });
}

/** Stone plinth and individually modelled cladding panels with open joints. */
export function cladBase(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, top: number, cw = 1.5, ch = 2.4) {
  slabOn(b, M.plinth, f, u0, u1, -1, 0.9, 0, 0.3, 'b');
  slabOn(b, M.darkM, f, u0, u1, 0.9, 1.0, 0, 0.22, 'b');
  if (!b.near) return;
  panel(b, M.darkM, f, u0, u1, 1.0, top, 0.02);
  const n = Math.max(1, Math.round((u1 - u0) / cw)), w = (u1 - u0) / n, m = Math.max(1, Math.round((top - 1) / ch)), h = (top - 1) / m;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = u0 + i * w + 0.04, y = 1 + j * h + 0.04;
    const v = (i * 7 + j * 13) % 5;
    b.shade({ tint: 0.82 + 0.045 * v }, () => slabOn(b, s, f, a, a + w - 0.08, y, y + h - 0.08, 0.02, 0.16 + 0.03 * v, j > 2 ? 't' : ''));
  }
}

/** Curved ground storey: clear glass and mullions in front of a furnished room that follows the curve. */
export function curvedLobby(b: MeshBuilder, c: readonly Vec2[], hand: 1 | -1, top: number, depth: number, frame: Surf, seed: string) {
  const n = c.length - 1, N = normals(c, hand), r = rng(seed), ceil = top - 0.3;
  // Shallower toward the ends, where the curve meets the straight fronts.
  const dep = (i: number) => Math.min(depth, 1.5 + Math.min(i, n - i) * 2.5);
  const at = (i: number, d: number, y: number): Vec3 => [c[i][0] - N[i][0] * d, y, c[i][1] - N[i][2] * d];
  const row = (d: (i: number) => number, y: number) => c.map((_, i) => at(i, d(i), y));
  const out = (i: number) => N[i];
  const up = (): Vec3 => [0, 1, 0], down = (): Vec3 => [0, -1, 0];
  const zero = () => 0;
  sheet(b, M.clear, row(zero, 0.35), row(zero, top), out);
  sheet(b, M.plinth, row(() => -0.08, -0.5), row(() => -0.08, 0.4), out);
  sheet(b, M.plinth, row(() => -0.08, 0.4), row(() => 0.1, 0.4), up);
  sheet(b, frame, row(() => -0.2, top - 0.5), row(() => -0.2, top), out);
  sheet(b, frame, row(() => -0.2, top - 0.5), row(zero, top - 0.5), down);
  for (const y of top > 8 ? [3.8, 6.6] : [3.8]) {
    sheet(b, frame, row(() => -0.15, y - 0.07), row(() => -0.15, y + 0.07), out);
    sheet(b, frame, row(() => -0.15, y - 0.07), row(zero, y - 0.07), down);
  }
  for (let i = 0; i < n; i++) {
    const f = edge(c[i], c[i + 1], hand), k = Math.max(1, Math.round(f.len / 2.4));
    for (let j = 0; j < k; j++) fin(b, frame, f, (j * f.len) / k, 0.3, top, -0.05, j ? 0.12 : 0.22, j ? 0.3 : 0.45);
  }
  b.shade({ phase: FLOOR, glow: 0.9 }, () => {
    sheet(b, M.inFloor, row(zero, FLOOR), row(dep, FLOOR), up);
    sheet(b, M.inCeil, row(zero, ceil), row(dep, ceil), down);
    sheet(b, M.inLamp, row((i) => dep(i) * 0.45, ceil - 0.03), row((i) => dep(i) * 0.45 + 0.25, ceil - 0.03), down);
    for (let i = 0; i < n; i++) {
      const wall = M.inWalls[Math.floor(i / 3) % 4];
      face(b, wall, at(i, dep(i), FLOOR), at(i + 1, dep(i + 1), FLOOR), at(i + 1, dep(i + 1), ceil), at(i, dep(i), ceil), N[i]);
      if (Math.min(dep(i), dep(i + 1)) < depth) continue;
      const f = edge(c[i], c[i + 1], hand), m = f.len / 2, v = r();
      panel(b, M.inCove, f, 0.2, f.len - 0.2, 3.6, 3.7, -depth + 0.5);
      if (v < 0.4) { sofa(b, f, m, -3.6, FLOOR, M.inSeat[i % 4]); table(b, f, m, -2.8, FLOOR, 1.2, 0.42); }
      else if (v < 0.75) {
        slabOn(b, M.inWood, f, 0.3, f.len - 0.3, FLOOR, 1.05, -4.2, -3.5, 'b');
        slabOn(b, M.inTop, f, 0.25, f.len - 0.25, 1.05, 1.12, -4.25, -3.45);
      } else planter(b, f, m, -2.4, FLOOR);
      pendant(b, f, m, -3, 3.2, ceil);
    }
    for (const [i, j] of [[0, 1], [n, n - 1]]) {
      const t: Vec3 = [c[j][0] - c[i][0], 0, c[j][1] - c[i][1]];
      face(b, M.inWall, at(i, 0, FLOOR), at(i, dep(i), FLOOR), at(i, dep(i), ceil), at(i, 0, ceil), t);
    }
  });
}
