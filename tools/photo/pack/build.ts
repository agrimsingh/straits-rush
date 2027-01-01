// Turns candidate folders of one stretch into a pack: tiles, WebP levels and placement for streaming.
import fs from 'node:fs';
import path from 'node:path';
import { writePack } from '../../../scripts/assets/pack.mjs';
import { LAYERS, STRETCHES, type BodySet, type FigureSet, type LayerId, type Manifest, type Rect, type Stretch, type StripSurface, type Surface, type V3, type WallSurface } from '../../../src/world/lookdev/photo/core/api';
import { codecOf, coverSpots, gpuBytes, signature, type Level, type PackedTex, type PackIndex, type TexKind } from '../../../src/world/lookdev/photo/pack/format';
import { blockSize, halve, hasAlpha, resample, type Img } from '../../../src/world/lookdev/photo/pack/pixels';
import { canWebp, decode, deep, encodeFile } from './image';

export interface Route { point(s: number, lateral: number): V3; edge(s: number, side: 1 | -1): number }
export interface Candidate { layer: LayerId; name: string; dir: string }
export interface BuildOpts {
  /** WebP quality of colour. */
  q?: number;
  /** Longest side of a strip tile in pixels. */
  tile?: number;
  /** Longest strip tile in metres. */
  tileM?: number;
  /** Most texels per metre kept. */
  maxDensity?: number;
  keepNames?: boolean;
  /** Shared guide files to carry, such as objects.json. */
  guides?: Record<string, Buffer>;
  /** Whether a candidate has custom drawing code. */
  custom?(c: Candidate): boolean;
  log?(m: string): void;
}
export interface Built { buf: Buffer; index: PackIndex; report: Report }
export interface Report { source: number; packed: number; textures: number; split: number; kept: number; gpuRaw: number; gpuFull: number; gpuFloor: number }

const IMAGE = /\.(png|webp|jpe?g)$/i;
const SKIP = /(^|\/)(\.|gen\.jsonl$|Thumbs\.db$)|(~|\.tmp|\.bak|\.psd|\.blend1?)$/;
const MAPS = ['tex', 'normal', 'rough', 'alpha', 'sunvis'] as const;
const FULL: Rect = [0, 0, 1, 1];
const norm = (f: string) => path.posix.normalize(f.replace(/\\/g, '/'));
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Per-candidate overrides in `extra.pack`. */
interface Hints { keep?: boolean | string[]; raw?: boolean | string[]; lossy?: boolean | string[]; split?: boolean; q?: number }
/** Data maps stored lossless unless `extra.pack.lossy` says otherwise. */
const EXACT = new Set(['normal', 'depth', 'ao', 'height']);
const hinted = (h: boolean | string[] | undefined, f: string) => h === true || (Array.isArray(h) && h.some((x) => norm(x) === f));

export function walk(dir: string, pre = ''): string[] {
  return fs.readdirSync(path.join(dir, pre), { withFileTypes: true }).flatMap((e) => {
    const f = pre + e.name;
    return e.isDirectory() ? walk(dir, f + '/') : [f];
  }).sort();
}

export function candidates(base: string): Candidate[] {
  const out: Candidate[] = [];
  for (const layer of LAYERS) {
    const d = path.join(base, layer);
    if (!fs.existsSync(d)) continue;
    for (const name of fs.readdirSync(d).sort()) if (fs.existsSync(path.join(d, name, 'layer.json'))) out.push({ layer, name, dir: path.join(d, name) });
  }
  return out;
}

const PREFIX: Record<string, string> = { 'marina-night': 'marina', 'skyline-glide': 'glide', 'chinatown-sprint': 'chinatown' };
export const stretchId = (track: string, s0: number) => `${PREFIX[track] ?? track.split('-')[0]}-${String(Math.trunc(s0)).padStart(4, '0')}`;

/** Choose what goes in: named candidates, then earlier choices, then the first of each layer. */
export function choose(have: Candidate[], want: string, before: PackIndex['use'] = {}, o: { all?: boolean; only?: boolean } = {}) {
  const named = new Map<string, string[]>();
  for (const x of want.split(',').filter(Boolean)) {
    const [l, n] = x.split('=');
    if (!l || !n || !LAYERS.includes(l as LayerId)) throw new Error(`bad --use entry ${x}`);
    named.set(l, [...(named.get(l) ?? []), ...n.split('+')]);
  }
  const list: Candidate[] = [], use: PackIndex['use'] = {};
  for (const l of LAYERS) {
    const mine = have.filter((c) => c.layer === l), ask = named.get(l);
    if (ask?.[0] === '0' || (o.only && !ask)) continue;
    for (const n of ask ?? []) if (!mine.some((c) => c.name === n)) throw new Error(`no candidate ${l}/${n} (have ${mine.map((c) => c.name).join(', ') || 'none'})`);
    if (!mine.length) continue;
    const pick = ask ?? [mine.find((c) => c.name === before[l])?.name ?? mine[0]!.name];
    use[l] = pick[0];
    list.push(...mine.filter((c) => o.all || pick.includes(c.name)));
  }
  return { list, use };
}

/** Finds candidates that a `*.photo.ts` under `root` draws with its own code. */
export function customBuilders(root: string): (c: Candidate) => boolean {
  const defs: [string, string][] = [];
  const scan = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) scan(f);
      else if (e.name.endsWith('.photo.ts')) {
        const src = fs.readFileSync(f, 'utf8'), l = /layer:\s*['"](\w+)['"]/.exec(src)?.[1], n = /name:\s*['"]([\w*-]+)['"]/.exec(src)?.[1];
        if (l && n) defs.push([l, n]);
      }
    }
  };
  if (fs.existsSync(root)) scan(root);
  return (c) => defs.some(([l, n]) => l === c.layer && (n.endsWith('*') ? c.name.startsWith(n.slice(0, -1)) : c.name === n));
}

/** Points and world/uv areas of a .glb. */
export function glbExtent(b: Buffer): { pts: V3[]; area: number; uvArea: number } {
  const none = { pts: [] as V3[], area: 0, uvArea: 0 };
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) return none;
  const n = b.readUInt32LE(12), g = JSON.parse(b.toString('utf8', 20, 20 + n));
  const bin = b.length > 28 + n ? b.subarray(28 + n) : Buffer.alloc(0);
  const read = (i: number | undefined, k: number): Float32Array | null => {
    const a = i === undefined ? null : g.accessors?.[i], v = a && g.bufferViews?.[a.bufferView];
    if (!v || a.componentType !== 5126 || v.extensions?.EXT_meshopt_compression) return null;
    const stride = v.byteStride || k * 4, at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Float32Array(a.count * k);
    if (at + (a.count - 1) * stride + k * 4 > bin.length) return null;
    for (let j = 0; j < a.count; j++) for (let c = 0; c < k; c++) out[j * k + c] = bin.readFloatLE(at + j * stride + c * 4);
    return out;
  };
  const indices = (i: number | undefined, count: number): ArrayLike<number> => {
    const a = i === undefined ? null : g.accessors?.[i], v = a && g.bufferViews?.[a.bufferView];
    if (!v) return Array.from({ length: count }, (_, j) => j);
    const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Uint32Array(a.count);
    for (let j = 0; j < a.count; j++) out[j] = a.componentType === 5125 ? bin.readUInt32LE(at + j * 4) : a.componentType === 5123 ? bin.readUInt16LE(at + j * 2) : bin[at + j]!;
    return out;
  };
  const pts: V3[] = []; let area = 0, uvArea = 0;
  for (const node of g.nodes ?? []) {
    if (node.mesh === undefined) continue;
    const t = node.translation ?? [0, 0, 0], sc = node.scale ?? [1, 1, 1], m = node.matrix;
    const xf = (x: number, y: number, z: number): V3 => (m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x * sc[0] + t[0], y * sc[1] + t[1], z * sc[2] + t[2]]);
    for (const p of g.meshes?.[node.mesh]?.primitives ?? []) {
      const P = read(p.attributes?.POSITION, 3), U = read(p.attributes?.TEXCOORD_0, 2);
      if (!P) {
        const a = g.accessors?.[p.attributes?.POSITION];
        if (a?.min && a.max) for (let c = 0; c < 8; c++) pts.push(xf(...([0, 1, 2].map((k) => (c >> k) & 1 ? a.max[k] : a.min[k]) as V3)));
        continue;
      }
      const count = P.length / 3, at = (j: number) => xf(P[j * 3]!, P[j * 3 + 1]!, P[j * 3 + 2]!), step = Math.max(1, Math.floor(count / 2000));
      for (let j = 0; j < count; j += step) pts.push(at(j));
      if (!U || (p.mode ?? 4) !== 4) continue;
      const I = indices(p.indices, count);
      for (let j = 0; j + 2 < I.length; j += 3) {
        const a = I[j]!, c = I[j + 1]!, d = I[j + 2]!, A = at(a), C = at(c), D = at(d);
        const u = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], w = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
        area += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
        uvArea += Math.abs((U[c * 2]! - U[a * 2]!) * (U[d * 2 + 1]! - U[a * 2 + 1]!) - (U[d * 2]! - U[a * 2]!) * (U[c * 2 + 1]! - U[a * 2 + 1]!)) / 2;
      }
    }
  }
  return { pts, area, uvArea };
}

/** A place a texture shows: points, and the share of the image spread over some metres. */
interface Use { kind: TexKind; raw: boolean; detail?: boolean; pts: V3[]; pad: number; /** Image fractions per metre, by axis. */ perM: [number, number][]; set(f: string): void }

function along(s0: number, s1: number, step = 8) {
  const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / step));
  return Array.from({ length: n + 1 }, (_, i) => lerp(s0, s1, i / n));
}

function surfacePlace(s: Surface, r: Route, file: (f: string) => Buffer): { pts: V3[]; perM: [number, number] | null } {
  const q = s.rect ?? FULL, du = Math.abs(q[2] - q[0]), dv = Math.abs(q[3] - q[1]);
  const per = (w: number, h: number): [number, number] | null => (w > 0.01 && h > 0.01 ? [du / w, dv / h] : null);
  switch (s.kind) {
    case 'strip': {
      const [a, b] = s.lateral, pts = along(s.s[0], s.s[1]).flatMap((x) => [r.point(x, a), r.point(x, (a + b) / 2), r.point(x, b)]);
      return { pts, perM: per(Math.abs(s.s[1] - s.s[0]), Math.abs(b - a)) };
    }
    case 'wall': {
      const side = s.side === 'left' ? 1 : -1, h = Math.abs(s.height[1] - s.height[0]);
      const base = s.pts?.length ? s.pts : along(s.s[0], s.s[1]).map((x) => r.point(x, side * (s.lateral === undefined ? r.edge(x, side) : Math.abs(s.lateral))));
      const pts = base.flatMap((p): V3[] => [[p[0], p[1] + s.height[0], p[2]], [p[0], p[1] + s.height[1], p[2]]]);
      const len = s.pts && s.pts.length > 1 ? s.pts.slice(1).reduce((t, p, i) => t + dist(p, s.pts![i]!), 0) : Math.abs(s.s[1] - s.s[0]);
      return { pts, perM: per(len, h) };
    }
    case 'quad': {
      const [a, b, c, d] = s.quad, pts: V3[] = [];
      const w = dist(a, b), h = dist(a, d), nx = Math.min(12, Math.ceil(w / 10) || 1), ny = Math.min(12, Math.ceil(h / 10) || 1);
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) pts.push([0, 1, 2].map((k) => lerp(lerp(a[k]!, b[k]!, i / nx), lerp(d[k]!, c[k]!, i / nx), j / ny)) as V3);
      return { pts, perM: per(w, h) };
    }
    case 'mesh': {
      const e = glbExtent(file(s.mesh)), k = e.area > 0 && e.uvArea > 0 ? Math.sqrt(e.uvArea / e.area) : 0;
      return { pts: e.pts, perM: k ? [k, k] : null };
    }
    default: return { pts: [], perM: null };
  }
}

function figurePlace(f: FigureSet, only?: (id: string) => boolean) {
  const protos = new Map((f.protos ?? []).filter((p) => !only || only(p.id)).map((p) => [p.id, p]));
  const pts: V3[] = [], perM: [number, number][] = [];
  let pad = 1;
  const scale = new Map<string, number>();
  for (const it of f.items ?? []) {
    const p = protos.get(it.proto);
    if (!p) continue;
    const k = it.scale ?? 1;
    scale.set(p.id, Math.max(scale.get(p.id) ?? 0, k));
    pts.push([it.p[0], it.p[1] + (p.size[1] * k) / 2, it.p[2]]);
    pad = Math.max(pad, (Math.max(...p.size) * k) / 2);
  }
  for (const p of protos.values()) {
    const v = p.views?.[0], q = v?.frames?.[0] ?? v?.rect, k = scale.get(p.id) ?? 1;
    if (q && p.size[0] > 0 && p.size[1] > 0) perM.push([Math.abs(q[2] - q[0]) / (p.size[0] * k), Math.abs(q[3] - q[1]) / (p.size[1] * k)]);
  }
  return { pts, perM, pad };
}


/** Every image named inside a `detail` entry, wherever it sits in the manifest. */
function findDetail(v: any, isFile: (s: string) => boolean, f: (obj: any, k: string, kind: TexKind, metres: number) => void, inside = 0) {
  if (!v || typeof v !== 'object') return;
  for (const k of Object.keys(v)) {
    const x = v[k], m = inside || (k === 'detail' ? Number(x?.metres) || 1 : 0);
    if (typeof x === 'string') { if (m && isFile(x)) f(v, k, /normal/i.test(k) ? 'normal' : /rough|height|mask/i.test(k) ? 'data' : 'color', m); }
    else findDetail(x, isFile, f, m);
  }
}

/** Texels per metre. The coarser uses decide, so detail holds where it is thinnest. */
function density(perM: [number, number][], w: number, h: number) {
  const d = perM.map(([u, v]) => Math.sqrt(u * w * v * h)).filter((x) => x > 0 && Number.isFinite(x)).sort((a, b) => a - b);
  return d.length ? Math.round(Math.min(1024, Math.max(2, d[Math.floor(d.length * 0.25)]!)) * 10) / 10 : 32;
}

/** Columns [x0, x1) of an image, repeating the edge beyond it. */
function crop(i: Img, x0: number, x1: number): Img {
  const w = x1 - x0, data = new Uint8Array(w * i.h * 4), a = Math.max(0, x0), b = Math.min(i.w, x1);
  for (let y = 0; y < i.h; y++) {
    const row = y * i.w * 4, o = y * w * 4;
    data.set(i.data.subarray(row + a * 4, row + b * 4), o + (a - x0) * 4);
    for (let x = 0; x < a - x0; x++) data.set(i.data.subarray(row, row + 4), o + x * 4);
    for (let x = b - x0; x < w; x++) data.set(i.data.subarray(row + i.w * 4 - 4, row + i.w * 4), o + x * 4);
  }
  return { w, h: i.h, data };
}

/** Number of tiles for a strip of `px` pixels over `m` metres. */
export function tiles(px: number, m: number, tile = 2048, tileM = 48) {
  // Tiles an author already cut to the shared 4096 px limit stay as they are.
  if (px <= 4096 && m <= tileM * 2) return 1;
  return Math.max(Math.ceil(px / tile), Math.min(Math.round(m / tileM), Math.floor(px / 768)), Math.ceil(px / 4000));
}

async function pool<T>(items: T[], n: number, f: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await f(items[i++]!); }));
}

function strings(v: unknown, f: (s: string) => string): any {
  if (typeof v === 'string') return f(v);
  if (Array.isArray(v)) return v.map((x) => strings(x, f));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strings(x, f)]));
  return v;
}

interface Entry { name: string; data: Buffer; order: number }

export async function build(stretch: Stretch, list: Candidate[], use: PackIndex['use'], route: Route, o: BuildOpts = {}): Promise<Built> {
  const log = o.log ?? (() => {});
  const index: PackIndex = { v: 1, stretch, use, candidates: list.map(({ layer, name }) => ({ layer, name })), textures: {} };
  const report: Report = { source: 0, packed: 0, textures: 0, split: 0, kept: 0, gpuRaw: 0, gpuFull: 0, gpuFloor: 0 };
  const entries: Entry[] = Object.entries(o.guides ?? {}).map(([f, data]) => ({ name: `guides/${f}`, data, order: 0 }));
  const whole = along(stretch.s0, stretch.s1, 20).map((s) => route.point(s, 0));

  for (const c of list) {
    const pre = `${c.layer}/${c.name}/`;
    const files = new Set(walk(c.dir).filter((f) => !SKIP.test(f)));
    const read = (f: string) => {
      const k = norm(f);
      if (!files.has(k)) throw new Error(`${pre}layer.json refers to ${f}, which is missing`);
      return fs.readFileSync(path.join(c.dir, k));
    };
    const m: Manifest = JSON.parse(read('layer.json').toString());
    m.v ??= 1; m.layer ??= c.layer; m.name ??= c.name; m.stretch ??= stretch.id;
    if (!STRETCHES.some((k) => k.id === stretch.id)) { m.track ??= stretch.track; m.s0 ??= stretch.s0; m.s1 ??= stretch.s1; m.hour ??= stretch.hour; }
    const obj = (v: unknown): Hints => (v && typeof v === 'object' ? v : {});
    const hints: Hints = { ...obj((m as any).pack), ...obj(m.extra?.pack) };
    const exact = (k: string, f: string) => hinted(hints.raw, f) || (EXACT.has(k) && !hinted(hints.lossy, f));
    const inExtra = new Set<string>();
    strings(m.extra, (s) => { if (s.length < 300 && files.has(norm(s))) inExtra.add(norm(s)); return s; });
    for (const f of files) report.source += fs.statSync(path.join(c.dir, f)).size;

    const done = new Set(['layer.json']);
    const taken = new Set(files);
    // Materials read light back once on the CPU, so it stays whole and exact.
    const keep = (f: string) => !IMAGE.test(f) || hinted(hints.keep, f) || (c.layer === 'light' && !hinted(hints.lossy, f)) || deep(read(f));
    const q = hints.q ?? o.q ?? 86;

    /** Store one texture and its coarser levels. Returns the name inside the candidate. */
    const store = async (stem: string, src: Img, u: Use, orig?: { name: string; data: Buffer }) => {
      const alpha = hasAlpha(src.data);
      if (u.detail && orig) {
        // Grain is copied byte for byte: no resizing, no lossy pass, no coarser levels.
        const lv: Level = { file: pre + orig.name, w: src.w, h: src.h, bytes: orig.data.length };
        entries.push({ name: lv.file, data: orig.data, order: 2 });
        index.textures[lv.file] = { layer: c.layer, kind: u.kind, alpha, sig: signature(orig.data), levels: [lv], spots: coverSpots(u.pts.length ? u.pts : whole, u.pad), density: density(u.perM, src.w, src.h), raw: true, detail: true };
        if (use[c.layer] === c.name) { const b = gpuBytes(src.w, src.h, 'rgba'); report.textures++; report.gpuRaw += b; report.gpuFull += b; report.gpuFloor += b; }
        return orig.name;
      }
      let k = 1;
      const d0 = density(u.perM, src.w, src.h);
      if (o.maxDensity && d0 > o.maxDensity && !u.raw) k = o.maxDensity / d0;
      const w0 = src.w * k, h0 = src.h * k;
      let n = 1;
      while (n < 4 && Math.max(w0, h0) / 2 ** n >= 256 && Math.min(w0, h0) / 2 ** n >= 16 && !(u.raw && (w0 % 2 ** n || h0 % 2 ** n))) n++;
      const [w, h] = u.raw ? [src.w, src.h] : blockSize(w0, h0, n);
      const img = resample(src, w, h, u.kind);
      const quality = u.raw ? 0 : u.kind === 'color' ? q : Math.max(q, 90);
      const chain = [img];
      for (let i = 1; i < n; i++) chain.push(halve(chain[i - 1]!, u.kind, alpha));
      const same = orig && img === src;
      const pass = same && (u.raw || /\.(webp|jpe?g)$/i.test(orig.name));
      const fixed = orig && o.keepNames && !pass && !(/\.webp$/i.test(orig.name) && canWebp());
      if (fixed) { report.kept++; return orig.name; }
      const enc = await Promise.all(chain.map((l, i) => (i === 0 && pass ? { data: orig.data, ext: path.extname(orig.name).slice(1) } : encodeFile(l, quality))));
      let base = stem;
      if (!(orig && `${base}.${enc[0]!.ext}` === orig.name)) while (taken.has(`${base}.${enc[0]!.ext}`)) base += '_';
      const levels: Level[] = enc.map((e, i) => {
        const f = i ? `${base}.l${i}.${e.ext}` : `${base}.${e.ext}`;
        taken.add(f);
        entries.push({ name: pre + f, data: e.data, order: 10 - i });
        return { file: pre + f, w: chain[i]!.w, h: chain[i]!.h, bytes: e.data.length };
      });
      const t: PackedTex = { layer: c.layer, kind: u.kind, alpha, sig: signature(enc[0]!.data), levels, spots: coverSpots(u.pts.length ? u.pts : whole, u.pts.length ? u.pad : 30), density: density(u.perM, w, h), ...(u.raw ? { raw: true } : {}) };
      index.textures[levels[0]!.file] = t;
      if (use[c.layer] === c.name) {
        const codec = codecOf(t, true), last = levels[levels.length - 1]!;
        report.textures++; report.gpuRaw += gpuBytes(w, h, 'rgba'); report.gpuFull += gpuBytes(w, h, codec); report.gpuFloor += gpuBytes(last.w, last.h, codec);
      }
      return levels[0]!.file.slice(pre.length);
    };

    const kindOf = (k: string): TexKind => (k === 'tex' || k === 'atlas' ? 'color' : k === 'normal' ? 'normal' : 'data');
    const refs = new Map<string, number>();
    const count = (f?: string) => { if (f) refs.set(norm(f), (refs.get(norm(f)) ?? 0) + 1); };
    for (const s of m.surfaces ?? []) for (const k of MAPS) count(s[k]);
    const bodies = (m.instances ?? []).filter((f) => f.kind === 'body') as BodySet[], sets = (m.instances ?? []).filter((f) => f.kind === 'figure') as FigureSet[];
    /** Each texture slot of a body proto as [holder, key, kind]. */
    const slots = (p: any) => [
      ...(p.tex && typeof p.tex === 'object' ? Object.keys(p.tex).map((k) => [p.tex, k, 'tex']) : [[p, 'tex', 'tex']]),
      [p, 'normal', 'normal'], [p, 'rough', 'rough'],
    ].filter(([h, k]) => typeof h[k] === 'string') as [any, string, string][];
    for (const f of bodies) for (const p of f.protos ?? []) for (const [h, k] of slots(p)) count(h[k]);
    for (const f of sets) {
      count(f.atlas); for (const k of ['normal', 'alpha', 'depth', 'ao']) { count((f as any)[k]); for (const p of f.protos ?? []) count((p as any)[k]); }
    }
    const details = new Set<string>();
    const isImage = (s: string) => IMAGE.test(s) && files.has(norm(s));
    findDetail(m, isImage, (obj, k) => details.add(norm(obj[k])));

    // Cut long strips and walls into tiles that stream on their own.
    const splitDone = new Set<Surface>();
    if (m.surfaces && c.layer !== 'light' && (hints.split ?? !o.custom?.(c)) && !o.keepNames) {
      const out: Surface[][] = m.surfaces.map((s) => [s]);
      await pool(m.surfaces.map((s, i) => [s, i] as const), 3, async ([s, i]) => {
        if (s.kind !== 'strip' && s.kind !== 'wall') return;
        if (s.rect || (s as StripSurface).y || (s as WallSurface).pts || !s.tex) return;
        const maps = MAPS.filter((k) => s[k]).map((k) => [k, norm(s[k]!)] as const);
        if (maps.some(([, f]) => refs.get(f)! > 1 || inExtra.has(f) || details.has(f) || keep(f))) return;
        // Other images tied to the surface would not follow the cut.
        let tied = false;
        strings(Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'detail' && !(MAPS as readonly string[]).includes(k))), (x) => { if (IMAGE.test(x)) tied = true; return x; });
        if (tied) return;
        const len = Math.abs(s.s[1] - s.s[0]);
        const imgs = [await decode(read(s.tex))];
        const n = tiles(imgs[0]!.w, len, o.tile, o.tileM);
        if (n < 2) return;
        imgs.push(...(await Promise.all(maps.slice(1).map(([, f]) => decode(read(f))))));
        // Every map of a tile shares one layout: the tile plus a margin of its neighbours, so filtering shows no seam.
        const g = 16, inner = Math.min(4096 - 2 * g, Math.max(256, Math.round(imgs[0]!.w / n / 16) * 16)), W = inner + 2 * g;
        const rect: Rect = [g / W, 0, 1 - g / W, 1];
        const laid = imgs.map((im, x) => {
          const k = maps[x]![0], h = blockSize(W, (im.h * inner * n) / im.w, 4)[1];
          return resample(im, inner * n, h, kindOf(k));
        });
        const parts: Surface[] = [];
        for (let j = 0; j < n; j++) {
          const t = { ...structuredClone(s), s: [lerp(s.s[0], s.s[1], j / n), lerp(s.s[0], s.s[1], (j + 1) / n)], rect } as Surface;
          if (s.id) t.id = `${s.id}.${j}`;
          const pl = surfacePlace(t, route, read);
          await Promise.all(maps.map(async ([k, f], x) => {
            const part = crop(laid[x]!, j * inner - g, (j + 1) * inner + g);
            t[k] = await store(`${f.replace(IMAGE, '')}.t${j}`, part, { kind: kindOf(k), raw: exact(k, f), pts: pl.pts, pad: 4, perM: pl.perM ? [pl.perM] : [], set() {} });
          }));
          parts.push(t); splitDone.add(t);
        }
        for (const [, f] of maps) done.add(f);
        out[i] = parts; report.split++;
      });
      m.surfaces = out.flat();
    }

    const uses = new Map<string, Use>();
    const add = (obj: any, k: string, kind: TexKind, pl: { pts: V3[]; perM: [number, number][]; pad: number }, raw = false) => {
      if (typeof obj[k] !== 'string' || !obj[k]) return;
      const f = norm(obj[k]);
      let u = uses.get(f);
      if (!u) uses.set(f, (u = { kind, raw: raw || exact(k, f), pts: [], pad: 0, perM: [], set() {} }));
      const prev = u.set;
      u.set = (x) => { prev(x); obj[k] = x; };
      u.raw ||= raw;
      if (kind === 'color') u.kind = 'color';
      for (const p of pl.pts) u.pts.push(p);
      u.perM.push(...pl.perM); u.pad = Math.max(u.pad, pl.pad);
    };
    for (const s of m.surfaces ?? []) {
      if (splitDone.has(s)) continue;
      if (s.kind === 'mesh') read(s.mesh);
      const pl = surfacePlace(s, route, read);
      for (const k of MAPS) add(s, k, kindOf(k), { pts: pl.pts, perM: pl.perM ? [pl.perM] : [], pad: 4 });
      if (s.sunShade) add(s.sunShade, 'mask', 'data', { pts: pl.pts, perM: pl.perM ? [pl.perM] : [], pad: 4 });
    }
    for (const f of bodies) for (const p of f.protos ?? []) {
      const e = p.mesh && !/^[a-z]+:/.test(p.mesh) ? glbExtent(read(p.mesh)) : null, k = e && e.area > 0 && e.uvArea > 0 ? Math.sqrt(e.uvArea / e.area) : 0.7;
      if (p.far) read(p.far);
      const pts = (f.items ?? []).filter((it) => it.proto === p.id).map((it): V3 => [it.p[0], it.p[1] + 1, it.p[2]]);
      for (const [h, key, kind] of slots(p)) add(h, key, kindOf(kind), { pts, perM: [[k, k]], pad: 2 });
    }
    for (const f of sets) {
      const pl = figurePlace(f);
      for (const k of ['atlas', 'normal', 'alpha', 'depth', 'ao']) add(f, k, kindOf(k), pl);
      for (const p of f.protos ?? []) for (const k of ['normal', 'depth', 'ao']) if ((p as any)[k]) add(p, k, kindOf(k), figurePlace(f, (id) => id === p.id));
    }

    const grain = (v: unknown, pts: V3[]) => findDetail(v, isImage, (obj, k, kind, metres) => {
      add(obj, k, kind, { pts, perM: [[1 / metres, 1 / metres]], pad: 4 }, true);
      uses.get(norm(obj[k]))!.detail = true;
    });
    for (const s of m.surfaces ?? []) if ((s as any).detail) grain(s, surfacePlace(s, route, read).pts);
    grain({ ...m, surfaces: undefined }, []);

    const renamed = new Map<string, string>();
    await pool([...uses], 4, async ([f, u]) => {
      const data = read(f);
      if (keep(f)) { report.kept++; (index.kept ??= []).push(pre + f); return; }
      const name = await store(f.replace(IMAGE, ''), await decode(data), u, { name: f, data });
      if (!index.textures[pre + name]) return;
      done.add(f); u.set(name);
      if (name !== f) renamed.set(f, name);
    });
    if (m.extra && renamed.size) m.extra = strings(m.extra, (s) => (s.length < 300 ? renamed.get(norm(s)) ?? s : s));

    entries.push({ name: pre + 'layer.json', data: Buffer.from(JSON.stringify(m)), order: 0 });
    for (const f of files) if (!done.has(f)) entries.push({ name: pre + f, data: read(f), order: 1 });
    log(`${pre} ${m.surfaces?.length ?? 0} surfaces, ${m.instances?.length ?? 0} figure sets`);
  }

  // Manifests and coarse levels lead, so opening a stretch reads one short run of the file.
  entries.sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : 1));
  index.textures = Object.fromEntries(Object.entries(index.textures).sort(([a], [b]) => (a < b ? -1 : 1)));
  const buf = writePack([{ name: 'index.json', data: Buffer.from(JSON.stringify(index)) }, ...entries.map(({ name, data }) => ({ name, data }))], { mount: stretch.id });
  report.packed = buf.length;
  return { buf, index, report };
}
