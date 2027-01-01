// Recessed shopfronts, entrances and halls with modelled rooms behind clear glass.
import type { Surf } from '../_kit/kit';
import { BOX, DN, F, face, hash, LT, RT, UP, type Rect, type Wall } from './geom';
import { M } from './mats';
import { BAYS, isVehicle, type Bay, type Face } from './site';

const PIER = 0.5, FLOOR = 0.1;

export function span(w: Wall, a: number, c: number): [number, number] {
  const p = w.u(a), q = w.u(c);
  return p < q ? [p, q] : [q, p];
}
export const baysOn = (f: Face) => BAYS.filter((b) => b.f === f);
export const holesOn = (w: Wall, f: Face): Rect[] => baysOn(f).map((b) => [...span(w, b.a, b.c), -3, b.h] as Rect);

/** Glazed door pair in the plane o. */
export function doors(w: Wall, u: number, y: number, o: number, width = 2.2, h = 2.8, frame: Surf = M.shopFrame) {
  const a = u - width / 2, c = u + width / 2, t = 0.07;
  w.box(frame, a - 0.1, a, y, y + h + 0.1, o - 0.08, o + 0.08);
  w.box(frame, c, c + 0.1, y, y + h + 0.1, o - 0.08, o + 0.08);
  w.box(frame, a - 0.1, c + 0.1, y + h, y + h + 0.14, o - 0.08, o + 0.1);
  for (const [l, r] of [[a, u], [u, c]]) {
    w.box(frame, l, l + t, y, y + h, o - 0.03, o + 0.03, F | LT | RT);
    w.box(frame, r - t, r, y, y + h, o - 0.03, o + 0.03, F | LT | RT);
    w.box(frame, l, r, y, y + 0.18, o - 0.03, o + 0.03, F | UP);
    w.box(frame, l, r, y + h - t, y + h, o - 0.03, o + 0.03, F | DN);
  }
  for (const s of [-0.14, 0.14]) {
    w.box(M.steel, u + s - 0.02, u + s + 0.02, y + 0.7, y + 1.9, o + 0.08, o + 0.12, BOX);
    for (const yy of [0.85, 1.75]) w.box(M.steel, u + s - 0.015, u + s + 0.015, y + yy, y + yy + 0.03, o, o + 0.08, UP | LT | RT);
  }
  // operator housing over the doors
  w.box(frame, a - 0.1, c + 0.1, y + h + 0.14, y + h + 0.3, o, o + 0.14, F | UP | DN);
}

/** Mullioned glazing across an opening. */
export function glazing(w: Wall, u0: number, u1: number, y0: number, y1: number, o: number, pitch = 1.8, rails: number[] = [3.1], frame: Surf = M.shopFrame) {
  w.q(M.clear, u0, u1, y0, y1, o);
  const n = Math.max(1, Math.round((u1 - u0) / pitch));
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    w.box(frame, u - 0.04, u + 0.04, y0, y1, o - 0.1, o + 0.06, F | LT | RT);
  }
  for (const y of [y0 + 0.06, ...rails, y1 - 0.06]) if (y < y1) w.box(frame, u0, u1, y - 0.05, y + 0.05, o - 0.08, o + 0.05, F | UP | DN);
}

export function table(w: Wall, u: number, o: number, y = FLOOR, seats = 2) {
  w.box(M.inWood, u - 0.45, u + 0.45, y + 0.72, y + 0.77, o - 0.45, o + 0.45, BOX);
  w.box(M.inDark, u - 0.05, u + 0.05, y, y + 0.72, o - 0.05, o + 0.05, F | LT | RT);
  for (let i = 0; i < seats; i++) {
    const s = i ? 1 : -1, c = u + s * 0.8;
    w.box(M.inFabric, c - 0.22, c + 0.22, y + 0.42, y + 0.48, o - 0.22, o + 0.22, BOX);
    w.box(M.inFabric, c + s * 0.2 - 0.03, c + s * 0.2 + 0.03, y + 0.48, y + 0.9, o - 0.22, o + 0.22, BOX);
    w.box(M.inDark, c - 0.04, c + 0.04, y, y + 0.42, o - 0.04, o + 0.04, F | LT | RT);
  }
}

export function shelves(w: Wall, u0: number, u1: number, o: number, seed: number, y0 = 0.9, rows = 4) {
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * 0.5;
    w.box(M.inWood, u0, u1, y, y + 0.04, o, o + 0.35, F | UP | DN);
    for (let u = u0 + 0.1, k = 0; u < u1 - 0.4; k++) {
      const h = hash(seed, r, k), wd = 0.2 + h * 0.35;
      if (h > 0.15) w.box(M.goods[Math.floor(hash(seed, k, r + 9) * 5)], u, u + wd, y + 0.04, y + 0.2 + h * 0.22, o + 0.05, o + 0.3, F | UP | LT | RT);
      u += wd + 0.06;
    }
  }
}

export function pendant(w: Wall, u: number, y: number, o: number, top: number) {
  w.box(M.inDark, u - 0.01, u + 0.01, y + 0.25, top, o - 0.01, o + 0.01, F | LT);
  w.box(M.inDark, u - 0.2, u + 0.2, y + 0.05, y + 0.25, o - 0.2, o + 0.2, F | LT | RT | UP);
  w.box(M.lamp, u - 0.16, u + 0.16, y, y + 0.05, o - 0.16, o + 0.16, F | LT | RT | DN);
}

function furnish(w: Wall, b: Bay, u0: number, u1: number, front: number, back: number, top: number) {
  const mid = (u0 + u1) / 2, W = u1 - u0, D = front - back, y = FLOOR;
  if (b.kind === 'cafe') {
    w.q(M.inWood, u0 + 0.6, u1 - 0.6, 0.9, 3.6, back + 0.03);
    shelves(w, u0 + 1, u1 - 1, back + 0.03, b.i, 1.5, 3);
    w.box(M.inDark, u0 + 1, u1 - 1.6, y, y + 1.0, back + 1.3, back + 2, F | LT | RT);
    w.box(M.inFloor, u0 + 0.95, u1 - 1.55, y + 1.0, y + 1.06, back + 1.25, back + 2.08, BOX);
    w.q(M.lampDim, u0 + 1.1, u1 - 1.7, y + 0.05, y + 0.1, back + 2.02);
    for (let u = u0 + 1.6; u < u1 - 1.2; u += 2.8) {
      if (Math.abs(u - mid) < 1.3) continue;
      table(w, u, front - 1.4);
      if (D > 5.5) table(w, u, front - 3.3);
      pendant(w, u, 2.6, front - 1.4, top);
    }
    for (let u = u0 + 1.8; u < u1 - 2; u += 2) pendant(w, u, 2.8, back + 1.7, top);
  } else if (b.kind === 'shop') {
    shelves(w, u0 + 0.5, u1 - 0.5, back, b.i, 0.6, 5);
    w.q(M.lampDim, u0 + 0.5, u1 - 0.5, 3.3, 3.36, back + 0.4);
    for (const s of [-1, 1]) {
      const u = mid + s * W * 0.28;
      w.box(M.inWood, u - 0.8, u + 0.8, y, y + 0.8, front - 3, front - 2, F | UP | LT | RT);
      for (let k = 0; k < 4; k++) w.box(M.goods[(k + b.i) % 5], u - 0.7 + k * 0.37, u - 0.42 + k * 0.37, y + 0.8, y + 1 + hash(k, b.i) * 0.3, front - 2.8, front - 2.3, F | UP | LT | RT);
      // display plinth in the window
      w.box(M.inCeil, u - 0.5, u + 0.5, y, y + 0.4, front - 1.2, front - 0.5, F | UP | LT | RT);
      w.box(M.goods[(b.i + (s > 0 ? 1 : 3)) % 5], u - 0.2, u + 0.2, y + 0.4, y + 1.7, front - 0.95, front - 0.75, BOX);
    }
  } else if (b.kind === 'entry') {
    // corridor into the mall with a lit end wall
    w.q(M.inWood, mid - 2, mid + 2, y, 3.8, back + 0.03);
    w.q(M.lampDim, mid - 2, mid + 2, 3.8, 3.9, back + 0.05);
    for (const s of [-1, 1]) {
      const u = mid + s * (W / 2 - 0.05);
      for (let o = front - 2.5; o > back + 1; o -= 2.5) { w.e(M.inWood, u, 0.4, 3.4, o - 0.6, o + 1, -s); w.e(M.lampDim, u - s * 0.03, 1, 3, o + 0.15, o + 0.25, -s); }
      const [px, , pz] = w.p(mid + s * 1.8, 0, front - 1.2);
      w.b.cylinder(M.inDark, px, y, pz, 0.25, 0.6, 10, { rTop: 0.32 });
      w.b.cylinder(M.inGreen, px, y + 0.6, pz, 0.18, 0.6, 8, { rTop: 0.42 });
      w.b.cylinder(M.inGreen, px, y + 1.2, pz, 0.42, 0.5, 8, { rTop: 0.1 });
    }
  }
}

function hallRoom(w: Wall, u0: number, u1: number, front: number, back: number, top: number) {
  const mid = (u0 + u1) / 2, y = FLOOR;
  // dark bays between stone piers, each under a cove
  const n = Math.max(2, Math.round((u1 - u0) / 4.5)), pw = (u1 - u0) / n;
  for (let i = 0; i < n; i++) {
    const a = u0 + i * pw;
    w.q(i % 2 ? M.hallDark : M.hallWood, a + 0.6, a + pw - 0.6, y, top - 1.2, back + 0.04);
    w.box(M.cove, a + 0.6, a + pw - 0.6, top - 1.3, top - 1.2, back, back + 0.3, F | DN);
    w.box(M.hallStone, a, a + 0.6, y, top, back, back + 0.6, F | LT | RT);
  }
  for (let o = front - 2; o > back + 1; o -= 3) w.box(M.cove, u0 + 1, u1 - 1, top - 0.08, top, o, o + 0.12, F | DN);
  w.box(M.hallDark, mid - 2.5, mid + 2.5, y, y + 1.05, back + 3, back + 3.8, F | LT | RT);
  w.box(M.hallFloor, mid - 2.6, mid + 2.6, y + 1.05, y + 1.12, back + 2.95, back + 3.9, BOX);
  w.q(M.lampDim, mid - 2.4, mid + 2.4, y + 0.05, y + 0.12, back + 3.82);
  if (top > 9) {
    // mezzanine
    w.box(M.hallStone, u0, u1, 5.6, 6.2, back, back + 3, F | UP | DN);
    w.q(M.railClear, u0, u1, 6.2, 7.3, back + 2.95);
    w.box(M.steel, u0, u1, 7.3, 7.36, back + 2.9, back + 3, F | UP | DN);
    w.box(M.cove, u0 + 0.5, u1 - 0.5, 5.52, 5.6, back + 2.6, back + 2.75, F | DN);
  }
  for (const s of [-1, 1]) {
    const u = mid + s * (u1 - u0) * 0.3;
    w.box(M.inFabric2, u - 1.1, u + 1.1, y, y + 0.45, front - 3, front - 2.2, F | UP | LT | RT);
    w.box(M.inFabric2, u - 1.1, u + 1.1, y + 0.45, y + 0.85, front - 3, front - 2.8, F | UP | LT | RT);
  }
}

/** Painted arrow on the road, pointing in (-1) or out (1). */
function arrow(w: Wall, u: number, o: number, dir: number, y = 0.08) {
  const L = 1.6 * dir;
  w.h(M.paint, u - 0.1, u + 0.1, y, Math.min(o - L, o + L * 0.3), Math.max(o - L, o + L * 0.3));
  const p = [w.p(u - 0.45, y, o + L * 0.3), w.p(u + 0.45, y, o + L * 0.3), w.p(u, y, o + L)];
  face(w.b, M.paint, dir > 0 ? p : p.reverse());
}

/** Carpark or delivery mouth falling away into darkness. */
function drive(w: Wall, b: Bay, a: number, c: number) {
  const lod = w.b.lod, u0 = a + 0.7, u1 = c - 0.7, mid = (u0 + u1) / 2, top = b.h - 1.3, front = -b.set, back = front - b.d;
  w.q(M.darkStone, a, c, -3, 0);
  if (lod === 2) { w.q(M.void, a, c, 0, b.h); return; }
  for (const [l, r] of [[a, u0], [u1, c]]) w.box(M.brushed, l, r, 0, b.h, front, 0.35, F | LT | RT);
  w.box(M.fascia, u0, u1, top, b.h, front, 0.2, F | DN);
  w.b.shade({ ao: w.deep(0, b.d * 0.6, 0.1) }, () => {
    w.shell(null, M.tunnel, u0, u1, 0, top, b.d + b.set, 0, M.tunnel, null);
    w.h(M.asphalt, u0, u1, 0.06, back, 0.4);
  });
  w.q(M.void, u0, u1, 0, top, back);
  if (lod === 1) return;
  for (let o = front - 3; o > back + 1; o -= 3.5) w.h(M.lampCool, mid - 1.2, mid + 1.2, top - 0.03, o, o + 0.12, true);
  // height gantry
  w.box(M.steel, u0, u1, top - 0.5, top - 0.4, front - 0.4, front - 0.3, BOX);
  for (let u = u0 + 0.2; u < u1 - 0.4; u += 0.8) w.q(M.red, u, u + 0.4, top - 0.5, top - 0.4, front - 0.28);
  w.box(M.kerb, mid - 0.35, mid + 0.35, 0, 0.22, front - 5, front + 0.2, F | UP | LT | RT);
  for (const s of [-1, 1]) {
    w.box(M.steel, mid + s * 0.2 - 0.15, mid + s * 0.2 + 0.15, 0.2, 1.2, front - 2.6 - s, front - 2.3 - s, BOX);
    const [l, r] = s < 0 ? [u0 + 0.4, mid - 0.4] : [mid + 0.4, u1 - 0.4];
    w.box(M.paint, l, r, 0.95, 1.05, front - 2.5 - s, front - 2.42 - s, BOX);
    arrow(w, (l + r) / 2, 1.6, s);
  }
}

/** Tall open drive-through under the slat frame. */
function through(w: Wall, b: Bay, a: number, c: number) {
  const lod = w.b.lod, top = b.h, d = b.d, mid = (a + c) / 2;
  w.q(M.darkStone, a, c, -3, 0);
  if (lod === 2) { w.q(M.lobby, a, c, 0, top); return; }
  // dark head band under the frame
  w.box(M.fascia, a - 0.6, c + 0.6, top - 0.9, top, -0.5, 1.6, F | DN | LT | RT);
  const ceil = top - 0.9;
  if (lod === 1) {
    w.shell(M.lobby, M.stone, a, c, 0, ceil, 8, 0, M.fascia, M.pavingDark);
    w.box(M.darkClad, c - 2.4, c, 0, ceil, -8, 0, F | LT);
    return;
  }
  const fall = (x: number, _y: number, z: number) => 0.3 + 0.8 * Math.exp(-Math.max(0, -((x - w.from[0]) * w.n[0] + (z - w.from[1]) * w.n[1])) / 8);
  // stone side wall on the right, stepped forward at the mouth
  w.box(M.darkClad, c - 2.2, c + 5.4, 0, 5.1, -0.3, 0.4, F | LT | RT | UP);
  w.box(M.darkClad, c - 2.2, c + 0.6, 0, ceil, -3, 0.38, F | LT | RT);
  w.b.shade({ glow: fall, phase: 1 }, () => {
    w.h(M.driveFloor, a, c, 0.07, -d, 0.3);
    for (let o = -4; o > -d; o -= 6) w.h(M.driveLane, a, c - 2.2, 0.08, o - 0.8, o);
    w.h(M.driveLane, mid - 0.4, mid + 0.4, 0.085, -d, 0);
    w.h(M.driveSoffit, a, c, ceil, -d, -0.5, true);
    w.e(M.driveStone[1], c - 2.2, 0, ceil, -d, -3, -1);
    // coursed stone, each course slightly proud
    for (let r = 0; r * 0.45 < ceil - 0.3; r++) for (let o = -3 - (r % 2) * 1.2, k = 0; o > -d; o -= 2.4, k++) {
      const o0 = Math.max(-d, o - 2.4), o1 = Math.min(-3, o);
      w.box(M.driveStone[Math.floor(hash(r, k, 3) * 4)], c - 2.24 - 0.05 * hash(k, r), c - 2.2, r * 0.45 + 0.02, r * 0.45 + 0.43, o0 + 0.02, o1 - 0.02, LT | UP);
    }
    w.box(M.cove, c - 2.6, c - 2.4, ceil - 0.12, ceil, -d, -3, DN | LT);
    w.e(M.driveStone[3], a, 0, ceil, -d, 0, 1);
    w.q(M.driveEnd, a, c, 0, ceil, -d);
  });
  for (let u = a + 2; u < c - 2; u += 2.5) w.box(M.shopFrame, u - 0.1, u + 0.1, 0, ceil, -d, -d + 0.3, F | LT | RT);
  w.box(M.shopFrame, a, c, 4, 4.3, -d, -d + 0.3, F | UP);
  for (let u = a + 1.5; u < c - 2.5; u += 1.5) w.box(M.shopFrame, u - 0.04, u + 0.04, ceil - 0.12, ceil, -d, -0.5, DN | LT | RT);
  for (let o = -3; o > -d; o -= 3) for (let u = a + 2.2; u < c - 3; u += 3) w.h(M.lamp, u - 0.1, u + 0.1, ceil - 0.02, o - 0.1, o + 0.1, true);
  // glazed shopfront along the left wall
  for (let o = -2; o > -d + 4; o -= 6) {
    w.e(M.lobby, a + 0.05, 0.1, 4.5, o - 5, o, 1);
    w.box(M.shopFrame, a, a + 0.3, 0, ceil, o, o + 0.4, F | RT);
  }
  w.box(M.shopFrame, a, a + 0.3, 4.5, 4.8, -d, 0, RT | DN);
  for (let o = -4; o > -d + 3; o -= 1.8) { const [x, , z] = w.p(mid - 3, 0, o); w.b.cylinder(M.steel, x, 0.07, z, 0.1, 0.9, 8); }
  arrow(w, mid + 0.8, -1.5, -1, 0.1); arrow(w, mid + 3.6, -1.5, 1, 0.1);
}

/** Covered hotel drop-off behind steel-clad piers. */
function porch(w: Wall, b: Bay, a: number, c: number) {
  const lod = w.b.lod, top = b.h - 0.6, d = b.d, mid = (a + c) / 2;
  w.q(M.darkStone, a, c, -3, 0);
  if (lod === 2) { w.q(M.void, a, c, 0, b.h); return; }
  w.box(M.fascia, a, c, top, b.h, -0.3, 0.3, F | DN);
  w.b.shade({ ao: w.deep(0, d, 0.45) }, () => w.shell(M.porchStone, M.tunnel, a, c, 0, top, d, 0, M.darkClad, null));
  w.h(M.asphalt, a, c, 0.06, -d, 0.4);
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const u = a + 0.8 + ((c - a - 1.6) * i) / n;
    w.box(M.brushed, u - 0.8, u + 0.8, 0, top, -1.6, 0.1, F | LT | RT | 32);
  }
  w.q(M.lobby, mid - 5, mid + 5, 0.1, 4.2, -d + 0.05);
  if (lod === 1) return;
  w.box(M.kerb, a, c, 0, 0.2, -d, -d + 2.5, F | UP);
  for (let u = a + 2; u < c - 1; u += 3) {
    w.box(M.shopFrame, u - 0.05, u + 0.05, top - 0.2, top, -d, -0.3, DN | LT | RT);
    w.h(M.lamp, u + 1.3, u + 1.6, top - 0.02, -5, -4.7, true);
  }
  for (let u = mid - 5; u <= mid + 5.01; u += 2) w.box(M.shopFrame, u - 0.06, u + 0.06, 0.2, 4.2, -d, -d + 0.2, F | LT | RT);
  w.box(M.shopFrame, mid - 5, mid + 5, 4.2, 4.4, -d, -d + 0.3, F | DN);
  for (let u = a + 3; u < c - 2; u += 2.5) { const [x, , z] = w.p(u, 0, -d + 2.2); w.b.cylinder(M.steel, x, 0.2, z, 0.1, 0.85, 8); }
}

export function shopfront(w: Wall, b: Bay, skin: Surf = M.darkStone) {
  const [a, c] = span(w, b.a, b.c), lod = w.b.lod;
  if (isVehicle(b.kind)) { (b.kind === 'drive' ? drive : b.kind === 'through' ? through : porch)(w, b, a, c); return; }
  const u0 = a + PIER, u1 = c - PIER, mid = (u0 + u1) / 2;
  const tall = b.kind === 'hall';
  const top = b.h - (tall ? 0.6 : 0.9), front = -b.set, back = front - b.d;
  w.q(M.darkStone, a, c, -3, 0);
  if (lod === 2) { w.q(M.lobby, a, c, 0, b.h, 0, tall ? 0 : -0.3); return; }
  // piers and head
  w.box(skin, a, u0, 0, b.h, 0, 0.3, F | LT | RT);
  w.box(skin, u1, c, 0, b.h, 0, 0.3, F | LT | RT);
  w.box(tall ? M.frame : M.fascia, u0, u1, top, b.h, 0, 0.2, F | DN | UP);
  w.b.shade({ ao: w.deep(0, b.set, 0.5) }, () => {
    w.h(M.fascia, u0, u1, top, front, 0, true);
    w.e(skin, u0, 0, top, front, 0.3, 1); w.e(skin, u1, 0, top, front, 0.3, -1);
  });
  w.h(M.pavingDark, u0, u1, FLOOR, front, 0.3);
  w.q(M.kerb, u0, u1, -0.5, FLOOR, 0.3);
  if (lod === 1) {
    w.b.shade({ glow: 0.6 + 0.6 * hash(b.i, 4) }, () => w.q(M.lobby, u0, u1, 0, top, front, tall ? 0 : -0.4));
    return;
  }
  // soffit downlights
  for (let u = u0 + 1; u < u1 - 0.5; u += 2) w.h(M.lamp, u - 0.12, u + 0.12, top - 0.02, front / 2 - 0.12, front / 2 + 0.12, true);

  const level = 0.65 + 0.6 * hash(b.i, 4);
  const depth = (x: number, _y: number, z: number) => {
    const o = (x - w.from[0]) * w.n[0] + (z - w.from[1]) * w.n[1];
    return 0.35 + 0.9 * Math.exp(-Math.max(0, front - o) / 3);
  };
  w.b.shade({ glow: depth, phase: level }, () => {
    if (tall) {
      w.shell(M.hallStone, M.hallStone, u0, u1, FLOOR, top, b.d, front, M.hallCeil, M.hallFloor);
      hallRoom(w, u0, u1, front, back, top);
    } else {
      const wall = hash(b.i, 1) < 0.5 ? M.inWall : M.inWall2;
      w.shell(wall, wall, u0, u1, FLOOR, top, b.d, front, M.inCeil, M.inFloor);
      for (let o = front - 1.2; o > back + 0.5; o -= 2.2) w.h(M.lamp, u0 + 0.8, u1 - 0.8, top - 0.02, o, o + 0.1, true);
      furnish(w, b, u0, u1, front, back, top);
    }
  });
  glazing(w, u0, u1, FLOOR, top, front, tall ? 2 : 1.7, tall ? [3.2, 6.4, 9.4] : [3.2]);
  if (tall) { doors(w, mid - 1.6, FLOOR, front + 0.02, 2.4, 3); doors(w, mid + 1.6, FLOOR, front + 0.02, 2.4, 3); }
  else doors(w, mid, FLOOR, front + 0.02, b.kind === 'entry' ? 3 : 2.2);
  if (b.kind === 'entry') {
    w.box(M.fascia, u0 + 0.5, u1 - 0.5, 3.6, 3.85, front, 0.9, BOX);
    w.h(M.lamp, u0 + 1, u1 - 1, 3.58, 0.3, 0.45, true);
  }
}
