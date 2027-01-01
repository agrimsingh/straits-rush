import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Track } from '../../../../sim/track';
import { surfaceMaterial } from '../../../../tracks/river-run/surface';
import { detailFor } from '../../../../tracks/river-run/tier';
import type { CrowdsService } from '../../../crowds/api';
import { addClearance } from '../../../vegetation/core/api';
import type { Trackside } from '../../types';
import { comboSwitches } from '../rivercombo/flag';
import { Footprint, built } from '../rivercombo/ground';
import { firstFix, fixMode } from '../riverfix/flag';
import { lookMode } from '../riverfix2/flag';
import { stuntsOwn } from '../stunts/flag';
import { modeFor } from '../stunts-c/flag';
import { WATER } from './kit';
import { layout, VARIANTS, type Variant } from './layout';

export const ID = 'it-riverbank';
export const ASSETS = 'tracks/it-riverbank/';
const DEFAULT: Variant = 'landings';

interface Live { root: THREE.Group; parts: { g: THREE.Mesh; c: THREE.Mesh; at: THREE.Vector3; r: number }[]; stats: Record<string, unknown>; on(v: boolean): void; tend(): void; dispose(): void }
export interface Built { stats: Record<string, unknown>; show(v: string): Record<string, unknown>; update(): void; dispose(): void }

async function loadAtlas(aniso: number) {
  const buf = await assetIO.tryRead(ASSETS + 'atlas.webp');
  if (!buf) return null;
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}

export async function build(ctx: WorldContext, race: RaceSession, track: Track, q: string | null): Promise<Built | null> {
  const hi = budgetTier(ctx.quality) !== 'medium';
  const atlas = await loadAtlas(hi ? 8 : 4);
  if (!atlas) return null;
  // Same program as the route's own set pieces.
  const { material } = surfaceMaterial(ctx, WATER, detailFor(ctx.quality).heavy, atlas);
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const boats = ((track.data.meta.river as { boats?: [number, number, number][] } | undefined)?.boats ?? []);
  // Marshal pontoons and other kit props afloat beside the course.
  const props = (ctx.services.get<Trackside>('trackside')?.footprints ?? []).filter((f) => !f.kind && f.r >= 2 && f.r <= 6 && track.locate(f.x, WATER, f.z).outside < 12);
  const fix = firstFix(fixMode(track.data.id, ctx.params.raw)), stands = modeFor(track.data.id, ctx.params.raw);
  const moored = !!stands && stands !== 'dev' && !fix && stuntsOwn(track.data.id);
  const room = (x: number, z: number) => {
    let r = track.locate(x, WATER, z).outside;
    for (const f of props) if (Math.abs(f.x - x) < 12 && Math.abs(f.z - z) < 12) r = Math.min(r, Math.hypot(f.x - x, f.z - z) - f.r + 1.5);
    for (const [bx, bz, h] of boats) {
      const dx = x - bx, dz = z - bz;
      if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
      const al = Math.max(-7, Math.min(7, dx * Math.sin(h) + dz * Math.cos(h)));
      // Callers ask for about 3 m; this leaves a metre beside the hull.
      r = Math.min(r, Math.hypot(dx - Math.sin(h) * al, dz - Math.cos(h) * al) - 0.8);
    }
    return r;
  };

  const stepped = !!fix && fixMode(track.data.id, ctx.params.raw) !== 'dev' && !!lookMode(track.data.id, ctx.params.raw) && stuntsOwn(track.data.id);
  const made = new Map<Variant, Live>();
  let cur: Live | null = null;
  const make = (v: Variant): Live => {
    const t0 = performance.now(), L = layout(v, true, room, moored, stepped);
    const F = (built.quay = new Footprint());
    for (const ch of L.chunks) F.add(ch.g.g.pos);
    for (const r of L.open) F.reserve(r);
    const root = new THREE.Group(); root.name = ID; root.userData.perfLayer = 'tracks';
    const parts: Live['parts'] = []; let tris = 0;
    for (const ch of L.chunks) {
      if (!ch.g.tris) continue;
      const g = new THREE.Mesh(ch.g.g.geometry(), material), c = new THREE.Mesh(ch.c.g.geometry(), material);
      g.name = `${ID}-solid`; c.name = `${ID}-cards`;
      for (const m of [g, c]) { m.matrixAutoUpdate = false; m.receiveShadow = true; root.add(m); }
      g.castShadow = hi && !!ctx.quality.shadows; g.userData.shadowCascades = 2;
      c.userData.noReflection = true;
      const b = g.geometry.boundingSphere!;
      parts.push({ g, c, at: b.center, r: b.radius }); tris += ch.g.tris + ch.c.tris;
    }
    let undo: (() => void)[] = [], footing: ReturnType<typeof L.ground.attach> = null;
    const on = (vis: boolean) => {
      root.visible = vis;
      for (const f of undo.splice(0)) f();
      undo = []; footing = null;
      if (!vis) return;
      for (const polygon of L.clear) { const h = addClearance({ polygon, affects: 'trees', clearGrass: false, margin: 0.3 }); undo.push(() => h.remove()); }
      if (!crowds) return;
      L.keep.forEach((ring, i) => undo.push(crowds.suppress(`${ID}:keep${i}`, { ring })));
      // One group per stretch so each wakes on its own. An owner of its own keeps the quay's onlookers in place.
      const cells = new Map<string, typeof L.people>();
      for (const p of L.people) { const k = `${Math.floor(p.pos.x / 120)},${Math.floor(p.pos.z / 120)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(p); }
      for (const [k, spots] of cells) { const h = crowds.place({ id: `${ID}:${k}`, owner: 'tracks-it', count: spots.length, style: 'spectator', spots, inRaces: true, radius: 160, fixedCount: true }); undo.push(() => h.release()); }
      // Spectators placed for the city's edge move onto the rebuilt quays.
      const f = (footing = L.ground.attach(crowds, L.people, ID));
      if (f) undo.push(f.off);
    };
    race.root.add(root);
    return { root, parts, on, tend: () => footing?.tend(), stats: { variant: v, stepped, tris, chunks: parts.length, people: L.people.length, props: props.length, get moved() { return L.ground.moved; }, get lost() { return L.ground.lost; }, buildMs: Math.round(performance.now() - t0) }, dispose() { on(false); root.removeFromParent(); for (const p of parts) { p.g.geometry.dispose(); p.c.geometry.dispose(); } } };
  };
  const live: Built = {
    stats: {},
    show(v) {
      cur?.on(false); cur = null;
      if (v === '0') return (live.stats = { variant: 'off' });
      const pick = VARIANTS.find((x) => x === v) ?? DEFAULT;
      let m = made.get(pick); if (!m) made.set(pick, (m = make(pick)));
      cur = m; m.on(true); live.update();
      return (live.stats = m.stats);
    },
    update() {
      if (!cur) return;
      cur.tend();
      const cam = ctx.camera.position;
      for (const p of cur.parts) { const d = Math.hypot(p.at.x - cam.x, p.at.z - cam.z) - p.r; p.g.visible = d < 600; p.c.visible = d < 420; }
    },
    dispose() { built.quay = null; comboSwitches.delete('quay'); for (const m of made.values()) m.dispose(); made.clear(); cur = null; material.dispose(); atlas.dispose(); },
  };
  try { live.show(q ?? DEFAULT); } catch (e) { live.dispose(); throw e; }
  if (q === 'dev') comboSwitches.set('quay', (on) => live.show(on ? DEFAULT : '0'));
  return live;
}
