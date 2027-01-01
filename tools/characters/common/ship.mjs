#!/usr/bin/env node
// Turn a loose character set into its shipping form: compressed meshes, WebP textures, optionally one archive.
//   node tools/characters/common/ship.mjs <set dir> <out dir | out/<name>.pack.bin> [--max=2048] [--q=88] [--lods=near,mid] [--keep-textures] [--id=name] [--tuck] [--tag=char:tag]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { writePack } from '../../../scripts/assets/pack.mjs';
import { convertTexture } from '../../../scripts/assets/texture.mjs';
import { fmt, parseArgs } from '../../../scripts/assets/util.mjs';
import { tsLoader } from '../../eval/lib/node.mjs';

const { pos, opt } = parseArgs(process.argv.slice(2));
if (pos.length < 2) { console.error('usage: node tools/characters/common/ship.mjs <set dir> <out dir | name.pack.bin> [--max=2048] [--q=88] [--lods=near,mid] [--keep-textures] [--id=name]'); process.exit(2); }
const [src, dst] = pos.map((p) => resolve(p));
if (src === dst) { console.error('choose a different output folder'); process.exit(2); }
const max = Number(opt.max ?? 2048), q = Number(opt.q ?? 88), lods = opt.lods ? String(opt.lods).split(',') : null;

const loader = await tsLoader();
const { decodeAnyMesh, encodePacked } = await loader.load('src/characters/shared/codec.ts');
const { tuck } = await loader.load('tools/characters/common/tuck.ts');
const set = JSON.parse(readFileSync(join(src, 'set.json'), 'utf8'));
const files = new Map(), done = new Map();
let before = 0, after = 0;
const put = (name, data) => { files.set(name, Buffer.from(data)); after += data.byteLength; };

const used = new Set();
for (const part of set.parts) {
  for (const [lod, l] of Object.entries(part.lods)) {
    if (lods && !lods.includes(lod)) { delete part.lods[lod]; continue; }
    used.add(l.tex);
    if (files.has(l.mesh)) continue;
    const b = readFileSync(join(src, l.mesh)); before += b.length;
    const m = await decodeAnyMesh(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    if (opt.tuck && lod !== 'hero') { const n = tuck(m, lod === 'near' ? 0.006 : 0.012); if (n) console.log(`${l.mesh}: tucked ${n} vertices`); }
    l.tris = m.index.length / 3;
    put(l.mesh, await encodePacked(m));
  }
}
set.parts = set.parts.filter((p) => Object.keys(p.lods).length);

const KIND = { albedo: 'color', normal: 'normal', orm: 'linear' };
for (const [key, t] of Object.entries(set.textures)) {
  if (!used.has(key)) { delete set.textures[key]; continue; }
  for (const k of Object.keys(KIND)) {
    const f = t[k];
    if (!f) continue;
    if (!done.has(f)) {
      const b = readFileSync(join(src, f)); before += b.length;
      let name = f, data = b;
      if (!opt['keep-textures']) {
        try {
          const w = convertTexture(b, 'webp', { kind: KIND[k], q: k === 'albedo' ? q : Math.max(q, 90), max });
          if (w.length < b.length) { name = f.replace(/\.\w+$/, '.webp'); data = w; }
        } catch (e) { console.warn(`kept ${f}: ${e.message}`); }
      }
      put(name, data); done.set(f, name);
    }
    t[k] = done.get(f);
  }
}
if (opt.id) set.id = String(opt.id);
for (const t of opt.tag ? String(opt.tag).split(',') : []) {
  const [id, tag] = t.split(':'), c = set.characters.find((q) => q.id === id);
  if (c) c.tags = [...new Set([...(c.tags ?? []), tag])];
}
put('set.json', Buffer.from(JSON.stringify(set)));
if (dst.endsWith('.pack.bin')) {
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, writePack([...files].map(([name, data]) => ({ name, data })), { mount: null, mode: 'range' }));
} else for (const [n, d] of files) { mkdirSync(dirname(join(dst, n)), { recursive: true }); writeFileSync(join(dst, n), d); }
console.log(`${fmt(before)} -> ${fmt(after)} in ${files.size} files: ${dst}`);
await loader.close();
