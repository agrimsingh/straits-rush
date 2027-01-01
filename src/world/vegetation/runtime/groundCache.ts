/**
 * Neighbouring grass cells sample the same half-metre lattice many times over. This remembers
 * recent answers for points on that lattice.
 */
import type { GroundSource } from '../core/grass';

type Source = GroundSource & { surface?(x: number, z: number, y: number): string | null };

const BITS = 7, MASK = (1 << BITS) - 1, N = 1 << (BITS * 2);
const EMPTY = -2147483648;

/** Direct-mapped table over quarter-metre coordinates `i`, `j`, sized for half-metre spacing. */
class Lattice {
  private ki = new Int32Array(N).fill(EMPTY);
  private kj = new Int32Array(N);
  hit = false;
  slot(i: number, j: number) {
    const s = ((i >> 1) & MASK) | (((j >> 1) & MASK) << BITS);
    this.hit = this.ki[s] === i && this.kj[s] === j;
    if (!this.hit) { this.ki[s] = i; this.kj[s] = j; }
    return s;
  }
  clear() { this.ki.fill(EMPTY); }
}

export function cachedGround(src: Source): Source {
  const cover = new Lattice(), height = new Lattice(), surf = new Lattice();
  const coverV = new Float64Array(N), heightV = new Float64Array(N);
  const surfV = new Uint8Array(N), surfY = new Float32Array(N);
  const kinds: (string | null)[] = [], code = new Map<string | null, number>();
  let seen = NaN;
  const version = () => {
    const v = src.version();
    if (v !== seen) { seen = v; cover.clear(); height.clear(); surf.clear(); }
    return v;
  };
  const out: Source = {
    version,
    cover(x, z) {
      const i = x * 4, j = z * 4;
      if ((i | 0) !== i || (j | 0) !== j) return src.cover(x, z);
      const s = cover.slot(i, j);
      return cover.hit ? coverV[s] : (coverV[s] = src.cover(x, z));
    },
    height(x, z) {
      const i = x * 4, j = z * 4;
      if ((i | 0) !== i || (j | 0) !== j) return src.height(x, z);
      const s = height.slot(i, j);
      return height.hit ? heightV[s] : (heightV[s] = src.height(x, z));
    },
  };
  const look = src.surface;
  if (look) {
    const at = (i: number, j: number, y: number) => {
      const s = surf.slot(i, j);
      // The height only picks between stacked decks, so a nearby one gives the same answer.
      if (surf.hit && Math.abs(surfY[s] - y) < 1) return surfV[s];
      const k = look(i / 4, j / 4, y);
      let c = code.get(k);
      if (c === undefined) { c = kinds.length; kinds.push(k); code.set(k, c); }
      surfY[s] = y; surfV[s] = c;
      return c;
    };
    out.surface = (x, z, y) => {
      const fi = x * 4, fj = z * 4;
      if ((fi | 0) === fi && (fj | 0) === fj) return kinds[at(fi, fj, y)];
      // Between the lattice points grass samples (quarter metres past each half), four agreeing
      // corners settle the answer. Only points near an edge need their own lookup.
      const i = Math.floor((fi - 1) / 2) * 2 + 1, j = Math.floor((fj - 1) / 2) * 2 + 1;
      const a = at(i, j, y);
      return at(i + 2, j + 2, y) === a && at(i + 2, j, y) === a && at(i, j + 2, y) === a ? kinds[a] : look(x, z, y);
    };
  }
  return out;
}
