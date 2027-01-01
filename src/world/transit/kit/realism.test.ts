import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCANS } from '../../../render/materials/pbr/table';
import { Network } from '../network';
import { buildBayfront } from '../stations/bayfront';
import { Frame } from '../walk';
import { cabinLayout } from '../runtime/cabin';
import { stationFixtures } from '../runtime/indoor';
import type { Atlas } from './atlas';
import { Baker } from './bake';
import { bevelBox } from './bevel';
import { Build } from './build';
import { STYLES, buildCar } from './train';
import { LIGHT_MAX, MeshBuf, type MeshArrays } from './mesh';
import { FIELD_SLOTS, FIELDS_PER_LAYER, SCAN_SET } from './scans';
import { FIELD_REACH, wearOf } from './wear';

const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;
const run = <T>(g: Generator<void, T>) => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };
const mean = (m: MeshArrays) => { const o = [0, 0, 0]; for (let i = 0; i < m.light.length; i += 4) for (let c = 0; c < 3; c++) o[c] += ((m.light[i + c] / 255) * LIGHT_MAX) / (m.light.length / 4); return o; };

function hall(gain: number, color: [number, number, number]) {
  const B = new Build(new Frame(0, 0, 0, 0), atlas, 1);
  B.chunk('core'); B.bakes.gain = gain; B.bakes.fieldSize = 256;
  B.zone = B.bakes.zone(-10, -1, -10, 10, 5, 10, [0.3, 0.3, 0.3]);
  B.walk.flat(-10, -10, 10, 10, 0);
  B.o.floor({ c: 0xa0a0a0 }, -10, -10, 10, 10, 0);
  B.wallRun(-10, -10, 10, -10, 0, 4);
  B.column(4, 0, 4, 1, 1, 4);
  B.lights(-10, -10, 10, 10, 4, 5, 5);
  for (const f of B.bakes.fixtures) f.color = color;
  B.groups.push({ id: 'g', level: 'a', share: 1, spots: [], areas: [], paths: [{ pts: [[-5, 0, -8], [-5, 0, 8]], width: 1.5 }] });
  const m = B.chunks.get('core')!.o.build();
  run(B.bakes.bake(m));
  return { B, m };
}

describe('transit realism', () => {
  it('uses continuous scans from the shared library', () => {
    for (const s of SCAN_SET) expect(SCANS[s.scan].mode).toBeLessThan(2);
  });

  it('maps obstacles, traffic and floor height', () => {
    const { m } = hall(3, [1, 1, 1]), w = wearOf(m)!;
    const { box, data } = w.field;
    const at = (x: number, z: number, c: number) => data[0][(Math.floor(((z - box[1]) / box[3]) * 256) * 256 + Math.floor(((x - box[0]) / box[2]) * 256)) * 2 + c] / 255;
    expect(at(4.7, 4, 0) * FIELD_REACH).toBeLessThan(0.4);
    expect(at(0, 0, 0)).toBe(1);
    expect(at(-5, 0, 1)).toBeGreaterThan(0.5);
    expect(at(0, 6, 1)).toBe(0);
    for (let i = 0; i < w.attr.length; i += 4) if (w.attr[i + 2]) expect(w.attr[i]).toBe(0);
  });

  it('pulls exposure and white balance toward a common target', () => {
    const a = mean(hall(2, [1, 1, 1]).m), b = mean(hall(6, [1, 1, 1]).m);
    expect(b[1] / a[1]).toBeLessThan(1.8);
    const warm = mean(hall(3, [1, 0.8, 0.55]).m);
    expect(warm[0] / warm[2]).toBeLessThan(1.6);
    expect(a[0] / a[2]).toBeGreaterThan(1.02);
  });

  it('shadows light behind occluders', () => {
    const lit = (shadow: number) => {
      const K = new Baker(); K.look = { shadow };
      const z = K.zone(-10, -1, -10, 10, 6, 10, [0.1, 0.1, 0.1]);
      K.light(z, [-3, 1.5, 0], null, 10, [1, 1, 1], 9, 0); K.block(-0.5, 0, -2, 0.5, 4, 2);
      return K.sample([[3, 0, 0]])![0];
    };
    expect(lit(0.7)).toBeLessThan(lit(0) * 0.8);
  });

  it('fits Bayfront in the reserved field layers', () => {
    const B = run(buildBayfront(atlas, new Network(), 4, () => 1)).build;
    B.bakes.fieldSize = 128;
    const m = [...B.chunks.values()][0].o.build();
    run(B.bakes.bake(m, 1e9));
    const f = wearOf(m)!.field;
    expect(f.levels.length).toBeGreaterThanOrEqual(3);
    expect(f.levels.length).toBeLessThanOrEqual(FIELD_SLOTS * FIELDS_PER_LAYER);
  });

  it('reads the lamp rows of every stock type', () => {
    for (const st of Object.values(STYLES)) {
      const L = cabinLayout(buildCar(st, 1, 0, null).body);
      expect(L.lx).toBeGreaterThan(0.7); expect(L.lx).toBeLessThan(1.1);
      expect(L.lw).toBeLessThan(0.3);
      expect(L.ly).toBeGreaterThan(2); expect(L.top).toBeGreaterThanOrEqual(L.ly - 0.05);
      expect(L.pitch).toBeGreaterThan(0.5); expect(L.duty).toBeGreaterThan(0.4);
      expect(L.level).toBeGreaterThan(0.8);
    }
  });

  it('hands the baker fixtures to the indoor stage', () => {
    const f = stationFixtures(hall(3, [1, 1, 1]).B.bakes, new Frame(100, 0, 0, 0));
    expect(f.length).toBeGreaterThan(4);
    expect(f[0].position.x).toBeGreaterThan(80);
  });

  it('builds closed bevelled boxes facing outward', () => {
    const o = new MeshBuf(); bevelBox(o, { c: 0xffffff }, 0, 0, 0, 1, 1, 1, 0.05, '');
    const m = o.build();
    expect(m.idx.length / 3).toBe(44);
    for (let i = 0; i < m.pos.length; i += 3) expect((m.pos[i] - 0.5) * m.nrm[i] + (m.pos[i + 1] - 0.5) * m.nrm[i + 1] + (m.pos[i + 2] - 0.5) * m.nrm[i + 2]).toBeGreaterThan(0);
  });

  it('adds no samplers', () => {
    const src = ['material.ts', 'realism.ts', '../runtime/car-wear.ts', '../runtime/cabin.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('');
    expect(src.match(/uniform\s+(highp\s+)?sampler/g)).toHaveLength(5);
    expect(src).toContain('//TR_HINTS');
  });
});
