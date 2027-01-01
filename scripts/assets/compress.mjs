#!/usr/bin/env node
// Compress a .glb (or .gltf) with EXT_meshopt_compression.
// node scripts/assets/compress.mjs <in.glb> <out.glb> [--lossless] [--pos-bits=18] [--simplify=0.5] [--error=0.01]
//      [--tex=webp|ktx2] [--max-tex=1024] [--q=85] [--codec=auto|etc1s|uastc]
// Positions and UVs stay float32 and node transforms are untouched.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MeshoptEncoder as E, MeshoptSimplifier as S } from 'meshoptimizer';
import { convertTexture } from './texture.mjs';
import { fmt, isMain, parseArgs, which } from './util.mjs';

const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16, MAT3: 9, MAT2: 4 };
const pad4 = (n) => (n + 3) & ~3;
const EXT = 'EXT_meshopt_compression';
const addExt = (j, name, req) => { for (const k of req ? ['extensionsUsed', 'extensionsRequired'] : ['extensionsUsed']) if (!(j[k] ??= []).includes(name)) j[k].push(name); };
const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

export function readGltf(buf, dir = '.') {
  if (buf.readUInt32LE(0) === 0x46546c67) {
    const n = buf.readUInt32LE(12), json = JSON.parse(buf.toString('utf8', 20, 20 + n));
    const bin = 20 + n + 8 <= buf.length ? buf.subarray(28 + n, 28 + n + buf.readUInt32LE(20 + n)) : Buffer.alloc(0);
    return { json, buffers: (json.buffers ?? []).map((b, i) => (i === 0 && !b.uri ? bin : load(b.uri, dir))) };
  }
  const json = JSON.parse(buf.toString('utf8'));
  return { json, buffers: (json.buffers ?? []).map((b) => load(b.uri, dir)) };
}
function load(uri, dir) {
  if (!uri) return Buffer.alloc(0);
  if (uri.startsWith('data:')) return Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64');
  if (/^https?:/.test(uri)) throw new Error(`remote uri not supported: ${uri}`);
  return readFileSync(join(dir, decodeURIComponent(uri)));
}
export function writeGlb(json, bin) {
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc(pad4(js.length) - js.length, 0x20)]);
  const b = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length)]);
  const h = Buffer.alloc(20), h2 = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + b.length, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  h2.writeUInt32LE(b.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, js, h2, b]);
}
const sliceView = (g, i) => { const v = g.json.bufferViews[i], o = v.byteOffset ?? 0; return g.buffers[v.buffer].subarray(o, o + v.byteLength); };

function readAcc(g, i) {
  const a = g.json.accessors[i], T = CT[a.componentType], n = NC[a.type], v = g.json.bufferViews[a.bufferView];
  const data = sliceView(g, a.bufferView), esz = n * T.BYTES_PER_ELEMENT, stride = v.byteStride || esz, off = a.byteOffset ?? 0;
  const out = new T(a.count * n), dst = u8(out);
  for (let k = 0; k < a.count; k++) dst.set(data.subarray(off + k * stride, off + k * stride + esz), k * esz);
  return out;
}

function imageRoles(json) {
  const roles = new Map();
  const visit = (o, key) => {
    if (!o || typeof o !== 'object') return;
    if (/Texture$/.test(key ?? '') && typeof o.index === 'number') {
      const t = json.textures?.[o.index], src = t?.source ?? t?.extensions?.EXT_texture_webp?.source;
      if (src !== undefined) roles.set(src, /normal/i.test(key) ? 'normal' : /baseColor|emissive|diffuse|sheenColor|specularColor/i.test(key) ? 'color' : 'linear');
    }
    for (const k in o) visit(o[k], k);
  };
  visit(json.materials);
  return roles;
}

export async function compressGlb(input, o = {}) {
  await Promise.all([E.ready, S.ready]);
  const g = typeof input === 'string' ? readGltf(readFileSync(input), dirname(input)) : readGltf(input);
  const json = g.json, src = structuredClone(json);
  g.json = src;
  if ((src.extensionsUsed ?? []).some((e) => /meshopt_compression|draco/.test(e))) throw new Error('input is already compressed');
  if (JSON.stringify(src.extensions ?? {}).includes('bufferView')) throw new Error('unsupported root extension');

  // Rebuild every buffer view.
  const views = [], accs = [], chunks = [];
  let at = 0, fb = 0;
  const raw = (d) => {
    const p = pad4(at);
    if (p > at) chunks.push(Buffer.alloc(p - at));
    chunks.push(Buffer.from(d.buffer, d.byteOffset, d.byteLength));
    at = p + d.byteLength;
    return p;
  };
  const plainView = (d, extra) => views.push({ buffer: 0, byteOffset: raw(d), byteLength: d.byteLength, ...extra }) - 1;
  const packView = (d, count, stride, mode, filter, target) => {
    const enc = E.encodeGltfBuffer(u8(d), count, stride, mode, 0);
    const len = count * stride;
    if (enc.length >= len && !filter) return -1;
    const byteOffset = raw(enc.slice()), off = pad4(fb);
    fb = off + len;
    return views.push({ buffer: 1, byteOffset: off, byteLength: len, ...(mode === 'ATTRIBUTES' ? { byteStride: stride, ...(target ? { target } : {}) } : target ? { target } : {}),
      extensions: { [EXT]: { buffer: 0, byteOffset, byteLength: enc.length, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } } }) - 1;
  };
  const ctype = (a) => Number(Object.keys(CT).find((k) => a instanceof CT[k]));

  const addAttr = (a0, arr, sem) => {
    const acc = { ...a0 }; delete acc.byteOffset; delete acc.sparse; delete acc.bufferView;
    const n = NC[acc.type], count = arr.length / n;
  let filter, stride = (arr.byteLength / count) || 4, data = arr, plain = false;
    const isF = arr instanceof Float32Array;
    if (!o.lossless && isF && count) {
      if ((sem === 'NORMAL' && n === 3) || (sem === 'TANGENT' && n === 4)) {
        const v4 = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) for (let c = 0; c < n; c++) v4[i * 4 + c] = arr[i * n + c];
        stride = 8; filter = 'OCTAHEDRAL'; data = E.encodeFilterOct(v4, count, 8, 12);
        acc.componentType = 5122; acc.normalized = true; delete acc.min; delete acc.max;
        addExt(json, 'KHR_mesh_quantization', true);
      } else if (/^(POSITION|TEXCOORD_|COLOR_|_)/.test(sem)) {
        filter = 'EXPONENTIAL';
        data = E.encodeFilterExp(arr, count, stride, sem === 'POSITION' ? (o.posBits ?? 18) : 16, sem === 'POSITION' ? 'SharedComponent' : 'Separate');
        if (sem === 'POSITION') {
          const e = (i) => Math.max(Math.abs(acc.min[i]), Math.abs(acc.max[i])) * 2 ** (1 - (o.posBits ?? 18));
          const tol = acc.min.map((_, i) => e(i));
          acc.min = acc.min.map((v, i) => v - tol[i]); acc.max = acc.max.map((v, i) => v + tol[i]);
        }
      }
    }
    if (!filter && (stride % 4 || stride > 256 || count === 0)) {
      plain = true;
      if (stride % 4 && NC[acc.type] <= 4 && !acc.type.startsWith('MAT') && count) {
        stride = pad4(stride);
        const esz = n * arr.BYTES_PER_ELEMENT, pd = new Uint8Array(count * stride), s8 = u8(arr);
        for (let i = 0; i < count; i++) pd.set(s8.subarray(i * esz, i * esz + esz), i * stride);
        data = pd; plain = false;
        acc.bufferView = packView(data, count, stride, 'ATTRIBUTES', null, 34962);
        if (acc.bufferView < 0) acc.bufferView = plainView(data, { byteStride: stride, target: 34962 });
        return accs.push(acc) - 1;
      }
    }
    let v = plain ? -1 : packView(data, count, stride, 'ATTRIBUTES', filter, 34962);
    if (v < 0) v = plainView(arr, { target: 34962 });
    acc.bufferView = v;
    return accs.push(acc) - 1;
  };
  const addIndex = (arr, tri) => {
    const mode = tri && arr.length % 3 === 0 ? 'TRIANGLES' : 'INDICES';
    let v = arr.length ? packView(arr, arr.length, arr.BYTES_PER_ELEMENT, mode, null, 34963) : -1;
    if (v < 0) v = plainView(arr, { target: 34963 });
    return accs.push({ bufferView: v, componentType: ctype(arr), count: arr.length, type: 'SCALAR' }) - 1;
  };
  const dense = (i) => { const a = src.accessors[i]; return a && a.bufferView !== undefined && !a.sparse && a.count > 0; };
  const kept = new Map(), keptViews = new Map();
  const keepView = (i) => { if (!keptViews.has(i)) { const { buffer, byteOffset, ...rest } = src.bufferViews[i]; keptViews.set(i, plainView(sliceView(g, i), rest)); } return keptViews.get(i); };
  const keep = (i) => {
    if (kept.has(i)) return kept.get(i);
    const a = structuredClone(src.accessors[i]);
    if (a.bufferView !== undefined) a.bufferView = keepView(a.bufferView);
    if (a.sparse) { a.sparse.indices.bufferView = keepView(a.sparse.indices.bufferView); a.sparse.values.bufferView = keepView(a.sparse.values.bufferView); }
    kept.set(i, accs.push(a) - 1);
    return kept.get(i);
  };

  let before = 0, after = 0;
  const done = new Map();
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives) {
    const tri = (p.mode ?? 4) === 4, attrs = p.attributes, names = Object.keys(attrs);
    const sig = JSON.stringify([attrs, p.indices, p.mode]);
    if (p.targets || attrs.POSITION === undefined || !names.every((k) => dense(attrs[k])) || (p.indices !== undefined && !dense(p.indices))) {
      for (const k of names) attrs[k] = keep(attrs[k]);
      if (p.indices !== undefined) p.indices = keep(p.indices);
      for (const t of p.targets ?? []) for (const k in t) t[k] = keep(t[k]);
      continue;
    }
    if (done.has(sig)) { Object.assign(p, structuredClone(done.get(sig))); continue; }
    const data = Object.fromEntries(names.map((k) => [k, readAcc(g, attrs[k])]));
    let vc = src.accessors[attrs.POSITION].count;
    const res = { attributes: {} };
    let idx;
    if (p.indices !== undefined) {
      idx = Uint32Array.from(readAcc(g, p.indices));
      if (tri) {
        before += idx.length / 3;
        if (o.simplify && data.POSITION instanceof Float32Array && idx.length >= 12)
          idx = S.simplify(idx, data.POSITION, 3, Math.floor((idx.length * o.simplify) / 3) * 3, o.error ?? 0.01)[0];
        after += idx.length / 3;
        if (idx.length && idx.length % 3 === 0) {
          const [remap, unique] = E.reorderMesh(idx, true, true);
          for (const k of names) {
            const n = NC[src.accessors[attrs[k]].type], from = data[k], to = new from.constructor(unique * n);
            for (let i = 0; i < vc; i++) if (remap[i] !== 0xffffffff) to.set(from.subarray(i * n, i * n + n), remap[i] * n);
            data[k] = to;
          }
          vc = unique;
        }
      }
    } else if (tri) { before += vc / 3; after += vc / 3; }
    for (const k of names) {
      const a0 = { ...src.accessors[attrs[k]], count: vc };
      if (k === 'POSITION' && data[k] instanceof Float32Array) {
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < data[k].length; i++) { const c = i % 3, v = data[k][i]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; }
        a0.min = mn; a0.max = mx;
      }
      res.attributes[k] = addAttr(a0, data[k], k);
    }
    if (idx) res.indices = addIndex(vc <= 65535 ? Uint16Array.from(idx) : idx, tri);
    done.set(sig, res);
    Object.assign(p, structuredClone(res));
  }
  for (const an of json.animations ?? []) for (const s of an.samplers) { s.input = keep(s.input); s.output = keep(s.output); }
  for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = keep(s.inverseBindMatrices);
  for (const n of json.nodes ?? []) { const at_ = n.extensions?.EXT_mesh_gpu_instancing?.attributes; if (at_) for (const k in at_) at_[k] = keep(at_[k]); }

  const roles = imageRoles(src), changed = new Map();
  const tex = o.tex;
  if (tex === 'ktx2' && !(which('basisu') || which('toktx'))) throw new Error('--tex=ktx2 needs basisu or toktx on PATH (glTF requires Basis Universal)');
  (json.images ?? []).forEach((im, i) => {
    let d = im.bufferView !== undefined ? sliceView(g, im.bufferView) : load(im.uri, typeof input === 'string' ? dirname(input) : '.');
    let mime = im.mimeType ?? (d[0] === 0x89 ? 'image/png' : d[0] === 0xff ? 'image/jpeg' : 'image/webp');
    if (tex && (mime === 'image/png' || mime === 'image/jpeg' || (mime === 'image/webp' && tex === 'ktx2'))) {
      const c = convertTexture(d, tex, { kind: roles.get(i) ?? 'color', max: o.maxTex, q: o.q ?? 85, codec: o.codec ?? 'auto' });
      if (c.length < d.length || o.maxTex || tex === 'ktx2') { d = c; mime = tex === 'webp' ? 'image/webp' : 'image/ktx2'; changed.set(i, tex === 'webp' ? 'EXT_texture_webp' : 'KHR_texture_basisu'); }
    }
    delete im.uri; im.mimeType = mime; im.bufferView = plainView(d);
  });
  for (const t of json.textures ?? []) {
    const s0 = t.source ?? t.extensions?.EXT_texture_webp?.source, ext = changed.get(s0);
    if (!ext) continue;
    delete t.source;
    t.extensions = { ...t.extensions, [ext]: { source: s0 } };
    if (ext !== 'EXT_texture_webp') delete t.extensions.EXT_texture_webp;
    addExt(json, ext, true);
  }
  if (fb) addExt(json, EXT, true);
  json.accessors = accs; json.bufferViews = views;
  const bin = Buffer.concat(chunks);
  json.buffers = [{ byteLength: bin.length }, ...(fb ? [{ byteLength: fb, extensions: { [EXT]: { fallback: true } } }] : [])];
  return { glb: writeGlb(json, bin), trianglesBefore: before, trianglesAfter: after };
}

if (isMain(import.meta.url)) {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  if (pos.length < 2) { console.error('usage: compress.mjs <in.glb> <out.glb> [--lossless] [--pos-bits=18] [--simplify=0.5] [--error=0.01] [--tex=webp|ktx2] [--max-tex=1024] [--q=85] [--codec=auto]'); process.exit(2); }
  if (opt.tex && !['webp', 'ktx2'].includes(opt.tex)) { console.error('--tex must be webp or ktx2'); process.exit(2); }
  try {
    const r = await compressGlb(pos[0], { lossless: !!opt.lossless, posBits: Number(opt['pos-bits']) || 18, simplify: Number(opt.simplify) || 0, error: Number(opt.error) || 0.01, tex: opt.tex, maxTex: Number(opt['max-tex']) || 0, q: Number(opt.q) || 85, codec: opt.codec });
    mkdirSync(dirname(pos[1]), { recursive: true });
    writeFileSync(pos[1], r.glb);
    console.log(`${pos[0]} ${fmt(readFileSync(pos[0]).length)} -> ${pos[1]} ${fmt(r.glb.length)} (${r.trianglesBefore} -> ${r.trianglesAfter} triangles)`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
