#!/usr/bin/env node
// Merge several character sets into one streaming set packed in a single archive.
//
// node tools/characters/common/combine.mjs out/live.pack.bin <src> [<src> ...] [--id=live] [--lods=hero,near,mid]
//      [--max=near:512,mid:256,hero:1024] [--shared=1024] [--q=86] [--tag=char:tag] [--photo=dir|dir]
// --raw skips lining the scalp under coarse hair and bridging cloth cracks.
// --dye=dir|dir (or --dye=auto for every photographic character left unrecoloured) lets characters take crowd colours on top and bottom only.
// --photo-ids=a|b marks single characters' textures as photographic.
// --auto-tags derives 'backpack' and 'skirt' from part names.
// --photo marks the textures of those source folders as photographic (TextureSet.photo).
// <src> is a set folder, optionally filtered: dir@sex=m,dir@sex=f+age=child, dir@id=a|b, dir@-id=a|b.
// A set with no characters contributes its shared props.
//
// Entries are grouped per character and level so one range request fetches a level. Textures used by
// several characters are stored once and keep up to --shared pixels.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { writePack } from '../../../scripts/assets/pack.mjs';
import { convertTexture, decodeImage } from '../../../scripts/assets/texture.mjs';
import { fmt, parseArgs } from '../../../scripts/assets/util.mjs';
import { tsLoader } from '../../eval/lib/node.mjs';

const { pos, opt } = parseArgs(process.argv.slice(2));
if (pos.length < 2) { console.error('usage: node tools/characters/common/combine.mjs <out.pack.bin | out dir> <src[@filter]> ... [--id=live] [--lods=near,mid] [--max=near:512,mid:256] [--shared=1024] [--q=86] [--tag=char:tag] [--photo=dir|dir]'); process.exit(2); }
const dst = resolve(pos[0]);
const ORDER = ['hero', 'near', 'mid', 'far'];
const lods = opt.lods ? String(opt.lods).split(',') : ORDER;
const MAX = { hero: 1024, near: 512, mid: 256, far: 128, ...Object.fromEntries(String(opt.max ?? '').split(',').filter(Boolean).map((s) => { const [k, v] = s.split(':'); return [k, Number(v)]; })) };
const SHARED = Number(opt.shared ?? 1024), q = Number(opt.q ?? 86);

const loader = await tsLoader();
const { decodeAnyMesh, encodePacked } = await loader.load('src/characters/shared/codec.ts');
const { lineScalp } = await loader.load('tools/characters/common/scalp.ts');
const { MAT, pickLod } = await loader.load('src/characters/shared/format.ts');
const { stitch } = await loader.load('src/characters/runtime/stitch.ts');
const { measureCut } = await loader.load('src/characters/runtime/standin.ts');

const out = { format: 'characters', version: 1, id: String(opt.id ?? 'live'), stream: true, sources: [], textures: {}, parts: [], characters: [] };
const files = new Map(); // name -> { data, group, lod }
const texUse = new Map(); // key -> { dir, def, users:Set, lod }
const tags = new Map();
for (const t of opt.tag ? String(opt.tag).split(',') : []) { const [id, tag] = t.split(':'); tags.set(id, [...(tags.get(id) ?? []), tag]); }

function filter(spec) {
  if (!spec) return () => true;
  const tests = spec.split('+').map((s) => { const neg = s[0] === '-', [k, v] = s.replace(/^-/, '').split('='), vals = v.split('|'); return (c) => vals.includes(String(c[k])) !== neg; });
  return (c) => tests.every((t) => t(c));
}
const dye = new Set(opt.dye ? String(opt.dye).split(/[|,]/) : []);
const photoIds = new Set(opt['photo-ids'] ? String(opt['photo-ids']).split(/[|,]/) : []);
const photo = new Set(opt.photo ? String(opt.photo).split(/[|,]/).map((s) => s) : []);
const round = (v) => Math.round(v * 100) / 100;

for (const arg of pos.slice(1)) {
  const at = arg.lastIndexOf('@'), dir = resolve(at > 0 ? arg.slice(0, at) : arg), keep = filter(at > 0 ? arg.slice(at + 1) : '');
  const set = JSON.parse(readFileSync(join(dir, 'set.json'), 'utf8'));
  if (photo.has(basename(dir)) || photo.has(set.id)) for (const t of Object.values(set.textures)) t.photo ??= true;
  // Two rounds of one source may share an id.
  for (let k = 2, id0 = set.id; out.sources.some((s) => s.id === set.id); k++) set.id = `${id0}${k}`;
  const pre = `${set.id}/`, pid = (id) => `${set.id}.${id}`;
  const parts = new Map(set.parts.map((p) => [p.id, p]));
  const chars = set.characters.filter(keep);
  const lit = new Set();
  for (const c of chars) if (photoIds.has(c.id)) { lit.add(c.id); for (const id of c.parts) for (const l of Object.values(parts.get(id)?.lods ?? {})) if (set.textures[l.tex]) set.textures[l.tex].photo ??= true; }
  const owned = new Set(set.characters.flatMap((c) => c.parts));
  const users = new Map();
  for (const c of chars) for (const id of c.parts) users.set(id, [...(users.get(id) ?? []), c.id]);
  for (const p of set.parts) if (p.prop && !owned.has(p.id)) users.set(p.id, ['props', 'props']);
  out.sources.push({ id: set.id, characters: chars.map((c) => c.id) });

  const decoded = new Map();
  for (const [id, who] of users) {
    const p = structuredClone(parts.get(id));
    if (!p) { console.warn(`${set.id}: missing part ${id}`); continue; }
    const group = who.length > 1 ? `${set.id}-shared` : who[0];
    p.id = pid(id);
    const have = ORDER.filter((l) => p.lods[l]);
    for (const l of have) {
      const L = p.lods[l];
      // Keep a level outside the filter only when nothing inside it exists.
      if (!lods.includes(l) && (have.some((h) => lods.includes(h)) || l !== have[have.length - 1])) { delete p.lods[l]; continue; }
      const name = pre + L.mesh;
      if (!files.has(name)) {
        const b = readFileSync(join(dir, L.mesh));
        const m = await decodeAnyMesh(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
        decoded.set(name, m); L.tris = m.index.length / 3;
        files.set(name, { data: Buffer.from(await encodePacked(m)), group, lod: l, mesh: m });
      } else L.tris = decoded.get(name).index.length / 3;
      L.mesh = name;
      const key = `${set.id}.${L.tex}`;
      const u = texUse.get(key) ?? { dir, pre, def: set.textures[L.tex], users: new Set(), lod: l };
      for (const w of who) u.users.add(w);
      if (ORDER.indexOf(l) < ORDER.indexOf(u.lod)) u.lod = l;
      texUse.set(key, u); L.tex = key;
    }
    out.parts.push(p);
  }
  for (const c0 of chars) {
    const c = structuredClone(c0);
    c.parts = c.parts.map(pid);
    const mine = out.parts.filter((p) => c.parts.includes(p.id) && !p.prop);
    const ms = mine.map((p) => { const l = [...ORDER].reverse().find((k) => p.lods[k]); return l && decoded.get(p.lods[l].mesh); }).filter(Boolean);
    const cut = measureCut(ms);
    c.cut = { sleeve: round(cut.sleeve), legs: round(cut.legs), hair: round(cut.hair) };
    c.source = set.id;
    const auto = opt.dye === 'auto' && !c.recolor && lit.has(c.id) && mine.some((q) => q.tintBase?.top);
    if (auto || dye.has(basename(dir))) { c.recolor = true; c.recolorOnly = ['top', 'bottom']; }
    if (opt['auto-tags']) {
      const add = (t) => { c.tags = [...new Set([...(c.tags ?? []), t])]; };
      if (mine.some((q) => /rucksack|backpack|daypack/.test(q.id))) add('backpack');
      if (mine.some((q) => q.slot === 'bottom' && /skirt/.test(q.id))) add('skirt');
    }
    if (tags.has(c.id)) c.tags = [...new Set([...(c.tags ?? []), ...tags.get(c.id)])];
    if (out.characters.some((o) => o.id === c.id)) c.id = pid(c.id);
    out.characters.push(c);
  }
}

// Line the scalp under coarse hair and head coverings.
if (!opt.raw) {
  const images = new Map();
  const image = (key) => {
    const u = texUse.get(key), f = join(u.dir, u.def.albedo);
    if (!images.has(f)) { let im = null; try { im = decodeImage(readFileSync(f)); } catch { /* ktx2 and the like */ } images.set(f, im); }
    return images.get(f);
  };
  const byId = new Map(out.parts.map((p) => [p.id, p]));
  const count = (m, mat) => { let n = 0; for (let i = 0; i < m.count; i++) if (m.info[i * 4] === mat && m.position[i * 3 + 1] > 1.6) n++; return n; };
  const done = new Set();
  for (const c of out.characters) for (const lod of ['near', 'mid', 'far']) {
    const ps = c.parts.map((id) => byId.get(id)).filter((p) => p && !p.prop && p.lods[lod]);
    const list = ps.map((p) => ({ p, l: p.lods[lod], f: files.get(p.lods[lod].mesh) }));
    for (const mat of [MAT.hair, MAT.cloth]) {
      const top = list.map((e) => ({ e, n: count(e.f.mesh, mat) })).sort((a, b) => b.n - a.n)[0];
      if (!top || top.n < 8) continue;
      const def = texUse.get(top.e.l.tex).def, cut = def.alphaTest ?? 0;
      if ((mat === MAT.hair && !cut) || (mat === MAT.cloth && !c.tags?.some((t) => t === 'scarf' || t === 'tudung'))) continue;
      const tex = image(top.e.l.tex); if (!tex) continue;
      const cover = { mesh: top.e.f.mesh, tex, cut };
      const g = pickLod(top.e.p, 'hero');
      const guide = g && g !== top.e.l && mat === MAT.hair ? { mesh: files.get(g.mesh).mesh, tex, cut } : cover;
      const skins = list.filter((e) => count(e.f.mesh, MAT.skin) > 0);
      // Meshes several characters share stay as authored.
      if ([top.e, ...skins].some((e) => e.f.group.endsWith('-shared') || done.has(e.l.mesh))) break;
      const n = lineScalp(cover, skins.map((e) => e.f.mesh), mat, (lod === 'near' ? 0.004 : 0.01) * (mat === MAT.cloth ? 1.6 : 1), guide, (def.doubleSided ? 0.012 : 0) + (lod === 'near' ? 0 : 0.006));
      if (!n) continue;
      top.e.f.mesh = cover.mesh;
      for (const e of new Set([top.e, ...skins])) { e.l.tris = e.f.mesh.index.length / 3; e.f.data = Buffer.from(await encodePacked(e.f.mesh)); done.add(e.l.mesh); }
      console.log(`${c.id} ${lod}: lined ${n} scalp triangles`);
      break;
    }
  }
}

// Bridge cloth cracks here so streaming doesn't pay for it.
if (!opt.raw) {
  const sewn = new Set();
  for (const p of out.parts) {
    if (p.stitched) continue;
    p.stitched = true;
    if (p.prop || p.slot === 'hair' || p.slot === 'acc') continue;
    for (const l of Object.values(p.lods)) {
      if (texUse.get(l.tex).def.doubleSided) continue;
      const f = files.get(l.mesh);
      if (!sewn.has(l.mesh)) { sewn.add(l.mesh); const m = stitch(f.mesh); if (m !== f.mesh) { f.mesh = m; f.data = Buffer.from(await encodePacked(m)); } }
      l.tris = f.mesh.index.length / 3;
    }
  }
}

// A file several texture sets share is stored once.
const KIND = { albedo: 'color', normal: 'normal', orm: 'linear' };
const img = new Map();
for (const u of texUse.values()) for (const k of Object.keys(KIND)) {
  const f = u.def[k]; if (!f) continue;
  const name = u.pre + f, shared = u.users.size > 1;
  const e = img.get(name) ?? { src: join(u.dir, f), kind: KIND[k], max: 0, users: new Set(), lod: u.lod };
  e.max = Math.max(e.max, shared ? (u.users.has('props') ? 128 : SHARED) : MAX[u.lod]);
  for (const w of u.users) e.users.add(w);
  if (ORDER.indexOf(u.lod) < ORDER.indexOf(e.lod)) e.lod = u.lod;
  img.set(name, e);
}
const final = new Map();
for (const [name, e] of img) {
  const b = readFileSync(e.src);
  let n = name, data = b;
  try {
    const d = decodeImage(b), big = Math.max(d.width, d.height) > e.max;
    if (big || !/\.webp$/i.test(name)) {
      const w = convertTexture(b, 'webp', { kind: e.kind, q: e.kind === 'color' ? q : Math.max(q, 90), max: e.max });
      if (big || w.length < b.length) { n = name.replace(/\.\w+$/, '.webp'); data = w; }
    }
  } catch (err) { console.warn(`kept ${name}: ${err.message}`); }
  final.set(name, n);
  files.set(n, { data, group: e.users.size > 1 ? `${name.split('/')[0]}-shared` : [...e.users][0], lod: e.lod });
}
for (const [key, u] of texUse) {
  const t = { ...u.def };
  for (const k of Object.keys(KIND)) if (t[k]) t[k] = final.get(u.pre + t[k]);
  if (u.users.size > 1 && !u.users.has('props')) t.shared = true;
  out.textures[key] = t;
}

// Coarse levels first, shared data ahead of each level's characters.
const rank = (f) => (f.group.endsWith('-shared') ? 0 : 100) + (3 - ORDER.indexOf(f.lod));
const list = [...files].sort((a, b) => rank(a[1]) - rank(b[1]) || a[1].group.localeCompare(b[1].group)).map(([name, f]) => ({ name, data: f.data }));
list.unshift({ name: 'set.json', data: Buffer.from(JSON.stringify(out)) });
if (dst.endsWith('.pack.bin')) {
  mkdirSync(dirname(dst), { recursive: true });
  const pack = writePack(list, { mount: null, mode: 'range' });
  writeFileSync(dst, pack);
  console.log(`${out.characters.length} characters, ${list.length} entries, ${fmt(pack.length)}: ${dst}`);
} else for (const f of list) { mkdirSync(dirname(join(dst, f.name)), { recursive: true }); writeFileSync(join(dst, f.name), f.data); }
const per = {};
for (const f of files.values()) per[f.lod] = (per[f.lod] ?? 0) + f.data.length;
console.log(Object.entries(per).map(([k, v]) => `${k} ${fmt(v)}`).join(', '));
await loader.close();
