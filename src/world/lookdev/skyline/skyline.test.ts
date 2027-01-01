import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Style, beacons, budgetFor, buildBlocks, buildLand, buildShips, hash, scatterLights } from './layout';
import type { Site } from './layout';
import { inRect, loadMap, routes } from './map';
import { MAP } from './mapData';
import { SkylineScene } from './scene';
import system from './skyline.system';

let site: Site;
const rows: number[][] = [];
beforeAll(async () => {
  site = { map: await loadMap(), core: MAP.core, ground: () => 4, waterY: 1, groundY: 4, focus: [450, -300] };
  for (let i = 0; rows.length < 5000; i++) {
    const x = Math.round(MAP.x0 + hash(i, 1) * 18000), z = Math.round(MAP.z0 + hash(i, 2) * 12000);
    if (inRect(site.core, x, z) || site.map.landAt(x, z) < 1) continue;
    rows.push([x, z, 20 + hash(i, 3) * 40, 18 + hash(i, 4) * 20, hash(i, 5), 12 + hash(i, 6) * 130, i % 2]);
  }
});

describe('lookdev skyline', () => {
  it('puts land and sea in the right directions', () => {
    expect(site.map.landAt(3000, -3500)).toBe(1); // Geylang
    expect(site.map.landAt(-2200, -2400)).toBe(1); // Orchard
    expect(site.map.landAt(-3500, 3600)).toBeGreaterThan(0.5); // Sentosa
    expect(site.map.landAt(4000, 3500)).toBe(0); // strait
    for (const s of buildShips(budgetFor(1))) expect(site.map.landAt(s.x, s.z)).toBe(0);
  });

  it('keeps blocks and scattered lights outside the covered city', () => {
    const b = budgetFor(1), blocks = buildBlocks(site, [[0, 0, 30, 30, 0, 200, 0], ...rows], b);
    expect(blocks.length).toBeGreaterThan(3000);
    expect(blocks.some((k) => k.style === Style.tree)).toBe(true);
    expect(blocks.some((k) => inRect(site.core, k.x, k.z))).toBe(false);
    const lights = scatterLights(site, routes(), blocks, b);
    expect(lights.length).toBeGreaterThan(500);
    expect(lights.some((l) => inRect(site.core, l.x, l.z))).toBe(false);
  });

  it('meets the covered ground at its edge', () => {
    const m = buildLand(site, budgetFor(1));
    let n = 0;
    for (let i = 0; i < m.pos.length; i += 3) if (m.pos[i] === MAP.core[2] && m.pos[i + 2] > MAP.core[1] && m.pos[i + 2] < MAP.core[3]) { n++; expect(Math.abs(m.pos[i + 1] - 4)).toBeLessThan(0.1); }
    expect(n).toBeGreaterThan(10);
  });

  it('stays inside the draw and triangle budget', () => {
    const full = new SkylineScene({ site, budget: budgetFor(1), rows, roofs: [] });
    const low = new SkylineScene({ site, budget: budgetFor(0), rows, roofs: [] });
    expect(full.stats.draws).toBeLessThanOrEqual(6);
    expect(full.stats.tris).toBeLessThanOrEqual(40000);
    expect(low.stats.tris).toBeLessThan(full.stats.tris / 2);
    expect(full.root.children.every((c) => !c.castShadow)).toBe(true);
    full.shareAnchorage(buildShips(budgetFor(1)));
    expect(full.stats.ships).toBe(0);
    full.dispose(); low.dispose();
  });

  it('spaces beacons', () => {
    expect(beacons([{ x: 0, y: 250, z: 0, r: 20 }, { x: 20, y: 260, z: 0, r: 20 }, { x: 500, y: 200, z: 0, r: 20 }], 5).map((l) => l.x)).toEqual([20, 500]);
  });

  it('stays quiet without city data', async () => {
    const s = system();
    let p: Promise<unknown> = Promise.resolve();
    const added: unknown[] = [];
    const ctx = { inCity: true, world: { services: new Map() }, services: { get: () => ({}) }, cityRoot: { add: (o: unknown) => added.push(o) }, track: (q: Promise<unknown>) => (p = q) } as never;
    s.onCity!(true, ctx); await p;
    s.lateUpdate!({} as never, ctx);
    expect(added).toHaveLength(0);
  });

  it('hides the original horizon only while active', async () => {
    const s = system();
    let p: Promise<unknown> = Promise.resolve();
    const root = new THREE.Group(), old = new THREE.Group(); old.name = 'buildings:horizon'; root.add(old);
    const services = new Map<string, unknown>([['render', {}], ['buildings', { bounds: MAP.core, file: { far: rows.slice(0, 50) } }], ['buildingsRuntime', { root }]]);
    const cityRoot = new THREE.Group();
    const ctx = { inCity: true, world: { services: new Map(), groundHeight: () => 4 }, services, cityRoot, quality: { level: 1, distanceScale: 1 }, params: { raw: new URLSearchParams() }, track: (q: Promise<unknown>) => (p = q) } as never;
    s.onCity!(true, ctx); await p;
    expect(cityRoot.children).toHaveLength(1);
    expect(old.visible).toBe(false);
    s.dispose!(ctx);
    expect(old.visible).toBe(true);
    expect(cityRoot.children).toHaveLength(0);
  });
});
