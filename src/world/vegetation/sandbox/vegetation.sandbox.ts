import { Color, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, RGBAFormat } from 'three';
import type { SandboxModule } from '../../../core/world-types';
import { Rng } from '../core/build';
import { isSpecies, SPECIES, SPECIES_IDS, type SpeciesId } from '../core/catalog';
import { FLAG_HERO, type PlantInstance } from '../core/placement';
import { VegDriver } from '../runtime/driver';
import { toSource, VegField } from '../runtime/field';
import { forest } from '../runtime/layouts';
import { createService } from '../runtime/service';
import { discoverSpecies, resolveSpecies } from '../runtime/species';

function lawn() {
  const N = 256, d = new Uint8Array(N * N * 4), r = new Rng(3), g = Array.from({ length: 16 * 16 }, () => r.next());
  const at = (x: number, y: number, n: number) => {
    const fx = (x / N) * n, fy = (y / N) * n, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const s = (a: number, b: number) => g[((a % n) * 7 + (b % n) * 13 + n) & 255];
    return (s(i, j) * (1 - u) + s(i + 1, j) * u) * (1 - v) + (s(i, j + 1) * (1 - u) + s(i + 1, j + 1) * u) * v;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = 150 + at(x, y, 4) * 40 + at(x, y, 16) * 30 + r.next() * 35;
    d.set([k, k, k * 0.95, 255], (y * N + x) * 4);
  }
  const t = new DataTexture(d, N, N, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(160, 160); t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  const m = new Mesh(new PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: new Color(0.085, 0.125, 0.04), map: t, roughness: 1 }));
  m.position.y = -0.02; m.receiveShadow = true; m.name = 'sandbox-ground';
  return m;
}

/**
 * ?sandbox=vegetation[&species=id[,id]][&variant=n][&lod=0..3][&stress=1][&wind=m/s][&extent=m][&seed=n][&ground=0][&vegtest=1]
 * lod=3 shows impostors. With hero species lod=3 is their fourth level and lod=4 the impostor.
 */
const box: SandboxModule = {
  id: 'vegetation', name: 'Vegetation', kind: 'other', radius: 30, ground: false,
  async build(ctx, args) {
    let defs = await discoverSpecies(args.get('vegtest') === '1');
    const test = args.get('vegtest') === '1' || defs.size === 0;
    if (defs.size === 0) defs = await discoverSpecies(true);
    const stress = args.get('stress') === '1';
    const asked = (args.get('species') ?? '').split(',').filter(isSpecies);
    const ids: SpeciesId[] = asked.length ? asked : SPECIES_IDS.filter((id) => defs.has(id));
    const lodArg = args.get('lod'), variant = args.get('variant');
    const need = new Set(ids.map((id) => resolveSpecies(id, defs, test)));
    const field = new VegField({ registry: false, groundY: 0 });
    const list: PlantInstance[] = [];
    const one = (species: SpeciesId, v: number, x: number, z: number): PlantInstance => ({ species, x, y: SPECIES[species].kind === 'drape' ? SPECIES[species].height + 0.5 : 0, z, heading: Math.PI, scale: 1, spread: 1, variant: v, seed: 20 + v * 7, flags: FLAG_HERO, rank: 0 });
    // Front of plants faces -Z; turn them toward the +Z camera.
    const width = (id: SpeciesId) => Math.max(SPECIES[id].crown, SPECIES[id].length);
    let tallest = 1;
    if (stress) {
      list.push(...forest(0, 0, 0, Number(args.get('extent') ?? 2200), (id) => resolveSpecies(id, defs, true), Number(args.get('seed') ?? 7)));
      box.view = { pos: { x: 0, y: 1.8, z: 60 }, target: { x: 0, y: 5, z: -100 } };
      box.radius = 40;
    } else {
      const row: [SpeciesId, number][] = [];
      for (const id of ids) {
        const n = defs.get(resolveSpecies(id, defs, test) ?? '')?.variantCount ?? 0;
        if (variant !== null) row.push([id, Number(variant)]);
        else if (ids.length <= 2) for (let v = 0; v < (n || 1); v++) row.push([id, v]);
        else row.push([id, 0]);
      }
      row.sort((a, b) => SPECIES[b[0]].height - SPECIES[a[0]].height);
      const perRow = row.length > 8 ? Math.ceil(Math.sqrt(row.length * 1.6)) : row.length;
      let z = 0;
      for (let i = 0; i < row.length; i += perRow) {
        const chunk = row.slice(i, i + perRow), gap = (id: SpeciesId) => width(id) * 1.15 + 0.5;
        const total = chunk.reduce((s, [id]) => s + gap(id), 0);
        let x = -total / 2;
        for (const [id, v] of chunk) { list.push(one(id, v, x + gap(id) / 2, z)); x += gap(id); tallest = Math.max(tallest, SPECIES[id].height); }
        const depth = Math.max(...chunk.map(([id]) => width(id)));
        z += depth * 1.2 + 2;
      }
      const half = list.length ? Math.max(0.8, ...list.map((p) => Math.abs(p.x) + width(p.species) / 2)) : 5;
      const dist = Math.max(tallest * 1.5, half * 1.35);
      box.radius = Math.max(2, Math.min(40, half));
      box.view = { pos: { x: 0, y: tallest * 0.55 + 0.3 + (row.length > perRow ? dist * 0.3 : 0), z: dist + z * 0.6 }, target: { x: 0, y: tallest * 0.42, z: z * 0.4 } };
    }
    field.setCity([toSource(list)], null);
    let rebuilt = false;
    const d = await VegDriver.create(ctx, field, { test, grass: false, only: stress ? undefined : (s) => { if (s.hero && need.has(s.id)) rebuilt = true; return need.has(s.id); } });
    if (d.view && lodArg !== null && lodArg !== 'auto') {
      const n = Math.max(0, Math.min(4, Number(lodArg) || 0));
      // For hero plants 3 is the fourth mesh level and 4 the impostor.
      d.view.forceLod = rebuilt || asked.some((id) => SPECIES[id].family === 'hero') ? (n === 3 ? 4 : n === 4 ? 3 : n) : Math.min(3, n);
    }
    // Previews hold full detail unless &lod=auto asks for distance switching.
    else if (d.view && !stress && lodArg === null) d.view.forceLod = 0;
    const root = new Group(); root.name = 'vegetation-sandbox';
    if (args.get('ground') !== '0') root.add(lawn());
    root.add(...d.objects);
    if (!d.view) ctx.ui.textContent = 'No vegetation models available for this selection.';
    const off = ctx.events.on('quality:changed', () => d.setQuality(ctx.quality, stress));
    ctx.services.provide('vegetation', { ...createService(), stats: () => d.stats(), setVisible: (on: boolean) => d.setVisible(on) });
    (window as any).__veg = d;
    return { object: root, update: (f) => d.update(f.time, f.dt), dispose: () => { off(); d.dispose(); } };
  },
};
export default box;
