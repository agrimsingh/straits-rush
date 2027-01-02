import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { contextLoss } from '../../../core/contextLoss';
import { isReleased } from '../../../core/releaseCopy';
import { Mesh as Edge } from '../../../world/trackside/it/circuit-c/mesh';
import { narrow } from '../../../world/vegetation/gpumem/narrow';
import { setMemSave } from '../flags';
import { flushParked } from './park';
import { Blocks, MeshPool } from './scratch';
import { dropAfterUpload } from './textures';
import { ParkBatch, TreeBatch } from './trees';

afterEach(() => { flushParked(); setMemSave(false); contextLoss.canRelease = false; });
const on = () => { setMemSave(true); contextLoss.canRelease = true; };
describe('texture release', () => {
  const tex = () => new THREE.DataArrayTexture(new Uint8Array(16), 2, 2, 1);
  it('drops pixels after upload', () => {
    on();
    const t = dropAfterUpload(tex(), 'x');
    t.onUpdate!(t);
    expect(isReleased(t.image.data)).toBe(true);
  });
});

describe('compact building', () => {
  it('builds the same circuit-c geometry in blocks', () => {
    const make = () => { const m = new Edge(); for (let i = 0; i < 1500; i++) m.quad([i, 0, 0], [i + 1, 0, 0], [i + 1, 1, 0], [i, 1, 0]); return m.geometry(); };
    const a = make(); setMemSave(true); const b = make(), c = make();
    expect(Buffer.from(b.attributes.position!.array.buffer).equals(Buffer.from(a.attributes.position!.array.buffer))).toBe(true);
    expect(Buffer.from(c.attributes.position!.array.buffer).equals(Buffer.from(a.attributes.position!.array.buffer))).toBe(true);
    expect(new Blocks(16).take(0).length).toBe(0);
  });

  it('reuses mesh storage only inside a pooled span', () => {
    setMemSave(true);
    const p = new MeshPool(), a = new Float32Array(4), m = { a, idx: new Uint32Array(3), n: 1, ni: 3 };
    p.give(m); expect(p.take()).toBeUndefined();
    p.begin(); p.give(m); expect(p.take()?.a).toBe(a); p.end();
  });

  it('gathers tree batches like plain arrays', () => {
    setMemSave(true);
    const P = [0.1, 2, 3, 10.7, -4, 8], U = [0.25, 0.5, 1, 0];
    const t = TreeBatch.make()!; t.reserve(2, 3);
    t.P.a.set(P); t.P.n = 6; t.U.a.set(U); t.U.n = 4; t.L.a.set([1, 2, 3, 4, 5, 6, 7, 8]); t.L.n = t.M.n = 8; t.I.a.set([0, 1, 0]); t.I.n = 3;
    const g = new THREE.BufferGeometry(), r = t.finish(g, true, 2);
    expect(Array.from(r.p.data)).toEqual(Array.from(narrow(P, 3, 4).data));
    expect(Array.from(r.all)).toEqual([0, 1, 0]);

    const k = ParkBatch.make(1)!, l = k.lists();
    l.P.push(1, 2, 3); l.U.push(0.5, 1); l.L.push(9, 8, 7, 6); l.Rl.push(-5, 4, 3, 0); l.who.push(7); l.I.push(0);
    expect(l.I.length).toBe(1);
    const h = new THREE.BufferGeometry(); k.finish(h, 1);
    expect(Array.from(h.attributes.nfP!.array)).toEqual([1, 2, 3, 7]);
    expect(Array.from(h.attributes.nfU!.array)).toEqual([32768, 65535]);
    expect(Array.from(h.attributes.nfR!.array)).toEqual([-5, 4, 3, 0]);
  });
});
