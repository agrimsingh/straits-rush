/** Finishes and construction helpers for Bayfront station. */
import type { UV } from '../../kit/atlas';
import { M, lit, type Build, type Face, type Group } from '../../kit/build';
import { bevelBox } from '../../kit/bevel';
import { FX, cctv, detector, jitter, plate, rodCamera, speaker, sprinkler, vent } from '../../kit/fixtures';
import { P, type MeshBuf, type Surf, type V3 } from '../../kit/mesh';
import type { Network } from '../../network';
import type { Rect } from '../../walk';
import { accessFloor, destPanel, doorName, exitLamp, floorNotice, goH, goSign, pierSign, routeMap, standMap, wayH, waySign, wrapAd, type Go, type Head, type Way } from './signs';

export const PI = Math.PI, FE = PI / 2, FW = -PI / 2;
export const LIGHT: V3 = [1, 0.95, 0.9], WARM: V3 = [1, 0.86, 0.68];

/** Pattern ids drawn by dress.ts. */
export const Q = { floor: 64, rings: 65, art: 66, stone: 67, wall: 68, ceil: 69, guide: 70, vinyl: 73, trough: 75, frit: 76, rib: 77, tiles: 78, mirror: 79, grille: 80, frost: 81, pier: 82, platCeil: 83, fin: 84 } as const;

export const S = {
  floor: { c: 0xa4a29e, p: Q.floor, r: 0.05 },
  rings: { c: 0xc4bfb6, p: Q.rings, r: 0.08 },
  tiles: { c: 0xa09c97, p: Q.tiles, r: 0.22 },
  stone: { c: 0xa6a29c, p: Q.stone, r: 0.3 },
  pier: { c: 0xaaa69f, p: Q.pier, r: 0.3 },
  wall: { c: 0xa8a8a6, p: Q.wall, r: 0.26, m: 0.4 },
  ceil: { c: 0xa0a1a1, p: Q.ceil, r: 0.3, m: 0.65 },
  platCeil: { c: 0x9c9c9c, p: Q.platCeil, r: 0.34, m: 0.6 },
  soffit: { c: 0xa8a8a6, r: 0.4, m: 0.25 },
  steel: { c: 0xb4b7ba, p: P.brushed, r: 0.36, m: 0.9 },
  dark: { c: 0x34373c, r: 0.45, m: 0.4 },
  navy: { c: 0x161a24, r: 0.5 },
  guide: { c: 0x9a9a98, p: Q.guide, r: 0.4, m: 0.5 },
  art: { c: 0xffffff, p: Q.art, r: 0.15 },
  glass: M.glass,
  lamp: { c: 0xfff4e6, p: P.glow, e: 7 },
  trough: { c: 0xfff6ea, p: Q.trough, e: 2.4 },
  frost: { c: 0x8aa898, p: Q.frost, r: 0.3, e: 0.4 },
} satisfies Record<string, Surf>;
export const paintF = (c: number, r = 0.5, m = 0): Surf => ({ c, r, m });
export const print: Surf = { c: 0xd8d6d2, p: P.sign, r: 0.5 };
export const decalF: Surf = { c: 0xc8c4bc, p: P.sign, r: 0.45 };
export const glow = (e = 0.6): Surf => lit(e * 1.3);

export const inR = (r: Rect, x: number, z: number, e = 0) => x > r[0] - e && x < r[2] + e && z > r[1] - e && z < r[3] + e;
export const rect = (x0: number, z0: number, x1: number, z1: number): Rect => [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];
/** Local-to-station transform for a sub-frame. */
export const xf = (x: number, z: number, rot: number) => { const c = Math.cos(rot), s = Math.sin(rot); return (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c]; };

/** Emits a horizontal quad facing up whatever its winding. */
export function upQuad(o: MeshBuf, f: Surf, a: V3, b: V3, c: V3, d: V3, uv?: UV, tess = 0) {
  const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (up > 0) o.quad(f, a, b, c, d, uv, tess);
  else o.quad(f, b, a, d, c, uv && [uv[2], uv[1], uv[0], uv[3]], tess);
}
/** Four-bar tactile guide along a segment. */
export function guide(B: Build, ax: number, az: number, bx: number, bz: number, y: number, w = 0.36) {
  const l = Math.hypot(bx - ax, bz - az), nx = (-(bz - az) / l) * w / 2, nz = ((bx - ax) / l) * w / 2, e = y + 0.008;
  upQuad(B.o, S.guide, [ax + nx, e, az + nz], [ax - nx, e, az - nz], [bx - nx, e, bz - nz], [bx + nx, e, bz + nz], [0, 0, 0.4, l], 2.5);
}
/** Yellow notice on the floor, read by someone walking toward -z at rot 0. */
export function caution(B: Build, x: number, y: number, z: number, rot: number, w = 1.3) {
  const a = w / 2, b = w / 5.2;
  B.sub(x, y + 0.01, z, rot, (o) => o.quad(decalF, [-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b], floorNotice(B.atlas), 0));
}

// ---------- editing emitted geometry ----------
const rgb = (o: MeshBuf, i: number) => (o.col.data[i * 4] << 16) | (o.col.data[i * 4 + 1] << 8) | o.col.data[i * 4 + 2];
function paint(o: MeshBuf, i: number, f: Surf) {
  const k = o.col.data, q = o.surf.data, n = i * 4;
  k[n] = (f.c >> 16) & 255; k[n + 1] = (f.c >> 8) & 255; k[n + 2] = f.c & 255;
  q[n] = f.p ?? 0; q[n + 1] = Math.round((f.r ?? 0.5) * 255); q[n + 2] = Math.round((f.m ?? 0) * 255); q[n + 3] = Math.round(Math.min(1, (f.e ?? 0) / 8) * 255);
}
export function restyle(o: MeshBuf, from: number, map: Map<number, Surf>) {
  for (let i = from; i < o.count; i++) { if (o.surf.data[i * 4] >= 64) continue; const f = map.get(rgb(o, i)); if (f) paint(o, i, f); }
}
export function cull(o: MeshBuf, from: number, drop: (c: number, p: number, x: number, y: number, z: number) => boolean) {
  const I = o.idx.data, V = o.pos.data; let n = from;
  for (let i = from; i < o.idx.n; i += 3) {
    const v = I[i];
    if (drop(rgb(o, v), o.surf.data[v * 4], V[v * 3], V[v * 3 + 1], V[v * 3 + 2])) continue;
    I[n++] = v; I[n++] = I[i + 1]; I[n++] = I[i + 2];
  }
  o.idx.n = n;
}
// ---------- lighting ----------
export function downlight(B: Build, x: number, y: number, z: number, power = 2.4, range = 8, color: V3 = LIGHT) {
  B.o.disc({ c: 0xfff0dc, p: P.glow, e: 0.6 }, x, y - 0.008, z, 0.17, 12, true, 0.12);
  B.o.disc(S.lamp, x, y - 0.012, z, 0.125, 12, true);
  B.bakes.light(B.zone, [x, y - 0.3, z], null, power, color, range, 0.75);
}
/** Grid of downlights with the services that sit between them. */
export function lights(B: Build, r: Rect, y: number, sx: number, sz: number, power = 2.4, skip: (x: number, z: number) => boolean = () => false) {
  const nx = Math.max(1, Math.round((r[2] - r[0]) / sx)), nz = Math.max(1, Math.round((r[3] - r[1]) / sz)), dx = (r[2] - r[0]) / nx, dz = (r[3] - r[1]) / nz;
  let n = Math.floor(jitter(r[0], r[1]) * 7);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = r[0] + (i + 0.5) * dx, z = r[1] + (j + 0.5) * dz;
    if (skip(x, z)) continue;
    downlight(B, x, y, z, power);
    n++;
    const cx = x + (i === nx - 1 ? -1 : 1) * dx * 0.4, cz = z + (j === nz - 1 ? -1 : 1) * dz * 0.45;
    if (skip(cx, cz) || dx < 2.5 || dz < 2.5) continue;
    service(B, cx, y, cz, n);
  }
}
export function service(B: Build, x: number, y: number, z: number, n: number) {
  switch (n % 9) {
    case 0: case 4: vent(B, x, y, z, 0.3); break;
    case 1: case 6: speaker(B, x, y, z); break;
    case 2: rodCamera(B, x, y, z, jitter(x, z) * 6.28, 0.35); break;
    case 3: case 7: detector(B, x, y, z); break;
    case 5: sprinkler(B, x, y, z); break;
    default: if (n % 2) cctv(B, x, y, z, 0.05); else sprinkler(B, x, y, z);
  }
}

// ---------- signs ----------
/** Hanging sign in a slim frame on two rods. `y` is the lower edge. */
export function hang(B: Build, uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, ceil: number, back: UV | null = null, e = 0.7) {
  B.sub(x, y + h / 2, z, rot, (o) => {
    o.box(paintF(0x55585c, 0.45, 0.4), -w / 2 - 0.025, -h / 2 - 0.025, -0.035, w / 2 + 0.025, h / 2 + 0.025, 0.035);
    o.panel(glow(e), 0, 0, 0.039, w, h, 0, uv);
    if (back) o.panel(glow(e), 0, 0, -0.039, w, h, PI, back); else o.panel(S.navy, 0, 0, -0.039, w, h, PI);
    if (ceil > y + h) for (const s of [-0.36, 0.36]) o.box(M.black, s * w - 0.012, h / 2, -0.012, s * w + 0.012, ceil - y - h / 2, 0.012, 'yY');
  });
}
export function go(B: Build, rows: Go[], x: number, y: number, z: number, rot: number, ceil: number, back?: Way[] | Go[], w = 1.7) {
  const A = B.atlas, b = !back ? null : 'H' in back[0] ? goSign(A, back as Go[]) : waySign(A, back as Way[], Math.round(((back.length * 36 + 12) * w) / goH(rows.length, w)));
  hang(B, goSign(A, rows), x, y, z, w, goH(rows.length, w), rot, ceil, b);
}
export function way(B: Build, rows: Way[], x: number, y: number, z: number, rot: number, ceil: number, back?: Way[], w = 2.4) {
  hang(B, waySign(B.atlas, rows), x, y, z, w, wayH(rows.length, w), rot, ceil, back ? waySign(B.atlas, back) : null);
}
export function exitLampAt(B: Build, x: number, y: number, z: number, rot: number, ceil: number) {
  const u = exitLamp(B.atlas); hang(B, u, x, y, z, 0.42, 0.18, rot, ceil, u, 1.1);
}

// ---------- furniture ----------
/** Backless steel bench on splayed legs with looped armrests, as on the Bayfront platforms. */
export function bench(B: Build, x: number, y: number, z: number, rot: number, g?: Group) {
  const seat: Surf = { c: 0x5c5f63, p: P.brushed, r: 0.4, m: 0.7 }, leg: Surf = { c: 0x9a9c9e, p: P.brushed, r: 0.4, m: 0.7 };
  B.sub(x, y, z, rot, (o) => {
    for (let i = -1; i <= 1; i++) {
      const c = i * 0.62;
      bevelBox(o, seat, c - 0.29, 0.4, -0.24, c + 0.29, 0.46, 0.24, 0.02);
      o.floor(seat, c - 0.29, -0.24, c + 0.29, 0.24, 0.4, true);
    }
    for (const e of [-0.93, -0.31, 0.31, 0.93]) {
      o.pipe(leg, [[e, 0.46, -0.18], [e, 0.6, -0.17], [e, 0.64, -0.12], [e, 0.64, 0.1], [e, 0.6, 0.15], [e, 0.46, 0.16]], 0.018, 5);
      for (const s of [-1, 1]) o.tube(leg, [e, 0.42, s * 0.22], [e, 0, s * 0.14], 0.025, 5);
      o.box(leg, e - 0.02, 0, -0.16, e + 0.02, 0.03, 0.16, 'y');
    }
  });
  const sw = Math.abs(Math.sin(rot)) > 0.5, hx = sw ? 0.25 : 0.93, hz = sw ? 0.93 : 0.25;
  B.walk.solid(x - hx, y - 0.2, z - hz, x + hx, y + 0.9, z + hz); B.bakes.block(x - hx, y, z - hz, x + hx, y + 0.45, z + hz);
  if (g) for (const i of [-1, 1]) g.spots.push({ p: [x + Math.cos(rot) * i * 0.62, y, z - Math.sin(rot) * i * 0.62], h: rot + PI, pose: i > 0 ? 'sit' : 'sitphone', seat: 0.46 });
}
/** Row of tall backlit information panels on dark posts. */
export function stand(B: Build, x: number, y: number, z: number, rot: number, n = 3, head?: UV) {
  const A = B.atlas, pitch = 0.95, half = (n * pitch) / 2;
  B.sub(x, y, z, rot, (o) => {
    for (let i = 0; i <= n; i++) bevelBox(o, S.dark, -half + i * pitch - 0.04, 0, -0.05, -half + i * pitch + 0.04, 2.3, 0.05, 0.01);
    for (let i = 0; i < n; i++) {
      const c = -half + (i + 0.5) * pitch;
      o.box(S.dark, c - 0.44, 0.75, -0.04, c + 0.44, 2.25, 0.04);
      o.panel(glow(0.55), c, 1.5, 0.044, 0.78, 1.42, 0, standMap(A, i % 3)); o.panel(glow(0.55), c, 1.5, -0.044, 0.78, 1.42, PI, standMap(A, (i + 1) % 3));
    }
    if (head) { o.box(M.black, -half, 2.3, -0.04, half, 2.65, 0.04); o.panel(glow(), 0, 2.475, 0.044, n * pitch - 0.1, 0.3, 0, head); }
  });
  const sw = Math.abs(Math.sin(rot)) > 0.5, hx = sw ? 0.08 : half, hz = sw ? half : 0.08;
  B.walk.solid(x - hx, y, z - hz, x + hx, y + 2.3, z + hz);
}
/** Backlit poster on a wall. */
export function poster(B: Build, x: number, y: number, z: number, rot: number, i: number) {
  B.onWall(wrapAd(B.atlas, i), x, y + 1.55, z, 1.15, 1.83, rot, glow(0.4 + 0.1 * jitter(x, z)), 0.05);
}
/** Slim steel guard rail at an escalator landing, running along z. */
export function guardRail(B: Build, x: number, y: number, z0: number, z1: number) {
  B.sub(0, 0, 0, 0, (o) => {
    o.pipe(S.steel, [[x, y, z0], [x, y + 0.95, z0], [x, y + 1.0, z0 + Math.sign(z1 - z0) * 0.06], [x, y + 1.0, z1 - Math.sign(z1 - z0) * 0.06], [x, y + 0.95, z1], [x, y, z1]], 0.022, 6);
    o.tube(S.steel, [x, y + 0.55, z0], [x, y + 0.55, z1], 0.016, 5);
  });
}

// ---------- platform screen doors ----------
/** Kit screen doors refitted after the 2026 Bayfront platforms. */
export function screens(B: Build, face: Parameters<Build['psd']>[0], H: Head, net: Network, door: () => number, half: number): Face {
  const o = B.o, A = B.atlas, v0 = o.count, i0 = o.idx.n, f0 = B.bakes.fixtures.length;
  const F = B.psd(face, 3, door, half), { side, y } = face, px = F.psdX;
  cull(o, i0, (c, p, x, vy) => {
    const h = vy - y, d = (px - x) * side;
    if (c === M.darkFloor.c || c === 0x2a62b0 || c === M.red.c || c === M.green.c || c === M.tactile.c || c === M.granite.c || c === M.skirt.c) return true;
    if (c === 0xaeb1b2 || c === M.soffit.c || c === M.strip.c || c === 0xc8ccd0) return true;
    if (p === P.sign && d < 0.4) return true;
    return d > 0.2 && d < 0.4 && h > 0.3 && h < 2.2;
  });
  restyle(o, v0, new Map<number, Surf>([[0x2a2e36, S.navy], [M.darkMetal.c, { c: 0x22252a, r: 0.4, m: 0.3 }]]));
  B.bakes.fixtures.length = f0;
  const rot = side > 0 ? FW : FE, X = (d: number) => px - side * d, t = o.tess; o.tess = 0;
  const name = doorName(A, H), map = routeMap(A, H, net), dest = destPanel(A, H), sideMap = routeMap(A, H, net, true), sideDest = destPanel(A, H, true);
  const HY = y + 2.55, HH = 0.58, e = y + 0.008;
  const flat = (f: Surf, d0: number, z0: number, d1: number, z1: number, lift = 0) => upQuad(o, f, [X(d0), e + lift, z0], [X(d1), e + lift, z0], [X(d1), e + lift, z1], [X(d0), e + lift, z1]);
  const black: Surf = { c: 0x242528, p: Q.vinyl, r: 0.14 }, red: Surf = { c: 0x9a3c34, p: Q.vinyl, r: 0.35 }, green: Surf = { c: 0x3a5a44, p: Q.vinyl, r: 0.35 }, foot: Surf = { c: 0x3a3a3a, p: Q.vinyl, r: 0.4 };
  const dots: Surf = { c: 0x9a9c9e, r: 0.5 };
  F.doors.forEach((d) => {
    o.panel(glow(0.5 + 0.1 * jitter(d, px)), X(0.146), HY, d, 2.0, HH, rot, name);
    flat(black, 0.3, d - 0.7, 1.85, d + 0.7);
    flat(green, 0.85, d - 0.07, 1.3, d + 0.07, 0.004);
    upQuad(o, green, [X(1.6), e + 0.004, d], [X(1.3), e + 0.004, d + 0.2], [X(1.3), e + 0.004, d - 0.2], [X(1.6), e + 0.004, d]);
    for (const s of [-1, 1]) {
      const z = d + s * 1.15;
      flat(red, 0.75, z - 0.045, 1.85, z + 0.045);
      upQuad(o, red, [X(0.75), e, z - 0.045], [X(0.75), e, z + 0.045], [X(0.35), e, z - s * 0.3 + 0.045], [X(0.35), e, z - s * 0.3 - 0.045]);
      for (const k of [-0.1, 0.1]) { const fz = d + s * 1.5 + k; B.o.disc(foot, X(1.02), e, fz, 0.06, 8); B.o.disc(foot, X(1.1), e, fz, 0.05, 8); B.o.disc(foot, X(1.22), e, fz, 0.04, 8); }
    }
  });
  guide(B, X(2.2), -half, X(2.2), half, y);
  const edges = [-half, ...F.doors.flatMap((d) => [d - 1, d + 1]), half];
  const run = (a: number, b: number, k: number) => {
    const L = b - a; if (L < 0.3) return;
    const n = Math.max(1, Math.round(L / 2.1)), w = L / n;
    for (let u = 0; u < n; u++) {
      const c = a + (u + 0.5) * w, pick = (k + u) % 3;
      if (w < 1.5) o.panel(glow(0.36 + 0.08 * jitter(c, px)), X(0.146), HY, c, w - 0.03, HH, rot, (k + u) % 2 ? sideMap : sideDest);
      else o.panel(glow(0.5 + 0.08 * jitter(c, px)), X(0.146), HY, c, w - 0.03, HH, rot, pick === 1 ? dest : map);
    }
    // dotted manifestation band on the fixed glass
    for (let z = a + 0.1; z < b - 0.08; z += 0.06) for (const hh of [1.0, 1.04]) o.panel(dots, X(0.012), y + hh, z + (hh > 1.02 ? 0.03 : 0), 0.022, 0.022, rot);
  };
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i], b = edges[i + 1], L = b - a, mid = (a + b) / 2, k = i / 2;
    if (L < 0.05) continue;
    if (L <= 2.5) { run(a, b, k); continue; }
    run(a, mid - 0.65, k); run(mid + 0.65, b, k + 1);
    bevelBox(o, S.pier, X(-0.25), y + 0.15, mid - 0.65, X(0.25), y + 3.3, mid + 0.65, 0.03, 'yY');
    bevelBox(o, M.skirt, X(-0.26), y, mid - 0.66, X(0.26), y + 0.15, mid + 0.66, 0.03, 'yY');
    if (k % 4 === 2) o.at(X(1.3), e, mid, rot, () => o.quad(decalF, [-0.55, 0, 0.42], [0.55, 0, 0.42], [0.55, 0, -0.42], [-0.55, 0, -0.42], accessFloor(A), 0));
    o.at(X(0.25), y, mid, rot, () => {
      o.panel(glow(0.5), 0, 2.45, 0.006, 1.2, 0.6, 0, pierSign(A, H));
      if (k % 3 !== 1) { // emergency stop between two notices
        o.box(S.steel, -0.13, 1.1, 0, 0.13, 1.85, 0.04, 'z'); o.box(FX.yellow, -0.09, 1.3, 0.04, 0.09, 1.55, 0.05, 'z'); o.box(FX.red, -0.04, 1.38, 0.05, 0.04, 1.46, 0.08, 'z');
        o.panel(FX.white, 0, 1.7, 0.044, 0.18, 0.2, 0); o.panel({ c: 0x2e7a4a, r: 0.5 }, 0, 1.2, 0.044, 0.18, 0.1, 0);
        o.panel(print, -0.38, 1.55, 0.006, 0.36, 0.57, 0, wrapAd(A, k + (side > 0 ? 3 : 0))); o.panel(print, 0.38, 1.55, 0.006, 0.36, 0.48, 0, plate(A, k % 2 ? 'evac' : 'rules'));
      } else o.panel(print, 0, 1.5, 0.006, 0.5, 0.9, 0, standMap(A, 1));
    });
  }
  // lit ribbed fascia, louvred light trough and linear grille
  const rib: Surf = { c: 0xb4b4b2, p: Q.rib, r: 0.5, e: 0.4 };
  const q: V3[] = [[X(0.12), y + 2.85, -half], [X(0.12), y + 2.85, half], [X(1.15), y + 3.38, half], [X(1.15), y + 3.38, -half]];
  if (side > 0) o.quad(rib, q[0], q[1], q[2], q[3], [0, 0, half * 2, 1], 0); else o.quad(rib, q[1], q[0], q[3], q[2], [0, 0, half * 2, 1], 0);
  const x0 = Math.min(X(1.15), X(1.4)), x1 = Math.max(X(1.15), X(1.4));
  o.floor(S.trough, x0, -half, x1, half, y + 3.38, true);
  B.vquad(S.trough, X(1.4), -half, y + 3.38, y + 3.42, half, y + 3.38, y + 3.42, -side);
  o.tess = 4;
  B.vquad({ c: 0x6a6a6a, p: Q.grille, r: 0.5, m: 0.3 }, X(1.4), -half, y + 3.42, y + 3.6, half, y + 3.42, y + 3.6, -side);
  o.floor({ c: 0x5e5e5e, p: Q.grille, r: 0.5, m: 0.3 }, Math.min(X(1.4), X(1.8)), -half, Math.max(X(1.4), X(1.8)), half, y + 3.59, true);
  o.tess = t;
  B.bakes.light(B.zone, [X(1.5), y + 3.1, -half], [X(1.5), y + 3.1, half], 1.5, [1, 0.97, 0.93], 6, 0.6);
  return F;
}
