// Where higher ground meets the edge of a rebuilt street, hold it back behind a level shelf and a low wall.
import { TILE_SIZE } from '../../../core/geo';
import { layoutOf } from '../ground/layout';
import { DROP, TileGround } from '../ground/terrain';
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { footwayAt } from '../kit/footway';
import { bbox, clamp, hash, inRect, rectsOverlap, tileRect } from '../kit/geom';
import type { Lod } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { Rect } from '../kit/types';
import { COVER_INSET } from './derive';
import { RaceField } from './field';
import { R_LEFT, R_LX, R_LZ, R_RIGHT, R_S, R_SLOPE, R_X, R_Y, R_Z, ROW, type RaceRibbon } from './spec';

/** Rise of the ground over the tarmac that calls for a wall, and the rise at which the wall runs out. */
const START = 0.22, STOP = 0.06, LIMIT = 1.3;
/** Shortest walled stretch, and the length over which it eases back into the edge. */
const SHORTEST = 12, EASE = 6;
/** Level shelf between the tarmac edge and the wall face, wide enough for bollards and railings. */
export const SHELF = 0.7;
const COPING = 0.28, LIP = 0.05, OVERHANG = 0.03, CAP = 0.08;

interface Station { x: number; y: number; z: number; ox: number; oz: number; s: number; k: number }
interface Run { st: Station[]; b: Rect }

export class Retaining {
  /** Cover ribbons widened to take in the shelves. */
  readonly widened: RaceRibbon[];
  private runs: Run[] = [];
  private tiles = new Map<string, TileGround>();

  constructor(private city: City, private clear: Clearance, cover: readonly RaceRibbon[], all: RaceField) {
    this.widened = cover.map((r) => {
      if (!r.street) return r;
      const rows = r.rows.slice(), n = rows.length / ROW;
      for (const side of [1, -1]) {
        const E = side > 0 ? R_LEFT : R_RIGHT;
        const st: Station[] = [], rise: number[] = [];
        for (let i = 0; i < n; i++) {
          const o = i * ROW, d = side * (r.rows[o + E] + COVER_INSET), lx = r.rows[o + R_LX], lz = r.rows[o + R_LZ];
          const q = { x: r.rows[o + R_X] + lx * d, y: r.rows[o + R_Y] + r.rows[o + R_SLOPE] * d, z: r.rows[o + R_Z] + lz * d, ox: lx * side, oz: lz * side, s: r.rows[o + R_S], k: 0 };
          st.push(q);
          rise.push(this.rise(q, r.rows[o + R_X], r.rows[o + R_Y], r.rows[o + R_Z], all));
        }
        for (let i = 0; i < n; i++) {
          if (!(rise[i] > STOP)) continue;
          let j = i, peak = 0;
          while (j + 1 < n && rise[j + 1] > STOP) j++;
          for (let k = i; k <= j; k++) peak = Math.max(peak, rise[k]);
          const len = st[j].s - st[i].s;
          if (peak >= START && len >= SHORTEST) {
            const run = st.slice(i, j + 1);
            run.forEach((q, k) => {
              const f = clamp(Math.min(q.s - run[0].s, run[run.length - 1].s - q.s) / EASE, 0, 1);
              q.k = f * f * (3 - 2 * f);
              // The cut ends inside the wall, so its own step stays hidden.
              rows[(i + k) * ROW + E] = r.rows[(i + k) * ROW + E] + COVER_INSET + (SHELF + COPING / 2) * q.k;
            });
            this.runs.push({ st: run, b: bbox(run.flatMap((q) => [q.x, q.z])) });
          }
          i = j;
        }
      }
      return { ...r, rows };
    });
  }

  get empty() { return !this.runs.length; }
  touches(r: Rect) { return this.runs.some((q) => rectsOverlap(q.b, r, 4)); }

  /** How far open ground beside the edge stands above the tarmac; 0 where a wall does not belong. */
  private rise(q: Station, cx: number, cy: number, cz: number, all: RaceField): number {
    const c = this.city, g = c.ground(q.x, q.z) - DROP - q.y;
    if (g <= STOP || g > LIMIT || Math.abs(c.ground(cx, cz) - cy) > 0.6) return 0;
    for (const o of [0.2, SHELF, SHELF + COPING + 0.2]) {
      const x = q.x + q.ox * o, z = q.z + q.oz * o;
      if ((c.data.land.length && !c.isLand(x, z)) || footwayAt(c, x, z) || c.buildingAt(x, z) || all.heightAt(x, z, q.y, 2) !== null) return 0;
      if (!this.clear.empty && this.clear.blocked('cut', x, z, 0.5, q.y - 1, q.y + 1)) return 0;
    }
    return g;
  }

  /** Height of the terrain as meshed at this LOD. */
  private ground(x: number, z: number, lod: Lod) {
    const tx = Math.floor(x / TILE_SIZE), tz = Math.floor(z / TILE_SIZE), key = `${tx},${tz},${lod}`;
    let G = this.tiles.get(key);
    if (!G) this.tiles.set(key, (G = new TileGround(layoutOf(this.city).model, tileRect(tx, tz), lod, this.clear)));
    return G.y(x, z);
  }

  build(rect: Rect, lod: Lod): MeshData | null {
    if (lod > 1) return null;
    const m = new MeshBuilder();
    for (const run of this.runs) {
      if (!rectsOverlap(run.b, rect, 4)) continue;
      const S = run.st;
      const P = (q: Station, o: number, y: number) => [q.x + q.ox * o, y, q.z + q.oz * o];
      const tops = S.map((q) => {
        const w = SHELF * q.k;
        let g = -Infinity;
        for (const o of [w, w + COPING]) g = Math.max(g, this.ground(q.x + q.ox * o, q.z + q.oz * o, lod));
        return Math.max(q.y, g + LIP * Math.min(1, q.k * 3));
      });
      for (let i = 0; i + 1 < S.length; i++) {
        const a = S[i], b = S[i + 1];
        if (!inRect(rect, (a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
        const wa = SHELF * a.k, wb = SHELF * b.k, ta = tops[i], tb = tops[i + 1];
        const fa = a.y - 0.035, fb = b.y - 0.035;
        const quad = (A: number[], B: number[], C: number[], D: number[], n: number[], uv: number[]) => {
          const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
          const dot = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
          if (dot >= 0) m.quad(A, B, C, D, uv);
          else m.quad(B, A, D, C, [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]);
        };
        const up = [0, 1, 0], inn = [-a.ox, 0, -a.oz];
        const flat = (o0: number, o1: number, p0: number, p1: number, ya: number, yb: number) =>
          quad(P(a, o0, ya), P(b, p0, yb), P(b, p1, yb), P(a, o1, ya), up, [a.s, o0, b.s, p0, b.s, p1, a.s, o1]);
        const face = (oa: number, ob: number, la: number, lb: number, ha: number, hb: number, n = inn) =>
          quad(P(a, oa, la), P(b, ob, lb), P(b, ob, hb), P(a, oa, ha), n, [a.s, la, b.s, lb, b.s, hb, a.s, ha]);

        m.use('pavers', 0xd8d4cc, 0.85);
        flat(-COVER_INSET - 0.1, wa, -COVER_INSET - 0.1, wb, fa, fb);
        const tone = 0.9 + 0.1 * hash(Math.floor(a.s / 5), 3), g8 = Math.round(tone * 235);
        m.use('stoneAshlar', (g8 << 16) | (g8 << 8) | Math.round(g8 * 0.96), 0.8);
        const ca = Math.max(fa, ta - CAP), cb = Math.max(fb, tb - CAP);
        face(wa, wb, fa - 0.1, fb - 0.1, ca, cb);
        m.use('granite', 0xc8c4bc, 0.95);
        const oa = OVERHANG * a.k, ob = OVERHANG * b.k;
        face(wa - oa, wb - ob, ca, cb, ta, tb);
        const da = wa + COPING * a.k, db = wb + COPING * b.k;
        flat(wa - oa, da, wb - ob, db, ta, tb);
        face(da, db, ta - 0.3, tb - 0.3, ta, tb, [a.ox, 0, a.oz]);
      }
    }
    return m.triCount ? m.build() : null;
  }
}
