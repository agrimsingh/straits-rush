import type { CellPlan } from './cells';
import { ATLASES } from './cells';
import { STRIDE } from './leaves';
import { createBaker } from './render';
import { generate } from './sprays';

const SOFT = ['turf', 'plumes', 'creeper', 'tihead', 'helistand', 'fernstand', 'clump', 'mass'];
const PAD = 8, SS = 2;
const bake = createBaker();

async function run(atlas: 'leaves', only?: string) {
  const plan = ATLASES[atlas];
  const out = [];
  for (const cell of plan.cells as CellPlan[]) {
    if (only && !cell.name.includes(only)) continue;
    const [, , w, h] = cell.rect;
    const iw = w - 2 * PAD, ih = h - 2 * PAD;
    const [W, H] = cell.size;
    const m = generate(cell, iw / W);
    let ex = 0, ey = -1e9, by = 1e9;
    for (let i = 0; i < m.v.length; i += STRIDE) { ex = Math.max(ex, Math.abs(m.v[i])); ey = Math.max(ey, m.v[i + 1]); by = Math.min(by, m.v[i + 1]); }
    let sx = (W / 2) / ex * 0.99, sy = H / (ey - by) * 0.99;
    // Limit anisotropy so texel density stays even.
    const lim = cell.strip ? 3 : cell.kind === 'ixora' ? 1.08 : 1.3;
    sx = Math.min(sx, sy * lim); sy = Math.min(sy, sx * lim);
    if (cell.kind === 'stem') { sx = W / 2 * 0.9; sy = H / 4 * 0.98; }
    const oy = cell.strip ? (H - (ey - by) * sy) / 2 : 0;
    for (let i = 0; i < m.v.length; i += STRIDE) { m.v[i] *= sx; m.v[i + 1] = (m.v[i + 1] - by) * sy + oy; m.v[i + 2] *= sx; }
    const r = bake(m, iw * SS, ih * SS, [-W / 2, 0, W / 2, H]);
    const id = `${atlas}__${cell.name}`;
    for (const [ext, buf] of [['a', r.a], ['b', r.b], ['z', r.depth]] as const)
      await fetch(`/__bake/${id}.${ext}`, { method: 'POST', body: new Uint8Array(buf.buffer) });
    const pt = Math.max(cell.strip || SOFT.includes(cell.kind) ? 0 : 0.1, Math.min(1, (-by * sy + oy) / H));
    out.push({ ...cell, id, iw, ih, ss: SS, fit: [sx, sy], depth: r.range, pivot: [0.5, pt], tris: m.i.length / 3 });
  }
  return { atlas, roughness: plan.roughness, pad: PAD, cells: out };
}
Object.assign(window, { runBake: run, atlases: Object.keys(ATLASES), ready: true });
