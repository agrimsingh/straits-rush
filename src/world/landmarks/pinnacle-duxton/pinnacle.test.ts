import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildLod } from '../_kit/kit';
import { pointInRing, type Lod } from '../_kit/meta';
import build from './build';
import { BANK, bankY, DECK_PATHS, GARDEN, onUpper, padRing, PAVILIONS, PLAYGROUNDS, TERRACES, terraceY } from './grounds';
import { BAND_ROW, BAYS, crownFins, FACES, BASE, BRIDGES, FLOOR, floorY, LIT, MID, REPLACES, t3, TOP, TOWERS } from './layout';
import meta from './meta';
import { DAY_TILES, photoCell, TILE, TILES, tilePixels } from './photo';
import planting from './planting';
import { LOUNGE, LOUNGE_BEDS, LOUNGES, MOUND, offWalk, roofAt, spanAt, STONES, STRIP_LOUNGERS } from './skygarden';

describe('pinnacle-duxton', () => {
  it('stacks fifty storeys between the decks', () => {
    expect(TOWERS).toHaveLength(7);
    expect(floorY(26)).toBeCloseTo(MID);
    expect(floorY(3)).toBeCloseTo(BASE);
    expect(FLOOR).toBeGreaterThan(2.5);
    expect(Math.max(...BRIDGES.map((b) => b.span))).toBeLessThan(50);
  });

  it('keeps glide and drive lines clear', () => {
    const col = meta.collisions[0];
    for (const p of meta.world.paths) {
      if (p.kind === 'walk') continue;
      for (let i = 1; i < p.points.length; i++) for (let f = 0; f <= 1; f += 0.05) {
        const a = p.points[i - 1], c = p.points[i], at = (k: number) => a[k] + (c[k] - a[k]) * f;
        expect(col.wallAt!({ x: at(0), y: at(1) + 1, z: at(2) }, p.kind === 'glide' ? p.width / 2 : 1), `${p.id} ${i} ${f}`).toBeNull();
      }
    }
  });

  it('keeps ground anchors and deck paths in the open', () => {
    for (const a of meta.world.anchors) if (a.kind === 'entrance') expect(meta.collisions[0].wallAt!({ x: a.pos[0], y: a.pos[1] + 0.5, z: a.pos[2] }, 0.3), a.id).toBeNull();
    for (const l of DECK_PATHS) for (const p of l) {
      expect(onUpper(p)).toBe(true);
      for (const t of TERRACES) expect(pointInRing(p[0], p[1], t.ring)).toBe(false);
    }
    for (const p of GARDEN) expect(onUpper(p)).toBe(true);
    for (const pad of [...PLAYGROUNDS, ...PAVILIONS]) for (const p of padRing(pad)) expect(onUpper(p)).toBe(true);
  });

  it('raises the park bank above the promenade', () => {
    expect(terraceY(75) - bankY(75, BANK.toe)).toBeGreaterThan(2);
    expect(bankY(40, 8)).toBeGreaterThan(bankY(40, BANK.toe));
  });

  it('keeps the roof walk clear of furniture and planting', () => {
    const F = TOWERS[5], D = TOWERS[3];
    for (const [u, d] of STONES) expect(offWalk(roofAt(F, u, d), 2.6)).toBe(true);
    expect(offWalk(roofAt(F, MOUND.u, MOUND.d + MOUND.rd * 0.8), 2)).toBe(true);
    for (const u of STRIP_LOUNGERS) expect(offWalk(roofAt(D, u, 5.6), 2)).toBe(true);
    for (const [x, v] of LOUNGES) expect(offWalk(spanAt(LOUNGE, x, v), 4)).toBe(true);
    for (const [x, v, r] of LOUNGE_BEDS) expect(offWalk(spanAt(LOUNGE, x, v), 2 + r)).toBe(true);
    for (const p of planting.plants) if (p.position[1] >= TOP - 0.1 && p.position[1] < TOP + 3) expect(offWalk([p.position[0], p.position[2]], 2), `${p.species} ${p.position}`).toBe(true);
  });

  it('opens the 26th-storey walkway through the gables', async () => {
    const { root } = await buildLod({ ...meta, ...build }, 0, 'medium');
    root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    ray.far = 8;
    for (const t of TOWERS) for (const s of [-1, 1]) for (const v of [0, t.W / 2 - 2, -t.W / 2 + 2]) {
      const o = new THREE.Vector3(...t3(t, s * (t.L / 2 + 4), MID + 2, v)), c = new THREE.Vector3(...t3(t, 0, MID + 2, v));
      ray.set(o, c.sub(o).normalize());
      expect(ray.intersectObject(root, true).length, `${t.id} ${s} ${v}`).toBe(0);
    }
  }, 60000);

  it('splits the band into six openings and carries every pier into the crown', () => {
    for (const F of FACES) {
      expect(F.open.filter(Boolean)).toHaveLength(BAYS / 2);
      for (let k = 0; k < BAYS; k++) {
        const a = F.right[BAND_ROW][k], e = F.left[BAND_ROW][k + 1];
        expect(Math.min(a, e)).toBeGreaterThan(0.03);
        expect(Math.max(a, e)).toBeLessThan(2.55);
      }
      const fins = crownFins(F);
      expect(fins).toHaveLength(BAYS + 1);
      for (let p = 0; p < BAYS; p++) expect(fins[p + 1][0] - fins[p][1]).toBeGreaterThan(1);
    }
  });

  it('keeps LOD0 within a few metres of the LOD1 bounds', async () => {
    const box = async (l: Lod) => {
      const { root } = await buildLod({ ...meta, ...build }, l, 'medium');
      root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(root, true);
    };
    const a = await box(0), c = (await box(1)).expandByScalar(5);
    expect(c.containsBox(a), `${a.min.toArray()} ${a.max.toArray()} outside ${c.min.toArray()} ${c.max.toArray()}`).toBe(true);
  }, 60000);

  it('replaces every mapped tower', () => {
    for (const t of TOWERS) expect(REPLACES).toContain(t.osm);
  });

  it('decodes the sampled windows and lights about the intended share', () => {
    const px = tilePixels();
    expect(px.length).toBe(TILES * TILE * TILE * 4);
    expect(px[px.length - 1]).toBe(255);
    expect(px.some((v, i) => i % 4 === 0 && v > 128)).toBe(true);
    let lit = 0, n = 0;
    for (let face = 0; face < 14; face++) for (let row = 25; row < 47; row++) for (let col = 0; col < 12; col++) {
      const [day, night, , rank] = photoCell(face, row, col, (face * 31 + row * 17 + col * 7) % 255);
      expect(day).toBeLessThan(DAY_TILES);
      expect(night).toBeGreaterThanOrEqual(DAY_TILES);
      expect(night).toBeLessThan(TILES);
      if (rank / 255 <= LIT) lit++;
      n++;
    }
    expect(Math.abs(lit / n - LIT)).toBeLessThan(0.1);
  });

  // The mapped towers are caps only, so each level must carry full shafts.
  it.each([0, 1, 2] as Lod[])('closes all seven shafts from deck to roof at LOD%i', async (lod) => {
    const { root } = await buildLod({ ...meta, ...build }, lod, 'medium');
    root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    ray.far = 12;
    for (const t of TOWERS) {
      const h = t.L / 2, w = t.W / 2;
      const probes: [number, number, number, number][] = [[-h * 0.6, w, 0, 1], [h * 0.5, -w, 0, -1], [h, w * 0.6, 1, 0], [-h, 0.5, -1, 0]];
      for (const y of [BASE + 2, 40, MID + 1.8, 110, TOP - 2]) for (const [u, v, nu, nv] of probes) {
        const o = new THREE.Vector3(...t3(t, u + nu * 6, y, v + nv * 6)), c = new THREE.Vector3(...t3(t, u, y, v));
        ray.set(o, c.sub(o).normalize());
        expect(ray.intersectObject(root, true).length, `${t.id} at ${y} m facing ${nu},${nv}`).toBeGreaterThan(0);
      }
    }
  }, 60000);
});
