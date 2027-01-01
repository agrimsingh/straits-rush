import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { lodAllowance } from '../../../perf/budgets';
import type { LayerView } from '../kit/layer';
import { parseModels, type HeroModels } from './format';
import type { Placed } from './layout';
import { HERO_DIR, loadMaterial, type HeroMaterial } from './material';
import { HERO } from './region';

const CHUNK = 64;
/** Kinds too slight to cast a shadow. */
const SLIGHT = new Set(['chain', 'post', 'chevron']);

interface Chunk { box: THREE.Box3; reach: number; cull: number; near: THREE.Mesh | null; start: number; cast: number; count: number; state: 'near' | 'far' | 'off' }
/** LOD1 of every chunk in one mesh; its index list is repacked when a chunk changes state. */
interface Far { mesh: THREE.Mesh; all: Uint32Array; shown: number; cast: number }

let tier: 'low' | 'medium' | 'high' | 'ultra' = 'medium';

let models: HeroModels | null = null, mat: HeroMaterial | null = null;
let chunks: Chunk[] = [], far: Far | null = null;
const tiles = new Set<{ list: Placed[]; lod: number; group: THREE.Object3D }>();
const root = new THREE.Group();
root.name = 'roads:hero-root';
let dirty = false;
const focus = new THREE.Vector3(), tmp = new THREE.Vector3();

function merge(list: Placed[], lod: number): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const p of list) { const m = models![p.k][lod]; nv += m.pos.length / 3; ni += m.idx.length; }
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), nrm = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), mt = new Uint8Array(nv * 4);
  const idx = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
  let v = 0, i = 0;
  for (const p of list) {
    const m = models![p.k][lod], n = m.pos.length / 3, c = Math.cos(p.h), s = Math.sin(p.h);
    for (let k = 0; k < n; k++) {
      const a = k * 3, b = (v + k) * 3, x = m.pos[a], z = m.pos[a + 2];
      pos[b] = p.x + x * c + z * s; pos[b + 1] = p.y + m.pos[a + 1]; pos[b + 2] = p.z - x * s + z * c;
      const q = k * 4, r = (v + k) * 4, nx = m.nrm[q], nz = m.nrm[q + 2];
      nrm[r] = Math.round(nx * c + nz * s); nrm[r + 1] = m.nrm[q + 1]; nrm[r + 2] = Math.round(-nx * s + nz * c); nrm[r + 3] = m.nrm[q + 3];
    }
    uv.set(m.uv, v * 2); col.set(m.col, v * 4); mt.set(m.mat, v * 4);
    for (let k = 0; k < m.idx.length; k++) idx[i + k] = m.idx[k] + v;
    v += n; i += m.idx.length;
  }
  const g = new THREE.BufferGeometry(), nb = new THREE.InterleavedBuffer(nrm, 4);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(nb, 3, 0, true));
  g.setAttribute('hNrm', new THREE.InterleavedBufferAttribute(nb, 4, 0, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('hCol', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('hMat', new THREE.BufferAttribute(mt, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

function show(force = false) {
  if (!far) return;
  let changed = force;
  for (const c of chunks) {
    const d = c.box.distanceToPoint(focus);
    const st = c.near && d < c.reach * (c.state === 'near' ? 1.1 : 1) ? 'near' : d < c.cull * (c.state === 'off' ? 1 : 1.1) ? 'far' : 'off';
    if (st === c.state) continue;
    c.state = st; changed = true;
    if (c.near) c.near.visible = st === 'near';
  }
  if (!changed) return;
  // Drawn chunks first, then the shadow casters of the chunks shown at LOD0.
  const g = far.mesh.geometry, idx = g.index!.array as Uint32Array;
  let n = 0;
  for (const c of chunks) if (c.state === 'far') { idx.set(far.all.subarray(c.start, c.start + c.count), n); n += c.count; }
  far.shown = n;
  for (const c of chunks) if (c.state === 'near') { idx.set(far.all.subarray(c.start, c.start + c.cast), n); n += c.cast; }
  far.cast = n - far.shown;
  g.index!.needsUpdate = true;
  g.setDrawRange(0, far.shown);
  far.mesh.castShadow = far.cast > 0;
  far.mesh.visible = n > 0;
}

/** One merged LOD0 mesh per chunk across all live tiles, and one shared LOD1 mesh. */
function rebuild() {
  dirty = false;
  for (const o of [...chunks.map((c) => c.near), far?.mesh]) if (o) { root.remove(o); o.geometry.dispose(); }
  chunks = []; far = null;
  if (!models || !mat) return;
  const by = new Map<string, { l: Placed[]; near: boolean }>();
  for (const t of tiles) for (const p of t.list) {
    if (!models[p.k]) continue;
    const k = `${Math.floor(p.x / CHUNK)}_${Math.floor(p.z / CHUNK)}`;
    let e = by.get(k);
    if (!e) by.set(k, (e = { l: [], near: false }));
    e.l.push(p); if (!t.lod && tier !== 'low') e.near = true;
  }
  if (!by.size) return;
  const mesh = (g: THREE.BufferGeometry, name: string) => {
    const o = new THREE.Mesh(g, mat!.material); o.name = 'roads:hero' + name; o.matrixAutoUpdate = false; o.receiveShadow = true; o.userData.noMerge = true; root.add(o); return o;
  };
  const size = (l: Placed[]) => l.reduce((n, p) => n + models![p.k][1].idx.length, 0);
  const order: Placed[] = [], spans: [number, number][] = [];
  let at = 0;
  for (const { l, near } of by.values()) {
    // Casters first, so the shadow pass can stop before the slight pieces.
    const solid = l.filter((p) => !SLIGHT.has(p.k)), count = size(l);
    order.push(...solid, ...l.filter((p) => SLIGHT.has(p.k)));
    const allow = lodAllowance(l.some((p) => p.k === 'shelter') ? 'heroProp' : 'prop', tier);
    const c: Chunk = { box: new THREE.Box3(), reach: allow?.dist[0] ?? 30, cull: allow?.dist[2] ?? 150, near: null, start: at, cast: size(solid), count, state: 'off' };
    const v0 = spans.length ? spans[spans.length - 1][1] : 0;
    spans.push([v0, v0 + l.reduce((n, p) => n + models![p.k][1].pos.length / 3, 0)]);
    if (near) { c.near = mesh(merge(l, 0), ''); c.near.userData.noReflection = true; c.near.visible = false; }
    chunks.push(c); at += count;
  }
  const g = merge(order, 1), pos = g.attributes.position as THREE.BufferAttribute;
  chunks.forEach((c, i) => { for (let v = spans[i][0]; v < spans[i][1]; v++) c.box.expandByPoint(tmp.fromBufferAttribute(pos, v)); });
  const all = Uint32Array.from(g.index!.array);
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(all.length), 1).setUsage(THREE.DynamicDrawUsage));
  const f: Far = (far = { mesh: mesh(g, ':far'), all, shown: 0, cast: 0 });
  f.mesh.onBeforeShadow = () => { g.setDrawRange(f.shown, f.cast); };
  f.mesh.onAfterShadow = () => { g.setDrawRange(0, f.shown); };
  show(true);
}

const view: LayerView = {
  async init(host) {
    tier = host.quality;
    if (!HERO.enabled || !host.renderer) { models = null; return; }
    try {
      const [buf, m] = await Promise.all([assetIO.tryRead(HERO_DIR + 'models.bin'), loadMaterial(host.renderer)]);
      if (!buf || !m) { console.warn('[roads] hero assets missing'); return; }
      m.material.defines = { ...m.material.defines, SR_SIMPLE_WET: '' };
      host.shared.adopt(m.material, { wettable: 0.6 });
      models = parseModels(buf); mat = m; tiles.clear(); rebuild(); host.root.add(root);
      host.root.userData.hero = { stats: () => {
        let tris = 0, draws = 0, geometry = 0;
        for (const o of [...chunks.map((c) => c.near), far?.mesh]) if (o) {
          const g = o.geometry; geometry += g.attributes.position.count * 32 + g.index!.array.byteLength;
          if (o.visible && g.drawRange.count) { draws++; tris += Math.min(g.drawRange.count, g.index!.count) / 3; }
        }
        return { tris, draws, textureBytes: m.bytes, geometryBytes: geometry, downloadBytes: buf.byteLength };
      } };
    } catch (err) { console.warn('[roads] hero unavailable', err); }
  },
  onTile(list: Placed[], tile, group) {
    if (!models) return;
    const t = { list, lod: tile.lod, group };
    tiles.add(t); rebuild();
    group.addEventListener('removed', () => { if (tiles.delete(t)) dirty = true; });
  },
  update(env, f) {
    focus.copy(f);
    if (mat) mat.night.value = env.night;
    for (const t of tiles) if (!t.group.parent) { tiles.delete(t); dirty = true; }
    if (dirty) rebuild();
    show();
  },
};
export default view;
