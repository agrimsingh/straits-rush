// Repairs to the fitted Central Boulevard streetscape: the open edge at bus stop 03529, the gap in the right
// bed under the overpass and the crowded bollards at the apex onto Raffles Quay.
import { M, scaleHex, type V } from '../../../lookdev/stretch/dress/geo';
import { quadTo } from '../central-fit/models';
import type { Fit } from '../central-fit/site';

const KERB = 0.16, UP: V = [0, 1, 0];

/** Stainless bus stop railing on a jointed granite upstand, running through the stop's bollards at `e`. */
export function stopRail(f: Fit, s0: number, s1: number, e = 0.75, posts: number[] = []) {
  const R = f.route, g = f.in(), top = KERB + 0.3, d = 0.13;
  const at = (s: number, o: number, h: number) => R.out(s, 1, e + o, h);
  const n = Math.max(1, Math.round((s1 - s0) / 1.2));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, m = (a + b) / 2;
    const p = at(m, 0, 0), q = at(m, -1, 0), inn: V = [q[0] - p[0], 0, q[2] - p[2]], out: V = [-inn[0], 0, -inn[2]];
    g.m(M.granite, scaleHex(0xa4a098, 0.94 + 0.08 * ((i * 7) % 3) / 2));
    quadTo(g, at(a + 0.006, -d, -0.3), at(b - 0.006, -d, -0.3), at(b - 0.006, -d, top - 0.07), at(a + 0.006, -d, top - 0.07), inn, 0.55, 0.95);
    quadTo(g, at(a, d, -0.3), at(b, d, -0.3), at(b, d, top - 0.07), at(a, d, top - 0.07), out, 0.55, 0.95);
    g.m(M.granite, 0x5c5a56); quadTo(g, at(a, -d + 0.02, -0.3), at(b, -d + 0.02, -0.3), at(b, -d + 0.02, top - 0.07), at(a, -d + 0.02, top - 0.07), inn);
    g.m(M.granite, 0xb0aca4);
    quadTo(g, at(a, -d - 0.025, top - 0.07), at(b, -d - 0.025, top - 0.07), at(b, -d - 0.025, top), at(a, -d - 0.025, top), inn, 0.9, 1);
    quadTo(g, at(a, d + 0.025, top - 0.07), at(b, d + 0.025, top - 0.07), at(b, d + 0.025, top), at(a, d + 0.025, top), out, 0.9, 1);
    quadTo(g, at(a, -d - 0.025, top), at(b, -d - 0.025, top), at(b, d + 0.025, top), at(a, d + 0.025, top), UP);
  }
  for (const [s, k] of [[s0, -1], [s1, 1]] as const) {
    const p = at(s, 0, 0), q = at(s + k, 0, 0);
    g.m(M.granite, 0xa4a098); quadTo(g, at(s, -d, -0.3), at(s, d, -0.3), at(s, d, top), at(s, -d, top), [q[0] - p[0], 0, q[2] - p[2]], 0.5, 1);
  }
  g.metal(0xb8babc, 0.32);
  const along = (h: number) => Array.from({ length: n + 1 }, (_, i) => at(s0 + 0.1 + ((s1 - s0 - 0.2) * i) / n, 0, h));
  g.tube(along(1.12), 0.032, 8, true);
  g.tube(along(0.84), 0.02, 6); g.tube(along(0.62), 0.02, 6);
  const k = Math.max(1, Math.round((s1 - s0) / 1.8));
  for (let i = 0; i <= k; i++) {
    const s = s0 + 0.12 + ((s1 - s0 - 0.24) * i) / k, near = posts.find((q) => Math.abs(q - s) < 0.5) ?? s;
    g.rod(at(near, 0, top - 0.02), at(near, 0, 1.12), 0.03, 8);
    if (i < k) for (let j = 1; j < 4; j++) { const u = s + ((s1 - s0 - 0.24) / k) * (j / 4); g.rod(at(u, 0, top), at(u, 0, 1.12), 0.012, 4); }
  }
  f.tally('rails');
}
