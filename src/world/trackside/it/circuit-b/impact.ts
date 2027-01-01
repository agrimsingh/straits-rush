// Impact protection along a run: strapped energy-absorbing blocks or stacked tyres, bare or under belting.
import { add, cross, dot, lin, mul, norm, sub, UP, type V3 } from '../../geo';
import type { Inst } from './draw';
import type { Station } from './record';

/** `mix` gives each corner the hardware that suits it; `tyres` favours belted tyre walls everywhere. */
export type Impact = '' | 'mix' | 'tyres';
export type Guard = 'abs' | 'skin' | 'belt' | 'tyre';

const SHELL = lin(0x9a9c9b), ABSORBER = lin(0x9a2c22), WHITE = lin(0xb4b2ac), RED = lin(0x8e2a22), BLUE = lin(0x30487a), BARE = lin(0x55524f);

export interface GuardRun {
  at(d: number): Station;
  d0: number; d1: number;
  guard: Guard;
  /** Offset of the back of the front row, outward from the line. */
  shift: number;
  /** A second row behind the first. */
  rear: boolean;
  light(d: number): number;
  board: number;
  r: () => number;
  shade: number;
  /** Close the ends with a stack of tyres. */
  ends?: boolean;
}

/** How far the front of each guard stands ahead of its line. */
export const depthOf = (g: Guard) => (g === 'abs' || g === 'skin' ? 0.58 : 0.7);

export function guardRun(out: Inst[], o: GuardRun) {
  const { at, d0, d1, r } = o, len = d1 - d0;
  if (len < 1) return;
  const put = (model: string, A: V3, B: V3, outward: V3, i: Omit<Inst, 'model' | 'a' | 'd'>) => {
    const fwd = dot(cross(outward, UP), sub(B, A)) > 0;
    out.push({ model, a: fwd ? A : B, d: fwd ? sub(B, A) : sub(A, B), ...i });
  };
  const off = (s: Station, e: number, h = 0): V3 => { const p = add(s.o, s.out, e); return [p[0], p[1] + h, p[2]]; };
  const shell = o.guard === 'abs' || o.guard === 'skin';
  const m = Math.max(1, Math.round(len / (shell ? 1.5 : 2))), w = len / m;
  const group = shell ? 3 : 2, groups = Math.floor(m / group), lead = Math.floor((m - groups * group) / 2);
  const alt = Math.floor(o.board) % 3 === 1 ? BLUE : RED;
  for (let k = 0; k < m; k++) {
    const a = d0 + k * w, A = at(a), B = at(a + w), M = at(a + w / 2), light = o.light(a + w / 2);
    const g = Math.floor((k - lead) / group), inside = k >= lead && g < groups;
    const e = o.shift + (r() - 0.5) * 0.015, P = off(A, e), Q = off(B, e);
    if (shell) {
      put(`abs${Math.floor(r() * 3)}`, P, Q, M.out, { tint: mul(SHELL, 0.93 + r() * 0.1), tint2: ABSORBER, light, sy: (o.rear ? 0.92 : 0.995) + r() * 0.01 });
      if (o.rear) put('absR', P, Q, M.out, { tint: SHELL, tint2: mul(ABSORBER, 0.9 + r() * 0.15), light });
      if (o.guard === 'skin' && inside && (k - lead) % group === 0 && g % 2 === 0) {
        put('absB', off(A, o.shift - 0.01), off(at(a + group * w), o.shift - 0.01), M.out, { tint: SHELL, tint2: SHELL, light, board: o.board });
      }
    } else if (o.guard === 'belt') {
      const tint = mul(g % 2 ? WHITE : alt, 0.92 + r() * 0.12), top = mul(WHITE, 0.8);
      put(`belt${Math.floor(r() * 2)}`, off(A, o.shift), off(B, o.shift), M.out, { tint, tint2: top, light });
      if (o.rear) put('tyreR', P, Q, M.out, { tint, tint2: top, light });
    } else {
      // Bare rubber with painted tops, as on many circuits.
      put('tyre', P, Q, M.out, { tint: WHITE, tint2: mul(WHITE, 0.7 + r() * 0.15), light: light * 1.2 });
      if (o.rear) put('tyreR', P, Q, M.out, { tint: WHITE, tint2: mul(WHITE, 0.75), light: light * 1.2 });
    }
  }
  if (!shell && o.ends !== false) for (const d of [d0 + 0.3, d1 - 0.3]) {
    const A = at(d), B = at(d + 0.1);
    put('tyreE', off(A, o.shift - 0.03), off(B, o.shift - 0.03), A.out, { tint: BARE, tint2: mul(WHITE, 0.8), light: o.light(d) });
  }
  if (o.shade > 0) {
    const n = Math.max(1, Math.round(len / 4)), foot = o.shift - depthOf(o.guard);
    for (let i = 0; i < n; i++) {
      const A = at(d0 + (len * i) / n), B = at(d0 + (len * (i + 1)) / n);
      put('shade', off(A, foot, 0.09), off(B, foot, 0.09), norm(A.out), { tint: WHITE, tint2: WHITE, light: 1, k: o.shade });
    }
  }
}

/** The guard a corner gets in each look. */
export function guardFor(look: Impact, want: Guard): Guard {
  if (look !== 'tyres') return want;
  return want === 'skin' ? 'tyre' : want === 'abs' ? 'belt' : want;
}
