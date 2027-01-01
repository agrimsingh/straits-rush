// Verges of the two streets that border the field, laid out from each kerb.
import type { Roads } from '../../../roads/sim/api';
import { M, up, type G, type V } from '../../stretch/dress/geo';
import { Rng, type C3 } from '../../stretch/nature/mesh';
import { noise } from '../../stretch/nature/site';
import { railing } from './kit';
import { MARINA_WAY, type XZ } from './survey';

export interface StreetHost {
  roads: Roads;
  rect: { minX: number; minZ: number; maxX: number; maxZ: number };
  /** True where the stretch may build, `gap` metres clear of the circuit. */
  free(x: number, z: number, gap: number): boolean;
  plant(k: string, x: number, y: number, z: number, s: number, tint: C3, rot?: number, sy?: number): void;
  geo(x: number, z: number): G;
  /** Marks a planted bed so the city's understory gives way. */
  bed(pts: [number, number][], half: number): void;
  density: number; hi: boolean; y: number;
}

const isRoad = (k: string | null) => k === 'road' || k === 'junction';
const isSoft = (k: string | null) => k === 'grass' || k === 'median' || k === 'dirt';

type At = (s: number, lat: number) => { x: number; y: number; z: number };
interface Line { length: number; half: number; at: At; side: number; kind: 'marina' | 'verge' | 'median' | 'island'; id?: number }

/** One continuous centreline through several mapped edges, so a verge carries across their joins. */
function polyline(pts: XZ[], y: number): { length: number; at: At } {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return {
    length: cum[cum.length - 1],
    at(s, lat) {
      let i = 0; while (i < pts.length - 2 && s > cum[i + 1]) i++;
      const l = cum[i + 1] - cum[i], dx = (pts[i + 1][0] - pts[i][0]) / l, dz = (pts[i + 1][1] - pts[i][1]) / l, u = s - cum[i];
      return { x: pts[i][0] + dx * u + dz * lat, y, z: pts[i][1] + dz * u - dx * lat };
    },
  };
}

/**
 * Marina Way: heliconia in front of red shrubs, a green railing and double yellow lines on the field side,
 * and a planted strip on the Marina One side. Bayfront Avenue: clipped hedges in the verges and across the median.
 */
export function dressStreets(h: StreetHost) {
  const { roads } = h, rng = new Rng(977);
  const mw = polyline(MARINA_WAY, h.y);
  const lines: Line[] = [{ ...mw, half: 3.6, side: -1, kind: 'marina' }, { ...polyline(MARINA_WAY.slice(0, 2), h.y), half: 3.6, side: 1, kind: 'island' }];
  for (const e of roads.edgesIn(h.rect)) {
    if (e.name !== 'Bayfront Avenue' || e.grade !== 'ground' || e.length < 8) continue;
    const at: At = (s, lat) => roads.pointOnEdge(e.id, s, lat);
    lines.push({ length: e.length, half: e.width / 2, at, side: 1, kind: 'verge' });
    // Only the northbound carriageway plants the median, so it is filled once.
    if (at(e.length, 0).z < at(0, 0).z) lines.push({ length: e.length, half: e.width / 2, at, side: -1, kind: 'median', id: e.id });
  }
  const groundY = (x: number, z: number, y: number) => { const q = roads.surfaceAt(x, z, y); return q && Math.abs(q.y - y) < 1.5 ? q.y : y; };
  for (const { length, half: hw, at, side, kind: what, id } of lines) {
    const marina = what === 'marina', median = what === 'median', island = what === 'island', surveyed = marina || island;
    const N = Math.round(length / 1.2), step = length / N;
    const kind = (s: number, lat: number, y: number) => { const p = at(s, lat); return roads.surfaceKind(p.x, p.z, y); };
    const K = new Float32Array(N).fill(NaN), D = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const s = i * step + step / 2, c = at(s, 0);
      if (c.x < h.rect.minX || c.x > h.rect.maxX || c.z < h.rect.minZ || c.z > h.rect.maxZ || !h.free(c.x, c.z, 0)) continue;
      if (island && (s < 14 || s > length - 14)) continue;
      if (!surveyed && !isRoad(kind(s, 0, c.y))) continue;
      // Measure the carriageway edge itself, so the kerb follows one line across strip boundaries.
      let k = hw - 1.5;
      const lim = hw + (surveyed ? 2.6 : 2.5);
      while (k < lim && isRoad(kind(s, side * k, c.y))) k += 0.5;
      if (k >= lim || (surveyed && kind(s, side * (hw - 1.5), c.y) === 'junction')) continue;
      for (let q = 0.25; q > 0.05; q /= 2) if (!isRoad(kind(s, side * (k - q), c.y))) k -= q;
      let soft = 0, far = 0;
      if (median) {
        // Reach across to the opposing carriageway.
        const q = at(s, side * (k + 16)), o = roads.nearestEdge(q.x, q.z, { maxDist: 20, y: c.y, filter: (e) => e.id !== id && e.name === 'Bayfront Avenue' && e.grade === 'ground' });
        if (o) { const p = at(s, side * k); far = Math.hypot(o.x - p.x, o.z - p.z) - Math.min(o.edge.width / 2, 3.8) - 0.8; }
      } else if (!surveyed) for (let o = 0.5; o <= 3; o += 0.5) {
        const q = kind(s, side * (k + o), c.y);
        if (isRoad(q)) break;
        if (isSoft(q) && soft >= o - 1.1) soft = o;
      }
      // Photos show the whole median planted, whatever the road data calls it.
      const depth = median ? (far > 3 ? Math.min(far, 18) : 0) : marina ? 2.3 : island ? 1.8 : Math.min(Math.max(soft, 1.5), 1.8);
      if (depth < 0.9) continue;
      K[i] = k; D[i] = depth;
    }
    // Bridge breaks where a path or the drop-off junction meets the kerb.
    for (let i = 1, last = -1; i < N; i++) {
      if (Number.isNaN(K[i])) continue;
      if (last >= 0 && i - last > 1 && i - last < (marina ? 40 : 12)) for (let j = last + 1; j < i; j++) { K[j] = K[last] + ((K[i] - K[last]) * (j - last)) / (i - last); D[j] = D[last]; }
      last = i;
    }
    // Median then mean filtering gives one smooth kerb line.
    const win = (A: Float32Array, i: number) => Array.from(A.subarray(Math.max(0, i - 5), i + 6)).filter((v) => !Number.isNaN(v));
    const Km = K.map((k, i) => { if (Number.isNaN(k)) return k; const w = win(K, i).sort((a, b) => a - b); return w[w.length >> 1]; });
    const Ks = Km.map((k, i) => { if (Number.isNaN(k)) return k; const w = win(Km, i); return w.reduce((a, b) => a + b, 0) / w.length; });
    const Ds = D.map((d, i) => (d ? Math.min(...Array.from(D.subarray(Math.max(0, i - 3), i + 4)).filter(Boolean)) : d));
    // Road height at each joint, so neighbouring pieces meet.
    const Y = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const k = Number.isNaN(Ks[Math.min(i, N - 1)]) ? Ks[Math.max(0, i - 1)] : Ks[Math.min(i, N - 1)];
      const p = at(i * step, side * Math.max(0, (Number.isNaN(k) ? hw : k) - 1.5));
      Y[i] = groundY(p.x, p.z, p.y);
    }
    let run: [number, number][] = [], half = 0;
    const flush = () => { if (run.length > 1) h.bed(run, half); run = []; };
    const gap = 0.62 / Math.sqrt(h.density);
    for (let i = 0; i < N; i++) {
      const k = Ks[i], s = i * step, depth = Ds[i];
      if (Number.isNaN(k)) { flush(); continue; }
      const k1 = i + 1 < N && Math.abs(Ks[i + 1] - k) < 1 ? Ks[i + 1] : k;
      const L = (o: number, u = s) => side * (k + ((k1 - k) * (u - s)) / step + o);
      const P = (u: number, o: number, y: number): V => { const p = at(u, L(o, u)); return [p.x, y, p.z]; };
      const kp = at(s, L(0.8));
      if (!h.free(kp.x, kp.z, 3)) { flush(); continue; }
      const y0 = Y[i], y1 = Y[i + 1], road = (y0 + y1) / 2;
      const top = Math.min(Math.max(groundY(kp.x, kp.z, road), road + (surveyed ? 0.12 : 0.2)), road + 0.24), lip = surveyed ? 0.2 : 0.26;
      const ahead = at(s + 1, L(0, s + 1)), here = at(s, L(0));
      const g = h.geo(kp.x, kp.z);
      const flat = (o0: number, o1: number, dy: number) => {
        const [a, b] = side > 0 ? [o1, o0] : [o0, o1];
        g.quadW(P(s, a, y0 + dy), P(s, b, y0 + dy), P(s + step, b, y1 + dy), P(s + step, a, y1 + dy));
      };
      const rot = Math.atan2(here.z - ahead.z, ahead.x - here.x);
      g.flat(i % 2 ? 0x262626 : 0xb4b2ac, 0.85);
      flat(0, 0.25, lip);
      const f0 = P(s, 0, y0 + lip), f1 = P(s + step, 0, y1 + lip), [fa, fb] = side > 0 ? [f0, f1] : [f1, f0];
      g.quadW(up(fa, -0.3), up(fb, -0.3), fb, fa, 0.7, 1);
      if (marina) { g.flat(0xb8953c, 0.85); flat(-0.42, -0.3, 0.05); flat(-0.66, -0.54, 0.05); }
      else if (!island) {
        // Sloped channel, high enough at the kerb to clear the city's verge.
        g.flat(0x8a8781, 0.9);
        const [a, b, ha, hb] = side > 0 ? [0, -0.5, 0.12, 0.05] : [-0.5, 0, 0.05, 0.12];
        g.quadW(P(s, a, y0 + ha), P(s, b, y0 + hb), P(s + step, b, y1 + hb), P(s + step, a, y1 + ha));
      }
      g.m(M.soil, 0x3a3a26); flat(0.2, depth, top - road + 0.03);
      if (marina) {
        const n = Math.max(1, Math.round(step / gap));
        for (let o = 0.6; o < depth - 0.1; o += gap) for (let j = 0; j < n; j++) {
          const u = s + ((j + rng.next() * 0.9) / n) * step, p = at(u, L(o + rng.r(-0.15, 0.15), u)), v = rng.r(0.85, 1.12);
          const front = o < depth * 0.6;
          h.plant(front ? 'heliconia' : 'red', p.x, top - 0.02, p.z, rng.r(0.95, 1.15) * (1 + (1 - h.density) * 0.3), [v, v, v], undefined, rng.r(0.85, 1.15));
        }
        railing(g, P(s, depth + 0.25, top), P(s + step, depth + 0.25, top), i % 2 === 0, h.hi ? 6 : 4);
      } else if (island) {
        for (const o of [0.75, 1.4]) { const p = at(s + rng.r(0, step), L(o)), v = rng.r(0.9, 1.1); h.plant(o < 1 ? 'heliconia' : 'red', p.x, top - 0.02, p.z, 1.3, [v, v, v]); }
      } else {
        // Level clipped runs, with a lower row along the median kerb.
        for (let r = 0, o = 0.9; o < depth - 0.2; r++, o += 1.05) {
          const p = at(s + step / 2, L(o, s + step / 2)), block = Math.floor((s + r * 5) / 10), v = 0.95 + 0.1 * noise(block, r);
          const red = noise(block * 1.7, r * 3.1) > 0.84;
          h.plant(median && r === 0 ? 'loose' : red ? 'hedgeRed' : 'hedge', p.x, top - 0.02, p.z, 1, [v, v, v], rot, 0.9 + 0.15 * (r % 2));
        }
      }
      if (run.length === 0 || i % 6 === 0) { const q = at(s, L(depth / 2)); run.push([q.x, q.z]); half = depth / 2 + 0.3; }
      if (run.length > 8) { const last = run[run.length - 1]; flush(); run.push(last); }
    }
    flush();
  }
}
