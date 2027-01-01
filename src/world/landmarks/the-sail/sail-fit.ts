// Smooth skin of The Sail's two towers. Each face carries its own stretch of u, which sail-light.ts shades.
import type * as THREE from 'three';
import { surface, type MeshBuilder, type Surface, type SurfaceSpec } from '../_kit/kit';
import type { Vec3 } from '../_kit/meta';
import { CP, CP_CROWN, CP_CROWN_S, MB, MB_BAR, MB_CROWN, MB_SPINE, mbEndScale, place, type Tower } from './layout';

/** Surface kinds understood by SL_CODE, after the kinds in night.ts. */
export const FIT = { skin: 6, trim: 7, annex: 8 } as const;

/** Left edge and width in metres of each elevation. */
const FACE = { mbf: [0, 72], mbb: [74, 72], cpf: [148, 40], cpb: [190, 40], cpe: [232, 20], end: [254, 18] } as const;

const P = (T: Tower, s: number, c: number, y: number, out = 0): Vec3 => {
  const [x, z] = place(T, s, c, y, out, T === MB ? mbEndScale(y) : 0);
  return [x, y, z];
};
const range = (a: number, b: number, step: number) => { const n = Math.max(1, Math.ceil((b - a) / step - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossV = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Grid of columns, each a list of [position, normal, u, v] from bottom to top. */
type Vtx = [Vec3, Vec3, number, number];
function grid(b: MeshBuilder, s: Surface, cols: Vtx[][]) {
  b.begin(s);
  const id = cols.map((c) => c.map(([p, n, u, v]) => b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v)));
  for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < cols[i].length - 1; j++) {
    const A = cols[i][j], B = cols[i + 1][j], C = cols[i + 1][j + 1], D = cols[i][j + 1];
    const flip = dot(crossV(sub(C[0], A[0]), sub(D[0], B[0])), A[1]) < 0;
    const [a, bb, c, d] = [id[i][j], id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]];
    if (flip) { b.tri(a, c, bb); b.tri(a, d, c); } else { b.tri(a, bb, c); b.tri(a, c, d); }
  }
}

export interface FitKit {
  uber: THREE.Material;
  skin: (b: MeshBuilder, s: Surface, T: Tower, c: number, s0: number, s1: number, y0: number, y1: number) => void;
  cross: (b: MeshBuilder, s: Surface, T: Tower, at: number, dir: number, y0: number, y1: number) => void;
  lid: (b: MeshBuilder, s: Surface, T: Tower, s0: number, s1: number, y: (s: number) => number) => void;
  pier: (b: MeshBuilder, s: Surface, T: Tower, c: number, at: number, w: number, y0: number, y1: number, depth: number) => void;
  quad: (b: MeshBuilder, s: Surface, p: Vec3[], o: Vec3) => void;
  lobby: Surface; roof: Surface; plant: Surface; concrete: Surface;
}

export function fitTowers(k: FitKit) {
  const mk = (params: number[], spec: SurfaceSpec = {}): Surface => surface({ color: 0x6f8794, roughness: 0.6, wearClass: false, ...spec, uber: k.uber, params });
  const face = (fc: readonly [number, number], strip = -1, top = 0) => mk([FIT.skin, fc[0], strip, top]);
  const S = {
    mbf: face(FACE.mbf, 0, 245), mbb: face(FACE.mbb, 0, 245),
    cpf: face(FACE.cpf, 0, 215), cpb: face(FACE.cpb), cpe: face(FACE.cpe, FACE.cpe[1], 215),
    end: face(FACE.end), trim: mk([FIT.trim], { color: 0xa0a8aa }), annex: mk([FIT.annex, FACE.end[0], -1, 0]),
  };

  /** Smooth skin over one stretch of a curved face. */
  function skin(b: MeshBuilder, s: Surface, T: Tower, c: number, u0: number, s0: number, s1: number, y0: number, top: (s: number) => number) {
    const ss = range(s0, s1, b.pick(3, 5, 10));
    const low = Math.min(...ss.map(top)), n = Math.max(1, Math.ceil((low - y0) / b.pick(20, 30, 60)));
    const o: Vec3 = [T.n[0] * c, 0, T.n[1] * c];
    grid(b, s, ss.map((st) => {
      const hi = Math.max(top(st), y0 + 0.05);
      return Array.from({ length: n + 1 }, (_, j): Vtx => {
        const y = j === n ? hi : y0 + ((low - y0) * j) / n;
        let nv = crossV(sub(P(T, Math.min(T.len, st + 1), c, y), P(T, Math.max(0, st - 1), c, y)), sub(P(T, st, c, y + 2), P(T, st, c, y - 2)));
        if (dot(nv, o) < 0) nv = [-nv[0], -nv[1], -nv[2]];
        return [P(T, st, c, y), nv, u0 + st, y];
      });
    }));
  }
  function wall(b: MeshBuilder, s: Surface, T: Tower, at: number, dir: number, fc: readonly [number, number], y0: number, y1: number) {
    const o: Vec3 = [T.ax[0] * dir, 0, T.ax[1] * dir], ys = range(y0, y1, b.pick(25, 45, 80));
    grid(b, s, [-1, 1].map((c) => ys.map((y): Vtx => [P(T, at, c, y), o, fc[0] + ((c + 1) / 2) * fc[1], y])));
  }

  function marinaBay(b: MeshBuilder) {
    const T = MB, M = MB_SPINE, y0 = 6.4;
    for (const c of [1, -1]) {
      const s = c > 0 ? S.mbf : S.mbb, u = c > 0 ? FACE.mbf[0] : FACE.mbb[0];
      k.skin(b, k.lobby, T, c, 0, T.len, -6.4, y0);
      skin(b, s, T, c, u, 0, M - 1.5, y0, T.top);
      skin(b, s, T, c, u, M - 1.5, M + 1.5, y0, () => 222);
      skin(b, s, T, c, u, M + 1.5, T.len, y0, T.top);
      k.pier(b, S.trim, T, c, M, 1.3, 0, 221, 1.0);
      if (c > 0) {
        const ss = range(M - 4, M + 15, 4.75);
        for (let i = 0; i < ss.length - 1; i++) b.beam(S.trim, P(T, ss[i], 1, MB_BAR, 1.2), P(T, ss[i + 1] + 0.3, 1, MB_BAR, 1.2), 1.4, 0.9, i === 0 || i === ss.length - 2);
      }
    }
    wall(b, S.end, T, 0, -1, FACE.end, -3, 245);
    wall(b, S.end, T, T.len, 1, FACE.end, -3, 217.8);
    k.lid(b, k.roof, T, M - 1.5, M + 1.5, () => 222);
    k.cross(b, k.plant, T, M - 1.5, 1, MB_CROWN, T.top(M - 1.5));
    k.lid(b, k.plant, T, 0, M - 1.5, T.top);
    k.cross(b, k.plant, T, M + 1.5, -1, MB_CROWN, T.top(M + 1.5));
    k.lid(b, k.roof, T, M + 1.5, T.len, () => MB_CROWN + 1);
    if (b.lod < 2) {
      const ss = range(M + 1.5, T.len, 9);
      for (const c of [1, -1]) for (let i = 0; i < ss.length - 1; i++) {
        const [m, n] = [ss[i], ss[i + 1]];
        k.quad(b, k.plant, [P(T, m, c, MB_CROWN + 1), P(T, n, c, MB_CROWN + 1), P(T, n, c, T.top(n)), P(T, m, c, T.top(m))], [-T.n[0] * c, 0, -T.n[1] * c]);
      }
      k.cross(b, k.plant, T, M + 1.6, 1, MB_CROWN + 1, T.top(M + 1.6));
      const [x, , z] = P(T, 48, 0.8, 226);
      b.block(k.concrete, x, MB_CROWN + 1, z, 3, 10, 3, { rotY: 0.46 });
      b.beam(S.trim, [x, 228.5, z], [x + 16, 229, z + 8], 0.6, 0.6);
    }
  }
  function centralPark(b: MeshBuilder) {
    const T = CP, C = CP_CROWN_S, y0 = 6.4, low = (s: number) => Math.max(CP_CROWN + 0.2, T.top(s));
    for (const c of [1, -1]) {
      const s = c > 0 ? S.cpf : S.cpb, u = c > 0 ? FACE.cpf[0] : FACE.cpb[0];
      k.skin(b, k.lobby, T, c, 0, T.len, -6.4, y0);
      skin(b, s, T, c, u, 0, C, y0, T.top);
      skin(b, s, T, c, u, C, T.len, y0, low);
    }
    wall(b, S.cpe, T, 0, -1, FACE.cpe, -3, 215);
    wall(b, S.end, T, T.len, 1, FACE.end, -3, 198.7);
    k.cross(b, k.plant, T, C, 1, 197, 213);
    k.lid(b, k.plant, T, 0, C, T.top);
    k.lid(b, k.roof, T, C, T.len, low);
  }
  return { marinaBay, centralPark, annex: S.annex };
}
