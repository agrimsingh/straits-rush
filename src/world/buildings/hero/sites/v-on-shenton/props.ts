// Small fixtures around the podium.
import type { HeroFrame } from '../../api';
import { BOT, coat, FIN, FRONT, K, L0, LEDGE, M, rng, TOP, turned, xz } from './kit';

const DARK = coat('#3c3e40', 0.6, 0.2, { wear: 0.3 }), PALE = coat('#c8c6c0', 0.55, 0.05, { wear: 0.25 });
const at = (f: HeroFrame, s: number, d: number, a = 0): HeroFrame => turned(xz(f, s, d), Math.atan2(f.t[1], f.t[0]) + a);

type Prop = 'bollard' | 'camera' | 'hydrant';

const BUILD: Record<Prop, (q: K) => void> = {
  hydrant: (q) => {
    q.use(coat('#8e3a32', 0.6, 0.1, { wear: 0.3 })).cyl([0, 0], 0.13, 0, 0.7, 8, 0.12, false).cyl([0, 0], 0.14, 0.7, 0.85, 8, 0.05).box(L0, -0.22, 0.45, -0.06, 0.22, 0.57, 0.06, FIN | TOP | BOT | 2);
  },
  bollard: (q) => {
    q.use(M.steel).cyl([0, 0], 0.1, 0, 0.9, 10, 0.1);
    q.use(DARK).cyl([0, 0], 0.105, 0.72, 0.78, 10, 0.105, false);
  },
  camera: (q) => {
    q.use(PALE).cyl([0, 0], 0.1, -0.05, 0, 8, 0.1, false);
    q.use(M.dark).cyl([0, 0], 0.05, -0.16, -0.05, 8, 0.09, false);
  },
};

export function prop(k: K, p: Prop, f: HeroFrame, s: number, h: number, d: number, a = 0) {
  if (k.lod) return;
  k.place(k.mod('prop-' + p, BUILD[p]), at(f, s, d, a), 0, h);
}

/** Floor drain grating. */
export function drain(k: K, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  if (!k.lod) k.use(M.louvreDark).box(f, s0, h, d - 0.12, s1, h + 0.012, d + 0.12, TOP);
}

/** A run of conduit along a wall, with junction boxes. */
export function conduit(k: K, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  if (k.lod) return;
  const r = rng('conduit' + s0);
  k.use(M.alu).box(f, s0, h, d, s1, h + 0.05, d + 0.05, LEDGE).box(f, s0, h - 0.12, d, s1, h - 0.08, d + 0.04, FRONT | BOT);
  for (let s = s0 + 1; s < s1; s += r.range(4, 7)) k.use(DARK).box(f, s, h - 0.2, d, s + 0.3, h + 0.12, d + 0.1, FIN | BOT);
}
