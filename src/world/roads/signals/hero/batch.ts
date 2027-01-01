// Draws the kit in three meshes: coarse geometry for every loaded tile, detailed geometry for the
// cells near the focus, and a coarse shadow caster that shares the coarse vertices.
import * as THREE from 'three';
import type { LayerHost } from '../../kit/layer';
import { mergeMeshes, type MeshData } from '../../kit/mesh';
import { rich } from '../stretch';
import type { Placed } from './assemble';
import { merge, type KitData } from './kit';
import { part, warmParts } from './parts';

interface Tile { k: KitData; near: boolean[]; at: number }
/**
 * Per tier: detail range for low and tall cells, the triangle ceiling for detail around the focus,
 * and how far coarse cells and their shadows are drawn.
 */
const TIERS = {
  low: { near: 0, tall: 0, budget: 0, far: 0, shadow: 0 },
  medium: { near: 26, tall: 45, budget: 16000, far: 240, shadow: 80 },
  high: { near: 60, tall: 100, budget: 90000, far: 380, shadow: 160 },
  ultra: { near: 90, tall: 150, budget: 160000, far: 500, shadow: 220 },
};

/** Same attributes as the roads tiles. */
function toGeometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(m.color, 4));
  g.setAttribute('surf', new THREE.BufferAttribute(m.surf, 2)); g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}

/** Placeholder with the same layout, so precompiling it builds the program the filled mesh will use. */
const empty = () => toGeometry({ position: new Float32Array(0), normal: new Float32Array(0), uv: new Float32Array(0), color: new Float32Array(0), surf: new Float32Array(0), index: new Uint32Array(0) }).setIndex(null);

export class HeroBatch {
  private tiles = new Set<Tile>();
  private stale = false;
  private far: THREE.Mesh;
  private near: THREE.Mesh;
  private caster: THREE.Mesh;
  private tier: (typeof TIERS)['medium'];
  private rich: boolean;
  private last = new THREE.Vector3(1e9, 0, 0);
  private culled = new THREE.Vector3(1e9, 0, 0);
  private all: Uint32Array = new Uint32Array(0);

  constructor(host: LayerHost) {
    this.tier = TIERS[host.quality]; this.rich = rich(host.quality);
    const make = (name: string, mat: THREE.Material, cast: boolean) => {
      const m = new THREE.Mesh(cast ? new THREE.BufferGeometry() : empty(), mat);
      m.name = name; m.castShadow = cast; m.receiveShadow = !cast; m.matrixAutoUpdate = false; m.visible = false; m.userData.noReflection = true;
      host.root.add(m); return m;
    };
    this.far = make('roads:signals:kit', host.shared.solid.material, false);
    this.near = make('roads:signals:hero', host.shared.solid.material, false);
    const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    hidden.name = 'roads-signals-shadow-proxy';
    // Coarse sign backs are single faces, so cast from both sides.
    hidden.shadowSide = THREE.DoubleSide;
    this.caster = make('roads:signals:hero-shadow', hidden, true);
    this.caster.userData.bake = { exclude: true };
    // Thin poles add little to reflection probes.
    if (!this.rich) this.far.userData.probe = this.near.userData.probe = false;
    if (this.tier.near) warmParts(this.rich);
  }

  add(k: KitData): () => void {
    const t: Tile = { k, near: k.cells.map(() => false), at: 0 };
    this.tiles.add(t); this.stale = true;
    return () => { this.tiles.delete(t); this.stale = true; };
  }

  private rebuildFar() {
    this.far.geometry.dispose(); this.caster.geometry.dispose();
    let at = 0;
    for (const t of this.tiles) { t.at = at; at += t.k.coarse.index.length; }
    this.far.visible = this.caster.visible = at > 0;
    if (!at) { this.far.geometry = empty(); this.caster.geometry = new THREE.BufferGeometry(); return; }
    const g = toGeometry(mergeMeshes([...this.tiles].map((t) => t.k.coarse))), c = new THREE.BufferGeometry();
    this.all = g.index!.array as Uint32Array;
    c.setAttribute('position', g.getAttribute('position')); c.boundingSphere = g.boundingSphere;
    for (const q of [g, c]) q.setIndex(new THREE.BufferAttribute(new Uint32Array(at), 1).setUsage(THREE.DynamicDrawUsage));
    this.far.geometry = g; this.caster.geometry = c;
  }

  update(focus: THREE.Vector3) {
    const T = this.tier;
    if (!T.near || (!this.stale && Math.abs(focus.x - this.last.x) + Math.abs(focus.z - this.last.z) < 2)) return;
    this.last.copy(focus);
    let changed = this.stale;
    if (this.stale) { this.stale = false; this.rebuildFar(); }

    const want: { t: Tile; i: number; d: number }[] = [];
    for (const t of this.tiles) t.k.cells.forEach((c, i) => {
      const hold = t.near[i] ? 5 : 0, d = Math.hypot(c.x - focus.x, c.z - focus.z) - hold;
      if (d < (c.big ? T.tall : T.near)) want.push({ t, i, d });
    });
    want.sort((a, b) => a.d - b.d);
    const on = new Set<number>(), list: { d: MeshData; p: Placed }[] = [];
    let tris = 0;
    for (const { t, i } of want) {
      const mine = t.k.parts.slice(t.k.first[i], t.k.first[i + 1]).map((p) => ({ d: part(p.k, true, this.rich), p }));
      const n = mine.reduce((s, q) => s + q.d.index.length / 3, 0);
      if (tris && tris + n > T.budget) continue;
      tris += n; on.add(t.at * 1024 + i); list.push(...mine);
    }
    for (const t of this.tiles) for (let i = 0; i < t.near.length; i++) {
      const v = on.has(t.at * 1024 + i);
      if (v !== t.near[i]) { t.near[i] = v; changed = true; }
    }
    if (changed) {
      this.near.geometry.dispose();
      this.near.visible = list.length > 0;
      this.near.geometry = list.length ? toGeometry(merge(list)) : empty();
    } else if (Math.abs(focus.x - this.culled.x) + Math.abs(focus.z - this.culled.z) < 20) return;
    this.culled.copy(focus);
    if (!this.far.geometry.index) return;
    this.fill(this.far.geometry, (t, i, d) => !t.near[i] && d < T.far);
    this.fill(this.caster.geometry, (_t, _i, d) => d < T.shadow);
  }

  private fill(g: THREE.BufferGeometry, keep: (t: Tile, i: number, d: number) => boolean) {
    const idx = g.index!, dst = idx.array as Uint32Array;
    let o = 0;
    for (const t of this.tiles) t.k.cells.forEach((c, i) => {
      if (!keep(t, i, Math.hypot(c.x - this.culled.x, c.z - this.culled.z))) return;
      const a = t.at + (i ? t.k.cells[i - 1].end : 0), b = t.at + c.end;
      dst.set(this.all.subarray(a, b), o); o += b - a;
    });
    idx.clearUpdateRanges(); idx.addUpdateRange(0, Math.max(o, 1)); idx.needsUpdate = true;
    g.setDrawRange(0, o);
  }
}
