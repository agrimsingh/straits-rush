// Geometry of the pre-lit night interior: turning cards of planting, the wrapped mountain, walkways and arch feet.
import { offsetRing, pointInRing, rng, type MeshBuilder } from '../_kit/kit';
import { f2Card } from './conservatories-fit2';
import { buildGeoHall } from './conservatories-geo-inside';
import { GEO_ON } from './conservatories-geo-look';
import { geoDomes } from './conservatories-geo-shape';
import { clCardSize } from './conservatories-light';
import { buildClHall } from './conservatories-light-parts';
import { CM_CARD, CM_FIXED } from './conservatories-mat';
import { CM_ATLAS, CM_LOW, CM_MTN, CM_TALL, cmAxis, cmMtnR } from './conservatories-mat-atlas';
import { cmGirder } from './conservatories-mat-geo';
import { cmSurface } from './foliage';
import { FALL_A, POOL, offMountain, plotAt, room } from './layout';
import { add, len, norm, skin, sub, type V3 } from './mesh';
import { CF, CF_DOOR, FD_DOOR, INSIDE, Polyline, floorY, TRACK, mix, sstep, type Dome } from './shape';
import { GIRDER, cmFeet } from './shell';

const S = { card: cmSurface(6), mtn: cmSurface(7), walk: cmSurface(8), floor: cmSurface(9), lamp: cmSurface(11), foot: cmSurface(12) };

type Cells = typeof CM_TALL;
/** Just above the deck of the hidden passage. */
const CM_FLOOR = Math.max(...Array.from({ length: 20 }, (_, i) => floorY(mix(INSIDE[0], INSIDE[1], i / 19)))) + 0.08;
const fixed = (b: MeshBuilder, k: number, fn: () => void) => b.shade({ glow: CM_FIXED, phase: k, ao: 1 }, fn);

function card(b: MeshBuilder, C: Cells, i: number, x: number, y: number, z: number, s: number, gain: number, flip: boolean, tint: readonly [number, number, number]) {
  const u0 = ((i % C.cols) * C.w + 1) / CM_ATLAS, u1 = u0 + (C.w - 2) / CM_ATLAS;
  const v0 = (C.y + Math.floor(i / C.cols) * C.h + 1) / CM_ATLAS, v1 = v0 + (C.h - 2) / CM_ATLAS;
  const [hw, tw, h] = GEO_ON ? clCardSize(C === CM_TALL, x, y, (C.mw * s) / 2, C.mh * s) : [(C.mw * s) / 2, (C.mw * s) / 2, C.mh * s];
  b.shade({ glow: GEO_ON ? (px, py) => f2Card(px - x, py - (y - 0.1)) : (px) => CM_CARD + (px - x), phase: gain, tint, ao: 1 }, () => {
    b.begin(S.card);
    const q = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([o, t]) => b.vert(x + o * (t ? tw : hw), y - 0.1 + t * h, z, 0, 1, 0, (o > 0) !== flip ? u1 : u0, t ? v0 : v1));
    b.tri(q[0], q[1], q[2]); b.tri(q[0], q[2], q[3]);
  });
}

function lamp(b: MeshBuilder, x: number, y: number, z: number, r: number, k: number) {
  b.shade({ glow: (px) => CM_CARD + (px - x), phase: k, ao: 1 }, () => {
    b.begin(S.lamp);
    const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([o, t]) => b.vert(x + (o * 2 - 1) * r, y + (t * 2 - 1) * r, z, 0, 1, 0, o, t));
    b.tri(q[0], q[1], q[2]); b.tri(q[0], q[2], q[3]);
  });
}

function plant(b: MeshBuilder, D: Dome) {
  const cf = D.spec.id === 'cf', R = rng(cf ? 'cm-cf' : 'cm-fd'), r = (a: number, c: number) => a + (c - a) * R();
  const lod = b.lod, placed: [number, number, number][] = [];
  const tall0 = cf ? 0 : 8, low0 = cf ? 0 : 4;
  let nt = Math.floor(R() * 8), nl = Math.floor(R() * 4);
  const tone = (): [number, number, number] => { const w = R(); return !cf ? [1, 0.84 + w * 0.12, 0.66 + w * 0.25] : w < 0.6 ? [1, 0.92 + w * 0.12, 0.8 + w * 0.3] : [0.92, 1, 1]; };
  const free = (x: number, z: number, gap: number) => {
    if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < Math.min(gap, p[2]))) return false;
    if (cf) return offMountain(x, z) > 1 && Math.hypot(x - POOL[0], z - POOL[1]) > 5 && Math.hypot(x - CF_DOOR[0], z - CF_DOOR[1]) > 7;
    return Math.hypot(x - FD_DOOR[0], z - FD_DOOR[1]) > 9;
  };
  const ground = (x: number, z: number) => (cf ? CM_FLOOR - 0.1 : (plotAt(x, z)?.y ?? 0) * 0.6 + 0.2);
  // Light gathers in drifts so neighbouring groups differ in strength.
  const drift = (x: number, z: number) => 0.5 + 0.3 * Math.sin(x * 0.21 + z * 0.13) + 0.2 * Math.sin(x * 0.09 - z * 0.27 + 2);
  const put = (x: number, z: number, tall: boolean, gap: number, k = 1) => {
    if (!free(x, z, gap)) return;
    const y = ground(x, z), lit = R() < mix(0.25, 0.75, sstep(0.2, 0.8, drift(x, z))), g = k * (lit ? r(0.85, 1.35) : r(0.35, 0.55));
    if (lit && !lod && R() < 0.7) lamp(b, x + r(-1.5, 1.5), y + r(0.5, 1.6), z + r(-1.5, 1.5), r(0.1, 0.16), r(1.2, 2));
    if (tall) {
      const s = Math.min(r(0.85, cf ? 1.35 : 1.3), (room(D, x, z, 2.5) - y - 0.5) / (CM_TALL.mh * 0.95));
      if (s > 0.5) {
        nt = (nt + 1 + Math.floor(R() * 3)) % 8;
        // A few tropical groups also stand in the Flower Dome.
        const i = !cf && R() < 0.25 ? Math.floor(R() * 8) : tall0 + nt;
        card(b, CM_TALL, i, x, y, z, s, g, R() < 0.5, tone()); placed.push([x, z, gap]); return;
      }
    }
    const s = Math.min(r(0.75, 1.1), (room(D, x, z, 2.5) - y - 0.5) / (CM_LOW.mh * 0.85));
    if (s < 0.4) return;
    nl = (nl + 1 + Math.floor(R() * 2)) % 4;
    card(b, CM_LOW, low0 + nl, x, y, z, s, g, R() < 0.5, tone()); placed.push([x, z, gap]);
  };
  const rows: [number, number, boolean][] = cf ? [[5, 11, false], [9, 8.5, true], [15, 10, true], [22, 11, true]] : [[4.5, 10, false], [8, 7, true], [13, 8, true], [20, 10, true], [28, 12, true]];
  const sp = lod ? 1.5 : 1;
  for (const [inset, gap, tall] of rows) {
    const ring = offsetRing(D.ring, -inset), L = new Polyline([...ring, ring[0]]);
    for (let s = r(0, gap); s < L.length; s += gap * sp * r(0.75, 1.25)) {
      const [x0, z0] = L.at(s), x = x0 + r(-1.2, 1.2), z = z0 + r(-1.2, 1.2);
      if (!pointInRing(x, z, D.ring)) continue;
      if (TRACK.locate(x, z).d > 90 && R() < 0.4) continue;
      put(x, z, tall, gap * 0.6 * sp, inset > 12 ? 0.9 : 1);
    }
  }
  const xs = D.ring.map((p) => p[0]), zs = D.ring.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  for (let i = 0; i < 500; i++) {
    const x = r(x0, x1), z = r(z0, z1);
    if (!pointInRing(x, z, D.ring)) continue;
    const field = !cf && plotAt(x, z)?.field;
    put(x, z, !field && R() < 0.75, (field ? 10 : 9) * sp, 0.85);
  }
  fixed(b, 0, () => b.cap(S.floor, offsetRing(D.ring.filter((_, i) => i % 3 === 0), -0.3), cf ? CM_FLOOR : 0.3));
}

function mountain(b: MeshBuilder) {
  const nt = b.pick(48, 24), nv = b.pick(18, 10), P: V3[][] = [], Y: number[] = [];
  for (let i = 0; i <= nv; i++) {
    const y = mix(CM_MTN.y0, CM_MTN.y1, i / nv), [cx, cz] = cmAxis(y), row: V3[] = [];
    Y.push(y);
    for (let j = 0; j <= nt; j++) {
      const th = ((j % nt) / nt) * Math.PI * 2, r = cmMtnR(th, Math.min(y, 36.5));
      row.push([cx + Math.cos(th) * r, y, cz + Math.sin(th) * r]);
    }
    P.push(row);
  }
  fixed(b, 1, () => skin(b, S.mtn, P, {
    closeJ: true, outward: (p) => { const [cx, cz] = cmAxis(p[1]); return [p[0] - cx, 2, p[2] - cz]; },
    uv: (i, j) => [j / nt, (CM_MTN.y + CM_MTN.h * (1 - (Y[i] - CM_MTN.y0) / (CM_MTN.y1 - CM_MTN.y0)) * 0.996 + 1) / CM_ATLAS],
  }));
  // Trees on the summit break its outline.
  const R = rng('cm-mtn');
  for (let i = 0; i < b.pick(7, 4); i++) {
    const th = i * 2.4, y = 34 + R() * 2.5, [cx, cz] = cmAxis(y), r = cmMtnR(th, y) * 0.8;
    const x = cx + Math.cos(th) * r, z = cz + Math.sin(th) * r, s = Math.min(0.5 + R() * 0.2, (CF.heightAt(x, z) - y) / 14);
    if (s > 0.3) card(b, CM_TALL, [1, 3, 5, 2][i % 4], x, y - 2, z, s, 0.4 + R() * 0.4, R() < 0.5, [1, 1, 1]);
  }
}

/** Smooth aerial walkway looping out from the mountain. */
function walkway(b: MeshBuilder, t0: number, t1: number, y0: number, y1: number, reach: (f: number) => number) {
  const m = b.pick(64, 24), C: V3[] = [];
  const rad: number[] = [];
  for (let i = 0; i <= m; i++) {
    const f = i / m, th = FALL_A + mix(t0, t1, f), y = mix(y0, y1, f), [cx, cz] = cmAxis(y);
    let r = cmMtnR(th, y) + mix(-1, reach(f), sstep(0, 0.15, Math.min(f, 1 - f)));
    while (r > 8 && CF.heightAt(cx + Math.cos(th) * (r + 2), cz + Math.sin(th) * (r + 2)) < y + 4) r -= 0.5;
    rad.push(r);
  }
  for (let it = 0; it < 6; it++) for (let i = 1; i < m; i++) rad[i] = (rad[i - 1] + 2 * rad[i] + rad[i + 1]) / 4;
  for (let i = 0; i <= m; i++) {
    const f = i / m, th = FALL_A + mix(t0, t1, f), y = mix(y0, y1, f), [cx, cz] = cmAxis(y);
    C.push([cx + Math.cos(th) * rad[i], y, cz + Math.sin(th) * rad[i]]);
  }
  const along = [0]; for (let i = 1; i <= m; i++) along.push(along[i - 1] + len(sub(C[i], C[i - 1])));
  const side = C.map((_, i) => { const t = norm(sub(C[Math.min(m, i + 1)], C[Math.max(0, i - 1)])); return [-t[2], 0, t[0]] as V3; });
  const at = (i: number, o: number, dy: number) => add(add(C[i], side[i], o), [0, dy, 0]);
  const strip = (k: number, a: [number, number], c: [number, number]) => fixed(b, k, () => skin(b, S.walk, C.map((_, i) => [at(i, ...a), at(i, ...c)]), { uv: (i, j) => [along[i], j] }));
  strip(1, [-1, 0], [1, 0]);
  for (const o of [-1, 1]) { strip(0, [o, 0], [o, 0.35]); if (!b.lod) strip(2, [o, 1.2], [o, 1.3]); }
}

/** Build the night interior of one dome. */
export function buildCmHall(b: MeshBuilder, D: Dome) {
  if (GEO_ON) {
    const g = geoDomes();
    plant(b, D === CF ? g.cf : D);
    if (D === CF) mountain(b);
    buildGeoHall(b, { card, lamp, floor: CM_FLOOR }, D === CF);
    if (D === CF) buildClHall(b);
    return;
  }
  plant(b, D);
  if (D !== CF) return;
  mountain(b);
  walkway(b, 0.6, 4.4, 30, 26.5, (f) => 5 + 6 * Math.sin(f * Math.PI * 2) ** 2);
  walkway(b, 1.2, 5.5, 18, 15.5, (f) => 5 + 5 * Math.sin(f * Math.PI * 2.5) ** 2);
  for (const f of cmFeet) cmGirder(b, S.foot, f.st, b.lod ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : GIRDER, f.id, f.key, f.s0, false, f.L - f.s0);
}
export const cmReset = () => { cmFeet.length = 0; };
