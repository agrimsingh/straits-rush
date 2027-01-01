#!/usr/bin/env node
// Generates procedural test assets for the pipeline tests: node scripts/assets/fixtures.mjs <dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compressGlb, writeGlb } from './compress.mjs';
import { encodeKtx2, encodePng } from './image.mjs';
import { writePack } from './pack.mjs';
import { isMain, parseArgs } from './util.mjs';

export function checker(n, a = [220, 80, 40], b = [240, 230, 210], alpha = false) {
  const data = new Uint8Array(n * n * 4), cell = Math.max(1, n >> 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const c = ((x / cell | 0) + (y / cell | 0)) % 2 ? a : b, v = 0.8 + 0.2 * Math.sin(x * 0.05) * Math.cos(y * 0.07);
    data.set([c[0] * v, c[1] * v, c[2] * v, alpha ? (x / n) * 255 : 255], (y * n + x) * 4);
  }
  return { width: n, height: n, data };
}

/** A GLB with a lathe-like pillar and, optionally, an embedded PNG. */
export function sampleGlb(seg = 32, png) {
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= seg; j++) {
    const v = i / seg, t = (j / seg) * Math.PI * 2, r = 0.5 + 0.2 * Math.sin(v * 9), dr = 0.2 * 4.5 * Math.cos(v * 9), l = Math.hypot(1, dr);
    pos.push(Math.cos(t) * r, v * 2, Math.sin(t) * r); nor.push(Math.cos(t) / l, -dr / l, Math.sin(t) / l); uv.push(j / seg, 1 - v);
    if (i < seg && j < seg) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const chunks = [], bufferViews = []; let at = 0;
  const add = (d) => { const b = Buffer.from(d.buffer, d.byteOffset, d.byteLength); bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); chunks.push(b, Buffer.alloc(((b.length + 3) & ~3) - b.length)); at += (b.length + 3) & ~3; return bufferViews.length - 1; };
  const n = pos.length / 3;
  const accessors = [
    { bufferView: add(new Float32Array(pos)), componentType: 5126, count: n, type: 'VEC3', min: [-0.7, 0, -0.7], max: [0.7, 2, 0.7] },
    { bufferView: add(new Float32Array(nor)), componentType: 5126, count: n, type: 'VEC3' },
    { bufferView: add(new Float32Array(uv)), componentType: 5126, count: n, type: 'VEC2' },
    { bufferView: add(new Uint32Array(idx)), componentType: 5125, count: idx.length, type: 'SCALAR' },
  ];
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0, name: 'pillar' }, { mesh: 0, name: 'cap', translation: [0, 2, 0], scale: [0.5, 0.3, 0.5] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{ name: 'stone', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.6 } }], accessors, bufferViews };
  if (png) { json.images = [{ bufferView: add(png), mimeType: 'image/png' }]; json.textures = [{ source: 0 }]; json.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 }; }
  json.buffers = [{ byteLength: at }];
  return writeGlb(json, Buffer.concat(chunks));
}

export function sampleHdr(w = 64, h = 32) {
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([100 + (x % 50), 140, 200 - y, 129], (y * w + x) * 4);
  return Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`), px]);
}

if (isMain(import.meta.url)) {
  const dir = join(parseArgs(process.argv.slice(2)).pos[0] ?? 'out/fixtures', 'fixtures');
  mkdirSync(dir, { recursive: true });
  const w = (f, d) => writeFileSync(join(dir, f), d);
  const img = checker(1024), big = checker(2048, [40, 110, 160]), png = encodePng(img);
  const glb = sampleGlb(96, png), packed = (await compressGlb(glb)).glb;
  w('raw.glb', glb); w('meshopt.glb', packed);
  w('tex.png', encodePng(big));
  w('bc.ktx2', encodeKtx2(checker(1024, [60, 150, 80])));
  const clear = new Uint8Array(4096); clear.forEach((_, i) => (clear[i] = [200, 100, 50, 0][i % 4]));
  const cp = encodePng({ width: 32, height: 32, data: clear });
  w('clear.png', cp); w('clear.glb', sampleGlb(4, cp));
  w('sky.hdr', sampleHdr(512, 256));
  w('info.json', JSON.stringify({ ok: true }));
  const files = Array.from({ length: 64 }, (_, i) => ({ name: `${i % 8}_${i >> 3}.json`, data: Buffer.from(JSON.stringify({ i, values: Array.from({ length: 4000 }, (_, k) => Math.sin(k + i).toFixed(5)) })) }));
  w('tiles.pack.bin', writePack([...files, { name: 'pillar.glb', data: (await compressGlb(sampleGlb(32))).glb }], { mount: 'tiles', mode: 'range' }));
  console.log(`fixtures in ${dir}`);
}
