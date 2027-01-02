/** A plain block kart, used only when a baked model fails to download. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FIT } from '../../vehicles/core/fit';
import { ATLAS_SIZE, KB, STRIDE, WHITE, code, type KartMeta, type V3 } from './format';
import type { Model } from './models';

function lane(b: Uint8Array, n: number, s: number) {
  const o = new Uint8Array(n * s);
  for (let l = 0; l < s; l++) for (let i = 0, prev = 0; i < n; i++) { const x = b[i * s + l]; o[l * n + i] = (x - prev) & 255; prev = x; }
  return o;
}

export function standInKart(id: string): Model<KartMeta> {
  const x = FIT.trackWidth / 2, z = FIT.wheelbase / 2, r = FIT.wheelRadius;
  const wheels: V3[] = [[-x, r, -z], [x, r, -z], [-x, r, z], [x, r, z]];
  const parts: [THREE.BufferGeometry, number, number, number][] = [
    [new THREE.BoxGeometry(0.9, 0.3, 1.9).translate(0, 0.3, 0), 0, 1, 0.45],
    [new THREE.BoxGeometry(0.4, 0.45, 0.25).translate(0, 0.68, 0.18), 0, 0, 0.2],
    [new THREE.SphereGeometry(0.15, 10, 8).translate(0, 1.05, 0.15), 0, 1, 0.45],
    ...wheels.map((w, i): [THREE.BufferGeometry, number, number, number] => [new THREE.CylinderGeometry(r, r, 0.24, 12).rotateZ(Math.PI / 2).translate(...w), KB.wheel + i, 0, 0.12]),
  ];
  const g = mergeGeometries(parts.map(([p, b, slot, c]) => {
    const n = p.attributes.position.count;
    p.setAttribute('tag', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [b, slot, c][i % 3]), 3));
    return p;
  }));
  const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.tag, n = P.count, scale = 2;
  const buf = new Uint8Array(n * STRIDE), dv = new DataView(buf.buffer);
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, slot = T.getY(i), c = Math.round(T.getZ(i) * 255);
    for (let k = 0; k < 3; k++) { dv.setInt16(o + k * 2, Math.round((P.getComponent(i, k) / scale) * 32767), true); dv.setInt8(o + 8 + k, Math.round(N.getComponent(i, k) * 127)); buf[o + 12 + k] = c; }
    dv.setInt16(o + 6, code(slot, 0), true);
    buf[o + 11] = 127; buf[o + 15] = slot ? 255 : 0;
    dv.setUint16(o + 16, Math.round((WHITE[0] / ATLAS_SIZE) * 65535), true); dv.setUint16(o + 18, Math.round((WHITE[1] / ATLAS_SIZE) * 65535), true);
    buf[o + 20] = 120; buf[o + 24] = buf[o + 25] = T.getX(i);
  }
  const I = g.index!.array, ni = I.length, ib = new Uint8Array(ni * 2);
  for (let i = 0, prev = 0; i < ni; i++) { const d = (I[i] - prev) & 0xffff; ib[i] = d & 255; ib[ni + i] = d >> 8; prev = I[i]; }
  const all = new Uint8Array(buf.length + ib.length);
  all.set(lane(buf, n, STRIDE)); all.set(ib, buf.length);
  const lod = { verts: n, indices: ni, stowed: ni, origin: [0, 0, 0] as V3, scale, v: 0, i: buf.length };
  const meta: KartMeta = {
    kind: 'kart', id, wheels, maxSteer: 0.36, gain: 1, top: [0.36, 1.8, 0.3], mount: [0.28, 0.5, 0.7],
    anchors: { exhausts: [[-0.2, 0.35, 1], [0.2, 0.35, 1]], wheels: wheels.map((w) => [w[0], 0, w[2]] as V3) as unknown as KartMeta['anchors']['wheels'], wheelRadius: r, liftPoints: [...FIT.liftPoints], headlights: [[-0.3, 0.4, -0.95], [0.3, 0.4, -0.95]], taillights: [[0, 0.45, 1]] },
  };
  return { meta, lods: [lod], pack: { head: { models: [{ meta, lods: [lod] }] }, buf: all.buffer, base: 0 } };
}
