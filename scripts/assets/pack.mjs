#!/usr/bin/env node
// Bundle many small files into a few .pack.bin archives readable through assetIO.
//   node scripts/assets/pack.mjs create <dir> <out.pack.bin> [--mount=sub|none] [--mode=auto|whole|range]
//        [--max-mb=16] [--compress=auto|none] [--keep=manifest.json,...] [--ext=.json,.bin] [--tiles=8]
//   node scripts/assets/pack.mjs list <file.pack.bin>
//   node scripts/assets/pack.mjs extract <file.pack.bin> <dir> [name]
//   node scripts/assets/pack.mjs verify <file.pack.bin>
import { existsSync, mkdirSync, readFileSync, openSync, readSync, closeSync, statSync, writeFileSync } from 'node:fs';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { isMain, parseArgs, fmt, walkFiles, isBlocked } from './util.mjs';

const MAGIC = Buffer.from('SRPK');
export const PACK_EXT = '.pack.bin';
const STORED = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.ktx2', '.ogg', '.mp3', '.m4a', '.webm', '.mp4', '.exr', '.gz']);
const align = (n) => (n + 7) & ~7;

function deflate(buf, name, mode) {
  if (mode === 'none' || buf.length < 128 || STORED.has(extname(name).toLowerCase())) return null;
  const z = deflateRawSync(buf, { level: 9 });
  return z.length < buf.length * 0.92 ? z : null;
}

/** files: [{name, data: Buffer}] -> Buffer */
export function writePack(files, { mount = '', mode = 'auto', compress = 'auto', meta, store } = {}) {
  const seen = new Set();
  const recs = files.map((f) => {
    const name = f.name.split(sep).join('/');
    if (seen.has(name) || name === '__proto__') throw new Error(`bad or duplicate entry ${name}`);
    seen.add(name);
    const z = store?.(name) ? null : deflate(f.data, name, compress);
    return { name, data: z ?? f.data, raw: f.data.length, codec: z ? 1 : 0, crc: crc32(f.data) };
  });
  const build = (base, cz) => {
    const entries = {}; let at = base;
    for (const r of recs) { at = align(at); r.at = at; entries[r.name] = [at, r.data.length, r.raw, r.codec, r.crc]; at += r.data.length; }
    const toc = Buffer.from(JSON.stringify({ mount, ...(mode !== 'auto' ? { mode } : {}), ...(meta ? { meta } : {}), entries }));
    const body = cz ? deflateRawSync(toc, { level: 9 }) : toc;
    return { toc, body, end: at };
  };
  let t = build(0, false), cz = compress !== 'none' && t.toc.length > 2048, base = 16 + t.toc.length + 16 * recs.length + 64;
  // Offsets depend on the toc length. Reserve with slack, tighten once, then only grow.
  t = build(base, cz);
  base = align(16 + t.body.length * 1.02 + 64);
  for (;;) {
    t = build(base, cz);
    const need = 16 + t.body.length;
    if (need <= base) break;
    base = align(need + 256);
  }
  const out = Buffer.alloc(t.end);
  MAGIC.copy(out, 0);
  out.writeUInt16LE(1, 4); out.writeUInt16LE(cz ? 1 : 0, 6); out.writeUInt32LE(t.body.length, 8); out.writeUInt32LE(t.toc.length, 12);
  t.body.copy(out, 16);
  for (const r of recs) r.data.copy(out, r.at);
  return out;
}

function parseHeader(h) {
  if (h.length < 16 || !h.subarray(0, 4).equals(MAGIC)) return null;
  if (h.readUInt16LE(4) !== 1) throw new Error('unsupported pack version');
  return { codec: h.readUInt16LE(6), len: h.readUInt32LE(8) };
}
const decodeToc = (h, b) => JSON.parse((h.codec ? inflateRawSync(b) : b).toString());

/** Read only the header and table of contents from disk. */
export function readToc(file) {
  const fd = openSync(file, 'r');
  try {
    const hb = Buffer.alloc(16);
    if (readSync(fd, hb, 0, 16, 0) < 16) return null;
    const h = parseHeader(hb);
    if (!h) return null;
    const b = Buffer.alloc(h.len);
    readSync(fd, b, 0, h.len, 16);
    return { toc: decodeToc(h, b), tocEnd: 16 + h.len };
  } finally { closeSync(fd); }
}

/** Table of contents of a pack held in memory, or null. */
export function tocOf(buf) {
  const h = parseHeader(buf);
  return h ? { toc: decodeToc(h, buf.subarray(16, 16 + h.len)), tocEnd: 16 + h.len } : null;
}

export function readPack(buf) {
  const h = parseHeader(buf);
  if (!h) throw new Error('not an asset pack');
  const toc = decodeToc(h, buf.subarray(16, 16 + h.len));
  const get = (name) => {
    const e = toc.entries[name];
    if (!e) throw new Error(`no entry ${name}`);
    const s = buf.subarray(e[0], e[0] + e[1]);
    const d = !e[3] ? s : inflateRawSync(s);
    if (d.length !== e[2] || (e[4] !== undefined && crc32(d) !== e[4])) throw new Error(`corrupt entry ${name}`);
    return d;
  };
  return { toc, names: Object.keys(toc.entries), get };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // matches the runtime's UTF-16 comparison
const tileRe = /(-?\d+)_(-?\d+)(\.[^/]*)?$/;

/**
 * Pack a directory. Returns written files. Shards hold contiguous name ranges so the runtime
 * opens only the shard that can contain a key.
 */
export function packDir(dir, out, o = {}) {
  const keep = new Set(o.keep ?? []), exts = o.ext ? new Set(o.ext) : null;
  const all = walkFiles(dir).sort(cmp);
  const files = [], loose = [];
  for (const name of all) {
    if (isBlocked(name) || name.endsWith(PACK_EXT)) continue;
    const p = join(dir, name);
    if (keep.has(name) || (exts && !exts.has(extname(name).toLowerCase()))) { loose.push(name); continue; }
    const data = readFileSync(p);
    if (o.maxEntry && data.length > o.maxEntry) { loose.push(name); continue; }
    files.push({ name, data });
  }
  if (!files.length) return { written: [], loose };
  const max = o.maxBytes ?? 16 << 20;
  // Layout inside a shard can be spatial; shard membership stays lexical.
  const cell = o.tiles ?? 8;
  const layout = (fs) => [...fs].sort((a, b) => {
    const A = tileRe.exec(a.name), B = tileRe.exec(b.name);
    if (!A || !B) return cmp(a.name, b.name);
    return cmp(a.name.slice(0, A.index), b.name.slice(0, B.index)) || Math.floor(A[2] / cell) - Math.floor(B[2] / cell) || Math.floor(A[1] / cell) - Math.floor(B[1] / cell) || A[2] - B[2] || A[1] - B[1];
  });
  mkdirSync(dirname(resolve(out)), { recursive: true });
  const whole = writePack(layout(files), o);
  if (whole.length <= max || files.length === 1) { writeFileSync(out, whole); return { written: [{ file: out, bytes: whole.length, entries: files.length }], loose }; }
  const ratio = whole.length / Math.max(1, files.reduce((s, f) => s + f.data.length, 0));
  const n = Math.ceil(whole.length / max), target = (whole.length / n) * 1.05;
  const shards = [[]]; let cur = 0;
  for (const f of files) {
    const est = f.data.length * ratio;
    if (cur + est > target && shards.at(-1).length) { shards.push([]); cur = 0; }
    shards.at(-1).push(f); cur += est;
  }
  const stem = out.endsWith(PACK_EXT) ? out.slice(0, -PACK_EXT.length) : out;
  const written = shards.map((s, i) => {
    const file = `${stem}.${String(i).padStart(3, '0')}${PACK_EXT}`, b = writePack(layout(s), o);
    writeFileSync(file, b);
    return { file, bytes: b.length, entries: s.length };
  });
  return { written, loose };
}

if (isMain(import.meta.url)) {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const [cmd, a, b, c] = pos;
  if (cmd === 'create' && a && b) {
    const out = b.endsWith(PACK_EXT) ? b : b.replace(/\.\w+$/, '') + PACK_EXT;
    const split = (v) => (v ? String(v).split(',') : undefined);
    const r = packDir(a, out, {
      mount: opt.mount === 'none' ? null : opt.mount ?? '', mode: opt.mode ?? 'auto', compress: opt.compress ?? 'auto',
      maxBytes: (Number(opt['max-mb']) || 16) * 1048576, maxEntry: opt['max-entry-mb'] ? Number(opt['max-entry-mb']) * 1048576 : 0,
      keep: split(opt.keep), ext: split(opt.ext), tiles: Number(opt.tiles) || 8,
    });
    for (const w of r.written) console.log(`${w.file}  ${w.entries} entries  ${fmt(w.bytes)}`);
    if (r.loose.length) console.log(`left out: ${r.loose.join(', ')}`);
    if (!r.written.length) { console.error('nothing to pack'); process.exit(1); }
  } else if (cmd === 'list' && a) {
    const t = readToc(a);
    if (!t) throw new Error(`${a} is not a pack`);
    const es = Object.entries(t.toc.entries);
    console.log(`${basename(a)}: ${es.length} entries, ${fmt(statSync(a).size)} on disk, ${fmt(es.reduce((s, [, e]) => s + e[2], 0))} unpacked, mount=${JSON.stringify(t.toc.mount ?? '')}, mode=${t.toc.mode ?? 'auto'}`);
    for (const [n, e] of es) console.log(`  ${n.padEnd(48)} ${fmt(e[2]).padStart(10)} -> ${fmt(e[1]).padStart(10)}`);
  } else if (cmd === 'extract' && a && b) {
    const p = readPack(readFileSync(a)), root = resolve(b);
    for (const n of c ? [c] : p.names) {
      const f = resolve(root, n);
      if (!f.startsWith(root + sep)) throw new Error(`unsafe entry ${n}`);
      if (existsSync(f) && !opt.force) throw new Error(`${f} exists (use --force)`);
      mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, p.get(n));
    }
  } else if (cmd === 'verify' && a) {
    const p = readPack(readFileSync(a));
    for (const n of p.names) p.get(n);
    console.log(`ok: ${p.names.length} entries`);
  } else {
    console.error('usage: pack.mjs create <dir> <out.pack.bin> [--mount=sub|none] [--mode=auto|whole|range] [--max-mb=16] [--max-entry-mb=N] [--compress=auto|none] [--keep=a,b] [--ext=.json,.bin] [--tiles=8]\n       pack.mjs list|verify <pack>\n       pack.mjs extract <pack> <dir> [name] [--force]');
    process.exit(2);
  }
}
