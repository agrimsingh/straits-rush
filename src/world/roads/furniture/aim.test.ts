import { describe, expect, it } from 'vitest';
import { axial, STRIDE, writeLight } from '../../../render/lighting/city/layout';
import { PROFILE, resolveLight } from '../../../render/lighting/city/presets';
import { throwBeam } from '../../../render/lighting/city/throw';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { RoadEdge } from '../kit/types';
import { budgetLights } from '../runtime/lights';
import { cbdRoad, CBD_WHITE } from './aim';
import { cityMesh } from './kit-city';
import { FIN } from './kit-finish';
import { kitMesh } from './kit-models';
import { buildLamp } from './lamps';
import { LAMPS, lensOf, type LampKind } from './specs';

/** Distance from a point to the bounds of the glowing vertices on the front side of a model. */
function offLens(g: MeshData, [y, r]: [number, number], lit: (i: number) => boolean) {
  let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < g.position.length / 3; i++) {
    const py = g.position[i * 3 + 1], pz = g.position[i * 3 + 2];
    if (!lit(i) || Math.abs(py - y) > 1 || pz > 0.6) continue;
    y0 = Math.min(y0, py); y1 = Math.max(y1, py); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz);
  }
  return Math.hypot(Math.max(y0 - y, y - y1, 0), Math.max(z0 + r, -r - z1, 0));
}
const glow = (g: MeshData) => (i: number) => g.surf[i * 2] === FIN.glow;

describe('lamp light placement', () => {
  it('sits in the lens of every model', () => {
    for (const k of Object.keys(LAMPS) as LampKind[]) {
      if (LAMPS[k].arms === 2) continue;
      for (const l of [0, 1] as const) { const g = cityMesh(k, l); expect(offLens(g, lensOf(k), glow(g)), `${k} ${l}`).toBeLessThan(0.1); }
      const b = new MeshBuilder(); buildLamp(b, k, 1); const g = b.build();
      expect(offLens(g, lensOf(k, true), (i) => g.surf[i * 2 + 1] > 0), `${k} far`).toBeLessThan(0.1);
    }
    const top = cityMesh('postTop');
    expect(offLens(top, lensOf('postTop'), glow(top))).toBeLessThan(0.1);
    for (const k of ['kLamp', 'kLampTwin', 'kFoot'] as const) { const g = kitMesh(k); expect(offLens(g, lensOf(k), glow(g)), k).toBeLessThan(0.1); }
  });

  it('marks lamp columns and nothing else', () => {
    const marked = (g: MeshData) => g.surf.some((v, i) => i % 2 === 1 && v < 0);
    expect(marked(cityMesh('ltaSingle', 1))).toBe(true);
    expect(marked(cityMesh('ltaSingle', 2))).toBe(true);
    expect(marked(cityMesh('steelBollard'))).toBe(false);
  });

  it('cools only main roads of the business district', () => {
    const e = (district: string, name: string, kind = 'secondary') => ({ district, name, kind }) as RoadEdge;
    expect(cbdRoad(e('cbd', 'Cecil Street'))).toBe(true);
    expect(cbdRoad(e('chinatown', 'South Bridge Road'))).toBe(false);
    expect(cbdRoad(e('cbd', 'Lane', 'service'))).toBe(false);
  });
});

describe('shaped road light', () => {
  const roadThrow = { x: 1, z: 0, height: 10, shift: 3, front: 14, back: 6, along: 20 };
  const [sent] = budgetLights([{ x: 0, y: 10, z: 0, color: 0, intensity: 2, radius: 27, kind: 'street', lamp: { gain: 2, trim: 1, throw: roadThrow, range: 30, tint: CBD_WHITE, halo: 0 } }], 'medium', 0);
  const l = resolveLight({ ...sent, preset: 'street' });
  const at = (x: number, y: number, z: number, ny: number) => {
    const d = Math.hypot(x, 10 - y, z), st = axial(PROFILE.road, (10 - y) / d);
    return [throwBeam(l.roadThrow!, st, -x, 10 - y, -z, ny), st];
  };

  it('reaches the renderer with its shape, colour and halo', () => {
    expect(l.profile).toBe(PROFILE.road);
    expect(l.range).toBe(30);
    expect(l.halo).toBe(0);
    expect(sent.color).toBe(CBD_WHITE);
    const buf = new Float32Array(STRIDE * 8);
    writeLight(buf, 1, l, 1);
    expect(buf[16 + 13]).toBeLessThan(0);
    expect(buf[16 + 15]).toBe(PROFILE.road);
  });

  it('throws across and along the road and spares upper walls', () => {
    // relative to the point under the lamp, the far side gets more than the round pool gives
    const [under, underStock] = at(0, 0, 0, 1), rel = (x: number, z: number) => { const [a, b] = at(x, 0, z, 1); return a / under / (b / underStock); };
    expect(rel(12, 0)).toBeGreaterThan(1.5);
    expect(at(12, 0, 0, 1)[0]).toBeGreaterThan(at(-8, 0, 0, 1)[0] * 2);
    expect(rel(3, 16)).toBeGreaterThan(2);
    const [wall, stock] = at(-5, 7.5, 0, 0);
    expect(wall).toBeLessThan(stock * 0.5);
  });
});
