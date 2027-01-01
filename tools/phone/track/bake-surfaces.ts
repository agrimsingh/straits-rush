// Bakes the road wear map, the grain map and the foliage atlas.
// npm run headless -- tools/phone/track/bake-surfaces.ts <outDir> [scanCache]
// Encode with the phone texture encoder: the two *_data maps as linear UASTC, leaves-atlas with alpha.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { LEAF, WEAR_LANES, WEAR_M } from '../../../src/phone/track/atlas';

const A = 'public/__cursor/assets';

/** CC0 scans from Poly Haven, cached between runs. */
export async function scan(name: string, dir: string): Promise<string> {
  const f = join(dir, `${name}.jpg`);
  if (!existsSync(f)) {
    mkdirSync(dir, { recursive: true });
    const r = await fetch(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${name}/${name}_diff_1k.jpg`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return dataUrl(f);
}
export const dataUrl = (f: string) => `data:image/${f.endsWith('webp') ? 'webp' : f.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(f).toString('base64')}`;

interface Cell { src: string; rect: number[]; rot?: number; n?: number; fill?: boolean }
interface Job { grain: string; crack: string; broad: string; lanes: number; len: number; imgs: Record<string, string>; cells: Record<number, Cell[]> }

async function draw(J: Job): Promise<Record<string, string>> {
  const img = async (s: string) => { const i = new Image(); i.src = s; await i.decode(); return i; };
  const canvas = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  const ctx = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;
  let seed = 777;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rr = (a: number, b: number) => a + (b - a) * rnd();
  const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const fbm = (N: number, px: number, py: number, s: number, o = 4) => {
    const out = new Float32Array(N * N);
    let amp = 0.5;
    for (let k = 0; k < o; k++, amp *= 0.5, px *= 2, py *= 2) {
      const g = Float32Array.from({ length: px * py }, (_, i) => hash(i % px, Math.floor(i / px), s + k));
      for (let y = 0; y < N; y++) {
        const fy = (y / N) * py, iy = Math.floor(fy); let v = fy - iy; v = v * v * (3 - 2 * v);
        const r0 = iy * px, r1 = ((iy + 1) % py) * px;
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * px, ix = Math.floor(fx); let u = fx - ix; u = u * u * (3 - 2 * u);
          const jx = (ix + 1) % px, a = g[r0 + ix] + (g[r0 + jx] - g[r0 + ix]) * u, b = g[r1 + ix] + (g[r1 + jx] - g[r1 + ix]) * u;
          out[y * N + x] += (a + (b - a) * v) * amp;
        }
      }
    }
    return norm(out);
  };
  const norm = (a: Float32Array) => { let m = 0, v = 0; for (const x of a) m += x; m /= a.length; for (const x of a) v += (x - m) ** 2; v = Math.sqrt(v / a.length) || 1; return a.map((x) => (x - m) / v); };
  const luma = async (s: string, N: number) => { const c = ctx(canvas(N)); c.drawImage(await img(s), 0, 0, N, N); const d = c.getImageData(0, 0, N, N).data; return norm(Float32Array.from({ length: N * N }, (_, i) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.6 + d[i * 4 + 2] * 0.1)); };
  const pack = (N: number, f: (i: number) => [number, number, number]) => {
    const c = canvas(N), x = ctx(c), im = x.createImageData(N, N);
    for (let i = 0; i < N * N; i++) { const p = f(i); im.data[i * 4] = p[0] * 255; im.data[i * 4 + 1] = p[1] * 255; im.data[i * 4 + 2] = p[2] * 255; im.data[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); return c.toDataURL('image/png').split(',')[1];
  };
  const cl = (v: number) => Math.max(0, Math.min(1, v));

  // ---- grain
  const G = 512, grit = await luma(J.grain, G), crack = await luma(J.crack, G), broad = await luma(J.broad, G), chip = fbm(G, 16, 16, 5, 4);
  const grain = pack(G, (i) => [cl(0.5 + grit[i] * 0.17), cl(0.62 + chip[i] * 0.2 + grit[i] * 0.12 + Math.min(0, crack[i]) * 0.1), cl(0.5 + broad[i] * 0.17)]);

  // ---- wear: each channel drawn on its own layer, wrapped.
  const N = 1024, LW = N / J.lanes, M = N / J.len; // px per metre along
  const layer = () => { const c = ctx(canvas(N)); c.fillStyle = '#000'; c.fillRect(0, 0, N, N); return c; };
  const wrap = (c: CanvasRenderingContext2D, f: () => void) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { c.save(); c.translate(dx, dy); f(); c.restore(); } };
  const read = (c: CanvasRenderingContext2D) => { const d = c.getImageData(0, 0, N, N).data; return Float32Array.from({ length: N * N }, (_, i) => d[i * 4] / 255); };
  const grey = (v: number, a = 1) => { const q = Math.round(cl(v) * 255); return `rgba(${q},${q},${q},${a})`; };
  const tone = layer(), rub = layer(), grime = layer();
  tone.fillStyle = grey(0.5); tone.fillRect(0, 0, N, N);
  // Resurfaced lengths of single lanes.
  for (let l = 0; l < J.lanes; l++) {
    let y = rr(0, N);
    for (let k = 0; k < 3; k++) { const h = rr(15, 50) * M, v = rr(0.36, 0.64); tone.fillStyle = grey(v, 0.8); const yy = y; wrap(tone, () => tone.fillRect(l * LW + 2, yy, LW - 4, h)); y += h + rr(10, 40) * M; }
  }
  // Repair patches with sealed edges.
  for (let i = 0; i < 30; i++) {
    const w = rr(0.25, 0.9) * LW, h = rr(1, 7) * M, x = rr(0, N), y = rr(0, N), v = rnd() < 0.7 ? rr(0.26, 0.38) : rr(0.6, 0.7);
    wrap(tone, () => { tone.fillStyle = grey(v, 0.85); tone.fillRect(x, y, w, h); tone.strokeStyle = grey(0.1, 0.7); tone.lineWidth = 1.5; tone.strokeRect(x, y, w, h); });
  }
  // Long trench repairs.
  for (let i = 0; i < 5; i++) { const x = rr(0, N), y = rr(0, N), h = rr(15, 40) * M, w = rr(14, 26); wrap(tone, () => { tone.fillStyle = grey(0.3, 0.7); tone.fillRect(x, y, w, h); }); }
  // Transverse joints.
  for (let i = 0; i < 7; i++) { const y = rr(0, N); tone.fillStyle = grey(0.15, 0.6); tone.fillRect(0, y, N, 1.5); }
  // Tar snakes.
  for (let i = 0; i < 40; i++) {
    let x = rr(0, N), y = rr(0, N); const pts = [[x, y]], along = rnd() < 0.6;
    for (let k = 0; k < 14; k++) { x += along ? rr(-5, 5) : rr(4, 12); y += along ? rr(2, 7) : rr(-3, 3); pts.push([x, y]); }
    wrap(tone, () => { tone.strokeStyle = grey(0.05, 0.75); tone.lineWidth = rr(1.2, 2.4); tone.beginPath(); pts.forEach(([a, b], k) => (k ? tone.lineTo(a, b) : tone.moveTo(a, b))); tone.stroke(); });
  }
  // Oil drips down lane centres.
  for (let i = 0; i < 500; i++) {
    const l = Math.floor(rnd() * J.lanes), x = (l + 0.5 + (rnd() + rnd() - 1) * 0.12) * LW, y = rr(0, N), r = rr(1.5, 7);
    tone.fillStyle = grey(0.1, rr(0.1, 0.35)); tone.beginPath(); tone.ellipse(x, y, r, r * 0.5, 0, 0, 7); tone.fill();
  }
  // Skid marks: pairs of curving streaks.
  rub.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const x = rr(0, N), y = rr(0, N), L = rr(6, 22) * M, bend = rr(-40, 40), a = rr(0.2, 0.5), gap = LW * 0.42;
    wrap(rub, () => {
      for (const o of [0, gap]) for (let k = 0; k < 12; k++) {
        const t0 = k / 12, t1 = (k + 1) / 12, X = (t: number) => x + o + bend * t * t;
        rub.strokeStyle = grey(a * Math.sin(Math.PI * (t0 + 0.04)) * 0.9); rub.lineWidth = 9; rub.lineCap = 'butt';
        rub.beginPath(); rub.moveTo(X(t0), y + L * t0); rub.lineTo(X(t1), y + L * t1); rub.stroke();
      }
    });
  }
  // Stains.
  grime.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 160; i++) {
    const x = rr(0, N), y = rr(0, N), r = rr(10, 60), a = rr(0.2, 0.6);
    wrap(grime, () => { grime.translate(x, y); grime.scale(1, 0.45); const g = grime.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, grey(a)); g.addColorStop(1, grey(0)); grime.fillStyle = g; grime.fillRect(-r, -r, r * 2, r * 2); });
  }
  const T = read(tone), Rb = read(rub), Gm = read(grime);
  const n1 = fbm(N, 8, 8, 11, 5), n2 = fbm(N, 32, 6, 21, 3), n3 = fbm(N, 64, 64, 31, 2), streak = fbm(N, 128, 4, 41, 2);
  const wear = pack(N, (i) => {
    const x = i % N, u = (x % LW) / LW;
    const wob = n2[i] * 0.04, w = Math.exp(-(((Math.abs(u - 0.5 + wob) - 0.24) / 0.09) ** 2));
    const load = w * cl(0.55 + n2[i] * 0.35);
    const t = 0.5 + (T[i] - 0.5) * 0.7 + n1[i] * 0.07 + streak[i] * 0.035 - load * 0.07 + (Math.abs(u - 0.5) < 0.1 ? -0.03 : 0);
    return [cl(t), cl(load * 0.45 + Rb[i] * (0.7 + 0.3 * streak[i])), cl(Gm[i] * (0.6 + 0.4 * n3[i]) + Math.max(0, n1[(i + 99991) % (N * N)] - 0.6) * 0.4)];
  });

  // ---- foliage
  const F = 1024, S = 256, fc = canvas(F), f = ctx(fc), ims: Record<string, HTMLImageElement> = {};
  for (const k in J.imgs) ims[k] = await img(J.imgs[k]);
  for (const [id, list] of Object.entries(J.cells)) {
    const ox = (+id % 4) * S, oy = Math.floor(+id / 4) * S;
    f.save(); f.beginPath(); f.rect(ox + 3, oy + 3, S - 6, S - 6); f.clip();
    for (const c of list) {
      const im = ims[c.src], [a, b, cc, d] = c.rect, sx = a * im.width, sy = (1 - d) * im.height, sw = (cc - a) * im.width, sh = (d - b) * im.height;
      for (let k = 0; k < (c.n ?? 1); k++) {
        const many = (c.n ?? 1) > 1, box = many ? S * rr(0.45, 0.65) : S - 12;
        let w = box, h = box;
        if (!c.fill) { const q = Math.min(box / sw, box / sh); w = sw * q; h = sh * q; }
        f.save();
        f.translate(ox + S / 2 + (many ? rr(-0.22, 0.22) * S : 0), oy + (many ? S / 2 + rr(-0.2, 0.2) * S : c.fill ? S / 2 : S - 6 - h / 2));
        if (many) { f.rotate(rr(-0.6, 0.6)); if (rnd() < 0.5) f.scale(-1, 1); }
        if (c.rot) f.rotate(c.rot);
        f.drawImage(im, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
        f.restore();
      }
    }
    f.restore();
  }
  // Palm fronds, base at the bottom.
  for (const [id, droop, n] of [[14, 0.55, 46], [15, 0.9, 60]]) {
    const ox = (id % 4) * S + S / 2, oy = Math.floor(id / 4) * S;
    for (let i = 0; i < n; i++) for (const sg of [-1, 1]) {
      const t = i / n, y = oy + S - 14 - t * (S - 30), L = 118 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) * rr(0.85, 1.05);
      const ex = ox + sg * L, ey = y - L * droop * rr(0.8, 1.2), g = rr(0.8, 1.15);
      f.fillStyle = `rgb(${62 * g},${92 * g},${38 * g})`;
      f.beginPath(); f.moveTo(ox, y + 3); f.quadraticCurveTo(ox + sg * L * 0.5, (y + ey) / 2 - 10, ex, Math.max(oy + 6, ey)); f.quadraticCurveTo(ox + sg * L * 0.5, (y + ey) / 2 - 2, ox, y + 6); f.fill();
    }
    f.strokeStyle = '#7a7a48'; f.lineWidth = 4; f.beginPath(); f.moveTo(ox, oy + S - 6); f.lineTo(ox, oy + 16); f.stroke();
  }
  // Lift the dark scans and bleed colour into clear texels.
  const im = f.getImageData(0, 0, F, F), d = im.data;
  let sum = [0, 0, 0], cnt = 0;
  for (let i = 0; i < F * F; i++) if (d[i * 4 + 3] > 128) { for (let k = 0; k < 3; k++) sum[k] += d[i * 4 + k]; cnt++; }
  sum = sum.map((v) => v / cnt);
  const gain = 105 / ((sum[0] + sum[1] + sum[2]) / 3);
  for (let c = 0; c < 16; c++) {
    const ox = (c % 4) * S, oy = Math.floor(c / 4) * S, m = [0, 0, 0]; let n = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = ((oy + y) * F + ox + x) * 4; if (d[i + 3] > 128) { for (let k = 0; k < 3; k++) m[k] += d[i + k]; n++; } }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = ((oy + y) * F + ox + x) * 4, a = d[i + 3] / 255;
      for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, (d[i + k] * a + (m[k] / Math.max(1, n)) * (1 - a)) * gain);
    }
  }
  // Canvas drops colour under zero alpha, so hand back raw pixels.
  let bin = ''; for (let i = 0; i < d.length; i += 32768) bin += String.fromCharCode(...d.subarray(i, i + 32768));
  return { 'road-grain_data': grain, 'road-wear-atlas_data': wear, raw: btoa(bin) };
}

export default async function (args: string[]) {
  const out = resolve(args[0] ?? 'out/track-tex'), cache = resolve(args[1] ?? 'out/scans');
  mkdirSync(out, { recursive: true });
  const src: Record<string, string> = { far: 'hero-b/far', und: 'understory/leaves', shr: 'hero-c/shrubs', palm: 'palms/leaves' };
  const meta: Record<string, any> = {}, imgs: Record<string, string> = {};
  for (const k in src) { meta[k] = JSON.parse(readFileSync(`${A}/vegetation/atlas/${src[k]}.json`, 'utf8')).cells; imgs[k] = dataUrl(`${A}/vegetation/atlas/${src[k]}.albedo.webp`); }
  const c = (s: string, n: string, o: Partial<Cell> = {}): Cell => { if (!meta[s][n]) throw new Error(n); return { src: s, rect: meta[s][n].rect, ...o }; };
  const L = LEAF;
  const cells: Record<number, Cell[]> = {
    [L.crown0]: [c('far', 'ka0_0', { n: 3 }), c('far', 'kb0_0', { n: 2 })],
    [L.crown1]: [c('far', 'ta0_0', { n: 3 }), c('far', 'aa0_0', { n: 2 })],
    [L.crown2]: [c('far', 'kb2_0', { n: 3 }), c('far', 'ta1_0', { n: 2 })],
    [L.crown3]: [c('far', 'ha0_0', { n: 3 }), c('far', 'kd0_0', { n: 2 })],
    [L.bush0]: [c('shr', 'syL.s0', { n: 4 })],
    [L.bush1]: [c('und', 'murraya0', { n: 3 }), c('und', 'syzygium0', { n: 2 })],
    [L.bloom0]: [c('und', 'ixora0', { n: 4 })],
    [L.bloom1]: [c('und', 'boug0', { n: 4 })],
    [L.grass]: [c('shr', 'grass1', { n: 4 })],
    [L.fern]: [c('und', 'fern0', { n: 7 })],
    [L.fan]: [c('palm', 'fan0')],
    [L.broad]: [c('und', 'lod-cluster.heli0', { n: 3 }), c('und', 'lod-cluster.split', { n: 2 })],
    [L.hedge]: [c('shr', 'syL.s1', { n: 5 }), c('shr', 'syR.s0', { n: 4 })],
    [L.vine]: [c('und', 'bougleaf', { n: 5 })],
  };
  const job: Job = { grain: await scan('asphalt_track', cache), crack: await scan('asphalt_02', cache), broad: await scan('aerial_asphalt_01', cache), lanes: WEAR_LANES, len: WEAR_M, imgs, cells };
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await b.newPage();
  await p.evaluate('window.__name = (f) => f');
  const r = (await p.evaluate(`(${draw.toString()})(${JSON.stringify(job)})`)) as Record<string, string>;
  await b.close();
  for (const k in r) if (k !== 'raw') writeFileSync(join(out, `${k}.png`), Buffer.from(r[k], 'base64'));
  writeFileSync(join(out, 'leaves-atlas.png'), png(1024, 1024, Buffer.from(r.raw, 'base64')));
  console.log('wrote', out);
}

function png(w: number, h: number, px: Buffer) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const chunk = (t: string, d: Buffer) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
