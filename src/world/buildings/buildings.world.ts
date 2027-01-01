import type { WorldData } from '../../sim/world';
import { applyMasks, getBuildingIndex, loadBuildingIndex, setGroundSampler } from './api';
import type { BuildingIndex } from './api';
import { applyHeroCollision, loadCatalogue } from './hero/catalogue';

export default {
  id: 'buildings',
  order: 10,
  async load(w) {
    let index: BuildingIndex;
    const geo = w.services.get('geo');
    if (geo?.hasTerrain) { await geo.loadTerrain?.(); setGroundSampler((x, z) => geo.heightAt(x, z)); }
    else if (w.terrain && !getBuildingIndex()) setGroundSampler((x, z) => w.groundHeight(x, z));
    if (import.meta.env.VITEST) return;
    const heroes = loadCatalogue();
    try { index = await loadBuildingIndex(); } catch (err) { console.warn('[buildings] no city data', String(err)); return; }
    applyHeroCollision(index, await heroes);
    applyMasks(index, w.masks.all());
    let ver = w.masks.version;
    const sync = () => { if (ver !== w.masks.version) { ver = w.masks.version; applyMasks(index, w.masks.all()); } };
    w.services.set('buildings', index);
    w.colliders.add({
      id: 'buildings',
      wallAt(pos, r) {
        sync();
        const c = index.resolveCircle(pos.x, pos.y + 0.2, pos.z, r, 1.2);
        if (!c.hit) return null;
        const dx = c.x - pos.x, dz = c.z - pos.z, d = Math.hypot(dx, dz);
        if (d < 1e-6) return null;
        return { point: { x: c.x - c.nx * r, y: pos.y, z: c.z - c.nz * r }, normal: { x: dx / d, y: 0, z: dz / d }, depth: d };
      },
      groundAt(pos, maxStep) {
        const y = index.roofHeightAt(pos.x, pos.z, pos.y + maxStep);
        return y === null ? null : { y, normal: { x: 0, y: 1, z: 0 }, surface: 'concrete', offroad: 0, route: 'buildings' };
      },
    });
  },
} satisfies WorldData;
