import { atlasMask, fitAtlas } from './atlasfit';
import { AtlasCore } from '../../../world/buildings/text/atlas';
import { AtlasUpload } from '../../../world/buildings/text/upload';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { isReleased } from '../../../core/releaseCopy';
import type { MeshData } from '../../../world/buildings/core/sink';
import type { Decoded } from '../../../world/buildings/hero/decode';
import { setMemSave } from '../flags';
import { parkSolo, shedHero } from './hero';
import { sharedTexture, shedTexture } from './shed';
import { keepCardVertices, shedTile, shedTileUv } from './tile';

const tile = (texts = 0) => {
  const d = { pos: new Float32Array(24), nrm: new Int8Array(32), uv: Float32Array.from({ length: 16 }, (_, i) => i), tint: new Uint8Array(32), kind: new Uint8Array(32), slot: new Float32Array(8),
    idx: new Uint32Array(6), cutIdx: new Uint32Array(6), facades: new Float32Array(48), texts: new Array(texts).fill({}) } as unknown as MeshData;
  const attrs: [string, THREE.BufferAttribute][] = [['position', new THREE.BufferAttribute(d.pos, 3)], ['normal', new THREE.BufferAttribute(d.nrm, 4, true)], ['bUv', new THREE.BufferAttribute(d.uv, 2)],
    ['bTint', new THREE.BufferAttribute(d.tint, 4, true)], ['bKind', new THREE.BufferAttribute(d.kind, 4)], ['bSlot', new THREE.BufferAttribute(d.slot, 1)]];
  return { d, attrs, up: () => attrs.forEach(([, a]) => a.onUploadCallback()) };
};
const hero = () => {
  const body = new Uint8Array(1000);
  const d = { pos: new Float32Array(9), nrm: new Int8Array(12), uv: new Float32Array(6), light: new Uint8Array(12), misc: new Uint16Array(12), table: new Float32Array(24), relief: body.subarray(10, 20) } as unknown as Decoded;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); g.setAttribute('hUv', new THREE.BufferAttribute(d.uv, 2)); g.setAttribute('hMisc', new THREE.BufferAttribute(d.misc, 4));
  const group = new THREE.Group(); group.add(new THREE.Mesh(g));
  const mk = () => new THREE.DataTexture(new Uint8Array(16), 2, 2);
  const U = { hTable: { value: mk() }, hRelief: { value: mk() }, hBld: { value: new THREE.Vector4(0, 0, 1, 0) } };
  return { d, g, group, U };
};
const upload = (t: THREE.Texture) => t.onUpdate?.(t);

describe('building memory savings', () => {
  beforeEach(() => { setMemSave(true); contextLoss.canRelease = true; });
  afterEach(() => { setMemSave(false); contextLoss.canRelease = false; });

  it('drops shading attributes of a tile after upload and keeps its shape', () => {
    const t = tile(); shedTile(t.d, t.attrs, true);
    expect(t.d.facades.length).toBe(0);
    expect(t.d.tint.length).toBe(32);
    t.up();
    expect(t.d.tint.length + t.d.uv.length + t.d.slot.length).toBe(0);
    expect(t.attrs[3][1].count).toBe(8);
    expect(t.attrs[3][1].array).toBeInstanceOf(Uint8Array);
    expect(t.attrs[0][1].array.length).toBe(24);
    expect(t.attrs[1][1].array.length).toBe(32);
  });

  it('holds UVs until lettering is written', () => {
    const t = tile(1); shedTile(t.d, t.attrs, true); t.up();
    expect(t.d.uv.length).toBe(16);
    shedTileUv(t.d, t.attrs[2][1], true); t.up();
    expect(t.d.uv.length).toBe(0);
  });

  it('leaves everything alone when switched off', () => {
    setMemSave(true, ['buildings']);
    const t = tile(); shedTile(t.d, t.attrs, true); t.up();
    expect(t.d.tint.length).toBe(32); expect(t.d.facades.length).toBe(48);
    const h = hero(); shedHero(h.d, h.group, h.U, false, false);
    expect(h.d.relief).not.toBeNull(); expect(h.U.hTable.value.onUpdate).toBeNull();
  });

  it('copies the vertices cards need later', () => {
    const t = tile(); const [src, cards] = keepCardVertices(t.d, [{ v: 4 }]);
    expect(cards[0].v).toBe(0); expect(src.uv[0]).toBe(8); expect(src.uv[7]).toBe(15);
  });

  it('releases a hero that draws alone', () => {
    const h = hero(); shedHero(h.d, h.group, h.U, false, true);
    expect(h.d.relief).toBeNull();
    (h.g.attributes.hMisc as THREE.BufferAttribute).onUploadCallback();
    expect(h.d.misc.length).toBe(0);
    upload(h.U.hTable.value); upload(h.U.hRelief.value);
    expect(isReleased(h.U.hTable.value.image.data)).toBe(true);
    expect(isReleased(h.U.hRelief.value.image.data)).toBe(false);
  });

  it('frees only the GPU side of a merged hero', () => {
    const h = hero(); shedHero(h.d, h.group, h.U, true, false);
    let n = 0; h.g.addEventListener('dispose', () => n++); h.U.hRelief.value.addEventListener('dispose', () => n++);
    parkSolo(h);
    expect(n).toBe(2); expect(h.d.misc.length).toBe(12);
  });

  it('shares generated textures between handles', () => {
    let made = 0; const mk = () => { made++; return new THREE.DataTexture(new Uint8Array(4), 1, 1); };
    const a = sharedTexture('t', mk), b = sharedTexture('t', mk);
    expect(made).toBe(1); expect(a).not.toBe(b); expect(a.source).toBe(b.source);
    const c = shedTexture(mk(), 'x'); upload(c); expect(isReleased(c.image.data)).toBe(true);
  });
});

describe('growable stores', () => {
  beforeEach(() => setMemSave(true));
  afterEach(() => setMemSave(false));
  it('grows the lettering atlas without moving or changing its contents', () => {
    const paint = (_r: unknown, w: number, h: number) => Uint8Array.from({ length: w * h }, (_, i) => (i * 7) & 255);
    const make = () => { const c = new AtlasCore(4096, paint), t = new THREE.DataTexture(c.data, 4096, c.rows); return { c, t, u: new AtlasUpload(c, t) }; };
    const a = make(); setMemSave(false); const b = make(); setMemSave(true);
    expect(a.c.rows).toBe(512); expect(b.c.rows).toBe(4096);
    for (let i = 0; i < 400; i++) {
      const r = { text: `Sign ${i}`, face: 'sans', vertical: false, aspect: 6 } as never;
      expect(a.c.acquire(r)).toEqual(b.c.acquire(r));
      if (i % 50 === 0) { a.u.flush(); b.u.flush(); }
    }
    a.u.flush(); b.u.flush();
    expect(a.c.rows).toBeGreaterThan(512);
    expect((a.t.image as { height: number }).height).toBe(a.c.rows);
    a.u.chain.levels.forEach((l, i) => expect(Buffer.compare(l.data, b.u.chain.levels[i].data.subarray(0, l.data.length))).toBe(0));
  });
});

describe('hero atlas savings', () => {
  beforeEach(() => setMemSave(true));
  afterEach(() => setMemSave(false));
  const atlas = { albedo: 'a', normal: 'n', orm: 'o', maps: 15, bytes: 1 };
  const lod = (bits: number, header = {}) => { const table = new Float32Array(48); table[15] = bits; table[27] = 200; table[39] = 15; return { table, header: header as never }; };

  it('leaves out atlas maps no surface samples', () => {
    expect(fitAtlas({ atlas }, lod(15), 1, 1024)).toBeNull();
    expect(fitAtlas({ atlas }, lod(0), 0, 2048)).toBeNull();
    expect(fitAtlas({ atlas }, lod(0, { traced: {} }), 1, 1024)).toBeNull();
    expect(fitAtlas({ atlas }, lod(9, { sculpt: { desc: [] } }), 1, 1024)!.maps).toMatchObject({ albedo: 'a', normal: undefined, orm: 'o' });
    expect(atlasMask({ photoGlaze: { bytes: 1, styles: [] } }, lod(0, { photoGlaze: [1, 2] }))).toBe(1);
  });
});
