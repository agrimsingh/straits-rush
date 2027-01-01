import { ATLASES } from './cells';
import { STRIDE } from './leaves';
import { createBaker } from './render';
import { fernMat, nestFrond, nestRosette, orchid, spray, staghorn, type SprayOpts } from './sprays';

const EPI: Record<string, (o: SprayOpts) => ReturnType<typeof spray>> = { frond: nestFrond, nest: nestRosette, staghorn, mat: fernMat, orchid };
const PAD = 8;
const SS = 2;

const bake = createBaker();

async function run(atlas: string, only?: string) {
  const plan = ATLASES[atlas];
  const out = [];
  for (const cell of plan.cells) {
    if (only && !cell.name.includes(only)) continue;
    const [, , w, h] = cell.rect;
    const iw = w - 2 * PAD, ih = h - 2 * PAD;
    const [W, H] = cell.size;
    const px = iw / W;
    const o: SprayOpts = { size: cell.size, lod: cell.lod, fill: cell.fill, flowers: cell.flowers, hang: cell.hang, seed: `${atlas}/${cell.name}`, px };
    const m = EPI[cell.kind] ? EPI[cell.kind](o) : spray(cell.kind, o);
    // Normalise into the cell; the declared size undoes the stretch so leaves keep true scale.
    let ex = 0, ey = 0, by = 0;
    for (let i = 0; i < m.v.length; i += STRIDE) { ex = Math.max(ex, Math.abs(m.v[i])); ey = Math.max(ey, m.v[i + 1]); by = Math.min(by, m.v[i + 1]); }
    const fixed = cell.kind === 'frond';
    const sx = fixed ? 1 : (W / 2) / ex * 0.995, sy = fixed ? 1 : H / (ey - by) * 0.995;
    for (let i = 0; i < m.v.length; i += STRIDE) { m.v[i] *= sx; m.v[i + 1] = (m.v[i + 1] - by) * sy; m.v[i + 2] *= sx; }
    const pivotT = fixed ? 0.01 : Math.max(0.02, (-by * sy) / H + (cell.kind in EPI ? 0 : 0.12));
    const r = bake(m, iw * SS, ih * SS, [-W / 2, 0, W / 2, H]);
    const id = `${atlas}__${cell.name}`;
    for (const [ext, buf] of [['a', r.a], ['b', r.b], ['z', r.depth]] as const)
      await fetch(`/__bake/${id}.${ext}`, { method: 'POST', body: new Uint8Array(buf.buffer) });
    out.push({ ...cell, id, iw, ih, ss: SS, fit: [sx, sy], depth: r.range, pivot: [0.5, Math.max(0, pivotT)], tris: m.i.length / 3 });
    (window as unknown as { progress: string }).progress = id;
  }
  return { atlas, roughness: plan.roughness, pad: PAD, cells: out };
}
Object.assign(window, { runBake: run, atlases: Object.keys(ATLASES), ready: true });
