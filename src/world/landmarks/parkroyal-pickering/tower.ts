// Glazed wings, linking blocks with open corridors, sky terraces and roofs.
import { rng, type MeshBuilder, type Surface, type Vec2 } from '../_kit/kit';
import { band, column, cube, face, panel, ribbon, slab } from './geo';
import { drape, lipCushions, shrubs } from './parkroyal-mat-geo';
import { strataOf, type Mats } from './mats';
import { COL_R, CORES, CORE_REAR, CORR, COURTS, DECK, FL, LINK_ROOF, LIP, LZ0, LZ1, REAR_COLS, ROOF, SOFFIT, TERRACES, TOP, UPPER_COLS, WINGS, ZB, ZF, edge, floorY, resample, type Edge, type P2, type Terrace } from './plan';

export const ROOM_W = 4.29;
/** Facade runs of the wings: start, end, outward normal. Start is on the viewer's left. The south face is clad. */
export function wingFaces(i: number): { a: P2; c: P2; n: P2; rooms: number; clad: boolean }[] {
  const [x0, x1] = WINGS[i];
  const mk = (a: P2, c: P2, n: P2, clad = false) => ({ a, c, n, clad, rooms: Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / ROOM_W) });
  return [mk([x1, ZF], [x0, ZF], [0, -1]), mk([x0, ZB], [x1, ZB], [0, 1], true), mk([x0, ZF], [x0, ZB], [-1, 0]), mk([x1, ZB], [x1, ZF], [1, 0])];
}
/** Groups of close vertical fins on each link facade: [from, to] in metres from the west wall. */
export const FINS: [number, number][] = [[5.6, 9.0], [14.4, 20.2], [25.6, 29.0]];

function glazing(b: MeshBuilder, s: Surface, a: Vec2, c: Vec2, y0: number, y1: number, n: Vec2, seed: number) {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]), w = Math.max(1, Math.round(len / ROOM_W)) * ROOM_W;
  b.shade({ phase: seed }, () => face(b, s, [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], [n[0], 0, n[1]], [[0, y0], [w, y0], [w, y1], [0, y1]]));
}

export function tower(b: MeshBuilder, M: Mats) {
  const near = b.near, seg = b.pick(14, 6, 4);
  WINGS.forEach(([x0, x1], i) => {
    wingFaces(i).forEach((w, k) => {
      if (!w.clad) { glazing(b, M.glass, w.a, w.c, SOFFIT, TOP, w.n, i * 4 + k + 1); return; }
      b.shade({ phase: TOP }, () => panel(b, M.clad, w.a, w.c, SOFFIT, TOP, w.n));
      if (b.lod === 2) return;
      // A few narrow windows in the clad end.
      const R = rng('endwin' + i);
      for (let f = 0; f < 12; f++) for (const u of [1.8, 14.4]) if (R() < 0.55) {
        const y = floorY(f) + 0.9;
        panel(b, M.glassFar, [x0 + u, ZB + 0.03], [x0 + u + 0.9, ZB + 0.03], y, y + 1.9, [0, 1]);
      }
    });
    slab(b, M.soffit, x0, x1, ZF, ZB, SOFFIT, true);
    if (b.lod === 2) { slab(b, M.roof, x0, x1, ZF, ZB, TOP); return; }
    roof(b, M, x0, x1, i);
    if (near) {
      // Slim coping and a dark drip edge under the glass.
      for (const w of wingFaces(i)) {
        const o = 0.06, ax = w.a[0] + w.n[0] * o, az = w.a[1] + w.n[1] * o, cx = w.c[0] + w.n[0] * o, cz = w.c[1] + w.n[1] * o;
        panel(b, M.metal, [ax, az], [cx, cz], TOP - 0.12, TOP, w.n);
        panel(b, M.metal, [ax, az], [cx, cz], SOFFIT, SOFFIT + 0.1, w.n);
      }
      for (const x of [x0 + 4.3, x1 - 4.3]) for (let z = ZF + 4; z < ZB - 2; z += 6.2) slab(b, M.bulb, x - 0.15, x + 0.15, z - 0.15, z + 0.15, SOFFIT - 0.02, true);
    }
  });
  COURTS.forEach(([x0, x1], i) => link(b, M, x0, x1, i));
  for (const t of TERRACES) terrace(b, M, t);

  // Columns and cores over the garden deck.
  for (const [x, z] of UPPER_COLS) column(b, M.column, x, z, DECK - 0.5, SOFFIT, COL_R, seg);
  if (b.lod < 2) for (const [x, z] of REAR_COLS) column(b, M.column, x, z, DECK, floorY(8) - 0.8, 0.45, seg);
  CORES.forEach(([x0, x1, z0, z1], i) => {
    b.shade({ phase: SOFFIT }, () => cube(b, M.core, x0, DECK, z0, x1, SOFFIT, z1, 'yY'));
    if (!near) return;
    const cx = (x0 + x1) / 2;
    for (const d of [-1.4, 1.4]) {
      panel(b, M.steel, [cx + d - 0.7, z0 - 0.03], [cx + d + 0.7, z0 - 0.03], DECK, DECK + 2.6, [0, -1]);
      cube(b, M.metal, cx + d - 0.85, DECK + 2.6, z0 - 0.08, cx + d + 0.85, DECK + 2.75, z0);
    }
    if (i !== 1) panel(b, M.louvre, [cx - 1.5, z1 + 0.03], [cx + 1.5, z1 + 0.03], DECK + 3, DECK + 5, [0, 1]);
  });
{
  const [x0, x1, z0, z1] = CORE_REAR;
  b.shade({ phase: SOFFIT }, () => {
    panel(b, M.clad, [x0, z1], [x1, z1], DECK, SOFFIT, [0, 1]);
    cube(b, M.core, x0, DECK, z0, x1, SOFFIT, z1, 'yYZ');
  });
}
}

function roof(b: MeshBuilder, M: Mats, x0: number, x1: number, i: number) {
  const t = 0.3, near = b.near;
  slab(b, M.roof, x0, x1, ZF, ZB, ROOF);
  // Inner face of the glazed screen.
  panel(b, M.soffitDark, [x0 + t, ZF + t], [x1 - t, ZF + t], ROOF, TOP, [0, 1]);
  panel(b, M.soffitDark, [x0 + t, ZB - t], [x1 - t, ZB - t], ROOF, TOP, [0, -1]);
  panel(b, M.soffitDark, [x0 + t, ZF + t], [x0 + t, ZB - t], ROOF, TOP, [1, 0]);
  panel(b, M.soffitDark, [x1 - t, ZF + t], [x1 - t, ZB - t], ROOF, TOP, [-1, 0]);
  if (near) {
    slab(b, M.metal, x0, x1, ZF, ZF + t, TOP); slab(b, M.metal, x0, x1, ZB - t, ZB, TOP);
    slab(b, M.metal, x0, x0 + t, ZF + t, ZB - t, TOP); slab(b, M.metal, x1 - t, x1, ZF + t, ZB - t, TOP);
  }
  const [cx0, cx1, cz0, cz1] = CORES[i];
  cube(b, M.concrete, cx0 + 0.5, ROOF, cz0, cx1 - 0.5, ROOF + 3.6, cz1);
  cube(b, M.louvre, x0 + 3, ROOF, 11.5, x1 - 3, ROOF + 2.4, 15);
  // Photovoltaic rows over the front half.
  for (let z = ZF + 2; z < cz0 - 2.5; z += near ? 2.6 : 5.2) {
    const d = near ? 1.8 : 4.4;
    face(b, M.pv, [[x0 + 1.5, ROOF + 0.6, z], [x1 - 1.5, ROOF + 0.6, z], [x1 - 1.5, ROOF + 1.0, z + d], [x0 + 1.5, ROOF + 1.0, z + d]], [0, 0.98, -0.2]);
    if (near) panel(b, M.metal, [x0 + 1.5, z + d], [x1 - 1.5, z + d], ROOF, ROOF + 1.0, [0, 1]);
  }
  if (near) {
    for (const x of [x0 + 5, x1 - 5]) {
      b.cylinder(M.steel, x, ROOF + 2.4, 13.2, 1.1, 0.5, 12);
      b.cylinder(M.dark, x, ROOF + 2.9, 13.2, 0.9, 0.02, 12);
    }
    cube(b, M.steel, cx0 + 1, ROOF, cz0 - 1.6, cx0 + 2.2, ROOF + 1.2, cz0);
    cube(b, M.metal, x0 + 1, ROOF + 3.2, ZF + 1, x0 + 1.6, ROOF + 3.6, ZB - 1, '');
  }
}

function link(b: MeshBuilder, M: Mats, x0: number, x1: number, i: number) {
  const zc = LZ1 - CORR;
  glazing(b, M.glass, [x1, LZ0], [x0, LZ0], SOFFIT, LINK_ROOF, [0, -1], 20 + i);
  slab(b, M.soffit, x0, x1, LZ0, LZ1, SOFFIT, true);
  slab(b, M.bed, x0, x1, LZ0, LZ1, LINK_ROOF);
  if (b.lod === 2) { panel(b, M.corridor, [x0, LZ1], [x1, LZ1], SOFFIT, LINK_ROOF + 1.2, [0, 1]); return; }
  cube(b, M.metal, x0, LINK_ROOF - 0.5, LZ0 - 0.15, x1, LINK_ROOF + 0.2, LZ0 + 0.3, 'xX');
  b.shade({ phase: LINK_ROOF + 1 }, () => cube(b, M.concrete, x0, LINK_ROOF - 0.4, LZ1 - 0.3, x1, LINK_ROOF + 1, LZ1, 'xX'));
  // Fin screens and the open roof railing.
  if (b.near) {
    for (const [f0, f1] of FINS) for (let u = f0; u <= f1 + 0.01; u += 0.42) for (let k = 0; k < 3; k++) {
      const y0 = floorY(k * 4), y1 = Math.min(LINK_ROOF - 0.5, y0 + 4 * FL - 1.2);
      cube(b, M.fin, x0 + u - 0.04, y0, LZ0 - 0.45, x0 + u + 0.04, y1, LZ0, 'yYZ');
    }
    for (let x = x0 + 0.4; x < x1; x += 0.8) cube(b, M.fin, x - 0.025, LINK_ROOF + 0.2, LZ0 - 0.04, x + 0.025, LINK_ROOF + 1.6, LZ0 + 0.04, 'yY');
    cube(b, M.fin, x0, LINK_ROOF + 1.6, LZ0 - 0.06, x1, LINK_ROOF + 1.68, LZ0 + 0.06, 'xX');
  } else for (const [f0, f1] of FINS) panel(b, M.finFar, [x0 + f0, LZ0 - 0.3], [x0 + f1, LZ0 - 0.3], SOFFIT, LINK_ROOF, [0, -1]);
  if (b.lod === 1) {
    for (let k = 0; k < 11; k++) {
      const y = floorY(k);
      panel(b, M.corridor, [x0, LZ1 - 0.4], [x1, LZ1 - 0.4], y + 1.1, y + FL - 0.3, [0, 1]);
      panel(b, M.white, [x0, LZ1], [x1, LZ1], y - 0.35, y + 1.1, [0, 1]);
    }
    return;
  }
  // Open-air corridors on the south side, each with a planted parapet.
  for (let k = 0; k < 11; k++) {
    const y = floorY(k);
    panel(b, M.greenwall, [x0, zc], [x1, zc], y, y + FL, [0, 1]);
    slab(b, M.soffit, x0, x1, zc, LZ1, y + FL - 0.35, true);
    slab(b, M.pave, x0, x1, zc, LZ1, y);
    for (let x = x0 + 2.2; x < x1 - 1; x += ROOM_W) {
      panel(b, M.timber, [x - 0.55, zc + 0.03], [x + 0.55, zc + 0.03], y, y + 2.4, [0, 1]);
      panel(b, M.bulb, [x + 0.9, zc + 0.04], [x + 1.05, zc + 0.04], y + 1.9, y + 2.3, [0, 1]);
    }
    if (k % 4 === 0) continue;
    b.shade({ phase: y + 1.1 }, () => cube(b, M.white, x0, y - 0.35, LZ1 - 0.45, x1, y + 1.1, LZ1, 'xXY'));
    slab(b, M.bed, x0, x1, LZ1 - 0.45, LZ1, y + 1.1);
    const e = edge([[x0, LZ1], [x1, LZ1]]);
    shrubs(b, e, y + 1.1, 0.7, -0.2);
    lipCushions(b, `pm-c${i}${k}`, e, y + 1.1, [1.0, 1.8], { gap: 6, bulge: 0.25, light: 0.6, w: [2.5, 6] });
  }
  // Green wall beside the link on the outer side of each court.
  const gx = i ? x1 - 0.05 : x0 + 0.05;
  for (let k = 0; k < 2; k++) {
    const y = floorY(k * 4);
    panel(b, M.greenwall, [gx, LZ0 - 4.5], [gx, LZ0], y, y + 4 * FL - 1.2, [i ? -1 : 1, 0]);
  }
}

export const terraceEdge = (t: Terrace, step: number) => edge(resample(t.line, step));

function terrace(b: MeshBuilder, M: Mats, t: Terrace) {
  const e = terraceEdge(t, b.pick(0.9, 2.6, 7));
  const ring = (q: Edge): P2[] => [...q.p, t.back[0], t.back[1]];
  const zb = t.back[0][1], dir = t.rear ? 1 : -1;
  // Inset toward the link and the side walls only, so deep insets cannot cross.
  const inset = (d: number): Edge => ({ ...e, p: e.p.map(([x, z], i): P2 => {
    const wx = x - t.x0 < t.x1 - x ? t.x0 : t.x1, ax = Math.abs(x - wx), az = Math.abs(z - zb);
    const end = i === 0 || i === e.p.length - 1;
    // Offset along the normal, but never more than a share of the depth left.
    const [nx, nz] = e.n[i];
    const kx = end || t.rear ? 0 : Math.min(Math.max(0, -nx * Math.sign(wx - x)) * d, ax * 0.6);
    const kz = Math.min(Math.max(0, nz * dir) * d, Math.max(0, az - 0.3) * 0.6);
    return [x + kx * Math.sign(wx - x), z - dir * kz];
  }) });
  const top = t.y + LIP, st = strataOf(M);
  if (b.lod === 2) {
    band(b, M.bed, e, t.y - 0.2, top + 0.6);
    band(b, M.s3, e, t.y - 1.2, t.y - 0.2);
    b.cap(M.soffit, ring(e), t.y - 1.2, true);
    b.cap(M.bed, ring(e), top + 0.6);
    return;
  }
  // Courses from the top down: [thickness, extra inset, tone].
  // The lowest terrace carries several undulating strata; the upper ones have a single dark lip over a pale rim.
  const courses: [number, number, number][] = t.tier === 0
    ? [[0.7, 0, 3], [0.45, 0.25, 1], [0.45, 0.6, 3], [0.45, 1.0, 1], [0.5, 1.5, 2]]
    : [[1.15, 0, 4], [0.4, 0.12, 0]];
  const use = b.near ? courses : t.tier === 0 ? [[1.2, 0, 3], [1.3, 1.0, 1]] as [number, number, number][] : [[1.15, 0, 4], [0.4, 0.1, 0]] as [number, number, number][];
  const swell = (i: number) => {
    if (t.tier || t.rear) return 1;
    const u = ((e.p[i][0] - t.x0) / (t.x1 - t.x0)), k = t.court ? 1 - u : u;
    return 0.8 + 0.5 * Math.exp(-(((k - 0.62) / 0.13) ** 2)) + 0.3 * Math.exp(-(((k - 0.2) / 0.1) ** 2));
  };
  let acc = 0, prev: Edge | null = null, y0: (i: number) => number = () => top;
  for (const [h, d, tone] of use) {
    const q = d ? inset(t.rear ? d * 0.6 : d) : e, a1 = (acc += h);
    const y1 = (i: number) => top - a1 * swell(i);
    if (prev) ribbon(b, M.soffitDark, prev, y0, q, y0, false);
    b.shade({ phase: top }, () => band(b, st[tone], q, y1, y0));
    y0 = y1; prev = q;
  }
  // Pale soffit inside a darker rim.
  const y = top - acc, last = prev!;
  if (!t.tier && !t.rear) {
    // The undulating soffit runs back to the link.
    const rim = inset(0.5), wall: Edge = { ...e, p: rim.p.map(([x]): P2 => [x, zb]) };
    ribbon(b, M.s3, last, y0, rim, y0, false);
    ribbon(b, M.soffit, rim, y0, wall, y, false);
    panel(b, M.s3, [t.x0, zb - 0.02], [t.x1, zb - 0.02], y, SOFFIT, [0, -1]);
    for (const i of [0, e.p.length - 1]) panel(b, M.s3, [e.p[i][0], zb], [e.p[i][0], last.p[i][1]], y, SOFFIT, [i ? 1 : -1, 0]);
  } else if (b.near) {
    const rim = inset(t.tier ? (t.rear ? 0.4 : 0.5) : 1.4);
    ribbon(b, t.tier ? M.soffitDark : M.s3, last, y, rim, y, false);
    b.cap(M.soffit, ring(rim), y, true);
    // Round planting holes in the inner corners.
    if (!t.rear && t.tier) for (const x of [t.x0 + 1.6, t.x1 - 1.6]) b.cylinder(M.dark, x, y - 0.03, zb - 1.6, 0.7, 0.02, 16, { top: false, bottom: true });
  } else b.cap(M.soffit, ring(last), y, true);

  b.cap(M.bed, ring(e), t.y + 0.35);
  if (b.near) {
    const inner = inset(0.25);
    ribbon(b, st[0], e, top, inner, top);
    band(b, st[1], inner, t.y + 0.35, top, true);
  }
  shrubs(b, e, t.y + 0.4, t.rear ? 1.4 : 2.0, -0.5);
  if (b.near && !t.rear) shrubs(b, e, t.y + 0.4, 2.4, -1.3);
  const id = `pm-t${t.court}${t.tier}${t.rear}`;
  if (t.rear) lipCushions(b, id, e, top, [1.3, 2.6], { gap: 6 });
  else if (t.tier === 0) drape(b, e, [1.5, e.len - 1.5, 2.2, 0], top, { light: 0.7, bulge: 0.45 });
  else lipCushions(b, id, e, top, [1.1, 2.2], { gap: 2.5, bias: 0.8 });
}
