// Street level of UOB Plaza: lobbies behind clear glass, entrances and forecourt furniture.
// Layout follows commons-1192263, commons-69886432, commons-628134 and kartaview-1880690169-f269.
import { offsetRing, ringEdges, type Edge, type MeshBuilder, type Ring, type Surface, type Vec3 } from '../_kit/kit';
import { bar, front, hash, hoop, medallion, onEdge, rect } from './geom';
import type { Mats } from './mats';
import { faces, slab } from './shared-facade';
import { octo } from './shared-plan';

/** Light inside a room: k scales it, top is the ceiling height. */
const room = (b: MeshBuilder, k: number, top: number, fn: () => void) => b.shade({ glow: k, phase: top }, fn);
const isAxis = (e: Edge) => Math.abs(e.n[0]) > 0.99 || Math.abs(e.n[1]) > 0.99;

/** Granite pier in the facade frame, its face at z = 0. Deep horizontal joints, a stepped foot and a flared capital. */
export function pier(b: MeshBuilder, m: Mats, x0: number, x1: number, top: number, depth = 0.9, o: { lamp?: boolean; foot?: number; capital?: boolean } = {}) {
  const foot = o.foot ?? 0;
  const cap = b.near && o.capital !== false;
  bar(b, m.clad, x0, x1, foot - 0.5, cap ? top - 1.0 : top, -depth, 0, false);
  if (!b.near) return;
  bar(b, m.trim, x0 - 0.04, x1 + 0.04, foot + 0.55, foot + 0.8, -0.1, 0.06);
  bar(b, m.plinth, x0 - 0.02, x1 + 0.02, foot - 0.5, foot + 0.55, -0.1, 0.03, false);
  if (cap) {
    // stepped capital under the first floor
    bar(b, m.clad, x0 - 0.05, x1 + 0.05, top - 1.0, top - 0.7, -depth, 0.06);
    bar(b, m.clad, x0, x1, top - 0.7, top, -depth, 0.02, false);
  }
  if (o.lamp) {
    const x = (x0 + x1) / 2, y = top * 0.62;
    bar(b, m.metal, x - 0.08, x + 0.08, y, y + 1.0, 0, 0.14);
    front(b, m.lamp, x - 0.04, x + 0.04, y + 0.12, y + 0.88, 0.15);
  }
}

/** Pair of glass doors in a stainless portal, centred on x. */
export function doors(b: MeshBuilder, m: Mats, x: number, y: number, z: number, w = 2.0) {
  const h = 3.0, hw = w / 2;
  for (const s of [-1, 1]) bar(b, m.metal, x + s * hw - 0.07, x + s * hw + 0.07, y, y + h, z, z + 0.22, false);
  bar(b, m.metal, x - hw - 0.07, x + hw + 0.07, y + h, y + h + 0.22, z, z + 0.24);
  if (!b.near) return;
  bar(b, m.metal, x - 0.035, x + 0.035, y, y + h, z + 0.05, z + 0.14, false);
  for (const s of [-1, 1]) {
    const a = s < 0 ? x - hw + 0.09 : x + 0.035, c = s < 0 ? x - 0.035 : x + hw - 0.09;
    bar(b, m.metal, a, c, y, y + 0.22, z + 0.05, z + 0.13);
    bar(b, m.metal, a, c, y + h - 0.12, y + h, z + 0.05, z + 0.13);
    const px = x + s * 0.2;
    bar(b, m.metal, px - 0.022, px + 0.022, y + 0.8, y + 2.1, z + 0.19, z + 0.235);
  }
}

/** One glazed opening between piers: clear below `split`, frosted above, with a frame. */
function opening(b: MeshBuilder, m: Mats, x0: number, x1: number, y0: number, split: number, top: number, z: number, cols: number[] = [], rows: number[] = []) {
  if (split > y0) front(b, m.clear, x0, x1, y0, split, z);
  if (top > split) front(b, m.frost, x0, x1, Math.max(split, y0), top, z);
  const t = b.near ? 0.07 : 0.1;
  for (const x of cols) bar(b, m.frame, x - t, x + t, y0, top, z - 0.05, z + 0.14, false);
  for (const y of [split, ...rows]) if (y > y0 + 0.2 && y < top - 0.2) bar(b, m.frame, x0, x1, y - t, y + t, z - 0.05, z + 0.12);
  if (b.near) {
    for (const x of [x0 + 0.05, x1 - 0.05]) bar(b, m.frame, x - 0.05, x + 0.05, y0, top, z - 0.05, z + 0.1, false);
    bar(b, m.frame, x0, x1, y0, y0 + 0.1, z - 0.05, z + 0.1);
  }
}

/** Downlights in a ceiling over a rectangle. */
export function downlights(b: MeshBuilder, s: Surface, x0: number, z0: number, x1: number, z1: number, y: number, pitch = 3, r = 0.14) {
  const nx = Math.max(1, Math.round((x1 - x0) / pitch)), nz = Math.max(1, Math.round((z1 - z0) / pitch));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = x0 + ((i + 0.5) / nx) * (x1 - x0), z = z0 + ((j + 0.5) / nz) * (z1 - z0);
    b.cap(s, rect(x - r, z - r, x + r, z + r), y - 0.03, true);
  }
}

function counter(b: MeshBuilder, m: Mats, x: number, y: number, z: number, w: number) {
  b.box(m.inDark, [x - w / 2, y, z - 0.4], [x + w / 2, y + 1.0, z + 0.4]);
  b.box(m.inFloor, [x - w / 2 - 0.08, y + 1.0, z - 0.48], [x + w / 2 + 0.08, y + 1.06, z + 0.48]);
  if (b.near) for (let k = -w / 2 + 0.8; k < w / 2 - 0.5; k += 1.8) b.box(m.inDark, [x + k - 0.25, y + 1.06, z - 0.2], [x + k + 0.25, y + 1.42, z - 0.16]);
}

/** Round pierced screen behind the entrance, as in commons-1192263. */
function disc(b: MeshBuilder, m: Mats, y: number, z: number, r: number) {
  const n = b.pick(32, 14);
  b.poly(m.inGold, Array.from({ length: n }, (_, i): Vec3 => [Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r, z]));
  hoop(b, m.inSteel, 0, y, z + 0.15, r + 0.15, 0.2, n);
  if (b.near) for (const k of [-0.5, 0, 0.5]) {
    const l = Math.sqrt(1 - k * k) * r;
    bar(b, m.inSteel, k * r - 0.05, k * r + 0.05, y - l, y + l, z, z + 0.08, false);
    bar(b, m.inSteel, -l, l, y + k * r - 0.05, y + k * r + 0.05, z, z + 0.08);
  }
}

/** Pair of escalators climbing inward from z. */
function escalators(b: MeshBuilder, m: Mats, x: number, y: number, z: number, rise: number) {
  const run = rise * 1.7;
  for (const s of [-0.75, 0.75]) b.at(x + s, y, z, Math.PI / 2, () => {
    // local x runs inward
    slab(b, m.inDark, [[0, 0], [run, rise], [run + 1, rise], [run + 1, rise - 0.8], [run, rise - 0.8], [1.4, 0]], -0.5, 0.5);
    for (const k of [-0.55, 0.55]) {
      slab(b, m.inSteel, [[0, 0], [run, rise], [run, rise + 0.9], [0, 0.9]], k - 0.05, k + 0.05);
      if (b.near) b.beam(m.inYellow, [0, 0.95, k], [run, rise + 0.95, k], 0.1, 0.08);
    }
  });
}

function painting(b: MeshBuilder, m: Mats, x: number, y: number, z: number, w: number, h: number) {
  bar(b, m.inDark, x - w / 2 - 0.06, x + w / 2 + 0.06, y - 0.06, y + h + 0.06, z, z + 0.05, false);
  front(b, m.inArt, x - w / 2, x + w / 2, y, y + h, z + 0.06);
}

/** Side bay of Plaza One: pier, pane, pier with a stone spandrel across the middle. */
function sideBays(b: MeshBuilder, m: Mats, len: number, floor: number, top: number, z: number) {
  const n = Math.max(1, Math.round(len / 2.8)), w = len / n, p = Math.min(1.0, w * 0.36);
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + i * w;
    pier(b, m, Math.max(-len / 2, x - p / 2), Math.min(len / 2, x + p / 2), top, 1.2, { foot: floor, lamp: i === 1 && n > 2 });
  }
  const mid = floor + 6.6;
  for (let i = 0; i < n; i++) {
    const a = -len / 2 + i * w + p / 2, c = a + w - p;
    opening(b, m, a, c, floor + 0.8, mid, mid, z);
    bar(b, m.clad, a, c, mid, mid + 1.8, z - 0.3, -0.08);
    opening(b, m, a, c, mid + 1.8, mid + 1.8, top - 1.0, z);
    bar(b, m.clad, a, c, top - 1.0, top, z - 0.3, -0.08);
    bar(b, m.plinth, a, c, floor - 0.5, floor + 0.8, z - 0.3, -0.05);
  }
}

/** Entrance front of Plaza One: three doors between granite piers under a round medallion. */
function entranceFront(b: MeshBuilder, m: Mats, len: number, floor: number, top: number, z: number, open: boolean) {
  const h = len / 2, split = floor + 7.6, head = top - 0.6;
  const inner = 3.5, pw = 1.0, corner = 0.6;
  for (const s of [-1, 1]) {
    const X = (a: number, c: number): [number, number] => (s > 0 ? [a, c] : [-c, -a]);
    pier(b, m, ...X(inner, inner + pw), top, 1.3, { foot: floor });
    pier(b, m, ...X(h - corner, h), top, 1.3, { foot: floor, lamp: true });
    const [a, c] = X(inner + pw, h - corner);
    opening(b, m, a, c, floor + 0.8, split, head, z, [], [floor + 3.6, floor + 5.6, split + 2.0]);
    bar(b, m.plinth, a, c, floor - 0.5, floor + 0.8, z - 0.3, -0.05);
    if (b.near && open) {
      const px = s * (inner + pw / 2);
      bar(b, m.clad, px - 0.36, px + 0.36, floor + 1.5, floor + 2.1, 0, 0.04);
      for (let i = 0; i < 3; i++) front(b, m.darkMetal, px - 0.25 + i * 0.05, px + 0.25 - i * 0.05, floor + 1.95 - i * 0.16, floor + 2.0 - i * 0.16, 0.045);
    }
  }
  // door, narrow light, door, narrow light, door
  const cols = [-1.85, -0.85, 0.85, 1.85];
  opening(b, m, -inner, inner, open ? floor : floor + 0.8, split, head, z, cols, [floor + 3.6, floor + 5.6, split + 2.0]);
  if (open) { doors(b, m, -2.67, floor, z, 1.45); doors(b, m, 0, floor, z, 1.5); doors(b, m, 2.67, floor, z, 1.45); }
  else bar(b, m.plinth, -inner, inner, floor - 0.5, floor + 0.8, z - 0.3, -0.05);
  bar(b, m.clad, -h, h, head, top, z - 0.3, -0.06);
  medallion(b, m.frame, 0, split + 2.0, z + 0.25, 1.05);
}

/** Shell shared by both lobbies: plinth, floor, ceiling and core. */
function shell(b: MeshBuilder, m: Mats, outer: Ring, inner: Ring, coreR: Ring, floor: number, ceil: number) {
  faces(b, m.plinth, outer, -3, floor);
  room(b, 1, ceil, () => {
    b.cap(m.inFloor, inner, floor);
    b.cap(m.inCeil, inner, ceil, true, [coreR]);
    b.extrude(m.inDark, coreR, floor, ceil, { top: false, smooth: 0 });
  });
}

/** Lobby of Plaza One. `open` picks the fronts that have doors. */
export function lobbyOne(b: MeshBuilder, m: Mats, outer: Ring, core: number, floor: number, top: number, open: (e: Edge) => boolean) {
  if (b.lod === 2) { faces(b, m.lobby, outer, 0, top); return; }
  const coreR = octo(core, core * 1.5), ceil = top - 0.6, z = -0.8;
  shell(b, m, outer, offsetRing(outer, -0.2), coreR, floor, ceil);
  for (const e of ringEdges(outer)) onEdge(b, e, () => {
    const r = Math.max(Math.abs(e.mid[0]), Math.abs(e.mid[1]));
    if (isAxis(e) && r > 20) entranceFront(b, m, e.len, floor, top, z, open(e));
    else if (e.len > 2.2) sideBays(b, m, e.len, floor, top, z);
    else bar(b, m.clad, -e.len / 2, e.len / 2, floor, top, -0.8, 0, false);
    if (b.near && e.len > 5) room(b, 1, ceil, () => {
      for (let x = -e.len / 2 + 1.5; x < e.len / 2 - 1; x += 3) for (const d of [-2.2, -5]) b.cap(m.bulb, rect(x - 0.15, d - 0.15, x + 0.15, d + 0.15), ceil - 0.03, true);
    });
  });
  for (const e of ringEdges(coreR)) onEdge(b, e, () => {
    if (isAxis(e) && open(e)) {
      room(b, 1.0, ceil, () => {
        disc(b, m, floor + 3.4, 0.1, 2.3);
        // low display plinths under the screen
        for (const x of [-1.6, 0, 1.6]) b.box(m.inFloor, [x - 0.6, floor, 1.0], [x + 0.6, floor + 0.8, 1.8]);
        // inner glazed screen
        if (b.near) {
          for (let x = -3; x <= 3; x += 1.5) bar(b, m.inSteel, x - 0.05, x + 0.05, floor, floor + 6.4, 3.0, 3.1, false);
          for (const y of [3.2, 6.4]) bar(b, m.inSteel, -3, 3, floor + y, floor + y + 0.1, 3.0, 3.1);
        }
      });
      if (b.near) room(b, 1, ceil, () => escalators(b, m, -5.0, floor, 9.0, 3.6));
    } else if (isAxis(e)) room(b, 1.1, ceil, () => {
      front(b, m.inWall, -e.len / 2 + 0.5, e.len / 2 - 0.5, floor, floor + 5, 0.03);
      for (const x of [-2.6, 0, 2.6]) painting(b, m, x, floor + 1.3, 0.04, 1.8, 1.4 + hash(x, e.n[0]) * 0.6);
    });
    else room(b, 1, ceil, () => {
      front(b, m.inSteel, -0.8, 0.8, floor, floor + 2.8, 0.03);
      if (b.near) front(b, m.inDark, -0.02, 0.02, floor, floor + 2.8, 0.05);
    });
  });
  // mezzanine gallery around the core
  const gal = offsetRing(coreR, 2.2);
  room(b, 0.9, ceil, () => b.extrude(m.inWall, gal, floor + 6.6, floor + 7.2, { holes: [coreR], bottom: m.inCeil, smooth: 0 }));
  if (b.near) for (const e of ringEdges(gal)) onEdge(b, e, () => room(b, 0.9, ceil, () => {
    front(b, m.inSteel, -e.len / 2, e.len / 2, floor + 8.15, floor + 8.22, 0);
    for (let x = -e.len / 2; x <= e.len / 2; x += 1.5) front(b, m.inSteel, x - 0.03, x + 0.03, floor + 7.2, floor + 8.2, 0);
  }));
  b.detail('high', (d) => room(d, 1, ceil, () => {
    for (const e of ringEdges(coreR)) if (isAxis(e) && open(e)) onEdge(d, e, () => {
      // access gates and a security desk
      for (let k = 0; k < 4; k++) d.box(m.inSteel, [0.5 + k * 1.0, floor, 4.4], [0.75 + k * 1.0, floor + 1, 5.7]);
      counter(d, m, 4.5, floor, 1.2, 3);
      d.box(m.inWall, [-0.5 + 3.6, floor, 7.5], [0.5 + 3.6, ceil, 8.5], { top: false });
    });
  }), { light: 'none' });
}

/** Base of Plaza Two: broad piers framing tall frosted panes over a clear strip. */
export function lobbyTwo(b: MeshBuilder, m: Mats, outer: Ring, core: number, floor: number, top: number, open: (e: Edge) => boolean) {
  if (b.lod === 2) { faces(b, m.lobby, outer, 0, top); return; }
  const coreR = octo(core, core * 1.45), ceil = top - 0.6, z = -1.0;
  const pd = 1.4, head = top - 1.2, sill = floor + 0.9;
  shell(b, m, outer, offsetRing(outer, -0.25), coreR, floor, ceil);
  for (const e of ringEdges(outer)) onEdge(b, e, () => {
    const h = e.len / 2, main = open(e), c = 1.3, k = 3.3;
    for (const s of [-1, 1]) {
      const X = (a: number, q: number): [number, number] => (s > 0 ? [a, q] : [-q, -a]);
      pier(b, m, ...X(h - c, h), top, pd, { foot: floor, lamp: true, capital: false });
      pier(b, m, ...X(k, k + 1.1), top, pd, { foot: floor, capital: false });
      const [a, q] = X(k + 1.1, h - c);
      opening(b, m, a, q, sill, floor + 3.4, head, z);
      bar(b, m.plinth, a, q, floor - 0.5, sill, z - 0.3, z + 0.1);
    }
    const split = main ? floor + 6.4 : floor + 3.4;
    opening(b, m, -k, k, main ? floor : sill, split, head, z, [-1.1, 1.1], main ? [floor + 3.4] : []);
    if (main) doors(b, m, 0, floor, z, 2.0);
    else bar(b, m.plinth, -k, k, floor - 0.5, sill, z - 0.3, z + 0.1);
    bar(b, m.clad, -h, h, head, top, z - 0.3, -0.06);
    if (b.near) room(b, 1.1, ceil, () => {
      for (let x = -h + 2; x < h - 1; x += 3) b.cap(m.bulb, rect(x - 0.15, -2.6, x + 0.15, -2.3), ceil - 0.03, true);
      counter(b, m, 0, floor, -4.2, 4);
      front(b, m.inWall, -h + 1, h - 1, floor, floor + 4, -5.6);
    });
  });
}

/** Banking hall under the podium. Clear glass faces the city room (commons-628134); the outer fronts are frosted over a clear strip (commons-91204401). */
export function bankingHall(b: MeshBuilder, m: Mats, r: Ring, box: [number, number, number, number], top: number) {
  const [x0, z0, x1, z1] = box, y = 0.3, ceil = top - 0.5;
  if (b.lod === 2) { faces(b, m.hall, r, -3, top); return; }
  const cx = (x0 + x1) / 2 + 3, cz = (z0 + z1) / 2;
  faces(b, m.plinth, r, -1, y);
  room(b, 1.0, ceil, () => {
    b.cap(m.inFloor, r, y);
    b.cap(m.inCeil, r, ceil, true);
    // curved enclosure with a low mezzanine, leaving the view through the hall open
    b.cylinder(m.inSteel, cx + 2, y + 4.2, cz, 5.5, ceil - y - 4.2, b.pick(28, 12), { top: false });
    b.box(m.inWall, [cx - 5, y + 3.6, cz - 11], [cx + 8, y + 4.2, cz + 11], { bottom: m.inCeil });
    b.box(m.inBlue, [cx - 5.03, y + 3.75, cz - 11.03], [cx + 8.03, y + 4.05, cz + 11.03], { top: false });
    for (const z of [cz - 9, cz, cz + 9]) for (const x of [cx - 3.5, cx + 6.5]) b.box(m.inWall, [x - 0.5, y, z - 0.5], [x + 0.5, y + 3.6, z + 0.5], { top: false });
    b.at(cx - 2, 0, cz, -Math.PI / 2, () => { counter(b, m, -5, y, 1.5, 6); counter(b, m, 5, y, 1.5, 6); });
    if (b.near) {
      downlights(b, m.bulb, x0 + 6, z0 + 2, x1 - 1, z1 - 2, ceil, 3.5, 0.1);
      downlights(b, m.bulb, cx - 5, cz - 11, cx + 8, cz + 11, y + 3.6, 3, 0.1);
      for (let i = 0; i < 6; i++) {
        const x = x0 + 12 + (i % 3) * 3, z = z0 + 4 + Math.floor(i / 3) * 2.2;
        b.box(m.inFabric, [x - 1, y + 0.3, z - 0.3], [x + 1, y + 0.45, z + 0.3], { bottom: true });
        b.box(m.inFabric, [x - 1, y + 0.45, z + 0.22], [x + 1, y + 0.85, z + 0.3]);
        b.box(m.inDark, [x - 0.8, y, z - 0.1], [x + 0.8, y + 0.3, z + 0.1], { top: false });
      }
      // cash machines and planters
      for (let i = 0; i < 4; i++) b.box(m.inSteel, [cx + 1, y, cz - 6 + i * 1.1], [cx + 1.5, y + 1.7, cz - 5.2 + i * 1.1]);
      for (const z of [cz - 14, cz + 14]) {
        b.cylinder(m.inDark, x0 + 8, y, z, 0.6, 0.7, 10);
        b.ellipsoid(m.inLeaf, [x0 + 8, y + 2.3, z], [1.0, 1.1, 1.0], 8, 6);
        b.cylinder(m.inDark, x0 + 8, y + 0.7, z, 0.06, 1.0, 5, { top: false });
      }
    }
  });
  for (const e of ringEdges(r)) onEdge(b, e, () => {
    const h = e.len / 2, n = Math.max(1, Math.round(e.len / 2.2)), w = e.len / n, inner = e.n[0] < -0.5;
    if (inner) {
      front(b, m.clear, -h, h, y, y + 3.4, 0);
      front(b, m.veil, -h, h, y + 3.4, top, 0);
    } else {
      front(b, m.clear, -h, h, y, y + 2.6, 0);
      front(b, m.frost, -h, h, y + 2.6, top, 0);
    }
    for (let i = 0; i <= n; i += b.near ? 1 : 2) { const x = -h + i * w; bar(b, m.frame, x - 0.06, x + 0.06, y, top, -0.05, 0.2, false); }
    for (const t of inner ? [3.4, 5.8] : [2.6, 7.0]) bar(b, m.frame, -h, h, y + t - 0.06, y + t + 0.06, -0.05, 0.16);
    bar(b, m.frame, -h, h, ceil, top, -0.2, 0.1);
    if (!isAxis(e)) for (const x of [-2.6, 2.6]) { doors(b, m, x - 1.1, y, 0, 2.0); doors(b, m, x + 1.1, y, 0, 2.0); }
    else if (Math.abs(e.n[1]) > 0.9) doors(b, m, -h + (Math.floor(n / 2) + 0.5) * w, y, 0, 2.0);
  });
  b.detail('high', (d) => room(d, 1.0, ceil, () => {
    d.at(cx + 3, 0, cz, -Math.PI / 2, () => {
      front(d, m.inWall, -8, 8, y, y + 3.6, 0);
      for (const x of [-6, -2, 2, 6]) painting(d, m, x, y + 1.2, 0.02, 2.2, 1.5);
    });
    for (let z = cz - 11; z <= cz + 11; z += 2) d.box(m.inSteel, [cx - 5, y + 4.2, z], [cx - 4.95, y + 5.2, z + 0.05]);
    d.box(m.inSteel, [cx - 5, y + 5.2, cz - 11], [cx - 4.93, y + 5.26, cz + 11]);
  }), { light: 'none' });
}

// ---------- furniture ----------
/** Raised grey granite planter. */
export function planter(b: MeshBuilder, m: Mats, x: number, z: number, w: number, d: number, rot = 0, h = 0.75) {
  b.at(x, 0, z, rot, () => {
    b.block(m.plinth, 0, -0.5, 0, w, h + 0.5, d, { bevel: 0.04 });
    b.cap(m.soil, rect(-w / 2 + 0.15, -d / 2 + 0.15, w / 2 - 0.15, d / 2 - 0.15), h + 0.02);
  });
}
/** Solid dark granite block bench, as on the Boat Quay forecourt. */
export function bench(b: MeshBuilder, m: Mats, x: number, y: number, z: number, rot: number, w = 2.0) {
  b.block(m.darkStone, x, y - 0.1, z, w, 0.58, 0.6, { rotY: rot, bevel: 0.03 });
}
export function bollard(b: MeshBuilder, m: Mats, x: number, y: number, z: number) {
  b.cylinder(m.metal, x, y, z, 0.09, 0.9, 8);
}
export function bin(b: MeshBuilder, m: Mats, x: number, y: number, z: number) {
  b.block(m.darkMetal, x, y, z, 0.5, 0.95, 0.5, { bevel: 0.03 });
  b.box(m.metal, [x - 0.26, y + 0.7, z - 0.26], [x + 0.26, y + 0.8, z + 0.26], { top: false });
}
/** Slim dark pole with a flat box head (kartaview-1880690169-f269). */
export function lampPost(b: MeshBuilder, m: Mats, x: number, y: number, z: number, rot = 0) {
  b.at(x, y, z, rot, () => {
    b.cylinder(m.darkMetal, 0, 0, 0, 0.08, 5.2, 6, { rTop: 0.06, top: false });
    b.box(m.darkMetal, [-0.15, 5.15, -0.1], [0.15, 5.3, 0.7], { bottom: true });
    b.cap(m.lamp, rect(-0.11, 0.15, 0.11, 0.65), 5.14, true);
  });
}
/** Steps descending outward from z = 0. */
export function steps(b: MeshBuilder, m: Mats, w: number, top: number, bottom: number, n = 5) {
  for (let i = 0; i < n; i++) {
    const y = top - ((top - bottom) * (i + 1)) / (n + 1);
    bar(b, m.step, -w / 2, w / 2, bottom - 0.5, y, i * 0.38 - 0.01, (i + 1) * 0.38);
  }
  if (b.near) for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.5), L = n * 0.38;
    b.strut(m.metal, [x, top + 0.9, -0.2], [x, bottom + 0.9, L + 0.2], 0.025, 5);
    b.strut(m.metal, [x, top, -0.2], [x, top + 0.9, -0.2], 0.022, 5);
    b.strut(m.metal, [x, bottom, L + 0.2], [x, bottom + 0.9, L + 0.2], 0.022, 5);
  }
}

/** Square tree pit with a dark kerb. */
export function treePit(b: MeshBuilder, m: Mats, x: number, y: number, z: number) {
  b.cap(m.darkStone, rect(x - 1.5, z - 1.5, x + 1.5, z + 1.5), y + 0.015);
  b.cap(m.soil, rect(x - 1.3, z - 1.3, x + 1.3, z + 1.3), y + 0.025);
}
