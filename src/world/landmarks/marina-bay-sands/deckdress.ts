// SkyPark deck: retoned surfaces and added poolside furniture.
import { rng, surface, type MeshBuilder, type Surface, type SurfaceSpec } from '../_kit/kit';
import { PERGOLAS } from './garden';
import { ablock, DOWN, east, face, patch, range, strip } from './geo';
import { DECK, P, POOL0, POOL1, POOL_IN, rotAt, type P3 } from './layout';
import { M } from './mats';

const re = (s: Surface, o: SurfaceSpec) => surface({ ...s.spec, ...o });
const wash = (color: number, intensity: number) => ({ mode: 'flood' as const, color, intensity, reach: 1e4 });
const fine = { density: 0 };
const cloth = (color: number) => surface({ color, roughness: 0.9, scan: 'fabric', glow: wash(0xffc890, 0.1), bake: fine });

export const D = {
  ...M,
  poolEdge: re(M.poolEdge, { color: 0x2e3334 }),
  leaf: re(M.leaf, { color: 0x34452a }),
  cushion: re(M.cushion, { color: 0x8c867c }),
  red: re(M.red, { color: 0x8e3a32 }),
};

const X = {
  frame: surface({ color: 0x4a3c32, roughness: 0.6, bake: fine }),
  pad: cloth(0xa8a296),
  towel: cloth(0xdcdad4),
  towel2: cloth(0xb9b4aa),
  white: surface({ color: 0xe4e4e0, roughness: 0.5, scan: 'metal-painted', glow: wash(0xffd8a8, 0.12), bake: fine }),
  rail: surface({ color: 0xb4b8ba, roughness: 0.3, metalness: 0.8, bake: fine }),
};

/** Lounger facing west. `over` sizes it to enclose an original one. */
function lounger(b: MeshBuilder, s: number, d: number, R: () => number, over = false) {
  const p = P(s, d, DECK), v = R(), w = R();
  const top = over ? 0.43 : 0.36, z = over ? 0.35 : 0.33;
  b.at(p[0], DECK, p[2], rotAt(s) + (over ? 0 : (w - 0.5) * 0.08), () => {
    b.shade({ ao: 0.8 }, () => b.block(X.frame, -0.05, 0.14, 0, 1.5, top - 0.24, 2 * z, { bottom: true }));
    for (const x of [-0.65, 0.55]) b.block(X.frame, x, 0, 0, 0.06, 0.14, 2 * z - 0.1, { top: false });
    b.block(X.pad, -0.17, top - 0.1, 0, 1.22, 0.1, 2 * z - 0.02, { bevel: 0.03 });
    const A: P3 = [0.42, top - 0.01, 0], B: P3 = over ? [0.76, 0.89, 0] : [0.9, 0.72, 0];
    const at = (q: P3, o: number, dx = 0, dy = 0): P3 => [q[0] + dx, q[1] + dy, o];
    const t = w < 0.75 ? X.towel : X.towel2, on = v < 0.8;
    face(b, X.pad, at(A, -z), at(A, z), at(B, z), at(B, -z), [-1, 0.6, 0]);
    face(b, X.frame, at(A, -z, 0.1, -0.12), at(A, z, 0.1, -0.12), at(B, z, 0.05, -0.05), at(B, -z, 0.05, -0.05), [1, -0.6, 0]);
    face(b, on ? t : X.pad, at(B, -z), at(B, z), at(B, z, 0.05, -0.05), at(B, -z, 0.05, -0.05), [0.5, 1, 0]);
    for (const o of [-z, z]) face(b, X.frame, at(A, o), at(B, o), at(B, o, 0.05, -0.05), at(A, o, 0.1, -0.12), [0, 0, o]);
    if (on) {
      const x0 = -0.8 + v * 0.4, y = z - 0.05;
      b.block(t, (x0 + 0.4) / 2, top - 0.005, 0, 0.4 - x0, 0.02, 2 * y);
      face(b, t, at(A, -y, -0.02, 0.02), at(A, y, -0.02, 0.02), at(B, y, -0.02, 0.02), at(B, -y, -0.02, 0.02), [-1, 0.6, 0]);
      // towel folded over the top of the backrest
      const C: P3 = [B[0] + (A[0] - B[0]) * 0.4, B[1] + (A[1] - B[1]) * 0.4, 0];
      face(b, t, at(C, -y, 0.09, -0.09), at(C, y, 0.09, -0.09), at(B, y, 0.06, -0.06), at(B, -y, 0.06, -0.06), [1, -0.6, 0]);
    }
  });
}

function pergola(b: MeshBuilder, s0: number, s1: number) {
  const d0 = POOL_IN + 3.6, d1 = POOL_IN + 5.7, h = 3.3;
  const n = Math.max(2, Math.round((s1 - s0) / 3.4));
  for (const s of range(s0, s1, n)) {
    for (const d of [d0, d1]) ablock(b, X.white, s, d, DECK, 0.28, h, 0.28, { top: false });
    ablock(b, X.white, s, (d0 + d1) / 2, DECK + h, d1 - d0 + 0.6, 0.3, 0.26, { bottom: true });
  }
  for (const d of [d0, d1]) {
    const ss = range(s0 - 0.2, s1 + 0.2, n);
    for (const o of [-0.13, 0.13]) patch(b, X.white, ss, [DECK + h - 0.3, DECK + h], (s, y) => P(s, d + o, y), (s, y) => [s, y], east(s0, o > 0 ? 1 : -1));
    strip(b, X.white, s0 - 0.2, s1 + 0.2, DECK + h, d - 0.13, d + 0.13, n);
    patch(b, X.white, ss, [d - 0.13, d + 0.13], (s, d2) => P(s, d2, DECK + h - 0.3), (s, d2) => [s, d2], DOWN);
  }
  for (let s = s0; s <= s1; s += 0.6) ablock(b, X.white, s, (d0 + d1) / 2, DECK + h + 0.3, d1 - d0 + 0.7, 0.12, 0.08, { bottom: true });
}

export function dressDeck(b: MeshBuilder) {
  b.detail('medium', (d) => {
    const R = rng('skypark-dress');
    const len = (POOL1 - POOL0) / 3;
    // Pairs along the water, with gaps that keep the pool in view.
    let i0 = 0;
    for (let s = POOL0 + 8; s < POOL1 - 4; s += 1.7, i0++) {
      const had = Math.abs(((s - POOL0) % 48.7) - 24) <= 16;
      if (had || i0 % 3) lounger(d, s, POOL_IN + 1.15, R, had);
      if (i0 % 3 === 1) lounger(d, s + 0.85, POOL_IN + 1.15, R);
    }
    // A few more under the pergolas.
    for (const [a, c] of PERGOLAS) for (let s = a + 1; s < c - 0.5; s += 3.4) for (const o of [0, 0.9]) lounger(d, s + o, POOL_IN + 4.6, R);
    for (const [a, c] of PERGOLAS) pergola(d, a, c);
    // Valance under each parasol.
    const spots: [number, number][] = [100, 126, 131, 186, 191].map((s) => [s, POOL_IN + 2.8]);
    for (const [s, q] of spots) { const p = P(s, q, DECK); d.cylinder(D.red, p[0], DECK + 2.32, p[2], 1.91, 0.19, 8, { top: false, flat: true }); }
    // Handrails into the water at the basin ends.
    for (let i = 0; i < 3; i++) for (const s of [POOL0 + i * len + 3, POOL0 + (i + 1) * len - 4]) for (const o of [-0.4, 0.4])
      d.tube(X.rail, [P(s + o, POOL_IN + 0.3, DECK), P(s + o, POOL_IN + 0.3, DECK + 1), P(s + o, POOL_IN - 0.2, DECK + 1), P(s + o, POOL_IN - 0.9, DECK + 0.05)], 0.03, { radial: 5, caps: false });
  }, { shadow: true });
}
