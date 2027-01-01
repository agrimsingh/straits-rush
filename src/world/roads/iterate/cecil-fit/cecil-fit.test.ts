import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/chinatown-sprint/track';
import { BRIDGE, GROUND_END, S0 } from '../cecil-bake/layout';
import { PACK, merge, readPack, type Frame, type Placement } from '../cecil-bake/pack';
import { createFit } from './fit';
import { fitVariant } from './flag';

const FILE = `public/__cursor/assets/${PACK}`;

describe('cecil-fit layer', () => {
  it('reads its switch', () => {
    expect(fitVariant('0')).toBeNull();
    expect(fitVariant(null)).toBe('full');
    expect(fitVariant('calm')).toBe('calm');
  });

  it.runIf(existsSync(FILE))('builds every model it places and keeps headroom under the bridge', async () => {
    const f = readFileSync(FILE), pack = await readPack(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer);
    const fit = createFit(pack, 'full'), t = trackOf(def)!;
    const edge = (s: number, side: number, out: Frame = { x: 0, y: 0, z: 0, ax: 0, az: 0, ox: 0, oz: 0 }) => {
      const q = t.frameAt(0, s), d = side > 0 ? q.L : -q.R;
      return Object.assign(out, { x: q.x + q.fz * d, y: 4, z: q.z - q.fx * d, ax: q.fx, az: q.fz, ox: q.fz * side, oz: -q.fx * side });
    };
    const at = (s: number, side: number, e: number, h = 0): [number, number, number] => { const q = edge(s, side); return [q.x + q.ox * e, q.y + h, q.z + q.oz * e]; };
    const placed: (Placement & { s: number })[] = [
      { model: 'mound-strap', s: 1650, frame: edge(1650, 1), bend: (u) => edge(1650 + u, 1) },
      { model: 'moundcap', s: 1553, frame: edge(1553, -1) },
      fit.tree('keruntum', 1650, at(1650, -1, 1.3), 6.3), fit.tree('gnetum', 1653, at(1653, 1, 1.6), 8.5),
    ];
    fit.dress({
      t, placed, spots: [], fans: [], trunks: [], frasersY: 4, edge, at,
      rigid: (s, side, e, y = 4) => { const q = edge(s, side), p = at(s, side, e); return { ...q, x: p[0], y, z: p[2], ox: -q.az, oz: q.ax }; },
      blocked: () => false, solid: () => false, clearOf: () => 5, hides: () => false, hush: () => {}, clear: () => {}, band: () => [],
    });
    for (const n of [...fit.props.map((p) => p[0]), ...placed.map((p) => p.model)]) {
      for (const k of [n, n + '_far']) {
        const m = pack.models.get(k);
        expect(m, k).toBeDefined();
        expect(m!.pos.every(Number.isFinite) && m!.nrm.every(Number.isFinite), k).toBe(true);
      }
    }
    for (const r of fit.runs) { expect(r.s0).toBeGreaterThanOrEqual(S0); expect(r.s1).toBeLessThanOrEqual(GROUND_END); }
    for (const [, , , e] of [...fit.props, ...fit.trees]) expect(e).toBeGreaterThan(0.5);
    const P = merge(pack, [{ model: fit.bridge, frame: BRIDGE }])!.attributes.position!;
    let low = Infinity;
    for (let i = 0; i < P.count; i += 3) { const l = t.locateOn(0, P.getX(i), 4, P.getZ(i)); if (Math.abs(l.offset) < l.halfWidth - 1.5) low = Math.min(low, P.getY(i) - l.y); }
    expect(low).toBeGreaterThan(5.5);
  });
});
