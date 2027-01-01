import { describe, expect, it } from 'vitest';
import type { ResolvedPlant } from '../core/api';
import { CITY_DIRECT } from '../../../render/lighting/city/glsl';
import { toSource, VegField } from './field';
import { foliageCityLight } from './material';
import { UplightPicker, uplights, UPLIT_ZONES } from './uplights';

describe('uplighting', () => {
  it('lights some crowns inside lit zones and none outside', () => {
    const [x, z] = UPLIT_ZONES[6], list: ResolvedPlant[] = [];
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) list.push({ species: 'rain-tree', x: x + i * 10, y: 4, z: z + j * 10, heading: 0, scale: 1, spread: 1, variant: 0 });
    list.push({ species: 'rain-tree', x: -2000, y: 4, z: 2000, heading: 0, scale: 1, spread: 1, variant: 0 });
    const [a, b] = UPLIT_ZONES[0];
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) list.push({ species: 'rain-tree', x: a + i * 10, y: 4, z: b + j * 10, heading: 0, scale: 1, spread: 1, variant: 0 });
    const f = new VegField({ groundY: 4 });
    f.setCity([toSource(list)], null);
    const P = new UplightPicker(f);
    let lit = 0;
    for (let i = 0; i < f.d.n; i++) { const l = P.level(i); if (l) lit++; if (f.d.x[i] < -1000) expect(l).toBe(0); }
    expect(lit).toBeGreaterThan(5);
    expect(lit).toBeLessThan(f.d.n / 3);
    expect(uplights(f).length).toBeGreaterThan(0);
  });
  it('takes no specular from city lights', () => {
    const src = foliageCityLight(CITY_DIRECT);
    expect(src).toContain('#if 0\n        float VoH');
    expect(src).not.toContain('accS += E');
    expect(src).not.toContain('directSpecular += accS');
  });
});
