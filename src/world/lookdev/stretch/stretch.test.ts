import fs from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CITY_DIRECT } from '../../../render/lighting/city/glsl';
import { trackOf } from '../../../sim/track';
import def from '../../../tracks/supertree-loop/track';
import { HERO_MATS } from '../../buildings/hero/api';
import { buildTrackside } from '../../trackside';
import { S } from './dress/geo';
import { ROWS } from './dress/chinatown';
import { tenant } from './dress/shophouse';
import { leafLoop, movingLoop } from './light';
import { LEAF_ATLASES, type Cell } from './nature/assets';
import { buildModels } from './nature/species';

describe('lookdev stretches', () => {
  it('still patches the city light loop', () => {
    const m = movingLoop('0.5', false)!;
    expect(m).toContain('* att * 0.5');
    expect(m).not.toContain('if (gloss > 0.0) {');
    expect(leafLoop('isLeafX').split('isLeafX').length).toBe(3);
    expect(leafLoop('isLeafX')).not.toBe(CITY_DIRECT);
  });
  it('keeps surface ids and tenants valid', () => {
    expect(HERO_MATS.length).toBeLessThanOrEqual(S.flat);
    for (const w of ROWS) for (const a of w[4]) expect(tenant(a), a).toBeGreaterThanOrEqual(0);
  });
  it('builds every plant from the shared leaf atlases', () => {
    const files = LEAF_ATLASES.map((id) => `public/__cursor/assets/vegetation/atlas/${id}.json`);
    const blank: Cell = { rect: [0, 0, 1, 1], pivot: [0.5, 0.5], sizeM: [1, 1], layer: 0 } as Cell;
    const cells = files.every((f) => fs.existsSync(f))
      ? files.map((f, layer) => Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')).cells as Record<string, Cell>).map(([k, c]) => [k, { ...c, layer }])))
      : files.map((_, layer) => ({ only: { ...blank, layer } }));
    expect(Object.keys(buildModels(cells, 0.3, true)).length).toBeGreaterThan(20);
    expect(Object.keys(buildModels(files.map((_, layer) => ({ only: { ...blank, layer } })), 0.3, true)).length).toBeGreaterThan(20);
  });
  it('cuts and restores kit triangles', () => {
    const t = trackOf(def)!, kit = buildTrackside(t, { theme: 'garden', quality: 'low', groundHeight: () => 4 });
    const mesh = kit.layers.road[0] as THREE.Mesh, before = Array.from(mesh.geometry.index!.array);
    let n = 0;
    const undo = kit.cut!({ layers: ['road'], box: new THREE.Box3(new THREE.Vector3(-1e4, -1e4, -1e4), new THREE.Vector3(1e4, 1e4, 1e4)), hit: (x) => x > 1150, taken: (_g, gone) => { n += gone.length; } });
    expect(n).toBeGreaterThan(0);
    undo();
    expect(Array.from(mesh.geometry.index!.array)).toEqual(before);
    kit.dispose();
  });
});
