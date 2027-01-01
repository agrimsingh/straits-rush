/** Merged Kilo meshes: conversion from the builder, and the compact baked container. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import { MODE } from './layout';

export const PACK = 'vehicles/racers/kilo/kilo.bin';
export const MAGIC = 0x4f4c494b;
export const VERSION = 1;
/** Quantised positions span [-1, 1] in x and z and [0, 2] in y. */
export const QPOS = 32000;

export interface KiloMesh { pos: Float32Array; nrm: Float32Array; col: Uint8Array; srf: Uint8Array; dec: Float32Array; skin: Uint8Array; idx: Uint16Array }
export interface PackLod { v: number; i: number; off: number; vlen: number; ilen: number; clen: number }
/** Bytes per vertex in the baked geometry and colour streams. */
export const VBYTES = 16, CBYTES = 8;
export const QDEC = 8000;

export function fromBuilder(b: { pos: number[]; nrm: number[]; col: number[]; srf: number[]; dec: number[]; bone: number[]; idx: number[] }, nBones: number): KiloMesh {
  // Visor bars are split down the centre line so each half reads its own expression.
  const nv = b.pos.length / 3, skin = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const mode = b.srf[i * 4 + 3], lit = mode === MODE.visor || mode === MODE.lamp;
    skin.set([b.bone[i * 3], b.bone[i * 3 + 1], lit ? nBones : 0, b.bone[i * 3 + 2]], i * 4);
  }
  return { pos: new Float32Array(b.pos), nrm: new Float32Array(b.nrm), col: new Uint8Array(b.col), srf: new Uint8Array(b.srf), dec: new Float32Array(b.dec), skin, idx: new Uint16Array(b.idx) };
}

export function toGeometry(m: KiloMesh, nBones: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const nv = m.pos.length / 3, si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const a = m.skin[i * 4], b = m.skin[i * 4 + 1], c = m.skin[i * 4 + 2], w = m.skin[i * 4 + 3];
    si[i * 4] = a; si[i * 4 + 1] = b; si[i * 4 + 2] = c; si[i * 4 + 3] = c ? nBones + (m.dec[i * 2] < 0 ? 1 : 2) : 0;
    sw[i * 4] = 255 - w; sw[i * 4 + 1] = w;
  }
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3));
  g.setAttribute('kCol', new THREE.BufferAttribute(m.col, 4, true));
  g.setAttribute('kSrf', new THREE.BufferAttribute(m.srf, 4, true));
  g.setAttribute('kDec', new THREE.BufferAttribute(m.dec, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.userData.shared = true;
  return g;
}

export async function decodePack(buf: ArrayBuffer, nBones: number, sig: number): Promise<KiloMesh[]> {
  const dv = new DataView(buf);
  if (buf.byteLength < 16 || dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== VERSION || dv.getUint32(8, true) !== sig) throw new Error('kilo: stale pack');
  const hl = dv.getUint32(12, true);
  const lods = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 16, hl))) as PackLod[];
  await MeshoptDecoder.ready;
  return lods.map((l) => {
    const vb = new Uint8Array(l.v * VBYTES), cb = new Uint8Array(l.v * CBYTES), idx = new Uint16Array(l.i);
    MeshoptDecoder.decodeVertexBuffer(vb, l.v, VBYTES, new Uint8Array(buf, l.off, l.vlen));
    MeshoptDecoder.decodeVertexBuffer(cb, l.v, CBYTES, new Uint8Array(buf, l.off + l.vlen, l.clen));
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), l.i, 2, new Uint8Array(buf, l.off + l.vlen + l.clen, l.ilen));
    const s16 = new Int16Array(vb.buffer), s8 = new Int8Array(vb.buffer);
    const m: KiloMesh = { pos: new Float32Array(l.v * 3), nrm: new Float32Array(l.v * 3), col: new Uint8Array(l.v * 4), srf: new Uint8Array(l.v * 4), dec: new Float32Array(l.v * 2), skin: new Uint8Array(l.v * 4), idx };
    for (let i = 0; i < l.v; i++) {
      const o = i * 8, b = i * VBYTES;
      m.pos[i * 3] = s16[o] / QPOS; m.pos[i * 3 + 1] = s16[o + 1] / QPOS + 1; m.pos[i * 3 + 2] = s16[o + 2] / QPOS;
      m.dec[i * 2] = s16[o + 3] / QDEC; m.dec[i * 2 + 1] = s16[o + 4] / QDEC;
      m.nrm[i * 3] = s8[b + 10] / 127; m.nrm[i * 3 + 1] = s8[b + 11] / 127; m.nrm[i * 3 + 2] = s8[b + 12] / 127;
      for (let k = 0; k < 4; k++) { m.col[i * 4 + k] = cb[i * 8 + k]; m.srf[i * 4 + k] = cb[i * 8 + 4 + k]; }
      const mode = m.srf[i * 4 + 3];
      m.skin[i * 4] = vb[b + 13]; m.skin[i * 4 + 1] = vb[b + 14]; m.skin[i * 4 + 3] = vb[b + 15];
      m.skin[i * 4 + 2] = mode === MODE.visor || mode === MODE.lamp ? nBones : 0;
    }
    return m;
  });
}
