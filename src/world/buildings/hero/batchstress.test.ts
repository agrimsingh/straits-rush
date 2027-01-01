// Drives the hero runtime through many joins, leaves, teleports and tier changes, and checks that batches
// edited in place draw what freshly built ones draw.
import { deflateSync, inflateSync } from 'node:zlib';
import * as THREE from 'three';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { createBuildingIndex } from '../api';
import { orient } from '../core/geom';
import type { TextReq } from '../core/sink';
import type { Vec2 } from '../core/types';
import type { BuildingMaterials } from '../render/material';
import { AtlasCore } from '../text/atlas';
import { HeroMesh, frameOn } from './api';
import type { HeroSign } from './api';
import { mergeMembers } from './batch';
import type { Member } from './batch';
import { BatchStore } from './batchstore';
import { HERO_DIR, VSTRIDE, packContainer, unpackContainer } from './format';
import type { HeroEntry } from './format';
import { HeroRuntime } from './runtime';
import { HeroSigns } from './signs';
import type * as Textures from './textures';
import { bakeLod } from './tools/bake';
import { Lighter } from './tools/light';
import { soup } from './tools/mesh';

// relief stands in as [w, h, seed] and decodes to a pattern
vi.mock('./textures', async (orig) => ({
  ...(await orig<typeof Textures>()),
  decodePixels: async (b: Uint8Array) => {
    const w = b[0] * 4, h = b[1] * 4, data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { data[i * 4] = (b[2] * 37 + (i % w) * 3) & 255; data[i * 4 + 1] = (b[2] * 11 + ((i / w) | 0) * 5) & 255; data[i * 4 + 2] = 200; data[i * 4 + 3] = 255; }
    return { w, h, data };
  },
}));

const rng = (s: number) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const rect = (x: number, z: number, w: number, d: number): Vec2[] => orient([[x, z], [x + w, z], [x + w, z + d], [x, z + d]]);
const files = new Map<string, Uint8Array>();
const heroes: HeroEntry[] = [];

function withRelief(bin: Uint8Array, w: number, h: number, seed: number) {
  const { header, body } = unpackContainer(new Uint8Array(inflateSync(bin))), c = header.chunks[0];
  const V = new Uint8Array(c.nv * VSTRIDE); MeshoptDecoder.decodeVertexBuffer(V, c.nv, VSTRIDE, body.subarray(c.v[0], c.v[0] + c.v[1]));
  const dv = new DataView(V.buffer);
  for (let i = 0; i < c.nv; i++) { // texel centres, so rounding in either layout reads the same texel
    dv.setUint16(i * VSTRIDE + 22, Math.round((((i * 7) % w + 0.5) / w) * 65535), true); dv.setUint16(i * VSTRIDE + 24, Math.round((((i * 13) % h + 0.5) / h) * 65535), true); }
  const enc = MeshoptEncoder.encodeVertexBuffer(V, c.nv, VSTRIDE), out = new Uint8Array(body.length + enc.length + 3);
  out.set(body); out.set(enc, body.length); out.set([w / 4, h / 4, seed], body.length + enc.length);
  c.v = [body.length, enc.length]; header.relief = [body.length + enc.length, 3];
  return new Uint8Array(deflateSync(packContainer(header, out), { level: 1 }));
}

function fakeText(cost = 0) {
  let painted = 0;
  const core = new AtlasCore(2048, (_r, w, h) => { painted++; clock += cost; return new Uint8Array(w * h).fill(9); });
  return { core, painted: () => painted, atlas: { acquire: (r: TextReq) => core.acquire(r), release: (r: TextReq) => core.release(r), flush() {} } };
}
const materials = (t = fakeText()) => ({ env: { value: new THREE.Vector4() }, sun: { value: new THREE.Vector3() }, ready: Promise.resolve(), atlas: t.atlas, text: new THREE.MeshBasicMaterial() }) as unknown as BuildingMaterials;

beforeAll(async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const R = rng(7);
  for (let i = 0; i < 36; i++) {
    // two districts far enough apart that a teleport swaps most heroes
    const x = (i < 24 ? 0 : 2600) + (i % 6) * 110 + R() * 30, z = Math.floor((i % 24) / 6) * 160 + R() * 30, h = Math.round(30 + R() * 120);
    const e: HeroEntry = { id: `t${i}`, replaces: [], min: [x, 0, z], max: [x + 30, h, z + 30], ground: 0, lights: [], lods: [] };
    for (let l = 0; l < 3; l++) {
      const m = new HeroMesh(), f = frameOn([x, z], [x + 30, z]);
      m.use({ mat: 'granite', tint: `#${(0x404040 + i * 0x030507).toString(16)}` }); m.prism(rect(x, z, 30, 30), 0, h);
      for (let k = 0; k < (3 - l) * (1 + (i % 4)); k++) { m.use({ mat: 'concrete', tint: `#${(0x808080 + k * 999).toString(16)}` }); m.prism(rect(x + k, z + 2, 3, 3), h, h + 2 + k); }
      m.pane(f, 2, 10, 20, 20, 0.1, { room: 'office', lit: 0.5, seed: i });
      if (i % 5 === 0) { m.use('glass-clear'); m.rect(f, 2, 2, 10, 6, 0.2); }
      m.sign(f, 4, 24, 20, 27, 0.3, { text: `SIGN ${i}`, color: '#ffffff' });
      const b = bakeLod(m, l, new Lighter(soup(m), [], -1, 4), 0, null);
      const file = `t/${i}.${l}.bin`; files.set(HERO_DIR + file, l && i % 7 ? withRelief(b.data, 32 + (i % 5) * 16, 32 + (i % 3) * 16, i) : b.data);
      // inflated counts make the pools trade heroes as the focus moves
      e.lods.push({ file, tris: [150000, 30000, 2000][l], bytes: b.data.length });
    }
    heroes.push(e);
  }
  files.set(HERO_DIR + 'index.json', new TextEncoder().encode(JSON.stringify({ version: 1, buildings: heroes })));
  setAssetReader(async (p) => { const b = files.get(p); if (!b) throw Object.assign(new Error('ENOENT ' + p), { code: 'ENOENT' }); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
});

let clock = 1000;
beforeAll(() => { vi.spyOn(performance, 'now').mockImplementation(() => (clock += 0.05)); });
afterAll(() => { vi.restoreAllMocks(); });

const index = () => createBuildingIndex({ v: 1, release: 't', bounds: [-5000, -5000, 5000, 5000], strs: [''], b: [] } as any, null);
const tableOf = (m: THREE.Material) => { const l = THREE.ShaderLib.standard, s: any = { vertexShader: l.vertexShader, fragmentShader: l.fragmentShader, uniforms: {} }; m.onBeforeCompile(s, null as any); return s.uniforms; };

const seen = new WeakMap<THREE.Material, any>();
const uniforms = (m: THREE.Material) => { let u = seen.get(m); if (!u) seen.set(m, (u = tableOf(m))); return u; };

/** Every triangle the heroes draw, independent of order and of where it sits in a batch. */
function drawn(H: HeroRuntime) {
  const out: string[] = [];
  for (const g of H.root.children) {
    if (!g.visible || g.type !== 'Group') continue;
    for (const c of g.children as THREE.Mesh[]) {
      const G = c.geometry, A = G.attributes, I = G.index!.array, U = uniforms(c.material as THREE.Material);
      const T = U.hTable.value.image.data as Float32Array, R = U.hRelief.value.image, bld = U.hBld.value as THREE.Vector4;
      const end = Math.min(I.length, G.drawRange.start + G.drawRange.count);
      const memo = new Map<number, string>();
      for (let i = G.drawRange.start; i < end; i += 3) {
        if (I[i] === I[i + 1] && I[i] === I[i + 2]) continue;
        let key = c.name + (c.castShadow ? 's' : '');
        for (let k = 0; k < 3; k++) {
          const v = I[i + k], had = memo.get(v); if (had) { key += had; continue; }
          const s = A.hMisc.getX(v) * 24, t = Array.from(T.subarray(s, s + 24));
          if (t[3] < 199.5 && bld.z < 1.5) { t[16] = bld.x; t[17] = bld.y; }
          const u = A.hMisc.getY(v) / 65535, w = A.hMisc.getZ(v) / 65535;
          let rel = '-';
          if (bld.z > 0.5 && u > 0) { const o = (Math.min(R.height - 1, Math.floor(w * R.height)) * R.width + Math.min(R.width - 1, Math.floor(u * R.width))) * 4; rel = `${R.data[o]},${R.data[o + 1]}`; }
          const f = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n: number) => Array.from({ length: n }, (_, q) => a.getComponent(v, q).toFixed(2)).join(',');
          const one = `|${(A.position.getX(v) + g.position.x).toFixed(1)},${A.position.getY(v).toFixed(1)},${(A.position.getZ(v) + g.position.z).toFixed(1)};${f(A.normal, 3)};${f(A.hUv, 2)};${f(A.hLight, 4)};${A.hMisc.getW(v)};${t.join(',')};${rel}`; memo.set(v, one); key += one;
        }
        out.push(key);
      }
    }
  }
  return out.sort();
}
function signs(H: HeroRuntime) {
  const m = H.root.children.find((c) => c.name === 'hero-text') as THREE.Mesh | undefined; if (!m) return [];
  const p = m.geometry.attributes.position, out: string[] = [];
  for (let i = 0; i < p.count; i += 4) out.push(`${Math.round(p.getX(i) + m.position.x)},${Math.round(p.getY(i))},${Math.round(p.getZ(i) + m.position.z)}`);
  return out.sort();
}
const tick = () => new Promise((r) => setImmediate(r));
async function frames(H: HeroRuntime, x: number, z: number, n: number, dx = 0) {
  for (let i = 0; i < n; i++) { clock += 100; H.update(x + i * dx, 5, z); await tick(); await tick(); }
}

describe('hero batches under churn', () => {
  it('match a fresh rebuild across drives, teleports and tier changes', async () => {
    const R = rng(3); let edited = 0, joined = 0, rebuilt = 0; const modes = new Set<boolean>();
    // the hero runtime takes its tier when built, so a tier change replaces it
    for (const level of [1, 0, 2, 3]) {
      const text = fakeText(), H = new HeroRuntime(index(), materials(text), { level, legacyPlan: level % 2 === 0, onReplace() {} }), h = H as any;
      const make = h.makeBatch.bind(h);
      h.makeBatch = (...a: any[]) => { const b = make(...a); rebuilt++; const ins = b.insert; b.insert = (...q: any[]) => { const ok = ins(...q); if (ok) joined++; return ok; }; return b; };
      H.update(0, 5, 0); await H.settle();
      for (let round = 0; round < 4; round++) {
        const far = round % 3 === 2, x = (far ? 2500 : -200) + R() * 300, z = R() * 400;
        if (round === 3) H.scale = 1.3;
        await frames(H, x, z, 12, 25);
        // pin and release heroes to force joins and leaves inside one cell
        for (let k = 0; k < 6; k++) {
          for (let j = 0; j < 4; j++) { const it = h.items[Math.floor(R() * (far ? 12 : 24)) + (far ? 24 : 0)]; it.force = R() < 0.3 ? undefined : R() < 0.5 ? 1 : 2; }
          h.plan(); await frames(H, x + 300, z, k % 2 ? 2 : 8);
        }
        for (const it of h.items) it.force = undefined;
        if (round % 2) for (const it of h.items.slice(0, 24)) it.force = R() < 0.6 ? 2 : 1;
        await H.settle();
        expect(H.stats.errors).toEqual([]); modes.add(h.planState.crowded);
        const batches = [...h.cells.values()].map((c: any) => c.batch).filter(Boolean);
        edited += batches.filter((b: any) => b.store.edited).length;
        const before = drawn(H), text0 = signs(H);
        expect(before.length).toBeGreaterThan(100);
        expect(text0.length).toBe(H.stats.shown);
        for (const b of batches) h.dropBatch(b);
        h.syncCells(true);
        const after = drawn(H);
        expect(before.length).toBe(after.length);
        const bad = before.findIndex((t, i) => t !== after[i]);
        expect(bad < 0 ? '' : `${before[bad]}\n${after[bad]}`).toBe('');
        expect(H.stats.batches).toBe([...h.cells.values()].filter((c: any) => c.batch).length);
      }
      H.dispose();
      expect(text.core.load).toBe(0);
    }
    expect(modes.size).toBe(2);
    expect(rebuilt).toBeGreaterThan(20); expect(joined).toBeGreaterThan(20); expect(edited).toBeGreaterThan(5);
  }, 60000);

  it('keeps every member intact through hundreds of edits of one store', () => {
    const R = rng(11);
    const mk = (i: number): Member => {
      const n = 30 + (i % 9) * 30, w = i % 6 ? 16 + (i % 4) * 8 : 0, table = new Float32Array(24 * (1 + (i % 3)));
      for (let s = 0; s < table.length; s += 24) table[s] = i + s;
      const misc = new Uint16Array(n * 4); for (let v = 0; v < n; v++) { misc[v * 4] = v % (table.length / 24); misc[v * 4 + 1] = v % 4 ? 30000 : 0; misc[v * 4 + 2] = 20000; }
      const idx = Uint32Array.from({ length: n - (n % 3) }, (_, v) => v), clear = i % 3 ? new Uint32Array(0) : idx.slice(0, 6);
      const d = { header: { chunks: [], nslots: table.length / 24, table: [0, 0] as [number, number], signs: [] }, origin: [i * 10, 0, 0] as [number, number, number], pos: new Float32Array(n * 3).fill(i), nrm: new Int8Array(n * 4).fill(i % 100), uv: new Float32Array(n * 2).fill(i), light: new Uint8Array(n * 4).fill(i % 250), misc, idx, clear, table, relief: null };
      return { d, idx, clear, relief: w ? { w, h: w, data: new Uint8Array(w * w * 4).fill(i % 250) } : null, ground: i, top: i + 50 };
    };
    const all = Array.from({ length: 60 }, (_, i) => mk(i));
    const build = (ids: number[]) => { const g = BatchStore.build(ids.map((i) => ({ id: `${i}`, m: all[i] })), 1024, 1e6, 0.25); for (;;) { const r = g.next(); if (r.done) return r.value; } };
    const live = new Map<number, number>();
    let S = build([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), hits = 0, rebuilds = 0;
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].forEach((i, k) => live.set(i, k));
    for (let step = 0; step < 1500; step++) {
      const i = Math.floor(R() * (step % 300 < 150 ? 20 : 60));
      if (live.has(i)) { if (live.size > 2) { S.release(live.get(i)!); live.delete(i); } continue; }
      const w = S.insert(`${i}`, all[i]);
      if (w) { live.set(i, w.slot); hits++; } else { const ids = [...live.keys(), i]; S = build(ids); ids.forEach((q, k) => live.set(q, k)); rebuilds++; }
      if (step % 25) continue;
      const M = S.M, O = M.origin;
      expect(S.slots.filter((s) => s.live).length).toBe(live.size);
      for (const [q, k] of live) {
        const s = S.slots[k], F = mergeMembers([all[q]]), v = s.at.v;
        expect(M.pos[v * 3] + O[0]).toBe(F.pos[0] + F.origin[0]);
        expect(Array.from(M.table.subarray(s.at.t, s.at.t + all[q].d.table.length))).toEqual(Array.from(F.table.subarray(0, all[q].d.table.length)));
        expect(Array.from(M.idx.subarray(s.at.i, s.at.i + s.size.i), (x) => x - v)).toEqual(Array.from(F.idx));
        expect(Array.from(M.clear.subarray(s.at.c, s.at.c + s.size.c), (x) => x - v)).toEqual(Array.from(F.clear));
        for (let j = s.size.i; j < s.cap.i; j++) expect(M.idx[s.at.i + j]).toBe(0);
        expect(M.misc[v * 4 + 4]).toBe(F.misc[4] + s.at.t / 24); expect(M.misc[v * 4 + 1]).toBe(0);
        if (F.relief) { const A = M.relief!, o = (Math.floor((M.misc[v * 4 + 6] / 65535) * A.h) * A.w + Math.floor((M.misc[v * 4 + 5] / 65535) * A.w)) * 4; expect(A.data[o]).toBe(q % 250); }
        else expect(M.misc[v * 4 + 5]).toBe(0);
      }
    }
    expect(hits).toBeGreaterThan(200); expect(rebuilds).toBeGreaterThan(0);
  });
});

describe('hero signs', () => {
  const sign = (i: number): HeroSign => ({ text: `SHOP ${i}`, color: '#ffffff', quad: [[i * 10, 0, 0], [i * 10 + 6, 0, 0], [i * 10 + 6, 2, 0], [i * 10, 2, 0]] });
  it('paints new lettering over several frames and keeps what stays', () => {
    const t = fakeText(), root = new THREE.Group(), S = new HeroSigns(t.atlas, new THREE.MeshBasicMaterial(), root);
    const list = Array.from({ length: 10 }, (_, i) => sign(i)), count = () => (S.mesh?.geometry.attributes.position.count ?? 0) / 4;
    expect(S.sync(list, [], 0, 0, 0)).toBe(true); expect(count()).toBe(1);
    let n = 1; while (S.sync(list, [], 0, 0, 0)) n++;
    expect(count()).toBe(10); expect(n).toBe(9);
    const mesh = S.mesh, painted = t.painted();
    // reordered, and the same signs arriving as copies from another LOD
    expect(S.sync([...list].reverse().map((s) => ({ ...s })), [], 50, 50)).toBe(false);
    expect(S.mesh).toBe(mesh); expect(t.painted()).toBe(painted);
    S.sync(list.slice(0, 4), [sign(20)], 0, 0); expect(count()).toBe(5);
    S.sync([], [], 0, 0); expect(S.mesh).toBeNull(); expect(root.children.length).toBe(0);
    S.sync(list, [], 0, 0); S.dispose(); expect(t.core.load).toBe(0);
  });
});

describe('finishing deferred hero work', () => {
  /** Heroes that draw alone although a neighbour in their cell could share a batch. */
  const owed = (h: any) => {
    const cells = new Map<string, any[]>();
    for (const it of h.near) if (it.shown > 0 && it.lods[it.shown].src) { const S = it.shown === 1 ? 768 : 1536, k = `${Math.floor(it.origin[0] / S)}_${Math.floor(it.origin[2] / S)}:${it.shown}`; cells.set(k, [...(cells.get(k) ?? []), it]); }
    return [...cells.values()].filter((l) => l.length > 1).flat().filter((it) => !it.lods[it.shown].batch).length;
  };
  const loaded = async (h: any) => { h.plan(); for (let i = 0; i < 500 && h.stats.pending; i++) await new Promise((r) => setTimeout(r, 1)); };
  const pin = (h: any, f: (i: number) => number) => h.items.forEach((it: any, i: number) => { it.force = f(i); });

  it('is done within the frame in capture mode', async () => {
    const H = new HeroRuntime(index(), materials(fakeText(1)), { level: 1, exact: () => true, onReplace() {} }), h = H as any;
    await H.start(); pin(h, () => 2); H.update(100, 5, 100); await loaded(h); H.update(100, 5, 100);
    expect(signs(H).length).toBe(36); expect(owed(h)).toBe(0); expect(H.stats.batches).toBeGreaterThan(0);
    pin(h, (i) => (i % 2 ? 1 : 0)); await loaded(h); H.update(100, 5, 100);
    expect(signs(H).length).toBe(36); expect(owed(h)).toBe(0); expect(h.merge).toBeNull();
    expect([...h.cells.values()].some((c: any) => c.batch?.store.edited)).toBe(false);
    H.dispose();
  });

  it('is done when play settles or flushes midway', async () => {
    const H = new HeroRuntime(index(), materials(fakeText(1)), { level: 1, onReplace() {} }), h = H as any;
    await H.start(); pin(h, () => 2); H.update(100, 5, 100); await loaded(h); H.update(100, 5, 100);
    expect(signs(H).length).toBeLessThan(36); expect(owed(h)).toBeGreaterThan(0);
    // the routine wait during play leaves the work deferred
    await H.settle(true);
    expect(signs(H).length).toBeLessThan(36); expect(owed(h)).toBeGreaterThan(0); expect(h.cellsDirty && h.textDirty).toBe(true);
    H.flush();
    expect(signs(H).length).toBe(36); expect(owed(h)).toBe(0);
    pin(h, () => 0); await loaded(h); H.update(100, 5, 100);
    expect(h.textDirty).toBe(true);
    await H.settle();
    expect(h.textDirty).toBe(false); expect(h.merge).toBeNull();
    expect(signs(H).length).toBe(36); expect(owed(h)).toBe(0);
    H.dispose();
  });
});
