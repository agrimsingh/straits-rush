// Path lighting after the Gardens' own scheme: low curved bollards and slim poles among the trees.
import { lift, mix, type V } from './mesh';
import { heldOn, PERGOLA } from './plan';
import { MAT } from './shading';
import { walled, type Site } from './site';

const STEM = 0x2e3033;
const LIT = new Set(['gardenpath', 'shore', 'carousel', 'heritage', 'silverpath', 'lawncut']);

function curve(a: V, b: V, c: V, n: number): V[] {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return mix(mix(a, b, t), mix(b, c, t), t); });
}

export function buildPathLights(S: Site) {
  const A = S.t.data.paths[0].anchors;
  /** Curved low bollard of the kind that lights the Gardens' paths. */
  const bollard = (path: number, s: number, sg: number, real: boolean) => {
    const b = S.beside(path, s, sg, 0.7), y = b[1], gy = Math.max(y - 4, Math.min(y, S.ground(b[0], b[2])));
    const at = (o: number, h: number): V => { const p = S.beside(path, s, sg, o); return [p[0], y + h, p[2]]; };
    const g = S.g(b); g.base = gy;
    S.pathLamp(g, path, () => {
    g.use(MAT.metal, STEM, 0.4).tube([[b[0], gy - 0.3, b[2]], ...curve(at(0.7, 0.5), at(0.7, 1.15), at(0.4, 1.1), S.rich ? 6 : 3)], 0.06, S.rich ? 8 : 5);
    g.use(MAT.glow, 0xffe0bc, 2.6).lathe(at(0.42, 0.98), [[0.01, 0], [0.07, 0.04], [0.06, 0.1]], 6);
    S.lamp(at(0.4, 2.4), S.beside(path, s, sg, -3.5), 0xfff0e0, 0.8, 14, real);
    });
    S.take(b[0], b[2], 0.6);
  };
  /** Slim dark pole set back in the planting, with a spot aimed across the path. */
  const mast = (s: number, sg: number, real: boolean) => {
    const b = S.beside(0, s, sg, 3.2);
    if (!S.free(b[0], b[2], 2, b[1])) return;
    const gy = Math.min(b[1], S.ground(b[0], b[2])), top: V = [b[0], b[1] + 8, b[2]], g = S.g(b); g.base = gy;
    S.pathLamp(g, 0, () => {
    g.use(MAT.metal, STEM, 0.4).tube([[b[0], gy - 0.3, b[2]], top], (k) => (k ? 0.06 : 0.11), 6);
    const head = S.beside(0, s, sg, 2.8, 7.9);
    g.tube([top, head], 0.04, 4);
    g.use(MAT.glow, 0xfff0e0, 3).lathe(lift(head, -0.15), [[0.01, 0], [0.14, 0.08], [0.1, 0.2]], 6);
    S.lamp(lift(head, -0.2), S.at(0, s, sg * 2), 0xfff2e6, 1.0, 24, real);
    });
    S.shade([b[0], gy, b[2]], 0.5);
  };
  for (const p of S.t.data.paths) {
    let i = 0;
    for (let s = 8; s < p.length - 4; s += p.index ? 14 : 11, i++) {
      const q = S.t.sampleAt(p.index, s);
      if (!LIT.has(q.style) || q.overlap || S.skipped(p.index, s) || S.skipped(p.index, s + 5)) continue;
      const covered = p.index === 0 && s > A.sw + PERGOLA.from.plus - 4 && s < A.w2 + PERGOLA.to.plus + 4;
      const sg = i % 2 ? 1 : -1, side = q.style === 'shore' ? -1 : walled(q, sg) ? sg : -sg;
      if (!walled(q, side) || !heldOn(p, q)) continue;
      if (q.style === 'shore') { if (i % 2 === 0) mast(s, -1, i % 4 === 0); continue; }
      bollard(p.index, s, side, i % 6 === 0);
      if (p.index === 0 && i % 3 === 1 && !covered) mast(s + 5, -side, i % 6 === 1);
    }
  }
}
