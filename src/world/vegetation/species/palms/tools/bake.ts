// npm run headless -- src/world/vegetation/species/palms/tools/bake.ts [leaves|bark]
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';
import type { AtlasCell, AtlasManifest } from '../../../core/model';
import { ATLAS_PX, BARK, FALLBACK, FROND, LEAVES, PAD, SLOTS, leafCell } from '../cells';
import { bakeBark } from './bark';
import { bakeLeafCell } from './leaves';
import { makeImg, writeAtlas, type Img } from './raster';

type P = [number, number];
function hull(pts: P[]): P[] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (l: P[]) => { const h: P[] = []; for (const p of l) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  let h = [...half(pts), ...half(pts.slice().reverse())];
  // Remove edges cheapest-first by intersecting neighbours, keeping the hull enclosing.
  while (h.length > 8) {
    let best = Infinity, bi = -1, bp: P = [0, 0];
    const n = h.length;
    for (let i = 0; i < n; i++) {
      const a = h[(i + n - 1) % n], b = h[i], c = h[(i + 1) % n], d = h[(i + 2) % n];
      const r: P = [b[0] - a[0], b[1] - a[1]], s: P = [c[0] - d[0], c[1] - d[1]], den = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(den) < 1e-9) continue;
      const t = ((c[0] - b[0]) * s[1] - (c[1] - b[1]) * s[0]) / den; if (t < 0) continue;
      const p: P = [b[0] + r[0] * t, b[1] + r[1] * t];
      if (p[0] < -0.001 || p[0] > 1.001 || p[1] < -0.001 || p[1] > 1.001) continue;
      const cost = Math.abs(cr(b, p, c)); if (cost < best) { best = cost; bi = i; bp = p; }
    }
    if (bi < 0) { const xs = h.map((p) => p[0]), ys = h.map((p) => p[1]); const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }
    const nx = h.filter((_, i) => i !== (bi + 1) % n); nx[(bi + 1) % n === 0 ? bi - 1 : bi] = bp; h = nx;
  }
  return h.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]);
}

function outline(im: Img): P[] {
  const pts: P[] = [];
  for (let y = 0; y < im.h; y += 2) {
    let a = -1, b = -1;
    for (let x = 0; x < im.w; x++) if (im.a[y * im.w + x] > 0.3) { if (a < 0) a = x; b = x; }
    if (a >= 0) for (const x of [a - 2, b + 3]) for (const yy of [y - 3, y + 4]) pts.push([Math.min(1, Math.max(0, x / im.w)), Math.min(1, Math.max(0, yy / im.h))]);
  }
  return hull(pts);
}

export default function main(args: string[]) {
  const dir = resolvePath('public/__cursor/assets/vegetation/atlas/palms');
  mkdirSync(dir, { recursive: true });
  const only = args[0];
  if (!only || only === 'bark') {
    const m = { ...FALLBACK[BARK], meanAlbedo: writeAtlas(bakeBark(), `${dir}/bark`, true) };
    writeFileSync(`${dir}/bark.json`, JSON.stringify(m));
    console.log('bark', m.meanAlbedo);
  }
  if (!only || only === 'leaves') {
    const A = makeImg(ATLAS_PX, ATLAS_PX);
    const cells: Record<string, AtlasCell> = {}, cellStats: Record<string, unknown> = {};
    for (const s of SLOTS) {
      const t0 = performance.now();
      const im = bakeLeafCell(s), [x0, y0, w, h] = s.px;
      for (let y = -PAD; y < h + PAD; y++) for (let x = -PAD; x < w + PAD; x++) {
        const inside = x >= 0 && y >= 0 && x < w && y < h;
        const i = Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x)), j = (y0 + y) * ATLAS_PX + x0 + x;
        for (let c = 0; c < 3; c++) A.col[j * 3 + c] = im.col[i * 3 + c];
        A.nrm[j * 2] = im.nrm[i * 2]; A.nrm[j * 2 + 1] = im.nrm[i * 2 + 1];
        A.ao[j] = im.ao[i]; A.tr[j] = Math.max(0.05, im.tr[i]);
        // Let leaflet roots bleed left so the filtering seam on the rachis stays solid.
        A.a[j] = inside || (FROND[s.name] && x < 0 && x >= -3 && y >= 0 && y < h) ? im.a[i] : 0;
      }
      const cell = leafCell(s), mean = [0, 0, 0]; let n = 0;
      for (let i = 0; i < w * h; i++) if (im.a[i] >= 0.5) { n++; for (let c = 0; c < 3; c++) mean[c] += im.col[i * 3 + c]; }
      if (!FROND[s.name]) cell.outline = outline(im);
      cells[s.name] = cell;
      cellStats[s.name] = { cover: +(n / (w * h)).toFixed(3), mean: mean.map((v) => +(v / n).toFixed(4)) };
      console.log(s.name, JSON.stringify(cellStats[s.name]), Math.round(performance.now() - t0));
    }
    const m: AtlasManifest & { cellStats: object } = { ...FALLBACK[LEAVES], cells, meanAlbedo: writeAtlas(A, `${dir}/leaves`), cellStats };
    writeFileSync(`${dir}/leaves.json`, JSON.stringify(m));
  }
}
