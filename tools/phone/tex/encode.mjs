#!/usr/bin/env node
// Encode phone textures to Basis Universal KTX2 with mipmaps.
//   node encode.mjs <file|dir>... [--out=DIR] [options]
// Dependencies (a wasm Basis encoder and sharp) install themselves once into a cache folder.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, homedir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const DEPS = { 'ktx2-encoder': '0.6.0', sharp: '0.34.5' };
const HOME = process.env.PHONE_TEX_HOME || join(homedir(), '.cache', 'phone-tex-1');
const IMG = /\.(png|jpe?g|webp)$/i;

const HELP = `usage: node encode.mjs <file|dir>... [options]
Writes x.ktx2 beside each x.png / x.jpg / x.webp (or under --out).

  --out=DIR        output folder, mirroring the input layout
  --codec=auto|etc1s|uastc   auto: etc1s for colour, uastc for normal/linear/hq
  --kind=auto|color|linear|normal   auto guesses from the file name
  --q=1..255       ETC1S quality (default 160)
  --rdo=N          UASTC rate-distortion lambda, higher is smaller (default 1.5, 0 = off)
  --max=N          longest edge (default 512, or 2048 when the name contains "atlas")
  --size=WxH       force exact dimensions
  --no-mips        skip mipmaps
  --flip           bake a vertical flip into the file
  --no-alpha       drop the alpha channel
  --rules=FILE     JSON {"*facade*": {"codec":"uastc","max":1024}, ...} per-file overrides
  --drop           delete each source image after it encoded successfully
  --keep=DIR       move each source image there after it encoded successfully
  --force          re-encode even when the .ktx2 is newer than its source
  --jobs=N         parallel encoders
  --array=OUT.ktx2 pack all inputs, in name order, into one texture array (same size for every layer)
  --setup          only install the dependencies

A .glb given as input has its embedded textures re-encoded as KTX2 (KHR_texture_basisu).
It is rewritten in place unless --out is given.`;

function setup() {
  const stamp = join(HOME, 'ready');
  if (existsSync(stamp)) return;
  const tmp = `${HOME}.tmp${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  writeFileSync(join(tmp, 'package.json'), JSON.stringify({ name: 'phone-tex', private: true, type: 'module', dependencies: DEPS }));
  console.error(`installing encoder into ${HOME} ...`);
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: tmp, stdio: ['ignore', 'inherit', 'inherit'] });
  writeFileSync(join(tmp, 'ready'), '1');
  if (existsSync(stamp)) { rmSync(tmp, { recursive: true, force: true }); return; }
  rmSync(HOME, { recursive: true, force: true });
  renameSync(tmp, HOME);
}

async function deps() {
  const req = createRequire(join(HOME, 'package.json'));
  const sharp = req('sharp');
  sharp.cache(false);
  const mod = (f) => import(pathToFileURL(join(HOME, 'node_modules/ktx2-encoder/dist', f)).href);
  const { encodeToKTX2 } = await mod('node/index.js');
  const core = { module: async () => (await mod('node/NodeBasisEncoder.js')).nodeEncoder.init(), apply: (await mod('applyInputOptions.js')).applyInputOptions };
  return { sharp, encodeToKTX2, core };
}

export function guessKind(name) {
  const n = basename(name).replace(IMG, '').toLowerCase();
  if (/(^|[_.\-\s])(normal|normals|nrm|nor|norm|normalgl|normal_gl|n)($|[_.\-\s])/.test(n) || /normal/.test(n)) return 'normal';
  if (/(^|[_.\-\s])(rough|roughness|metal|metallic|metalness|arm|orm|rma|mra|mask|masks|ao|occlusion|height|disp|displacement|data|linear|noise|lut|splat|weights)($|[_.\-\s])/.test(n)) return 'linear';
  return 'color';
}
const guessHQ = (name) => /(^|[_.\-])(hq|uastc)($|[_.\-])/i.test(basename(name));

const four = (n) => Math.max(4, Math.round(n / 4) * 4);
function target(w, h, o) {
  if (o.size) { const [a, b] = String(o.size).split('x').map(Number); return [four(a), four(b)]; }
  const s = Math.min(1, o.max / Math.max(w, h));
  const cap = Math.max(4, Math.floor(o.max / 4) * 4);
  return [Math.min(cap, four(w * s)), Math.min(cap, four(h * s))];
}

async function decode(sharp, input, o) {
  const meta = await sharp(input).metadata();
  const [w, h] = target(meta.width, meta.height, o);
  const open = () => sharp(input, { limitInputPixels: false });
  const resized = w !== meta.width || h !== meta.height;
  const fit = (s) => (resized ? s.resize(w, h, { fit: 'fill', kernel: 'lanczos3' }) : s);
  const raw = (s) => s.raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
  let px;
  if (o.kind !== 'color' && meta.hasAlpha && resized) {
    // Packed data: resize colour and alpha apart so alpha never premultiplies the other channels.
    const rgb = (await raw(fit(open().removeAlpha().toColourspace('srgb')))).data;
    const a = (await raw(fit(open().extractChannel(meta.channels - 1)))).data;
    px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { px[i * 4] = rgb[i * 3]; px[i * 4 + 1] = rgb[i * 3 + 1]; px[i * 4 + 2] = rgb[i * 3 + 2]; px[i * 4 + 3] = a[i]; }
  } else {
    const { data, info } = await raw(fit(open().toColourspace('srgb').ensureAlpha()));
    if (info.channels !== 4) throw new Error(`expected 4 channels, got ${info.channels}`);
    px = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  let alpha = false;
  if (o.noAlpha) for (let i = 3; i < px.length; i += 4) px[i] = 255;
  else for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { alpha = true; break; }
  return { data: px, width: w, height: h, alpha };
}

function settings(name, o) {
  const color = o.kind === 'color';
  const uastc = o.codec === 'uastc' || (o.codec === 'auto' && (!color || guessHQ(name)));
  return {
    uastc,
    opts: {
      isUASTC: uastc, isKTX2File: true, generateMipmap: !o.noMips, isYFlip: !!o.flip,
      isPerceptual: color, isSetKTX2SRGBTransferFunc: color, isNormalMap: o.kind === 'normal',
      qualityLevel: o.q, compressionLevel: 2, needSupercompression: true,
      enableRDO: uastc && o.rdo > 0, rdoQualityLevel: o.rdo > 0 ? o.rdo : 1, uastcLDRQualityLevel: 2,
    },
  };
}

async function encodeImage({ sharp, encodeToKTX2 }, input, name, o) {
  const img = await decode(sharp, input, o), { uastc, opts } = settings(name, o);
  const out = await encodeToKTX2(new Uint8Array(1), { ...opts, imageDecoder: async () => img });
  const v = new DataView(out.buffer, out.byteOffset, out.byteLength);
  if (out.byteLength < 80 || v.getUint32(12, true) !== 0) throw new Error('encoder did not produce Basis KTX2');
  return { out, w: img.width, h: img.height, levels: v.getUint32(40, true), codec: uastc ? 'uastc' : 'etc1s', kind: o.kind, alpha: img.alpha };
}

async function encodeArray({ sharp, core }, job) {
  const { srcs, dst, o } = job;
  let inBytes = 0, size = o.size;
  const imgs = [];
  for (const f of srcs) {
    const input = readFileSync(f); inBytes += input.length;
    const img = await decode(sharp, input, { ...o, size });
    size ??= `${img.width}x${img.height}`;
    imgs.push(img);
  }
  const { uastc, opts } = settings(dst, o);
  const m = await core.module();
  const enc = new m.BasisEncoder();
  let out;
  try {
    core.apply(opts, enc);
    enc.setTexType(1);
    imgs.forEach((img, i) => { if (enc.setSliceSourceImage(i, img.data, img.width, img.height, 0) === false) throw new Error(`layer ${i} rejected`); });
    const { width: w, height: h } = imgs[0];
    const buf = new Uint8Array(Math.ceil(w * h * imgs.length * 2) + (1 << 20));
    const n = enc.encode(buf);
    if (!(n > 0)) throw new Error('array encoding failed');
    out = buf.slice(0, n);
  } finally { enc.delete(); }
  const v = new DataView(out.buffer, out.byteOffset, out.byteLength);
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, out);
  return { src: dst, dst, inBytes, outBytes: out.byteLength, w: imgs[0].width, h: imgs[0].height, layers: imgs.length, levels: v.getUint32(40, true), codec: uastc ? 'uastc' : 'etc1s', kind: o.kind, alpha: imgs.some((i) => i.alpha) };
}

const pad4 = (n) => (n + 3) & ~3;
const BASISU = 'KHR_texture_basisu';
const srcOf = (t) => t.extensions?.EXT_texture_webp?.source ?? t.extensions?.EXT_texture_avif?.source ?? t.source;

async function encodeGlb(d, { src, dst, o }) {
  const file = readFileSync(src);
  if (file.readUInt32LE(0) !== 0x46546c67) throw new Error('not a .glb');
  const jl = file.readUInt32LE(12), json = JSON.parse(file.toString('utf8', 20, 20 + jl));
  const bin = 28 + jl <= file.length ? file.subarray(28 + jl, 28 + jl + file.readUInt32LE(20 + jl)) : Buffer.alloc(0);
  const roles = new Map();
  const visit = (x, key) => {
    if (!x || typeof x !== 'object') return;
    if (/Texture$/.test(key ?? '') && typeof x.index === 'number') {
      const t = json.textures?.[x.index], i = t && srcOf(t);
      if (i !== undefined) roles.set(i, /normal/i.test(key) ? 'normal' : /baseColor|emissive|diffuse|sheenColor|specularColor/i.test(key) ? 'color' : 'linear');
    }
    for (const [k, v] of Object.entries(x)) visit(v, k);
  };
  visit(json.materials, '');
  const repl = new Map(), done = new Set();
  let gpu = 0;
  for (const [i, im] of (json.images ?? []).entries()) {
    if (im.bufferView === undefined || im.mimeType === 'image/ktx2') continue;
    const v = json.bufferViews[im.bufferView];
    if (v.buffer !== 0) continue;
    const name = im.name || `image${i}`;
    const kind = o.kind !== 'auto' ? o.kind : roles.get(i) ?? guessKind(name);
    const r = await encodeImage(d, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), name, { ...o, kind, flip: false, max: o.max || (/atlas/i.test(name) ? 2048 : 512) });
    repl.set(im.bufferView, Buffer.from(r.out));
    gpu += r.w * r.h * (r.levels > 1 ? 4 / 3 : 1);
    im.mimeType = 'image/ktx2'; done.add(i);
  }
  for (const t of json.textures ?? []) {
    const i = srcOf(t);
    if (!done.has(i)) continue;
    delete t.source;
    t.extensions = { ...t.extensions, [BASISU]: { source: i } };
    delete t.extensions.EXT_texture_webp; delete t.extensions.EXT_texture_avif;
  }
  if (done.size) {
    const still = new Set((json.textures ?? []).flatMap((t) => Object.keys(t.extensions ?? {})));
    for (const k of ['extensionsUsed', 'extensionsRequired']) json[k] = [...(json[k] ?? []).filter((e) => !/^EXT_texture_(webp|avif)$/.test(e) || still.has(e)), BASISU].filter((e, i, a) => a.indexOf(e) === i);
  }
  // Repack buffer 0, including the compressed ranges of meshopt views.
  const parts = []; let at = 0;
  const put = (range, data) => {
    const off = range.byteOffset ?? 0, b = data ?? bin.subarray(off, off + range.byteLength);
    range.byteOffset = at; range.byteLength = b.length;
    parts.push(b, Buffer.alloc(pad4(b.length) - b.length)); at += pad4(b.length);
  };
  (json.bufferViews ?? []).forEach((v, i) => {
    const mo = v.extensions?.EXT_meshopt_compression ?? v.extensions?.KHR_meshopt_compression;
    if (mo && mo.buffer === 0) put(mo);
    if (v.buffer === 0) put(v, repl.get(i));
  });
  if (json.buffers?.[0]) json.buffers[0].byteLength = at;
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc(pad4(js.length) - js.length, 0x20)]);
  const h = Buffer.alloc(20), h2 = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + at, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  h2.writeUInt32LE(at, 0); h2.writeUInt32LE(0x004e4942, 4);
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, Buffer.concat([h, js, h2, ...parts]));
  return { src, dst, inBytes: file.length, outBytes: 28 + js.length + at, glb: done.size, gpu };
}

async function encodeOne(d, job) {
  if (job.srcs) return encodeArray(d, job);
  if (job.glb) return encodeGlb(d, job);
  const { src, dst, o } = job;
  const input = readFileSync(src);
  const { out, ...r } = await encodeImage(d, input, src, o);
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, out);
  return { src, dst, inBytes: input.length, outBytes: out.byteLength, ...r };
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (IMG.test(e.name)) out.push(p);
  }
  return out;
}

const glob = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
const kb = (n) => `${(n / 1024).toFixed(n < 10240 ? 1 : 0)}K`;

async function main(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const [k, ...rest] = a.slice(2).split('=');
    const flag = ['no-mips', 'flip', 'no-alpha', 'drop', 'force', 'setup', 'help'].includes(k);
    opt[k] = rest.length ? rest.join('=') : flag ? true : argv[++i];
  }
  if (opt.help || (!pos.length && !opt.setup)) { console.log(HELP); process.exit(opt.help ? 0 : 2); }
  setup();
  if (opt.setup && !pos.length) { console.log(`encoder ready in ${HOME}`); return; }
  const known = ['out', 'codec', 'kind', 'q', 'rdo', 'max', 'size', 'no-mips', 'flip', 'no-alpha', 'rules', 'drop', 'keep', 'force', 'jobs', 'setup', 'array'];
  for (const k of Object.keys(opt)) if (!known.includes(k)) throw new Error(`unknown option --${k}\n${HELP}`);
  const rules = opt.rules ? Object.entries(JSON.parse(readFileSync(opt.rules, 'utf8'))).map(([g, r]) => [glob(g), r]) : [];
  const base = {
    codec: opt.codec ?? 'auto', kind: opt.kind ?? 'auto', q: Number(opt.q ?? 160), rdo: Number(opt.rdo ?? 1.5),
    max: opt.max ? Number(opt.max) : 0, size: opt.size, noMips: !!opt['no-mips'], flip: !!opt.flip, noAlpha: !!opt['no-alpha'],
  };
  const jobs = [], seen = new Map();
  let skipped = 0;
  const finish = (j) => {
    if (opt.keep) {
      const to = join(resolve(opt.keep), j.rel);
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, readFileSync(j.src));
      rmSync(j.src);
    } else if (opt.drop) rmSync(j.src);
  };
  const settle = (o, name) => {
    if (!['auto', 'etc1s', 'uastc'].includes(o.codec)) throw new Error(`bad codec ${o.codec}`);
    if (!['auto', 'color', 'linear', 'normal'].includes(o.kind)) throw new Error(`bad kind ${o.kind}`);
    if (o.kind === 'auto') o.kind = guessKind(name);
    if (!o.max) o.max = /atlas/i.test(name) ? 2048 : 512;
    return o;
  };
  if (opt.array) {
    const srcs = pos.flatMap((p) => { const abs = resolve(p); return statSync(abs).isDirectory() ? walk(abs).sort() : [abs]; });
    if (srcs.length < 2) throw new Error('--array needs at least two images');
    const dst = resolve(opt.array);
    jobs.push({ srcs, src: dst, dst, rel: basename(dst), o: settle({ ...base }, dst), whole: true });
    pos.length = 0;
  }
  for (const p of pos) {
    const abs = resolve(p), dir = statSync(abs).isDirectory();
    if (!dir && /\.glb$/i.test(abs)) {
      const rel = basename(abs);
      jobs.push({ glb: true, whole: true, src: abs, dst: opt.out ? join(resolve(opt.out), rel) : abs, rel, o: { ...base } });
      continue;
    }
    for (const src of dir ? walk(abs).sort() : [abs]) {
      const rel = dir ? relative(abs, src) : basename(src);
      const dst = (opt.out ? join(resolve(opt.out), rel) : src).replace(IMG, '.ktx2');
      if (extname(dst) !== '.ktx2') throw new Error(`${src}: not a png/jpg/webp`);
      if (seen.has(dst)) throw new Error(`${seen.get(dst)} and ${src} would both write ${dst}`);
      seen.set(dst, src);
      const o = { ...base };
      for (const [re, r] of rules) if (re.test(rel)) Object.assign(o, r);
      if (o.skip) continue;
      settle(o, rel);
      const j = { src, dst, rel, o };
      if (!opt.force && existsSync(dst) && statSync(dst).mtimeMs >= statSync(src).mtimeMs) { skipped++; finish(j); continue; }
      jobs.push(j);
    }
  }
  let inB = 0, outB = 0, gpu = 0, failed = 0;
  const report = (j, r, err) => {
    if (err) { failed++; console.error(`FAILED ${j.src}: ${err}`); return; }
    inB += r.inBytes; outB += r.outBytes;
    if (r.glb !== undefined) { gpu += r.gpu; console.log(`${j.rel} ${kb(r.inBytes)} -> ${kb(r.outBytes)}  ${r.glb} embedded textures encoded`); return; }
    gpu += r.w * r.h * (r.layers ?? 1) * (r.levels > 1 ? 4 / 3 : 1);
    console.log(`${j.rel} ${kb(r.inBytes)} -> ${kb(r.outBytes)}  ${r.w}x${r.h}${r.layers ? `x${r.layers}` : ''} ${r.codec} ${r.kind}${r.alpha ? ' alpha' : ''} mips=${r.levels}`);
    if (!j.whole) finish(j);
  };
  const n = Math.max(1, Math.min(jobs.length, Number(opt.jobs) || Math.min(4, availableParallelism())));
  if (jobs.length) {
    const queue = [...jobs];
    await Promise.all(Array.from({ length: n }, () => new Promise((ok, fail) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { phoneTex: true }, stdout: true, stderr: true });
      // The wasm encoder is chatty; keep its log only for failures.
      let log = '';
      for (const s of [w.stdout, w.stderr]) s.on('data', (c) => { log = (log + c).slice(-2000); });
      let cur;
      const next = () => { cur = queue.shift(); if (cur) w.postMessage(cur); else { w.terminate(); ok(); } };
      w.on('message', (m) => { report(cur, m.r, m.err && `${m.err}\n${log}`); log = ''; next(); });
      w.on('error', fail);
      next();
    })));
  }
  console.log(`${jobs.length - failed} encoded, ${skipped} up to date, ${failed} failed. ${kb(inB)} -> ${kb(outB)} download, ~${kb(gpu)} on GPU`);
  if (failed) process.exitCode = 1;
}

if (!isMainThread && workerData?.phoneTex) {
  const d = await deps();
  parentPort.on('message', async (j) => {
    try { parentPort.postMessage({ r: await encodeOne(d, j) }); } catch (e) { parentPort.postMessage({ err: e.message || String(e) }); }
  });
} else {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message || e); process.exit(1); });
}
