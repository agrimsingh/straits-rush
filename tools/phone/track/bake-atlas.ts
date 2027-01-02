// Bakes the shared phone track atlas.
// npm run headless -- tools/phone/track/bake-atlas.ts <out.png> [scanCache]
// Then encode it to public/__cursor/assets/phone/track/track-atlas.ktx2 with the phone texture encoder (--no-alpha).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { ATLAS_H, ATLAS_W, BIG, BIG_FIRST, BIG_PAD, BIG_Y, BOARD_TEXT, BOARDS, CELL, COLS, PAD, SIGN, T } from '../../../src/phone/track/atlas';
import { dataUrl, scan } from './bake-surfaces';

interface Job { W: number; H: number; CELL: number; COLS: number; PAD: number; T: Record<string, number>; SIGN: Record<string, number[]>; BOARDS: number[][]; TEXT: string[][]; grain: string | null; font: string; big: Scan[]; small: Scan[]; nature: string; B: number[] }
/** A scanned surface: `layer` picks one of the stacked nature scans; `sat` keeps colour; `k` scales contrast; `rep` repeats it. */
interface Scan { cell: number; src?: string; layer?: number; sat: number; k: number; rep?: number; rot?: boolean; joints?: number }

/** Runs inside the browser. */
async function draw(J: Job): Promise<string> {
  const face = new FontFace('Sign', `url(data:font/woff2;base64,${J.font})`, { style: 'italic', weight: '900' });
  await face.load(); (document.fonts as any).add(face);
  const cv = document.createElement('canvas'); cv.width = J.W; cv.height = J.H;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#808080'; g.fillRect(0, 0, J.W, J.H);
  const N = J.CELL - 2 * J.PAD;

  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x: number, y: number, px: number, py: number, s: number) => {
    const fx = (x / N) * px, fy = (y / N) * py, ix = Math.floor(fx), iy = Math.floor(fy);
    let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = ((ix % px) + px) % px, b = (a + 1) % px, c = ((iy % py) + py) % py, d = (c + 1) % py;
    const t = hash(a, c, s) + (hash(b, c, s) - hash(a, c, s)) * u, w = hash(a, d, s) + (hash(b, d, s) - hash(a, d, s)) * u;
    return t + (w - t) * v;
  };
  const fbm = (x: number, y: number, p: number, s: number, o = 4, py = p) => { let a = 0.5, r = 0, n = 0; for (let i = 0; i < o; i++) { r += a * noise(x, y, p << i, py << i, s + i); n += a; a *= 0.5; } return r / n; };

  let grain: Float32Array | null = null;
  if (J.grain) {
    const im = new Image(); im.src = J.grain; await im.decode();
    const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d')!;
    x.drawImage(im, 0, 0, 1024, 1024, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data; grain = new Float32Array(N * N);
    let m = 0; for (let i = 0; i < N * N; i++) { grain[i] = d[i * 4] / 255; m += grain[i]; }
    m /= N * N; let v = 0; for (const q of grain) v += (q - m) ** 2; v = Math.sqrt(v / (N * N)) || 1;
    for (let i = 0; i < N * N; i++) grain[i] = (grain[i] - m) / v;
  }
  const grit = (x: number, y: number) => (grain ? grain[y * N + x] : (hash(x, y, 9) - 0.5) * 3);

  const tile = document.createElement('canvas'); tile.width = tile.height = N;
  const t = tile.getContext('2d', { willReadFrequently: true })!;
  const put = (i: number) => {
    const ox = (i % J.COLS) * J.CELL, oy = Math.floor(i / J.COLS) * J.CELL;
    g.save(); g.beginPath(); g.rect(ox, oy, J.CELL, J.CELL); g.clip();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) g.drawImage(tile, ox + J.PAD + a * N, oy + J.PAD + b * N);
    g.restore();
  };
  const px = (f: (x: number, y: number) => number | number[]) => {
    const im = t.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const r = f(x, y), k = (y * N + x) * 4;
      if (typeof r === 'number') im.data[k] = im.data[k + 1] = im.data[k + 2] = r * 255;
      else { im.data[k] = r[0] * 255; im.data[k + 1] = r[1] * 255; im.data[k + 2] = r[2] * 255; }
      im.data[k + 3] = 255;
    }
    t.putImageData(im, 0, 0);
  };
  const over = (f: (x: number, y: number) => number) => {
    const im = t.getImageData(0, 0, N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4, m = f(x, y); im.data[k] *= m; im.data[k + 1] *= m; im.data[k + 2] *= m; }
    t.putImageData(im, 0, 0);
  };
  const wrap = (f: (dx: number, dy: number) => void) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) f(a * N, b * N); };
  const grey = (v: number) => { const c = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${c},${c},${c})`; };
  const rect = (x: number, y: number, w: number, h: number, c: string) => { t.fillStyle = c; t.fillRect(x, y, w, h); };
  const blocks = (rows: number, cols: number, off: number, joint: number, lo: number, hi: number, jv: number) => px((x, y) => {
    const rh = N / rows, cw = N / cols, r = Math.floor(y / rh), xx = (x + (r % 2) * off * cw + (off > 0.6 ? hash(r, 0, 3) * cw : 0)) % N, c = Math.floor(xx / cw);
    const ex = xx - c * cw, ey = y - r * rh, e = Math.min(ex, cw - ex, ey, rh - ey);
    const v = lo + (hi - lo) * hash(c, r, 5);
    if (e < joint) return jv;
    return v * (e < joint + 1.5 ? 0.9 : 1) * (0.9 + 0.2 * fbm(x, y, 8, 7)) + grit(x, y) * 0.02;
  });
  const C = J.T;

  px((x, y) => 0.8 + grit(x, y) * 0.07 + (fbm(x, y, 4, 1) - 0.5) * 0.12); put(C.asphalt);
  px((x, y) => { const seam = x < 1.5 || y < 1.5 ? 0.72 : 1; const hole = ((x % 112) - 28) ** 2 + ((y % 112) - 28) ** 2 < 6 ? 0.7 : 1; return seam * hole * (0.8 + (fbm(x, y, 4, 2) - 0.5) * 0.22 + (fbm(x, y, 16, 3, 2, 2) - 0.5) * 0.12 + grit(x, y) * 0.02); }); put(C.concrete);
  blocks(4, 4, 0.5, 1.2, 0.72, 0.9, 0.5); put(C.paving);
  blocks(16, 8, 0.5, 0.9, 0.62, 0.95, 0.45); put(C.brick);
  px((x, y) => {
    const rows = 14, rh = N / rows, r = Math.floor(y / rh), ey = y - r * rh, cut = hash(r, 1, 4) * N;
    const xx = (x + cut) % N, half = xx < N / 2 ? 0 : 1, ex = xx % (N / 2);
    if (ey < 1.3 || ex < 1) return 0.35;
    return (0.68 + 0.25 * hash(r, half, 6)) * (0.85 + 0.3 * fbm(x, y + r * 13, 2, 8, 3, 56));
  }); put(C.timber);
  px((x, y) => {
    const s = N / 2, ex = x % s, ey = y % s;
    if (ex < 2 || ey < 2) return 0.4;
    const a = (x + y) % 14, b = (((x - y) % 14) + 14) % 14, alt = (Math.floor(x / 14) + Math.floor(y / 14)) % 2;
    const tread = (alt ? a : b) < 3 && ((alt ? b : a) > 3 && (alt ? b : a) < 11) ? 0.14 : 0;
    return 0.72 + tread + (fbm(x, y, 4, 11) - 0.5) * 0.2;
  }); put(C.steel);
  px((x, y) => { const v = 0.72 + (fbm(x, y, 4, 12) - 0.5) * 0.5 + (hash(x, y >> 1, 13) - 0.5) * 0.25; return [v * 1.02, v, v * 0.85]; });
  for (let i = 0; i < 900; i++) { const x = rnd() * N, y = rnd() * N, l = 3 + rnd() * 6, a = rnd() * 6.28; t.strokeStyle = rnd() < 0.5 ? 'rgba(255,250,200,0.25)' : 'rgba(40,50,20,0.3)'; t.lineWidth = 1.2; wrap((dx, dy) => { if (Math.abs(x + dx - N / 2) > N / 2 + 10 || Math.abs(y + dy - N / 2) > N / 2 + 10) return; t.beginPath(); t.moveTo(x + dx, y + dy); t.lineTo(x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l); t.stroke(); }); }
  put(C.grass);
  px((x, y) => 0.8 + (fbm(x, y, 4, 14, 5) - 0.5) * 0.4 + grit(x, y) * 0.05); put(C.dirt);
  blocks(12, 8, 0.7, 1.3, 0.62, 0.95, 0.4); put(C.stone);
  rect(0, 0, N, N, grey(0.35));
  for (let i = 0; i < 1400; i++) { const x = rnd() * N, y = rnd() * N, r = 3 + rnd() * 6, a = rnd() * 3, v = 0.4 + 0.55 * (i / 1400) * (0.6 + 0.4 * rnd()); t.fillStyle = `rgb(${v * 235},${v * 255},${v * 215})`; wrap((dx, dy) => { const X = x + dx, Y = y + dy; if (X < -12 || Y < -12 || X > N + 12 || Y > N + 12) return; t.beginPath(); t.ellipse(X, Y, r, r * 0.55, a, 0, 7); t.fill(); }); }
  put(C.leaves);
  px((x, y) => { const w = N / 2, ex = x % w, e = Math.min(ex, w - ex); const band = Math.abs(y - N * 0.5) < 5 ? 0.8 : 1; return (e < 3 ? 0.4 : 0.62 + 0.3 * Math.min(1, e / 14)) * band * (0.92 + 0.12 * fbm(x, y, 4, 15)); }); put(C.foam);
  px((x, y) => { const w = N / 3, h = N / 4, ex = (x % w) / w, ey = (y % h) / h; const body = Math.sin(ex * Math.PI) ** 0.5, lip = Math.sin(ey * Math.PI) ** 0.4; return 0.25 + 0.7 * body * lip; }); put(C.tyres);
  // Seated crowd: four rows.
  rect(0, 0, N, N, '#2a2d33');
  const shirts = ['#b8b4ac', '#8c3a34', '#3a4c6e', '#c9a24a', '#4a4d52', '#6d7f6a', '#d8d4cc', '#7a5a48', '#2c2f36', '#a86a50'];
  const skins = ['#c79a78', '#a87858', '#8a5e44', '#d8b090'];
  for (let r = 0; r < 4; r++) {
    const y = r * 56; rect(0, y + 44, N, 12, '#3c4048'); rect(0, y + 44, N, 3, '#565a62');
    for (let c = 0; c < 8; c++) {
      const x = c * 28 + 14 + (rnd() - 0.5) * 6 + (r % 2) * 5;
      if (rnd() < 0.15) { rect(x - 10, y + 22, 20, 22, '#34496e'); continue; }
      t.fillStyle = shirts[Math.floor(rnd() * shirts.length)]; t.beginPath(); t.roundRect(x - 11, y + 24, 22, 26, 7); t.fill();
      t.fillStyle = skins[Math.floor(rnd() * 4)]; t.beginPath(); t.arc(x, y + 17, 7.5, 0, 7); t.fill();
      t.fillStyle = rnd() < 0.2 ? '#c8c0b0' : '#1e1a18'; t.beginPath(); t.arc(x, y + 15, 8, Math.PI, 0); t.fill();
    }
  }
  over((x, y) => 0.75 + 0.3 * ((y % 56) / 56) + (x & 0)); put(C.crowd);
  rect(0, 0, N, N, grey(0.22));
  t.strokeStyle = grey(0.85); t.lineWidth = 12; t.beginPath(); t.moveTo(0, 0); t.lineTo(N, N); t.moveTo(N, 0); t.lineTo(0, N); t.stroke();
  rect(0, 0, N, 12, grey(0.95)); rect(0, N - 12, N, 12, grey(0.95)); rect(0, 0, 8, N, grey(0.8)); rect(N - 8, 0, 8, N, grey(0.8));
  put(C.truss);
  px((x, y) => { const v = fbm(x, y, 4, 20, 5); return 0.5 + (v - 0.5) * 1.8; }); put(C.macro);
  // Shopfront: piers, lit opening with shelves, signboard.
  rect(0, 0, N, N, '#cfc6b4');
  rect(22, 58, 180, 166, '#3a2a20');
  const gl = t.createLinearGradient(0, 58, 0, 224); gl.addColorStop(0, '#f0c890'); gl.addColorStop(0.5, '#b88a58'); gl.addColorStop(1, '#6a4a34');
  t.fillStyle = gl; t.fillRect(30, 64, 164, 160);
  for (let i = 0; i < 4; i++) { rect(36, 100 + i * 28, 152, 4, '#4a3222'); for (let k = 0; k < 14; k++) rect(38 + k * 10.7, 84 + i * 28 + rnd() * 6, 8, 16, ['#a33a2a', '#c89a3a', '#3a6a5a', '#e0d8c8', '#6a4a8a'][Math.floor(rnd() * 5)]); }
  rect(30, 190, 164, 34, '#5a4030'); rect(108, 64, 8, 160, '#3a2a20');
  rect(14, 14, 196, 38, '#7a1f1a'); rect(18, 18, 188, 30, '#8e2a20');
  t.fillStyle = '#e8c060'; for (let i = 0; i < 4; i++) { const x = 52 + i * 32; rect(x, 23, 22, 4, '#e8c060'); rect(x + 9, 23, 4, 21, '#e8c060'); rect(x + 3, 32, 16, 3, '#e8c060'); rect(x + 1, 41, 20, 3, '#e8c060'); }
  rect(0, 0, 14, N, '#e4dccb'); rect(N - 14, 0, 14, N, '#e4dccb');
  put(C.shop);
  // Shophouse upper floor: three shuttered windows.
  rect(0, 0, N, N, grey(0.92));
  rect(0, 0, N, 14, grey(1)); rect(0, 14, N, 6, grey(0.6)); rect(0, 200, N, 24, grey(0.85)); rect(0, 198, N, 5, grey(0.6));
  for (let i = 0; i < 3; i++) {
    const x = 22 + i * 66;
    rect(x - 6, 40, 60, 140, grey(1));
    rect(x, 50, 48, 122, i === 1 ? '#e8b878' : '#4a3a30');
    rect(x + 22, 50, 4, 122, '#5a4a3a'); rect(x, 100, 48, 4, '#5a4a3a');
    for (const sx of [x - 14, x + 48]) { rect(sx, 50, 14, 122, '#4f6a5c'); for (let k = 0; k < 14; k++) rect(sx + 2, 54 + k * 8.4, 10, 3, '#34483e'); }
    rect(x - 8, 172, 64, 8, grey(0.7));
  }
  over((x, y) => 0.9 + 0.15 * fbm(x, y, 4, 30)); put(C.facade);
  px((x, y) => { const c = (x % 14) / 14, r = (y % 28) / 28; return 0.5 + 0.4 * Math.sin(c * Math.PI) * (0.7 + 0.3 * r) + (hash(Math.floor(x / 14), Math.floor(y / 28), 4) - 0.5) * 0.15; }); put(C.roof);
  px((x, y) => { const rib = x % 56 < 6 ? 0.25 : x % 56 < 10 ? -0.2 : 0; const rust = fbm(x, y, 16, 40, 3, 2); const v = 0.65 + rib + (fbm(x, y, 4, 41) - 0.5) * 0.3; return rust > 0.58 ? [v * 1.15, v * 0.85, v * 0.7] : v; }); put(C.hull);
  // Peranakan floor tile.
  px((x, y) => {
    const s = 56, u = ((x % s) / s) * 2 - 1, v = ((y % s) / s) * 2 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u), c = Math.hypot(1 - Math.abs(u), 1 - Math.abs(v));
    if (Math.max(Math.abs(u), Math.abs(v)) > 0.96) return 0.55;
    if (r < 0.2) return [0.85, 0.6, 0.3];
    if (r < 0.55 + 0.15 * Math.cos(a * 6)) return [0.45, 0.6, 0.62];
    if (c < 0.4) return [0.75, 0.42, 0.35];
    return [0.92, 0.88, 0.8];
  }); put(C.tile);
  px((x, y) => { const a = fbm(x, y, 4, 50, 4, 8), b = fbm(x, y, 8, 60, 3, 4); return 0.5 + (a - 0.5) * 1.6 + (1 - Math.abs(b - 0.5) * 4) * 0.12; }); put(C.water);
  px((x, y) => { const e = y % 28; return e < 4 ? 0.3 : 0.7 + 0.2 * hash(0, Math.floor(y / 28), 2) - e * 0.004 + (fbm(x, y, 2, 70, 2, 32) - 0.5) * 0.2; }); put(C.slats);
  blocks(6, 3, 0.5, 1.6, 0.68, 0.92, 0.48); put(C.ashlar);
  px((x, y) => 0.86 + (fbm(x, y, 4, 80) - 0.5) * 0.1); put(C.plain);

  // Scanned surfaces, normalised so the vertex colour sets their tone.
  const nat = new Image(); nat.src = J.nature; await nat.decode();
  const scanned = async (q: Scan, n: number) => {
    const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true })!;
    let im: HTMLImageElement = nat, sy = (q.layer ?? 0) * 1024, sz = 1024;
    if (q.src) { im = new Image(); im.src = q.src; await im.decode(); sy = 0; sz = im.width; }
    const rep = q.rep ?? 1, w = n / rep;
    x.imageSmoothingQuality = 'high';
    if (q.rot) { x.translate(n, 0); x.rotate(Math.PI / 2); }
    for (let i = 0; i < rep; i++) for (let j = 0; j < rep; j++) x.drawImage(im, 0, sy, sz, sz, i * w, j * w, w, w);
    x.setTransform(1, 0, 0, 1, 0, 0);
    const d = x.getImageData(0, 0, n, n), a = d.data, m = [0, 0, 0];
    for (let i = 0; i < n * n; i++) for (let k = 0; k < 3; k++) m[k] += a[i * 4 + k];
    for (let k = 0; k < 3; k++) m[k] /= n * n;
    const L = (m[0] + m[1] + m[2]) / 3;
    for (let i = 0; i < n * n; i++) {
      const l = (a[i * 4] + a[i * 4 + 1] + a[i * 4 + 2]) / 3;
      let j = 1;
      if (q.joints) { const p = n / q.joints, X = (i % n) % p, Y = Math.floor(i / n) % p; if (X < 2 || Y < 2) j = 0.6; }
      for (let k = 0; k < 3; k++) { const v = (l / L) * (1 - q.sat) + (a[i * 4 + k] / m[k]) * q.sat; a[i * 4 + k] = Math.max(0, Math.min(255, 204 * (1 + (v - 1) * q.k) * j)); }
    }
    x.putImageData(d, 0, 0);
    return c;
  };
  for (const q of J.small) { t.drawImage(await scanned(q, N), 0, 0); put(q.cell); }
  const [BIG, BP, BY, BF] = J.B, BN = BIG - 2 * BP;
  for (const q of J.big) {
    const c = await scanned(q, BN), i = q.cell - BF, ox = (i % 4) * BIG, oy = BY + Math.floor(i / 4) * BIG;
    g.save(); g.beginPath(); g.rect(ox, oy, BIG, BIG); g.clip();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) g.drawImage(c, ox + BP + a * BN, oy + BP + b * BN);
    g.restore();
  }

  // Signs.
  const text = (s: string, r: number[], fg: string, k = 0.78, dx = 0) => {
    const [x, y, w, h] = r; let size = h * k;
    g.font = `italic 900 ${size}px Sign`; const m = g.measureText(s).width;
    if (m > w * 0.86) { size *= (w * 0.86) / m; g.font = `italic 900 ${size}px Sign`; }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + w / 2 + dx, y + h / 2 + size * 0.04);
  };
  const fill = (r: number[], c: string) => { g.fillStyle = c; g.fillRect(r[0] - 4, r[1] - 4, r[2] + 8, r[3] + 8); };
  const slab = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x + h * 0.3, y); g.lineTo(x + w + h * 0.3, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.fill(); };
  const clip = (r: number[], f: () => void) => { g.save(); g.beginPath(); g.rect(r[0] - 4, r[1] - 4, r[2] + 8, r[3] + 8); g.clip(); f(); g.restore(); };
  {
    const r = J.SIGN.title, [x, y, w, h] = r; fill(r, '#1b1c1f');
    clip(r, () => { slab(x - 40, y - 4, 150, h + 8, '#e8432a'); slab(x + 125, y - 4, 22, h + 8, '#f2b705'); slab(x + w - 150, y - 4, 22, h + 8, '#f2b705'); slab(x + w - 112, y - 4, 160, h + 8, '#e8432a'); });
    text('STRAITS RUSH', [x + 150, y, w - 300, h], '#f1ece2', 0.8);
  }
  {
    const r = J.SIGN.finish, [x, y, w, h] = r; fill(r, '#1b1c1f');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) { g.fillStyle = '#f1ece2'; g.fillRect(x + i * 20, y + j * 20, 20, 20); g.fillRect(x + w - 80 + i * 20, y + j * 20, 20, 20); }
    text('FINISH', [x + 80, y, w - 160, h], '#f2b705', 0.8);
  }
  {
    // Chevrons pointing right.
    const r = J.SIGN.chevron, [x, y, w, h] = r; fill(r, '#c8301f');
    g.fillStyle = '#f6f3ec';
    for (let i = 0; i < 3; i++) { const o = x + 22 + i * 72; g.beginPath(); g.moveTo(o, y + 14); g.lineTo(o + 34, y + 14); g.lineTo(o + 70, y + h / 2); g.lineTo(o + 34, y + h - 14); g.lineTo(o, y + h - 14); g.lineTo(o + 36, y + h / 2); g.fill(); }
  }
  {
    const r = J.SIGN.plaque, [x, y, w, h] = r; fill(r, '#8e1c16');
    g.strokeStyle = '#f0c050'; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    g.fillStyle = '#f6cc60'; g.font = '900 84px "PingFang SC", "Heiti SC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('福', x + w / 2, y + h / 2 + 4);
  }
  {
    const r = J.SIGN.screen, [x, y, w, h] = r; fill(r, '#101828');
    clip(r, () => { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, '#e8432a'); q.addColorStop(0.55, '#7a2a6a'); q.addColorStop(1, '#1c3a8a'); g.fillStyle = q; g.fillRect(x, y, w, h); for (let i = -2; i < 6; i++) slab(x + i * 34, y, 10, h, 'rgba(255,220,160,0.35)'); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let j = 0; j < h; j += 6) g.fillRect(x, y + j, w, 2); });
  }
  J.BOARDS.forEach((r, i) => {
    const [s, bg, fg] = J.TEXT[i], [x, y, w, h] = r;
    g.fillStyle = bg; g.fillRect(x - 4, y - 2, w + 8, h + 4);
    clip([x, y + 2, w, h - 4], () => { slab(x + 10, y, 18, h, i === 0 ? '#e8432a' : fg); slab(x + 36, y, 8, h, i === 0 ? '#f2b705' : fg); });
    text(s, [x + 50, y, w - 60, h], fg, 0.74);
  });
  const plain = (s: string, x: number, y: number, w: number, size: number, col: string) => {
    g.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`; const m = g.measureText(s).width;
    if (m > w) g.font = `700 ${(size * w) / m}px "Helvetica Neue", Arial, sans-serif`;
    g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
  };
  const INK = '#1d2022', IVORY = '#e9e4d8', OCHRE = '#d9a23a';
  const leaf = (x: number, y: number, r: number, col: string) => { g.strokeStyle = col; g.lineWidth = r * 0.14; g.lineCap = 'round'; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x, y + r); g.quadraticCurveTo(x + i * r * 0.08, y, x + i * r * 0.45, y - r * 0.8 + Math.abs(i) * r * 0.12); g.stroke(); } };
  const chev = (x: number, y: number, w: number, h: number, t: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - w, y + h); g.lineTo(x, y); g.lineTo(x + w, y + h); g.lineTo(x + w - t, y + h); g.lineTo(x, y + t * 0.9); g.lineTo(x - w + t, y + h); g.fill(); };
  g.fillStyle = INK; g.fillRect(1536, 0, 512, 256);
  { const [x, y, w, h] = J.SIGN.skyway; g.fillStyle = OCHRE; g.fillRect(x - 4, y + h - 4, w + 8, 8); leaf(x + 36, y + h / 2, 19, OCHRE); plain('SKYWAY', x + w / 2 + 5, y + h * 0.42, w - 140, 32, IVORY); plain('CANOPY WALK  ·  22 M', x + w / 2 + 5, y + h * 0.78, w - 150, 12, '#b9b3a6'); chev(x + w - 36, y + 15, 15, 17, 7, OCHRE); chev(x + w - 36, y + 30, 15, 17, 7, OCHRE); }
  { const r = J.SIGN.leap, [x, y, w, h] = r; fill(r, '#17191d'); g.fillStyle = '#e0a020'; g.fillRect(x - 4, y + h - 5, w + 8, 9); g.fillRect(x - 4, y - 4, w + 8, 7); chev(x + 40, y + 18, 20, 26, 10, '#e0a020'); chev(x + w - 40, y + 18, 20, 26, 10, '#e0a020'); text('SKYLINE LEAP', [x + 60, y, w - 120, h], '#f2efe8', 0.7); }
  for (const [r, s, bg, fg] of [[J.SIGN.grove, 'CANOPY AFTERGLOW', INK, IVORY], [J.SIGN.grove2, 'SUPERTREE GROVE', '#3a2430', IVORY]] as [number[], string, string, string][]) { const [x, y, w, h] = r; fill(r, bg); leaf(x + 28, y + h / 2, 14, fg); plain(s, x + w / 2 + 16, y + h / 2, w - 90, 24, fg); }
  { const [x, y, w, h] = J.SIGN.totem; g.fillStyle = OCHRE; g.fillRect(x - 4, y - 4, w + 8, 12); leaf(x + w / 2, y + 50, 28, OCHRE); plain('SKYWAY', x + w / 2, y + 105, w - 14, 26, IVORY); plain('CANOPY WALK', x + w / 2, y + 130, w - 16, 13, '#b9b3a6'); chev(x + w / 2, y + 150, 25, 26, 12, OCHRE); chev(x + w / 2, y + 174, 25, 26, 12, OCHRE); plain('22 m', x + w / 2, y + 224, w - 20, 24, IVORY); }
  return cv.toDataURL('image/png').split(',')[1];
}

export default async function (args: string[]) {
  const out = resolve(args[0] ?? 'out/track-atlas.png');
  const road = 'public/__cursor/assets/tracks/roadtex/roadtex-r4.jpg';
  const cache = resolve(args[1] ?? 'out/scans'), S = (n: string) => scan(n, cache);
  const big: Scan[] = [
    { cell: T.slab, src: await S('brushed_concrete'), sat: 0.3, k: 1.5, joints: 2 },
    { cell: T.flags, src: await S('concrete_pavement'), sat: 0.4, k: 1.5, rep: 2 },
    { cell: T.setts, layer: 1, sat: 0.5, k: 1.1 },
    { cell: T.deck, src: await S('wooden_planks'), sat: 0.6, k: 1.3, rot: true },
    { cell: T.plate, src: await S('metal_plate'), sat: 0.1, k: 0.8, rep: 2 },
    { cell: T.lawn, layer: 3, sat: 0.6, k: 1.1, rep: 2 },
    { cell: T.gravel, src: await S('gravelly_sand'), sat: 0.4, k: 1.3 },
    { cell: T.herring, src: await S('herringbone_pavement'), sat: 0.5, k: 1.2 },
  ];
  const small: Scan[] = [
    { cell: T.concrete, src: await S('concrete_wall_006'), sat: 0.3, k: 1.2 },
    { cell: T.paving, src: await S('concrete_pavement'), sat: 0.4, k: 1.4 },
    { cell: T.brick, src: await S('red_brick_03'), sat: 0.3, k: 1 },
    { cell: T.timber, src: await S('wooden_planks'), sat: 0.6, k: 1.3 },
    { cell: T.stone, layer: 1, sat: 0.5, k: 1.1 },
    { cell: T.steel, src: await S('metal_plate'), sat: 0.1, k: 0.8 },
  ];
  const job: Job = {
    big, small, nature: dataUrl('public/__cursor/assets/lookdev/nature/ground-albedo.jpg'), B: [BIG, BIG_PAD, BIG_Y, BIG_FIRST],
    W: ATLAS_W, H: ATLAS_H, CELL, COLS, PAD, T, SIGN: SIGN as any, BOARDS: BOARDS as any, TEXT: BOARD_TEXT,
    grain: existsSync(road) ? `data:image/jpeg;base64,${readFileSync(road).toString('base64')}` : null,
    font: readFileSync('src/ui/feel/fonts/barlow-condensed-900i.woff2').toString('base64'),
  };
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await b.newPage();
  await p.evaluate('window.__name = (f) => f');
  const png = await p.evaluate(`(${draw.toString()})(${JSON.stringify(job)})`) as string;
  await b.close();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(png, 'base64'));
  console.log('wrote', out);
}
