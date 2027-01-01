// Remembers which plants a hide mask covers. The field asks again for every plant whenever any mask changes.
import type { VegField } from '../../../vegetation/runtime/field';
import type { Steps } from './steps';

type Bounds = readonly [number, number, number, number];

/** `test` with its answers kept per plant for as long as the plant stays put. */
export function keptMask(vf: VegField, test: (i: number) => boolean): (i: number) => boolean {
  let got = new Uint8Array(0), ys = new Float32Array(0), xs = new Float32Array(0), zs = new Float32Array(0);
  return (i) => {
    const d = vf.d, x = d.x[i], y = d.y[i], z = d.z[i];
    if (i >= got.length) {
      const n = Math.max(d.x.length, i + 1), g = new Uint8Array(n), a = new Float32Array(n), b = new Float32Array(n), c = new Float32Array(n);
      g.set(got); a.set(xs); b.set(ys); c.set(zs); got = g; xs = a; ys = b; zs = c;
    } else if (got[i] && ys[i] === y && xs[i] === x && zs[i] === z) return got[i] === 2;
    const v = test(i);
    got[i] = v ? 2 : 1; xs[i] = x; ys[i] = y; zs[i] = z;
    return v;
  };
}

/** Works out the answers inside `b` ahead of `vf.hide`. */
export function* fillMask(vf: VegField, b: Bounds, plant: (i: number) => boolean): Steps {
  vf.sync();
  const list: number[] = [], d = vf.d;
  const take = (i: number) => { const x = d.x[i], z = d.z[i]; if (x >= b[0] && z >= b[1] && x <= b[2] && z <= b[3]) list.push(i); };
  vf.forCells(b[0], b[1], b[2], b[3], (c) => { for (let i = c.start; i < c.end; i++) take(i); if (c.extra) c.extra.forEach(take); });
  for (let k = 0; k < list.length; k++) { if (k && !(k & 127)) yield; plant(list[k]); }
}
