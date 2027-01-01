// James Carpenter's Artwall on the casino front: a continuous wall of tall light boxes below and, above,
// thin glass and steel fins hung in front of reflective panels on a sine wave in plan.
import type { MeshBuilder } from '../_kit/kit';
import { BAYS, FACE, finned, FLOOR, LOW, sideDoor, UPPER, waveZ, type Bay } from './podium-front';
import { bx, DOWN, faceUV, patch, range, UP, wx, wy, wz, type P3 } from './podium-geo';
import type { FrontMats } from './podium-mats';

/** Width of one light box. */
export const BOX_W = 0.9;
const BOX_TOP = LOW;

/** Continuous span of a bay, reaching over the joint to a neighbour of the same kind. */
const span = (q: Bay, same: (o: Bay | undefined) => boolean): [number, number] => {
  const l = BAYS[q.hall];
  return [same(l[q.i - 1]) ? -0.15 : q.x0, same(l[q.i + 1]) ? q.w + 0.15 : q.x1];
};

function boxes(b: MeshBuilder, F: FrontMats, q: Bay, x0: number, x1: number, z: number) {
  // uv.x runs on along the whole front so the pattern is continuous across bays.
  const u = q.t0;
  faceUV(b, F.lightbox, [[x0, FLOOR, z], [x1, FLOOR, z], [x1, BOX_TOP, z], [x0, BOX_TOP, z]],
    [[u + x0, 0], [u + x1, 0], [u + x1, BOX_TOP - FLOOR], [u + x0, BOX_TOP - FLOOR]], [0, 0, 1]);
  if (!b.near) return;
  // slim mullions between the boxes
  for (let k = Math.ceil((u + x0) / BOX_W); k * BOX_W < u + x1; k++) {
    const x = k * BOX_W - u;
    bx(b, F.artTrim, x - 0.03, FLOOR, z, x + 0.03, BOX_TOP, z + 0.1, 'ktb');
  }
  bx(b, F.artTrim, x0, FLOOR, z, x1, FLOOR + 0.12, z + 0.12, 'klrb');
}

/** Lower register. */
export function lightboxWall(b: MeshBuilder, F: FrontMats, q: Bay) {
  const [x0, x1] = span(q, (o) => o?.ground === 'lightbox'), z = q.z;
  if (!sideDoor(q)) { boxes(b, F, q, x0, x1, z); return; }
  // Side entrance in a pale surround at the start of the run.
  const a = q.ex - 1.8, c = q.ex + 1.8, d = z - 1.6, h = 3.6;
  wz(b, F.pale, x0, a, FLOOR, LOW, z);
  wz(b, F.pale, a, c, h, LOW, z);
  wz(b, F.pale, c, c + 0.6, FLOOR, LOW, z);
  wx(b, F.pale, d, z, FLOOR, h, a); wx(b, F.pale, d, z, FLOOR, h, c, -1);
  wy(b, F.canopy, a, c, d, z, h, -1);
  wy(b, F.floor, a, c, d, z, FLOOR + 0.02);
  b.shade({ glow: 0.8, phase: 1.3 }, () => b.quad(F.lowFar, [a, FLOOR, d], [c, FLOOR, d], [c, h, d], [a, h, d], [2, 0.01, 5.6, 3.2]));
  if (b.near) for (const x of [a + 0.9, q.ex, c - 0.9]) bx(b, F.mullion, x - 0.04, FLOOR, d, x + 0.04, h, d + 0.08, 'ktb');
  boxes(b, F, q, c + 0.6, x1, z);
}

/** One thin blade standing out from the backing. */
function blade(b: MeshBuilder, s: FrontMats['finGlass'], x: number, y0: number, y1: number, z0: number, z1: number, w: number, seed: number, edge: boolean) {
  for (const sg of [-1, 1]) {
    const X = x + sg * w;
    faceUV(b, s, [[X, y0, z0], [X, y0, z1], [X, y1, z1], [X, y1, z0]], [[seed, y0], [seed + 1, y0], [seed + 1, y1], [seed, y1]], [sg, 0, 0]);
  }
  if (edge) faceUV(b, s, [[x - w, y0, z1], [x + w, y0, z1], [x + w, y1, z1], [x - w, y1, z1]], [[seed + 0.9, y0], [seed + 1, y0], [seed + 1, y1], [seed + 0.9, y1]], [0, 0, 1]);
}

/** Upper register. */
export function finWall(b: MeshBuilder, F: FrontMats, q: Bay, top: number) {
  const [x0, x1] = span(q, finned), y0 = UPPER, y1 = top - 1.4, near = b.near;
  const X = range(x0, x1, near ? 10 : 4);
  const at = (x: number, y: number, o = 0): P3 => [x, y, waveZ(q, x) + o];
  patch(b, F.artPanel, X, [y0, y1], (x, y) => at(x, y), (x, y) => [q.t0 + x, y - y0], [0, 0, 1]);
  // soffit and head of the projecting register, closed back to the wall line
  patch(b, F.canopy, X, [0, 1], (x, k) => (k ? at(x, y0, 0.9) : [x, y0, FACE - 0.2]), (x, k) => [x, k * 3], DOWN);
  patch(b, F.artTrim, X, [y0 - 0.35, y0], (x, y) => at(x, y, 0.9), (x, y) => [x, y], [0, 0, 1]);
  patch(b, F.artTrim, X, [0, 1], (x, k) => (k ? at(x, y1, 0.9) : [x, y1, FACE - 0.2]), (x, k) => [x, k * 3], UP);
  wz(b, F.darkPanel, x0, x1, y1, top, FACE);
  wz(b, F.darkPanel, x0, x1, LOW, y0, FACE);
  const l = BAYS[q.hall];
  for (const [x, o, sg] of [[x0, l[q.i - 1], -1], [x1, l[q.i + 1], 1]] as [number, Bay | undefined, number][])
    if (!finned(o)) wx(b, F.artTrim, FACE, waveZ(q, x) + 0.9, y0 - 0.35, y1, x, sg);

  // Steel fins about every 1.3 m with glass fins between them, broken into staggered lengths.
  const pitch = near ? 0.65 : 1.3, n = Math.round((x1 - x0) / pitch), h = y1 - y0;
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / n, z = waveZ(q, x), k = Math.round((q.t0 + x) / pitch);
    const steel = i % 2 === 0, r = (Math.sin(k * 12.9898) * 43758.5453) % 1, v = Math.abs(r);
    const s = steel ? F.fin : F.finGlass, w = steel ? (near ? 0.025 : 0.06) : 0.015, dep = steel ? 0.8 : 0.6;
    if (!near) { blade(b, s, x, y0, y1, z, z + dep, w, k * 2, true); continue; }
    const cut = y0 + h * (0.25 + 0.5 * v);
    blade(b, s, x, y0, cut - 0.04, z, z + dep, w, k * 2, steel);
    blade(b, s, x, cut + 0.04, y1, z, z + dep * (steel ? 1 : 0.8), w, k * 2, steel);
  }
}
