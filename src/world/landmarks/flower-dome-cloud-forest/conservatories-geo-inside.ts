// Structure and depth added to the night interior: braced aerial walkways, planting that stands off the mountain and layered gardens.
import { offsetRing, pointInRing, rng, type MeshBuilder } from '../_kit/kit';
import { GEO_SOLID, geoQuad, geoShade, geoTube, geoVert } from './conservatories-geo';
import { GEO } from './conservatories-geo-look';
import { geoDomes } from './conservatories-geo-shape';
import { CM_LOW, CM_TALL, cmAxis, cmMtnR } from './conservatories-mat-atlas';
import { FALL_A, FD_MID, POOL, fromFall, offMountain, plotAt, room } from './layout';
import { add, len, norm, sub, type V3 } from './mesh';
import { FD_DOOR, Polyline, TRACK, mix, sstep, type Dome } from './shape';

export interface GeoHallKit {
  card: (b: MeshBuilder, C: typeof CM_TALL, i: number, x: number, y: number, z: number, s: number, gain: number, flip: boolean, tint: readonly [number, number, number]) => void;
  lamp: (b: MeshBuilder, x: number, y: number, z: number, r: number, k: number) => void;
  floor: number;
}

const WARM = [1, 0.84, 0.64] as const, WHITE = [1, 0.95, 0.88] as const, STEEL = [0.8, 0.82, 0.85] as const;
const onMtn = (th: number, y: number, o = 0): V3 => { const [cx, cz] = cmAxis(y), r = cmMtnR(th, y) + o; return [cx + Math.cos(th) * r, y, cz + Math.sin(th) * r]; };

/** Ribbon swept along a path between two offsets [across, up], lit k0 and k1 on its edges. */
function ribbon(b: MeshBuilder, C: V3[], side: V3[], a: [number, number], c: [number, number], n: (i: number) => V3, k0: number, k1: number) {
  b.begin(GEO_SOLID);
  let A = -1, B = -1, pa: V3 = [0, 0, 0], pb: V3 = [0, 0, 0];
  C.forEach((p, i) => {
    const q0 = add(add(p, side[i], a[0]), [0, a[1], 0]), q1 = add(add(p, side[i], c[0]), [0, c[1], 0]), nn = n(i);
    const i0 = geoVert(b, q0, nn, 0, 0, k0), i1 = geoVert(b, q1, nn, 0, 1, k1);
    if (i) geoQuad(b, [A, B, i1, i0], [pa, pb, q1], nn);
    A = i0; B = i1; pa = q0; pb = q1;
  });
}

/** Aerial walkway: a deep deck with a continuous line of light, carried on V braces from the mountain. */
function walk(b: MeshBuilder, K: GeoHallKit, D: Dome, t0: number, t1: number, y0: number, y1: number, reach: (f: number) => number) {
  const m = b.pick(72, 20), W = GEO.walk;
  const th = (i: number) => FALL_A + mix(t0, t1, i / m), Y = (i: number) => mix(y0, y1, i / m);
  let R: number[] = [];
  for (let i = 0; i <= m; i++) {
    const f = i / m, [cx, cz] = cmAxis(Y(i)), base = cmMtnR(th(i), Y(i));
    let r = base + mix(-1, reach(f), sstep(0, 0.16, Math.min(f, 1 - f)));
    while (r > base && D.heightAt(cx + Math.cos(th(i)) * (r + 2.5), cz + Math.sin(th(i)) * (r + 2.5)) < Y(i) + 4) r -= 0.5;
    R.push(r);
  }
  for (let it = 0; it < (b.lod ? 4 : 14); it++) R = R.map((r, i) => (i === 0 || i === m ? r : (R[i - 1] + 2 * r + R[i + 1]) / 4));
  const C: V3[] = R.map((r, i) => { const [cx, cz] = cmAxis(Y(i)); return [cx + Math.cos(th(i)) * r, Y(i), cz + Math.sin(th(i)) * r]; });
  const side = C.map((_, i) => { const t = norm(sub(C[Math.min(m, i + 1)], C[Math.max(0, i - 1)])); return [-t[2], 0, t[0]] as V3; });
  const [mx, mz] = cmAxis(Y(m >> 1)), mid = C[m >> 1], o = (mid[0] - mx) * side[m >> 1][0] + (mid[2] - mz) * side[m >> 1][2] > 0 ? 1 : -1;
  const outN = (i: number): V3 => [side[i][0] * o, 0, side[i][2] * o], inN = (i: number): V3 => [-side[i][0] * o, 0, -side[i][2] * o];
  const h = 1.2;
  geoShade(b, () => {
    ribbon(b, C, side, [-h, -0.1], [h, -0.1], () => [0, -1, 0], 0.05 * W, 0.07 * W);
    ribbon(b, C, side, [o * h, -0.1], [o * h, 0.45], outN, 0.16 * W, 0.3 * W);
    ribbon(b, C, side, [-o * h, -0.1], [-o * h, 0.45], inN, 0.1 * W, 0.18 * W);
    if (!b.lod) for (const e of [-h, h]) ribbon(b, C, side, [e, 1.25], [e, 1.36], outN, 0.3 * W, 0.3 * W);
  }, WARM);
  // Continuous strip of light along the outer lip.
  geoShade(b, () => ribbon(b, C, side, [o * (h + 0.04), 0.4], [o * (h + 0.04), 0.62], outN, 1.1 * W, 1.1 * W), WHITE);
  geoShade(b, () => {
    const step = b.lod ? 3 : 6;
    for (let i = step; i < m - step / 2; i += step) {
      const reachOut = R[i] - cmMtnR(th(i), Y(i));
      if (reachOut < 3) continue;
      // Two raking braces meet under the deck.
      const root = onMtn(th(i), Math.max(2, Y(i) - 4 - reachOut * 0.7), -0.5);
      for (const d of [-1, 1]) {
        const j = Math.max(0, Math.min(m, i + d * (b.lod ? 1 : 2)));
        geoTube(b, GEO_SOLID, add(C[j], [0, -0.15, 0]), root, b.lod ? 0.3 : 0.24, 0.3 * W, 0.1 * W);
      }
      if (!b.lod) geoTube(b, GEO_SOLID, add(C[i], [0, -0.15, 0]), onMtn(th(i), Y(i) - 0.5, -0.5), 0.14, 0.1 * W, 0.04 * W);
    }
    if (!b.lod) for (let i = 2; i < m - 1; i += 2) { const p = add(C[i], side[i], o * h); geoTube(b, GEO_SOLID, add(p, [0, 0.4, 0]), add(p, [0, 1.3, 0]), 0.05, 0.2 * W); }
  }, STEEL);
  if (!b.lod) for (let i = 5; i < m - 4; i += 7) { const p = add(C[i], side[i], o * 0.8); K.lamp(b, p[0], p[1] - 0.35, p[2], 0.2, 1.8 * W); }
}

/** Planting that stands off the mountain face, so its outline and depth read from the road. */
function relief(b: MeshBuilder, K: GeoHallKit) {
  const R = rng('geo-relief'), r = (a: number, c: number) => a + (c - a) * R();
  const n = Math.round((b.lod ? 10 : 30) * GEO.hall);
  for (let i = 0; i < n; i++) {
    const th = FALL_A + mix(0.55, 5.7, (i * 0.618) % 1), y = mix(3, 33, (i * 0.382 + R() * 0.1) % 1);
    if (fromFall(th) < 0.5) continue;
    const [x, , z] = onMtn(th, y, r(0.3, 1.8));
    const lit = R() < 0.4, g = lit ? r(0.6, 0.95) : r(0.25, 0.4);
    if (R() < 0.55) K.card(b, CM_LOW, Math.floor(R() * 4), x, y - 1.5, z, r(0.4, 0.6), g, R() < 0.5, [1, 0.95, 0.88]);
    else K.card(b, CM_LOW, Math.floor(R() * 4), x, y - 1, z, r(0.35, 0.5), g, R() < 0.5, [1, 0.95, 0.88]);
    if (lit && !b.lod) { const p = onMtn(th, y, 2.6); K.lamp(b, p[0], p[1], p[2], r(0.12, 0.2), r(1.2, 2.2)); }
  }
}

/** A deeper, taller layer of planting behind the front rows, and scattered fittings. */
function layer(b: MeshBuilder, K: GeoHallKit, D: Dome, cf: boolean) {
  const R = rng(cf ? 'geo-cf' : 'geo-fd'), r = (a: number, c: number) => a + (c - a) * R();
  const sp = (b.lod ? 1.8 : 1) / GEO.hall;
  const ring = offsetRing(D.ring, cf ? -12 : -11), L = new Polyline([...ring, ring[0]]);
  for (let s = 2; s < L.length; s += 13 * sp * r(0.7, 1.3)) {
    const [x0, z0] = L.at(s), x = x0 + r(-3, 3), z = z0 + r(-3, 3);
    if (TRACK.locate(x, z).d > 60 || !pointInRing(x, z, D.ring)) continue;
    if (cf ? offMountain(x, z) < 3 || Math.hypot(x - POOL[0], z - POOL[1]) < 8 : Math.hypot(x - FD_DOOR[0], z - FD_DOOR[1]) < 12 || plotAt(x, z)?.field) continue;
    const y = cf ? K.floor - 0.1 : (plotAt(x, z)?.y ?? 0) * 0.6 + 0.2;
    const s1 = Math.min(r(1.2, 1.7), (room(D, x, z, 3) - y - 1) / (CM_TALL.mh * 0.95));
    if (s1 < 0.8) continue;
    const i = cf ? [0, 2, 4, 6][Math.floor(R() * 4)] : [8, 10, 13, 14][Math.floor(R() * 4)];
    K.card(b, CM_TALL, i, x, y, z, s1, r(0.9, 1.4), R() < 0.5, cf ? [1, 0.93, 0.82] : [1, 0.88, 0.7]);
    if (!b.lod) for (let k = 0; k < 3; k++) K.lamp(b, x + r(-3, 3), y + r(0.6, 5), z + r(-3, 3), r(0.1, 0.17), r(1.2, 2.2));
  }
  // Small fittings strung through the middle of the Flower Dome.
  if (!cf && !b.lod) for (let i = 0; i < 70 * GEO.hall; i++) {
    const x = FD_MID[0] + r(-65, 65), z = FD_MID[1] + r(-40, 40), y = r(1, 7);
    if (D.heightAt(x, z) > y + 4 && len([x - FD_DOOR[0], 0, z - FD_DOOR[1]]) > 12) K.lamp(b, x, y, z, r(0.12, 0.2), r(1.2, 2.4));
  }
}

export function buildGeoHall(b: MeshBuilder, K: GeoHallKit, cf: boolean) {
  const { fd, cf: C } = geoDomes();
  layer(b, K, cf ? C : fd, cf);
  if (!cf) return;
  relief(b, K);
  // Cloud Walk at 31 m and Treetop Walk below it.
  walk(b, K, C, 0.6, 4.6, 31, 27, (f) => 6 + 7 * Math.sin(f * Math.PI * 2) ** 2);
  walk(b, K, C, 1.2, 5.5, 15, 13, (f) => 5 + 5 * Math.sin(f * Math.PI * 2.5) ** 2);
}
