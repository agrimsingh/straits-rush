// Assembles baked landmarks into one geometry file and shared atlases per track.
// node tools/phone/landmarks/assemble.mjs --work <dir> [--out <asset dir>] [--tex <png dir>] [--only track]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { pack } from './geom.js';
import { packDirect } from './packdirect.mjs';
import { carve, corridor } from './carve.mjs';
import { select, TRACKS } from './select.mjs';
import { levelFor, weightFor, BUDGET, LEVELS } from './levels.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
const work = path.resolve(args.work ?? path.join(ROOT, '.cache/phone-landmarks'));
const out = path.resolve(args.out ?? path.join(ROOT, 'public/__cursor/assets/phone/landmarks'));
const texDir = path.resolve(args.tex ?? path.join(work, 'tex'));
const sharpHome = process.env.PHONE_TEX_HOME || path.join(os.homedir(), '.cache', 'phone-tex-1');
const sharp = createRequire(path.join(sharpHome, 'x.js'))('sharp');
await MeshoptEncoder.ready;
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(texDir, { recursive: true });

const survey = JSON.parse(fs.readFileSync(path.join(work, 'survey.json'), 'utf8'));
const byId = new Map(survey.landmarks.map((l) => [l.id, l]));
const sel = select(survey);
const baked = path.join(work, 'baked');
const has = (id, l) => fs.existsSync(path.join(baked, `${id}.${l}.json`));
const metaOf = (id, l) => JSON.parse(fs.readFileSync(path.join(baked, `${id}.${l}.json`), 'utf8'));

async function loadBaked(name) {
  const meta = JSON.parse(fs.readFileSync(path.join(baked, name + '.json'), 'utf8'));
  const b = fs.readFileSync(path.join(baked, name + '.bin'));
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), n = meta.tris;
  const S = new Float32Array(ab, 0, n * 9), UV = new Float32Array(ab, n * 36, n * 6), CH = new Int32Array(ab, n * 60, n), M = new Float32Array(ab, n * 64, n * 6);
  const img = async (k) => sharp(path.join(baked, `${name}.${k}.png`)).removeAlpha().raw().toBuffer();
  return { meta, day: await img('day'), night: await img('night'), tris: withNormals(S, UV, CH, M) };
}

/** Corner normals smoothed across gentle creases. Vertex: x y z u v nx ny nz mu mv. */
function withNormals(S, UV, CH, M) {
  const n = CH.length, N = new Float32Array(n * 3), at = new Map();
  const key = (o) => Math.round(S[o] * 20) + ',' + Math.round(S[o + 1] * 20) + ',' + Math.round(S[o + 2] * 20);
  const keys = new Array(n * 3);
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ux = S[o + 3] - S[o], uy = S[o + 4] - S[o + 1], uz = S[o + 5] - S[o + 2], vx = S[o + 6] - S[o], vy = S[o + 7] - S[o + 1], vz = S[o + 8] - S[o + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l;
    for (let c = 0; c < 3; c++) { const k = (keys[t * 3 + c] = key(o + c * 3)); let a = at.get(k); if (!a) at.set(k, (a = [])); if (a.length < 24) a.push(t); }
  }
  const tris = [];
  for (let t = 0; t < n; t++) {
    const tri = [];
    for (let c = 0; c < 3; c++) {
      let x = 0, y = 0, z = 0;
      for (const s of at.get(keys[t * 3 + c])) {
        const d = N[t * 3] * N[s * 3] + N[t * 3 + 1] * N[s * 3 + 1] + N[t * 3 + 2] * N[s * 3 + 2];
        if (d > 0.7) { x += N[s * 3]; y += N[s * 3 + 1]; z += N[s * 3 + 2]; }
      }
      const l = Math.hypot(x, y, z) || 1, o = t * 9 + c * 3, q = t * 6 + c * 2;
      tri.push([S[o], S[o + 1], S[o + 2], UV[q], UV[q + 1], x / l, y / l, z / l, M[q], M[q + 1]]);
    }
    tri.push(CH[t]);
    tris.push(tri);
  }
  return tris;
}

/** Bilinear resample of a rect, good enough with a box prefilter for shrinking. */
function blit(src, SW, [x, y, w, h], dst, DW, X, Y, w2, h2) {
  if (w2 === w && h2 === h) { for (let j = 0; j < h; j++) src.copy(dst, ((Y + j) * DW + X) * 3, ((y + j) * SW + x) * 3, ((y + j) * SW + x + w) * 3); return; }
  const fx = w / w2, fy = h / h2;
  for (let j = 0; j < h2; j++) {
    const y0 = j * fy, y1 = y0 + fy;
    for (let i = 0; i < w2; i++) {
      const x0 = i * fx, x1 = x0 + fx; let r = 0, g = 0, b = 0, s = 0;
      for (let v = Math.floor(y0); v < Math.min(h, Math.ceil(y1)); v++) {
        const wy = Math.min(y1, v + 1) - Math.max(y0, v);
        for (let u = Math.floor(x0); u < Math.min(w, Math.ceil(x1)); u++) {
          const k = wy * (Math.min(x1, u + 1) - Math.max(x0, u)), o = ((y + v) * SW + x + u) * 3;
          r += src[o] * k; g += src[o + 1] * k; b += src[o + 2] * k; s += k;
        }
      }
      const o = ((Y + j) * DW + X + i) * 3; dst[o] = r / s; dst[o + 1] = g / s; dst[o + 2] = b / s;
    }
  }
}

const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const enc = (a, n, st, mode) => Buffer.from(MeshoptEncoder.encodeGltfBuffer(u8(a), n, st, mode, 0));

function encodeChunk(tris, page) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of tris) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], t[c][k]); max[k] = Math.max(max[k], t[c][k]); }
  const size = max.map((m, k) => Math.max(m - min[k], 0.01));
  const steps = size.map((v) => Math.min(65535, 2 ** Math.ceil(Math.log2(v / 0.015 + 1)) - 1));
  const detail = tris.some((t) => t[4]);
  const map = new Map(), idx = [], verts = [];
  for (const t of tris) for (let c = 0; c < 3; c++) {
    const v = t[c], q = new Int32Array(11);
    for (let k = 0; k < 3; k++) q[k] = Math.round(((v[k] - min[k]) / size[k]) * steps[k]);
    q[3] = Math.round(v[3] * 8191); q[4] = Math.round(v[4] * 8191);
    const l = Math.hypot(v[5], v[6], v[7]) || 1;
    for (let k = 0; k < 3; k++) q[5 + k] = Math.round((v[5 + k] / l) * 31) * 4;
    q[8] = t[3];
    if (t[4]) { q[9] = Math.max(0, Math.min(65535, Math.round(v[8] * 64))); q[10] = Math.max(0, Math.min(65535, Math.round(v[9] * 64))); }
    const key = q.join(',');
    let i = map.get(key);
    if (i === undefined) { i = verts.length; map.set(key, i); verts.push(q); }
    idx.push(i);
  }
  const I = Uint32Array.from(idx), nv = verts.length;
  const [remap] = MeshoptEncoder.reorderMesh(I, true, true);
  const vb = new Uint16Array(nv * 6), nb = new Int8Array(nv * 4), db = new Uint16Array(nv * 2);
  verts.forEach((q, i) => {
    const j = remap[i];
    for (let k = 0; k < 5; k++) vb[j * 6 + k] = q[k];
    vb[j * 6 + 5] = q[8];
    for (let k = 0; k < 3; k++) nb[j * 4 + k] = q[5 + k];
    db[j * 2] = q[9]; db[j * 2 + 1] = q[10];
  });
  return { info: { page, min: min.map((v) => +v.toFixed(3)), max: max.map((v) => +v.toFixed(3)), size: size.map((v, k) => +((v / steps[k]) * 65535).toFixed(3)), verts: nv, indices: idx.length },
    vb: enc(vb, nv, 12, 'ATTRIBUTES'), nb: enc(nb, nv, 4, 'ATTRIBUTES'), ib: enc(I, I.length, 4, 'TRIANGLES'), db: detail ? enc(db, nv, 4, 'ATTRIBUTES') : null };
}

/** Close-range facade drawn over the bake on towers beside the road. */
const FACADE = { 'marina-bay-financial-centre': 10, 'asia-square': 10, 'ioi-central-boulevard-towers': 10, 'one-raffles-quay': 10, 'guoco-tower': 10, 'the-sail': 10, 'one-raffles-place': 10,
  'marina-one': 11, 'uob-plaza': 12, 'ocbc-centre': 12, 'republic-plaza': 12, 'parkroyal-pickering': 14 };
/** Metric coordinates along a wall, taken from its own plane. */
function facade(o, style) {
  const [a, b, c] = o, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
  if (style === 14 ? l < 0.05 || Math.abs(ny) / l > 0.6 || a[1] > 31 : l < 0.6 || Math.abs(ny) / l > 0.35) return false;
  // Snap the direction so neighbouring triangles share one grid.
  const ang = Math.round(Math.atan2(nz, nx) / 0.05) * 0.05, tx = -Math.sin(ang), tz = Math.cos(ang);
  const us = o.map((v) => v[0] * tx + v[2] * tz), off = Math.floor(Math.min(...us) / 480) * 480 - 240;
  o.forEach((v, i) => { v[8] = us[i] - off; v[9] = v[1] - 4 + 24; });
  return true;
}

/** How large a chart appears from this track: the best (facing / distance) over the route. */
function apparent(c, pts) {
  let best = 0;
  for (const p of pts) {
    const dx = p[0] - c[4], dy = p[1] - c[5], dz = p[2] - c[6], d = Math.hypot(dx, dy, dz) || 1;
    const f = (dx * c[7] + dy * c[8] + dz * c[9]) / d;
    if (f < -0.1) continue;
    const v = (0.25 + 0.75 * Math.max(0, f)) / Math.max(d, 12);
    if (v > best) best = v;
  }
  return best;
}

const report = {};
const manifest = { tracks: {}, clear: {} };
for (const track of TRACKS) {
  const list = [];
  for (const e of sel[track]) {
    const l = byId.get(e.id);
    let level = levelFor(track, l, e.dist);
    if (!has(e.id, level)) level = LEVELS.slice().sort((a, b) => Math.abs(LEVELS.indexOf(a) - LEVELS.indexOf(level)) - Math.abs(LEVELS.indexOf(b) - LEVELS.indexOf(level))).find((x) => has(e.id, x));
    if (!level) { console.warn('missing', e.id); continue; }
    list.push({ ...e, l, level, tris: metaOf(e.id, level).tris, w: weightFor(track, l, e.dist) });
  }
  let total = list.reduce((s, e) => s + e.tris, 0);
  for (const e of [...list].sort((a, b) => a.w - b.w)) {
    if (total <= BUDGET.tris) break;
    const lower = LEVELS.slice(LEVELS.indexOf(e.level) + 1).find((x) => has(e.id, x));
    if (lower) { total -= e.tris; e.level = lower; e.tris = metaOf(e.id, lower).tris; total += e.tris; }
  }
  manifest.tracks[track] = list.map((e) => e.id);
  if (args.only && !args.only.split(',').includes(track)) continue;

  const T = survey.tracks[track], C = corridor(T), pts = [];
  for (const p of T.paths) for (let i = 0; i < p.samples.length; i += 12) pts.push([p.samples[i][0], p.samples[i][1] + 3, p.samples[i][2]]);
  const rects = [], wires = [];
  const direct = [];
  for (const e of list) {
    const meta = metaOf(e.id, e.level);
    if (meta.direct) { direct.push({ e, meta, name: `${e.id}.${e.level}` }); e.geo = []; e.rects = new Map(); continue; }
    if (meta.front) direct.push({ e, meta: { ...meta.front, direct: 'front' }, name: `${e.id}.${e.level}` });
    e.b = await loadBaked(`${e.id}.${e.level}`);
    const r = carve(e.b.tris, C);
    e.geo = r.tris; e.cut = r.cut; e.sunk = r.sunk;
    wires.push(...(e.b.meta.wires ?? []));
    e.rects = new Map();
    for (const i of new Set(e.geo.map((t) => t[3]))) {
      const c = e.b.meta.charts[i];
      // Wanted texels per metre: about 500 px per radian on a phone, eased off.
      const ap = apparent(c, pts), want = Math.max(0.35, (ap > 1 / 90 ? 480 : 320) * ap * Math.sqrt(e.w) * (c[14] ? 1.6 : 1));
      const R = { e, i, c: c.slice(0, 4), s0: c[15] ? 1 : Math.min(1, Math.max(0.3, want / c[10])), prio: e.w * (c[14] ? 1.6 : 1) * (ap > 1 / 70 ? 1.8 : 1) };
      e.rects.set(i, R); rects.push(R);
    }
  }

  // Fit the page budget, shrinking the least important first.
  const cap = BUDGET.pages * 2048 * 2048 * 0.88;
  const scale = (R, k) => (R.e.b.meta.charts[R.i][15] ? 1 : Math.max(0.25, Math.min(R.s0, R.s0 * k * R.prio)));
  const areaAt = (k) => rects.reduce((s, R) => { const f = scale(R, k); return s + Math.max(6, R.c[2] * f) * Math.max(6, R.c[3] * f); }, 0);
  let k = 100;
  if (areaAt(k) > cap) { let lo = 0.02, hi = 10; for (let i = 0; i < 30; i++) { k = (lo + hi) / 2; if (areaAt(k) > cap) hi = k; else lo = k; } }
  for (const R of rects) {
    let f = scale(R, k); f = Math.min(f, 2048 / Math.max(R.c[2], R.c[3]));
    R.w = f > 0.97 ? R.c[2] : Math.max(Math.min(6, R.c[2]), Math.round(R.c[2] * f)); R.h = f > 0.97 ? R.c[3] : Math.max(Math.min(6, R.c[3]), Math.round(R.c[3] * f));
  }

  // Pages, keeping neighbours together.
  const pages = [];
  const order = [...list].sort((a, b) => a.l.bounds.center[0] + a.l.bounds.center[2] * 0.5 - (b.l.bounds.center[0] + b.l.bounds.center[2] * 0.5));
  const LIM = 2048 * 2048 * 0.9;
  let pg = null;
  for (const e of order) {
    const rs = [...e.rects.values()].sort((a, b) => b.w * b.h - a.w * a.h), need = rs.reduce((s, r) => s + r.w * r.h, 0);
    let home = pages.find((p) => p.area + need <= LIM);
    if (home) { for (const r of rs) { home.rects.push(r); home.area += r.w * r.h; r.page = home.i; } continue; }
    if (!pg || pg.area > LIM * 0.8) pages.push((pg = { i: pages.length, rects: [], area: 0 }));
    for (const r of rs) {
      if (pg.area + r.w * r.h > LIM) pages.push((pg = { i: pages.length, rects: [], area: 0 }));
      pg.rects.push(r); pg.area += r.w * r.h; r.page = pg.i;
    }
  }
  for (let p = 0; p < pages.length; p++) {
    const P = pages[p];
    P.W = P.area < 1024 * 800 && P.rects.every((r) => r.w <= 1024) ? 1024 : 2048;
    P.H = pack(P.rects, P.W);
    if (P.H > 2048) {
      const over = P.rects.filter((r) => r.y + r.h > 2048);
      P.rects = P.rects.filter((r) => r.y + r.h <= 2048); P.H = 2048;
      const nx = pages[p + 1] ?? (pages[p + 1] = { i: p + 1, rects: [], area: 0 });
      for (const r of over) { nx.rects.push(r); r.page = nx.i; }
    }
    P.H = Math.ceil(P.H / 4) * 4;
  }

  // The lighting this track is not authored for ships at half size.
  const hour = T.timeOfDay, primary = hour > 19 ? 'night' : 'day';
  const file = { track, ids: list.map((e) => e.id), pages: [], chunks: [], tris: 0 };
  const blobs = []; let off = 0;
  const push = (b) => { const o = off; const padded = Buffer.alloc(Math.ceil(b.length / 4) * 4); b.copy(padded); blobs.push(padded); off += padded.length; return [o, b.length]; };
  for (const P of pages) {
    const names = {};
    for (const mode of ['day', 'night']) {
      const img = Buffer.alloc(P.W * P.H * 3, mode === 'day' ? 110 : 16);
      for (const r of P.rects) blit(r.e.b[mode], r.e.b.meta.W, r.c, img, P.W, r.x, r.y, r.w, r.h);
      const nm = `${track}-atlas${P.i}-${mode}`;
      let im = sharp(img, { raw: { width: P.W, height: P.H, channels: 3 } });
      const f = mode === primary ? 1 : hour > 18.8 && hour < 19.5 ? 0.6 : 0.5;
      if (f < 1) im = im.resize(Math.round((P.W * f) / 4) * 4, Math.max(4, Math.round((P.H * f) / 4) * 4), { fit: 'fill' });
      await im.png({ compressionLevel: 2 }).toFile(path.join(texDir, nm + '.png'));
      names[mode] = `phone/landmarks/${nm}.ktx2`;
    }
    file.pages.push({ ...names, w: P.W, h: P.H });
  }

  // Chunks: one per page and neighbourhood.
  const groups = new Map();
  for (const e of order) for (const t of e.geo) {
    const r = e.rects.get(t[3]), P = pages[r.page], c = e.b.meta.charts[t[3]];
    let g = groups.get(r.page); if (!g) groups.set(r.page, (g = []));
    let last = g[g.length - 1];
    const ctr = e.l.bounds.center;
    if (!last || (last.id !== e.id && (last.tris.length + e.geo.length > 60000 || Math.hypot(last.c[0] - ctr[0], last.c[2] - ctr[2]) > 500))) g.push((last = { c: ctr, id: e.id, tris: [] }));
    last.id = e.id;
    const o = [0, 1, 2].map((i) => { const v = t[i].slice(); v[3] = (r.x + ((v[3] - r.c[0]) / r.c[2]) * r.w) / P.W; v[4] = (r.y + ((v[4] - r.c[1]) / r.c[3]) * r.h) / P.H; return v; });
    const style = e.level === 'near' && !c[13] && c[12] !== 3 && (FACADE[e.id] === 14 || (c[2] / c[10] > 6 && c[3] / c[10] > 3)) ? FACADE[e.id] : 0;
    if (style && facade(o, style)) o.push(style, 1);
    else o.push(c[12] ?? 0, c[13] ?? 0);
    last.tris.push(o);
  }
  for (const [page, g] of groups) for (const G of g) {
    const ch = encodeChunk(G.tris, page);
    ch.info.v = push(ch.vb); ch.info.n = push(ch.nb); ch.info.i = push(ch.ib);
    if (ch.db) ch.info.d = push(ch.db);
    file.chunks.push(ch.info); file.tris += G.tris.length;
  }
  if (wires.length) {
    // a3 b3 w, then day0 night0 day1 night1 rgba.
    const f = new Float32Array(wires.length * 23);
    wires.forEach((w, i) => f.set([...w.a, ...w.b, w.w, ...w.c.flat()], i * 23));
    file.wires = { n: wires.length, at: push(Buffer.from(f.buffer)) };
    file.tris += wires.length * 2;
  }
  if (direct.length) file.direct = [];
  for (const { meta, name } of direct) {
    const textures = [];
    for (const t of meta.textures) {
      const raw = fs.readFileSync(path.join(baked, t.name + '.rgba'));
      const nm = `${t.name}-atlas`;
      let im = sharp(raw, { raw: { width: t.w, height: t.h, channels: 4 } });
      if (!t.alpha) im = im.removeAlpha();
      await im.png({ compressionLevel: 2 }).toFile(path.join(texDir, nm + '.png'));
      textures.push({ path: `phone/landmarks/${nm}.ktx2`, repeat: !!t.repeat });
    }
    file.direct.push({ set: meta.direct, textures, chunks: meta.direct === 'front' ? packDirect(path.join(baked, name + '.direct'), push, 1e5, C) : packDirect(path.join(baked, name + '.direct'), push), glass: meta.glass ? packDirect(path.join(baked, name + '.glass'), push, 1e5)[0] : undefined });
    file.tris += meta.tris;
  }
  const json = Buffer.from(JSON.stringify(file));
  const head = Buffer.alloc(8 + Math.ceil(json.length / 4) * 4);
  head.writeUInt32LE(0x324d4c50, 0); head.writeUInt32LE(json.length, 4); json.copy(head, 8);
  const gz = zlib.gzipSync(Buffer.concat([head, ...blobs]), { level: 9 });
  fs.writeFileSync(path.join(out, `${track}.bin`), gz);
  report[track] = { tris: file.tris, draws: file.chunks.length + (wires.length ? 1 : 0) + (file.direct ?? []).reduce((s, d) => s + d.chunks.length + (d.glass ? 2 : 0), 0), pages: file.pages.map((p) => `${p.w}x${p.h}`), geoKB: Math.round(gz.length / 1024), k: +k.toFixed(2),
    items: list.map((e) => `${e.id}:${e.level}:${e.b ? e.geo.length : 'direct' + e.tris}${e.cut ? ` cut${e.cut}` : ''}${e.sunk ? ` sunk${e.sunk}` : ''}`) };
  console.log(track, JSON.stringify(report[track]));
}

for (const l of survey.landmarks) manifest.clear[l.id] = { footprint: l.footprint.map((r) => r.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10])), replaces: l.replaces };
fs.writeFileSync(path.join(ROOT, 'src/phone/landmarks/manifest.json'), JSON.stringify(manifest) + '\n');
if (!args.only) fs.writeFileSync(path.join(work, 'report.json'), JSON.stringify(report, null, 1));
