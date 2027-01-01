// Generated surfaces of the colonnade: cast relief, trailing vines, creeper and the food hall's stalls.
import * as THREE from 'three';
import { Rng } from '../../../trackside/it/garden/geo';
import { arrayTexture } from '../../../vegetation/runtime/library';
import { buildMips, type Img } from '../../../vegetation/runtime/mips';

const N = 512;

type G = CanvasRenderingContext2D;
function canvas(): G {
  const c = document.createElement('canvas'); c.width = c.height = N;
  return c.getContext('2d', { willReadFrequently: true })!;
}
const pixels = (g: G) => new Uint8Array(g.getImageData(0, 0, N, N).data.buffer.slice(0));
/** Run `f` again across each edge so the tile repeats. */
const wrap = (f: (ox: number, oy: number) => void, vertical = true) => {
  for (const ox of [-N, 0, N]) for (const oy of vertical ? [-N, 0, N] : [0]) f(ox, oy);
};

/** Stems, leaves and rings cast in relief. Channels: tilt x, tilt y, height, cavity. */
function relief(): Img {
  const g = canvas(), R = new Rng(41);
  g.fillStyle = '#555'; g.fillRect(0, 0, N, N);
  g.lineCap = 'round'; g.lineJoin = 'round';
  type Stroke = (g: G) => void;
  const strokes: { w: number; f: Stroke }[] = [];
  const fills: Stroke[] = [];
  for (let i = 0; i < 11; i++) {
    let x = (i + R.r(0.1, 0.9)) * (N / 11), y = R.r(0, N), a = -Math.PI / 2 + R.r(-0.7, 0.7);
    const pts: [number, number][] = [[x, y]];
    for (let k = 0; k < 7; k++) { a += R.r(-0.45, 0.45); x += Math.cos(a) * 42; y += Math.sin(a) * 42; pts.push([x, y]); }
    strokes.push({ w: R.r(8, 12), f: (c) => { c.beginPath(); c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.lineTo(...p); c.stroke(); } });
    for (let k = 1; k < pts.length; k++) {
      const [px, py] = pts[k], side = k % 2 ? 1 : -1, b = Math.atan2(py - pts[k - 1][1], px - pts[k - 1][0]) + side * R.r(0.6, 1.1), L = R.r(30, 60);
      const ex = px + Math.cos(b) * L, ey = py + Math.sin(b) * L, kind = R.next(), r = R.r(10, 22);
      strokes.push({ w: 6, f: (c) => { c.beginPath(); c.moveTo(px, py); c.lineTo(ex, ey); c.stroke(); } });
      if (kind < 0.45) strokes.push({ w: 7, f: (c) => { c.beginPath(); c.arc(ex + Math.cos(b) * r, ey + Math.sin(b) * r, r, 0, 6.3); c.stroke(); } });
      else if (kind < 0.8) fills.push((c) => { c.beginPath(); c.ellipse(ex + Math.cos(b) * 18, ey + Math.sin(b) * 18, 24, 10, b, 0, 6.3); c.fill(); });
      else fills.push((c) => { c.beginPath(); c.arc(ex, ey, r * 0.6, 0, 6.3); c.fill(); });
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = R.r(0, N), y = R.r(0, N), r = R.r(24, 44);
    strokes.push({ w: 9, f: (c) => { c.beginPath(); c.arc(x, y, r, 0, 6.3); c.stroke(); } });
  }
  wrap((ox, oy) => {
    g.save(); g.translate(ox, oy);
    g.strokeStyle = '#222'; g.fillStyle = '#222';
    g.save(); g.translate(4, 6);
    for (const s of strokes) { g.lineWidth = s.w + 9; s.f(g); }
    for (const f of fills) f(g);
    g.restore();
    g.strokeStyle = '#eee'; g.fillStyle = '#ddd';
    for (const s of strokes) { g.lineWidth = s.w; s.f(g); }
    for (const f of fills) f(g);
    g.restore();
  });
  // Panel joints.
  g.fillStyle = '#111';
  for (const k of [0, N / 2]) { g.fillRect(k, 0, 4, N); g.fillRect(0, k, N, 4); }
  const src = pixels(g), h = new Float32Array(N * N), t = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) h[i] = src[i * 4] / 255;
  const at = (A: Float32Array, x: number, y: number) => A[((y + N) % N) * N + ((x + N) % N)];
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) t[y * N + x] = (at(h, x - 1, y) + 2 * at(h, x, y) + at(h, x + 1, y)) / 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = (at(t, x, y - 1) + 2 * at(t, x, y) + at(t, x, y + 1)) / 4;
  }
  const out = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = at(h, x + 1, y) - at(h, x - 1, y), dy = at(h, x, y + 1) - at(h, x, y - 1);
    out[i * 4] = Math.max(0, Math.min(255, 128 - dx * 420)); out[i * 4 + 1] = Math.max(0, Math.min(255, 128 - dy * 420));
    out[i * 4 + 2] = h[i] * 255; out[i * 4 + 3] = 255;
  }
  return { w: N, h: N, data: out };
}

const rgb = (r: number, g: number, b: number, k = 1) => `rgb(${Math.round(Math.min(255, r * k))},${Math.round(Math.min(255, g * k))},${Math.round(Math.min(255, b * k))})`;
const leafCol = (R: Rng, k = 1, y = R.next()) => {
  const v = R.r(0.75, 1.2) * k;
  return rgb(66 + 40 * y, 94 + 36 * y, 56 + 12 * y, v);
};
/** Pointed leaf with a lighter half. */
function leaf(g: G, x: number, y: number, a: number, L: number, w: number, col: string) {
  const c = Math.cos(a), s = Math.sin(a), ex = x + c * L, ey = y + s * L, mx = x + c * L * 0.45, my = y + s * L * 0.45;
  g.fillStyle = col; g.beginPath(); g.moveTo(x, y);
  g.quadraticCurveTo(mx - s * w * 1.6, my + c * w * 1.6, ex, ey);
  g.quadraticCurveTo(mx + s * w * 1.6, my - c * w * 1.6, x, y);
  g.fill();
}
/** Fill transparent texels with foliage colour so mips keep clean edges. */
function cutout(g: G, fill = [70, 96, 42]): Img {
  const d = pixels(g);
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 40) { d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; }
  return { w: N, h: N, data: d };
}

/** Curtain of fine trailing strands, gathered in drifts, hanging from the top edge. */
function vines(seed: number, count: number, reach: number, mass: number, bloom: number): Img {
  const g = canvas(), R = new Rng(seed), ph = [R.r(0, 6), R.r(0, 6), R.r(0, 6)];
  const drift = (x: number) => { const u = (x / N) * Math.PI * 2; return 0.5 + 0.26 * Math.sin(u * 2 + ph[0]) + 0.16 * Math.sin(u * 3 + ph[1]) + 0.1 * Math.sin(u * 7 + ph[2]); };
  // Draw back to front in a few layers, so nearer strands shade those behind.
  type Dab = [number, number, number, number, string];
  const layers: { dabs: Dab[]; stems: { pts: number[]; col: string; w: number }[] }[] = [0, 1, 2, 3].map(() => ({ dabs: [], stems: [] }));
  for (let n = 0; n < count; n++) {
    const depth = n / count, { dabs, stems } = layers[Math.floor(depth * 4)];
    let x = R.r(0, N);
    for (let tries = 0; tries < 4 && R.next() > drift(x) * 1.4; tries++) x = R.r(0, N);
    const w = drift(x), L = Math.min(N - 8, N * reach * (0.4 + 0.7 * R.next() ** 0.7) * (0.55 + 0.75 * w));
    const k = (0.45 + 0.75 * depth) * (0.8 + 0.4 * w), hue = R.next(), sway = R.r(1, 9), p = R.r(0, 6), lean = R.r(-26, 26) + 14 * Math.sin((x / N) * Math.PI * 4 + ph[1]), dry = R.next() < 0.05, pink = R.next() < bloom;
    const X = (y: number) => x + (lean * y) / N + (Math.sin(y * 0.022 + p) + 0.5 * Math.sin(y * 0.061 + p * 2)) * sway * (0.3 + y / 250);
    const pts: number[] = [];
    for (let y = 0; y <= L; y += 12) pts.push(X(y), y);
    stems.push({ pts, col: dry ? rgb(110, 92, 64, k) : rgb(60, 78, 46, k), w: 2.2 });
    for (let y = R.r(0, 8), i = 0; y < L; y += R.r(4, 7.5) * (1 + y / L * 0.6), i++) {
      const t = y / L, side = i % 2 ? 1 : -1, len = (10 - 3 * t) * R.r(0.75, 1.25);
      if (dry && R.next() < 0.55) continue;
      if (R.next() < 0.07) { y += R.r(6, 18); continue; }
      const col = dry ? rgb(128, 108, 70, k) : pink && t < 0.45 && R.next() < 0.5 ? rgb(185, 62, 112, k * R.r(0.8, 1.2)) : leafCol(R, k * (0.85 + 0.3 * t), hue * 0.7 + R.next() * 0.3);
      dabs.push([X(y), y, Math.PI / 2 + side * R.r(0.3, 0.95), len, col]);
    }
  }
  // Leafy mass spilling over the edge in uneven lobes.
  const lobes = Math.round(16 * mass);
  for (let i = 0; i < lobes; i++) {
    const cx = R.r(0, N), r = R.r(16, 40) * (0.5 + drift(cx)), cy = R.r(-6, 30) * mass, hue = R.next(), pink = R.next() < bloom * 1.5;
    for (let j = 0; j < r * 6; j++) {
      const a = R.r(0, 6.3), q = Math.sqrt(R.next()), x = cx + Math.cos(a) * r * q, y = cy + Math.sin(a) * r * q * 0.9, f = j / (r * 6);
      const k = 0.5 + 0.7 * f;
      layers[Math.min(3, Math.floor(f * 4))].dabs.push([x, y, R.r(0.3, 2.8), R.r(8, 13), pink && R.next() < 0.45 ? rgb(190, 64, 114, k) : leafCol(R, k, hue)]);
    }
  }
  g.lineCap = 'round';
  for (const { dabs, stems } of layers) for (const ox of [-N, 0, N]) {
    for (const s of stems) {
      if (s.pts[0] + ox < -70 || s.pts[0] + ox > N + 70) continue;
      g.strokeStyle = s.col; g.lineWidth = s.w; g.beginPath(); g.moveTo(s.pts[0] + ox, 0);
      for (let i = 2; i < s.pts.length; i += 2) g.lineTo(s.pts[i] + ox, s.pts[i + 1]);
      g.stroke();
    }
    for (const [x, y, a, L, c] of dabs) if (x + ox > -16 && x + ox < N + 16) leaf(g, x + ox, y, a, L, L * 0.32, c);
  }
  return cutout(g, [72, 96, 56]);
}

/** Creeper climbing a column; alpha marks where leaves cover the concrete. */
function creeper(): Img {
  const g = canvas(), R = new Rng(9);
  const items: [number, number, number, number, number][] = [];
  for (let i = 0; i < 22; i++) {
    let x = R.r(0, N), y = R.r(0, N), a = -Math.PI / 2 + R.r(-1, 1);
    for (let k = 0; k < 70; k++) {
      a += R.r(-0.45, 0.45); x = (x + Math.cos(a) * 7 + N) % N; y = (y + Math.sin(a) * 7 + N) % N;
      for (let j = 0; j < 4; j++) items.push([x + R.r(-14, 14), y + R.r(-14, 14), R.r(0, 6.3), R.r(9, 16), R.r(0.55, 1.25)]);
    }
  }
  items.sort((a, b) => a[4] - b[4]);
  wrap((ox, oy) => { for (const [x, y, a, L, k] of items) if (x + ox > -20 && x + ox < N + 20 && y + oy > -20 && y + oy < N + 20) leaf(g, x + ox, y + oy, a, L, L * 0.36, rgb(92, 128, 72, k)); });
  return cutout(g);
}

/** Back wall of the food hall, four stalls side by side. Each quarter is 3.2 m wide and 4.4 m tall. */
function stalls(): Img {
  const g = canvas(), R = new Rng(77), W = N / 4, M = N / 4.4;
  // Rows from the floor up, in metres.
  const Y = (h: number) => N - h * M;
  const rect = (c: string | CanvasGradient, x: number, h0: number, w: number, h1: number) => { g.fillStyle = c; g.fillRect(x, Y(h1), w, (h1 - h0) * M); };
  const grad = (h0: number, h1: number, a: string, b: string) => { const q = g.createLinearGradient(0, Y(h1), 0, Y(h0)); q.addColorStop(0, b); q.addColorStop(1, a); return q; };
  const word = (s: string, x: number, h: number, px: number, c: string) => {
    g.save(); g.translate(x, Y(h)); g.scale(0.42, 1);
    g.fillStyle = c; g.font = `italic 800 ${px}px "Trebuchet MS", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 0);
    g.restore();
  };
  const glow = (x: number, h: number, r: number, c: string) => {
    g.save(); g.translate(x, Y(h)); g.scale(0.5, 1);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
  };
  const goods = (x0: number, x1: number, h: number, cols: string[], tall = 0.22) => {
    rect('#2a201a', x0, h - 0.05, x1 - x0, h);
    for (let x = x0 + 2; x < x1 - 5; x += R.r(4, 8)) rect(R.pick(cols), x, h, R.r(3, 6), h + R.r(0.08, tall));
  };
  const board = (x: number, h: number, w: number, ht: number, bg: string) => {
    rect('#1a1614', x - 1.5, h - 0.04, w + 3, h + ht + 0.04); rect(bg, x, h, w, h + ht);
    g.fillStyle = R.pick(['#c0392b', '#e08e2b', '#6a8f3a', '#8a4b2a', '#d8b040']); g.beginPath(); g.ellipse(x + w * 0.3, Y(h + ht * 0.55), w * 0.2, ht * M * 0.3, 0, 0, 6.3); g.fill();
    for (let j = 0; j < 4; j++) rect('rgba(60,40,30,0.7)', x + w * 0.58, h + 0.08 + j * ht * 0.2, w * R.r(0.2, 0.36), h + 0.11 + j * ht * 0.2);
  };
  const names = ['Wok', 'Cafe', 'Grill', 'Bakery'];
  for (let i = 0; i < 4; i++) {
    const x = i * W;
    // Grey plaster above, lit from below.
    rect(grad(0, 4.4, '#6a625a', '#2c2a2a'), x, 0, W, 4.4);
    glow(x + W / 2, 3.2, 150, 'rgba(255,190,120,0.35)');
    if (i === 0) {
      // Open kitchen under a steel hood, with a lit sign.
      rect(grad(1.0, 2.9, '#8a7a68', '#f4e2c4'), x + 8, 1.0, W - 16, 2.9);
      rect('#201a18', x + 8, 2.3, W - 16, 2.9);
      for (let k = 0; k < 3; k++) board(x + 12 + k * 36, 2.36, 32, 0.48, k === 1 ? '#f0c060' : '#f8f0e0');
      rect(grad(1.85, 2.25, '#5a5652', '#c8c0b4'), x + 16, 1.85, W - 32, 2.25);
      rect('#3e3a38', x + 14, 1.0, W - 28, 1.3);
      for (let k = 0; k < 6; k++) rect(R.pick(['#d0c8bc', '#2e2a28', '#a07040']), x + 18 + k * 16, 1.3, 11, 1.3 + R.r(0.1, 0.32));
      glow(x + 50, 1.4, 50, 'rgba(255,120,40,0.8)');
      rect('#3a2a20', x + 6, 3.0, W - 12, 3.7);
      word(names[i], x + W / 2, 3.35, 64, '#ff9a40');
    } else if (i === 1) {
      // Cafe: timber slats, shelves and a bright menu strip.
      rect('#3a2618', x + 6, 1.0, W - 12, 3.1);
      for (let k = 8; k < W - 8; k += 5) rect(grad(1.0, 3.1, '#5a3a22', '#b07a44'), x + k, 1.0, 3, 3.1);
      for (let k = 0; k < 4; k++) board(x + 10 + k * 28, 2.4, 25, 0.55, ['#f8ecd0', '#e8f0d8', '#f8d8c0', '#f8ecd0'][k]);
      for (let r = 0; r < 2; r++) goods(x + 10, x + W - 10, 1.45 + r * 0.4, ['#e8dcc0', '#a33a30', '#e0a040', '#3c6e9a', '#5c8a3c', '#f4eee4']);
      rect('#8a8a88', x + 20, 1.0, 30, 1.35); rect('#222', x + 24, 1.05, 22, 1.2);
      word(names[i], x + W / 2, 3.45, 70, '#ff8a2c');
    } else if (i === 2) {
      // Bar with backlit bottles and a screen.
      rect('#1c1614', x + 6, 1.0, W - 12, 3.2);
      for (let r = 0; r < 3; r++) {
        const h = 1.25 + r * 0.45;
        rect(grad(h, h + 0.4, '#ffb860', '#7a4a20'), x + 10, h, 70, h + 0.4);
        goods(x + 10, x + 80, h, ['#3a2414', '#5a3a18', '#2a3a20', '#7a2a18', '#e8c890'], 0.3);
      }
      rect('#d8ecff', x + 88, 1.0, 30, 2.6); for (let r = 0; r < 5; r++) goods(x + 89, x + 117, 1.1 + r * 0.3, ['#c0392b', '#2e7d4a', '#e0a040', '#2c5e9a']);
      rect('#111', x + 28, 2.7, 72, 3.5); rect(grad(2.75, 3.45, '#c8283a', '#f05a4a'), x + 31, 2.75, 66, 3.45);
      g.fillStyle = '#7ad8f0'; g.beginPath(); g.ellipse(x + 64, Y(3.1), 11, 26, 0, 0, 6.3); g.fill();
    } else {
      // Bakery: white tile, bread racks and a dark sign band.
      rect(grad(1.0, 3.0, '#b0a898', '#fff4e0'), x + 8, 1.0, W - 16, 3.0);
      g.fillStyle = 'rgba(90,70,50,0.2)';
      for (let h = 1.1; h < 3; h += 0.15) g.fillRect(x + 8, Y(h), W - 16, 1.5);
      for (let r = 0; r < 3; r++) {
        const h = 1.15 + r * 0.38; rect('#6a4a2c', x + 12, h - 0.05, 64, h);
        for (let k = 0; k < 7; k++) { g.fillStyle = R.pick(['#b8742c', '#d8a050', '#8a5020']); g.beginPath(); g.ellipse(x + 18 + k * 9, Y(h + 0.1), 4.5, 11, 0, 0, 6.3); g.fill(); }
      }
      board(x + 84, 1.5, 32, 1.0, '#2a3a30');
      rect('#2c2622', x + 6, 3.0, W - 12, 3.65);
      word(names[i], x + W / 2, 3.32, 58, '#ffe0a0');
    }
    rect('#2a221e', x, 0, W, 1.0);
    // Downlights along the top.
    for (let k = 0; k < 3; k++) glow(x + 24 + k * 40, 4.05, 40, 'rgba(255,225,170,0.95)');
    // Shade toward the piers.
    const side = g.createLinearGradient(x, 0, x + W, 0);
    side.addColorStop(0, 'rgba(0,0,0,0.75)'); side.addColorStop(0.12, 'rgba(0,0,0,0)'); side.addColorStop(0.88, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,0.75)');
    g.fillStyle = side; g.fillRect(x, 0, W, N);
  }
  return { w: N, h: N, data: pixels(g) };
}

/** Generic lettering for the entrances, on transparency. Each row is drawn 4:1. */
function signs(): Img {
  const g = canvas();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const line = (s: string, row: number, col: string) => {
    g.save(); g.translate(N / 2, row * 128 + 66); const k = N / (128 * 4); g.scale(k, 1);
    g.fillStyle = col; g.font = 'italic 800 100px "Trebuchet MS", "Arial Rounded MT Bold", Arial, sans-serif'; g.fillText(s, 0, 0, (N - 40) / k);
    g.restore();
  };
  line('Kitchen', 0, '#ff6a14');
  line('Eatery', 1, '#ff7418');
  line('Cafe', 2, '#ff6a14');
  line('Noodles', 3, '#ff9a40');
  return cutout(g, [255, 110, 20]);
}

/** Row 0 is the top of each drawing. */
export function makeTextures() {
  const chains = [buildMips(vines(3, 135, 1.1, 1.0, 0.02), 'coverage', 128), buildMips(vines(8, 60, 1.05, 0.6, 0.06), 'coverage', 128),
    buildMips(creeper(), 'coverage'), buildMips(stalls(), 'opaque'), buildMips(signs(), 'coverage')];
  const bump = buildMips(relief(), 'opaque');
  const tex = arrayTexture(chains, true, 4) as unknown as THREE.Texture, cast = arrayTexture([bump], false, 4) as unknown as THREE.Texture;
  return { tex, cast, bytes: [...chains, bump].reduce((s, c) => s + c.reduce((q, m) => q + m.data.byteLength, 0), 0) };
}
