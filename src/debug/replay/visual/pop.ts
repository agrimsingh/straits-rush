import { blobs, project, unproject } from './mask';
import type { CamInfo, Rect } from './types';

interface F { cam: CamInfo; ids: Uint32Array; depth: Float32Array }
export interface PopBlob { rect: Rect; changed: number; position: [number, number, number]; distance: number; kind: 'appear' | 'disappear' | 'change'; ids: number[] }

const inside = (c: CamInfo, p: [number, number, number]) => {
  const [x, y, d] = project(c, p[0], p[1], p[2]);
  const mx = c.width * 0.02, my = c.height * 0.02;
  return d > c.near && d < c.far && x > mx && y > my && x < c.width - mx && y < c.height - my;
};

/**
 * `a` and `b` show two scene states from the SAME camera. `next` is where the camera actually moved;
 * points outside it are ignored because content may cull there on purpose.
 */
export function comparePop(a: F, b: F, next: CamInfo, minChanged = 0.002, rel = 0.01): PopBlob[] {
  const { width: w, height: h } = a.cam, n = w * h;
  const mask = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    const da = a.depth[i], db = b.depth[i];
    if (da === db) continue;
    const near = !da ? db : !db ? da : Math.min(da, db);
    // The same surface drifting is usually something that follows the camera; hold it to a looser bar.
    const tol = (a.ids[i] & 0xffffff) === (b.ids[i] & 0xffffff) ? rel * 8 : rel;
    if (da && db && Math.abs(da - db) < Math.max(tol * near, 0.15)) continue;
    if (!inside(next, unproject(a.cam, i, near))) continue;
    mask[i] = 1; any = true;
  }
  if (!any) return [];
  // Cluster generously, but require a reasonably dense core so scattered edge noise is dropped.
  const { list, labels } = blobs(mask, w, h, 3, Math.max(6, Math.round(minChanged * n)));
  const out: PopBlob[] = [];
  for (const bl of list) {
    const [x0, y0, bw, bh] = bl.rect;
    if (bw < 3 || bh < 3 || bl.count / (bw * bh) < 0.15) continue;
    let up = 0, down = 0, swap = 0;
    const ids = new Map<number, number>();
    for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) {
      const i = y * w + x;
      if (!mask[i] || labels[i] !== bl.label) continue;
      const da = a.depth[i] || Infinity, db = b.depth[i] || Infinity;
      const ia = a.ids[i] & 0xffff, ib = b.ids[i] & 0xffff;
      const id = db < da ? ib : ia;
      if (ia === ib) swap++;
 else if (db < da) up++; else down++;
      ids.set(id, (ids.get(id) ?? 0) + 1);
    }
    const d = Math.min(a.depth[bl.px] || Infinity, b.depth[bl.px] || Infinity);
    out.push({ rect: bl.rect, changed: bl.count / n, position: unproject(a.cam, bl.px, d), distance: d,
      kind: swap > up + down || Math.min(up, down) > (up + down) * 0.2 ? 'change' : up >= down ? 'appear' : 'disappear',
      ids: [...ids].sort((p, q) => q[1] - p[1]).slice(0, 3).map((p) => p[0]) });
    if (out.length >= 4) break;
  }
  return out;
}
