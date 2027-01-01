import type { MeshBuilder, Surface } from '../_kit/kit';
import { patch, range } from './podium-geo';
import type { Mats } from './podium-mats';
import { DOOR_DEPTH, DOOR_H, GAL_TOP, type Door } from './podium-plan';

/** Stand-in geometry that hides while the walk-in galleria is loaded. */
export function contents(b: MeshBuilder, live: boolean, fn: () => void) {
  if (live && b.near) b.group('contents:the-shoppes', [0, 0, 0], fn); else fn();
}

/** Glazed front in a door frame. Over the galleria the lower glazing is a stand-in. */
export function glazedFront(b: MeshBuilder, s: Surface, D: Door, x0: number, x1: number, top: (x: number) => number, n = 10, uOff = 0, open: [number, number] = [x0, x1]) {
  const gl = (a: number, c: number, y0: number, y1?: number) => {
    if (c - a < 0.01) return;
    const xs = range(a, c, Math.max(1, Math.round((n * (c - a)) / (x1 - x0))));
    const y = (x: number, v: number) => (v ? y1 ?? top(x) : y0);
    patch(b, s, xs, [0, 1], (x, v) => [x, y(x, v), 0], (x, v) => [x + uOff, Math.max(0.01, y(x, v))], [0, 0, 1]);
  };
  if (!b.near) return gl(x0, x1, -0.5);
  if (D.live) {
    gl(x0, x1, GAL_TOP);
    gl(x0, open[0], -0.5, GAL_TOP); gl(open[1], x1, -0.5, GAL_TOP);
    contents(b, true, () => { gl(open[0], -D.hw, -0.5, GAL_TOP); gl(D.hw, open[1], -0.5, GAL_TOP); gl(-D.hw, D.hw, DOOR_H, GAL_TOP); });
    return;
  }
  gl(x0, -D.hw, -0.5); gl(D.hw, x1, -0.5); gl(-D.hw, D.hw, DOOR_H);
}

/** Doorway into The Shoppes. */
export function doorway(b: MeshBuilder, M: Mats, D: Door) {
  const w = D.hw, d = DOOR_DEPTH, h = DOOR_H;
  b.at(D.p[0], 0, D.p[1], D.rot, () => {
    for (const x of [-w, w]) b.box(M.dark, [x - 0.15, 0, -0.15], [x + 0.15, h, 0.2]);
    b.box(M.dark, [-w - 0.15, h - 0.25, -0.15], [w + 0.15, h + 0.1, 0.2], { bottom: true });
    contents(b, D.live, () => {
      b.quad(M.stone, [-w, 0, 0], [-w, 0, -d], [-w, h, -d], [-w, h, 0]);
      b.quad(M.stone, [w, 0, -d], [w, 0, 0], [w, h, 0], [w, h, -d]);
      b.cap(M.soffit, [[-w, 0], [w, 0], [w, -d], [-w, -d]], h, true);
      b.cap(M.pave, [[-w, 0.5], [w, 0.5], [w, -d], [-w, -d]], 0.36);
      b.quad(M.portalNorth, [-w, 0.3, -d + 0.2], [w, 0.3, -d + 0.2], [w, h, -d + 0.2], [-w, h, -d + 0.2], [-w, 0.3, w, h]);
      const n = Math.round(w);
      for (let i = 0; i <= n; i++) { const x = -w + (i * 2 * w) / n; b.box(M.dark, [x - 0.05, 0.3, -1.25], [x + 0.05, 3.1, -1.15]); }
      b.box(M.dark, [-w, 3.1, -1.28], [w, 3.3, -1.12], { bottom: true });
      for (let i = 0; i < n; i++) { const x = -w + ((i + 0.5) * 2 * w) / n; b.box(M.metal, [x - 0.5, 1.35, -1.15], [x + 0.5, 1.42, -1.08]); }
    });
  });
}
