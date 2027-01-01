import * as THREE from 'three';
import { G, M, Rng, S, mixHex, scaleHex, type Rect, type V, type Xf } from '../../stretch/dress/geo';
import { chair, plant, table } from '../../stretch/dress/props';
import type { Site } from '../../stretch/dress/site';

/** Addresses modelled here in full, in place of the shared shophouse kit. */
export const AUTHORED = ['212', '214'];
export const GABLE = 'w172768812', GABLE_NEXT = 'w172768838';

type Hole = [number, number, number, number]; // x0, x1, y0, y1
type Prof = [number, number][];

const CORNICE: Prof = [[0, 0], [0.08, 0], [0.08, 0.1], [0.16, 0.14], [0.26, 0.24], [0.32, 0.26], [0.32, 0.4], [0.26, 0.46], [0, 0.5]];
const BAND: Prof = [[0, 0], [0.07, 0.02], [0.12, 0.08], [0.12, 0.18], [0, 0.22]];
const FL = 0.15;

// ---------------------------------------------------------------- lettering

const CELLS = {
  gable: [0, 0, 1024, 352], taj: [0, 400, 768, 160], blade: [800, 400, 112, 392], coffee: [0, 576, 768, 224],
  menu: [0, 816, 160, 200], poster: [176, 816, 128, 200], dishes: [320, 816, 576, 200],
} as const;
type Cell = keyof typeof CELLS;
const cell = (c: Cell): Rect => { const [x, y, w, h] = CELLS[c]; return [(x + 2) / 1024, 1 - (y + h - 2) / 1024, (x + w - 2) / 1024, 1 - (y + 2) / 1024]; };

/** Painted lettering and shop graphics for the authored corners, with invented names. */
export function letteringAtlas(hi: boolean) {
  const k = hi ? 2 : 1, cv = document.createElement('canvas'); cv.width = cv.height = 1024 * k;
  const c = cv.getContext('2d')!; c.scale(k, k);
  const r = new Rng(199);
  const text = (t: string, x: number, y: number, px: number, col: string, max: number, font = 'bold', fam = 'Arial, Helvetica, sans-serif') => {
    c.font = `${font} ${px}px ${fam}`; c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y, max);
  };
  const fill = (id: Cell, col: string) => { const [x, y, w, h] = CELLS[id]; c.fillStyle = col; c.fillRect(x, y, w, h); return [x, y, w, h] as const; };
  const swirl = (x: number, y: number, s: number) => {
    c.strokeStyle = '#f4f0ea'; c.lineCap = 'round'; c.lineWidth = s * 0.16;
    c.beginPath(); c.moveTo(x - s * 0.1, y - s); c.bezierCurveTo(x - s * 0.7, y - s * 0.2, x - s * 0.2, y + s * 0.6, x + s * 0.1, y + s); c.stroke();
    c.beginPath(); c.moveTo(x + s * 0.6, y - s * 0.8); c.bezierCurveTo(x + s * 0.3, y - s * 0.2, x - s * 0.2, y - s * 0.1, x - s * 0.25, y); c.bezierCurveTo(x + s * 0.4, y + s * 0.1, x + s * 0.5, y + s * 0.8, x + s * 0.9, y + s * 0.8); c.stroke();
  };
  const INK = '#f4f0ea', SERIF = 'Georgia, serif';
  swirl(512, 100, 80);
  text('wellness spa', 512, 212, 40, INK, 500, 'italic', SERIF);
  text('Massage  •  Reflexology  •  Spa', 512, 268, 84, INK, 960, 'normal');
  text('Open Till 10.30PM', 512, 326, 44, INK, 500);
  { const [x, y, w, h] = fill('blade', '#9a1c30'); c.strokeStyle = INK; c.lineWidth = 3; c.strokeRect(x + 7, y + 7, w - 14, h - 14); swirl(x + w / 2, y + 70, 36); c.save(); c.translate(x + w / 2, y + 250); c.rotate(Math.PI / 2); text('MASSAGE', 0, 0, 64, INK, 240); c.restore(); }
  { const [x, y, w, h] = fill('taj', '#1f6a5c'); c.strokeStyle = '#d8c890'; c.lineWidth = 5; c.strokeRect(x + 10, y + 10, w - 20, h - 20); text('AUTHENTIC INDIAN CUISINE', x + w / 2, y + h / 2 + 4, 64, INK, w - 60, 'normal', SERIF); }
  { const [x, y, w, h] = fill('coffee', '#ecebe6'); text('COFFEE', x + w / 2, y + h / 2 + 8, 180, '#1a1a1a', w - 70); }
  { const [x, y, w] = fill('menu', '#b89a60'); c.fillStyle = '#3a2c18'; for (let i = 0; i < 18; i++) c.fillRect(x + 16, y + 14 + i * 10, (w - 32) * r.r(0.5, 1), 4); }
  { const [x, y] = fill('poster', '#6a86b0'); c.fillStyle = '#e8ecf0'; for (const o of [36, 92]) { c.beginPath(); c.arc(x + o, y + 34, 18, 0, 7); c.fill(); } text('SAVING', x + 64, y + 84, 24, '#fff', 112); text('ENERGY', x + 64, y + 114, 24, '#fff', 112); c.fillStyle = '#e8c040'; c.fillRect(x + 54, y + 144, 20, 30); }
  { const [x, y] = fill('dishes', '#2a1a14'); for (let i = 0; i < 8; i++) { c.fillStyle = '#c8a060'; c.fillRect(x + 8 + i * 71, y + 16, 62, 168); c.fillStyle = r.pick(['#8a3a18', '#a86a20', '#5a6a2a']); c.beginPath(); c.arc(x + 39 + i * 71, y + 90, 25, 0, 7); c.fill(); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { t, bytes: 1024 * 1024 * k * k * 5.33 };
}

// ---------------------------------------------------------------- helpers

/** Wall in the pen's xy plane with openings, split finely enough to carry baked light and tone. */
function wall(g: G, x0: number, x1: number, y0: number, y1: number, z: number, holes: Hole[] = [], shade?: (x: number, y: number) => number) {
  const cuts = (a: number, b: number, extra: number[]) => {
    const n = Math.max(1, Math.ceil((b - a) / 1.4)), s = [a, b, ...extra.filter((e) => e > a && e < b)];
    for (let i = 1; i < n; i++) s.push(a + ((b - a) * i) / n);
    return s.sort((p, q) => p - q).filter((v, i, l) => !i || v - l[i - 1] > 0.01);
  };
  const xs = cuts(x0, x1, holes.flatMap((h) => [h[0], h[1]])), ys = cuts(y0, y1, holes.flatMap((h) => [h[2], h[3]]));
  const base = g.col;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const a = xs[i], b = xs[i + 1], c = ys[j], d = ys[j + 1], mx = (a + b) / 2, my = (c + d) / 2;
    if (holes.some((h) => mx > h[0] && mx < h[1] && my > h[2] && my < h[3])) continue;
    const v = (x: number, y: number) => { const k = shade ? shade(x, y) : 1; g.col = [base[0] * k, base[1] * k, base[2] * k]; return g.v(x, y, z, 0, 0, 1, x, y, Math.min(1, 0.4 + 0.6 * k)); };
    g.quadIdx(v(a, c), v(b, c), v(b, d), v(a, d));
  }
  g.col = base;
}

/** Shaded reveals of an opening. */
function reveal(g: G, [a, b, c, d]: Hole, z: number, dep: number, floor = true) {
  const k = z - dep;
  g.quad([a, c, z], [a, c, k], [a, d, k], [a, d, z], 0.7, 0.6); g.quad([b, c, k], [b, c, z], [b, d, z], [b, d, k], 0.7, 0.6);
  g.under(a, k, b, z, d, 0.45); if (floor) g.top(a, k, b, z, c, 0.8);
}

/** Grime toward the ground and under ledges. */
const weather = (ledges: number[], seed: number) => (x: number, y: number) => {
  let k = 0.95 + 0.05 * Math.sin(x * 1.3 + seed) * Math.sin(y * 0.9 + x * 0.4);
  k *= 0.82 + 0.18 * Math.min(1, Math.max(0, y / 1.6));
  for (const l of ledges) if (y <= l && y > l - 1.2) k *= 0.86 + 0.14 * ((l - y) / 1.2);
  return k;
};

/** Pier with horizontal rustication grooves. */
function rusticated(g: G, x: number, w: number, y0: number, y1: number, z0: number, z1: number, hex: number) {
  g.m(M.plaster, scaleHex(hex, 0.72)).bx(x - w / 2 + 0.03, y0, z0, x + w / 2 - 0.03, y1, z1 - 0.03, 12);
  const n = Math.max(1, Math.round((y1 - y0) / 0.48)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) g.m(M.plaster, scaleHex(hex, 0.97 + 0.03 * ((i * 7) % 3) / 2)).bx(x - w / 2, y0 + i * h + 0.02, z0, x + w / 2, y0 + (i + 1) * h - 0.02, z1, 0, 0.85);
}

/** Parapet panel pierced with a row of crossed openings. */
function pierced(g: G, x0: number, x1: number, y0: number, y1: number, z: number, hex: number, hi: boolean) {
  g.m(M.plaster, hex);
  g.bx(x0, y0, z - 0.3, x1, y0 + 0.22, z); g.bx(x0, y1 - 0.2, z - 0.34, x1, y1, z + 0.06);
  const a = y0 + 0.22, b = y1 - 0.2, h = b - a, n = Math.max(1, Math.round((x1 - x0) / (h * 1.1))), w = (x1 - x0) / n;
  for (let i = 0; i <= n; i++) g.bx(x0 + i * w - 0.04, a, z - 0.24, x0 + i * w + 0.04, b, z - 0.06, 12);
  for (let i = 0; i < n; i++) {
    const l = x0 + i * w, cx = l + w / 2, cy = (a + b) / 2;
    if (hi) for (const s of [-1, 1]) g.in(g.f.roll(cx, cy, z - 0.15, s * Math.atan2(h, w)), () => { const L = Math.hypot(w, h) / 2; g.bx(-L, -0.03, -0.06, L, 0.03, 0.06, 3); });
    else { g.bar([l + 0.04, a, z - 0.15], [l + w - 0.04, b, z - 0.15], 0.1, 0.06); g.bar([l + 0.04, b, z - 0.15], [l + w - 0.04, a, z - 0.15], 0.1, 0.06); }
  }
}

/** Balustrade between two piers. */
function balusters(g: G, x0: number, x1: number, y0: number, y1: number, z: number, hex: number) {
  g.m(M.plaster, hex);
  g.bx(x0, y0, z - 0.3, x1, y0 + 0.2, z); g.bx(x0, y1 - 0.18, z - 0.34, x1, y1, z + 0.06);
  for (let x = x0 + 0.12; x < x1 - 0.05; x += 0.2) g.bx(x - 0.045, y0 + 0.2, z - 0.2, x + 0.045, y1 - 0.18, z - 0.1, 12, 0.7);
}

/** Small barred window with a pair of open louvred leaves. */
function barred(g: G, h: Hole, z: number, hex: number, hi: boolean, lit: number) {
  const [a, b, c, d] = h, D = 0.3, DARK = 0x24262a;
  g.m(M.plaster, scaleHex(hex, 0.9)); reveal(g, h, z, D);
  g.m(S.room, 0xffd0a0, lit, 40.7).panel(a, c, b, d, z - D);
  g.m(M['timber-painted'], DARK);
  g.bx(a, c, z - D, b, c + 0.07, z - D + 0.08, 32); g.bx(a, d - 0.07, z - D, b, d, z - D + 0.08, 32);
  for (const x of [a, b - 0.07]) g.bx(x, c, z - D, x + 0.07, d, z - D + 0.08, 32);
  g.bx(a, d - 0.5, z - D, b, d - 0.44, z - D + 0.08, 32);
  g.metal(0x2a2a2c, 0.5);
  for (let x = a + 0.16; x < b - 0.1; x += hi ? 0.13 : 0.2) g.bx(x - 0.018, c, z - 0.14, x + 0.018, d, z - 0.1, 12);
  g.m(M.plaster, hex).bx(a - 0.12, c - 0.12, z, b + 0.12, c, z + 0.14, 32);
  const w = (b - a) / 2, H = d - c;
  for (const [x, yaw] of [[a, -2.6], [b, Math.PI + 2.3]] as const) g.in(g.f.at(x, c, z + 0.03, yaw), () => {
    g.m(M['timber-painted'], DARK);
    g.bx(0, 0, -0.025, 0.06, H, 0.025); g.bx(w - 0.06, 0, -0.025, w, H, 0.025);
    for (const y of [0, H * 0.62, H - 0.07]) g.bx(0, y, -0.025, w, y + 0.07, 0.025);
    g.m(S.shutter, 0x3a3c40).bx(0.06, 0.07, -0.012, w - 0.06, H * 0.62, 0.012, 15);
    if (hi) for (let y = H * 0.62 + 0.12; y < H - 0.1; y += 0.1) g.bx(0.06, y, -0.012, w - 0.06, y + 0.04, 0.012, 3);
    else g.bx(0.06, H * 0.8, -0.012, w - 0.06, H * 0.8 + 0.05, 0.012, 3);
  });
}

/** Furnished room behind an opening, lit day and night. */
function room(site: Site, g: G, [a, b, c, d]: Hole, z: number, D: number, wallC: number, light: V, seed: number) {
  const k = z - D, f = g.f;
  g.enc = 0.9; g.recv = 0.2; g.fill = light;
  g.m(M.tile, 0x8a8074).top(a, k, b, z, c, 0.8);
  g.m(M.plaster, 0xc8c0b4).under(a, k, b, z, d + 0.3);
  g.m(M.plaster, wallC); g.panel(a, c, b, d + 0.3, k, 0.7, 1);
  g.quad([a, c, z], [a, c, k], [a, d + 0.3, k], [a, d + 0.3, z], 0.8, 0.9); g.quad([b, c, k], [b, c, z], [b, d + 0.3, z], [b, d + 0.3, k], 0.8, 0.9);
  g.bx(a, d, z - 0.3, b, d + 0.3, z - 0.25);
  g.glow(0xffe0b8, 4); for (let q = z - 1; q > k + 0.5; q -= 1.6) g.bx((a + b) / 2 - 0.5, d + 0.24, q - 0.1, (a + b) / 2 + 0.5, d + 0.28, q + 0.1, 4);
  g.m(M.timber, 0x4a3020).bx(a + 0.3, c, k + 0.6, b - 0.3, c + 1.0, k + 1.1, 8);
  for (let i = 0; i < 3; i++) g.img(site.img('dish', i + seed), 0.8, S.screen).panel(a + 0.3 + (i * (b - a - 0.6)) / 3, c + 1.7, a + 0.25 + ((i + 1) * (b - a - 0.6)) / 3, c + 2.4, k + 0.03);
  g.in(f.at(0, c, 0), () => { for (let q = z - 1.3; q > k + 1.8; q -= 1.8) for (const x of [a + 0.8, b - 0.8]) { table(site, g, x, q, false, false); chair(g, x, q + 0.65, Math.PI, 0x3a2a20); chair(g, x, q - 0.65, 0, 0x3a2a20); } });
  g.enc = 0; g.recv = 1; g.fill = [0, 0, 0];
}

function board(g: G, L: G, id: Cell, x0: number, y0: number, x1: number, y1: number, z: number, edge: number, em = 0.9) {
  g.flat(edge, 0.45).bx(x0 - 0.04, y0 - 0.04, z, x1 + 0.04, y1 + 0.04, z + 0.12, 32);
  L.f = g.f; L.img(cell(id), em, S.screen).panel(x0, y0, x1, y1, z + 0.125);
}

function whiteChair(g: G, x: number, z: number, yaw: number) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.gloss(0xe4e4e0); g.box(0, 0.43, 0, 0.44, 0.04, 0.42, 0);
    for (const sx of [-0.19, 0.19]) { g.rod([sx, 0, 0.2], [sx, 0.43, 0.18], 0.02, 4); g.rod([sx, 0, -0.24], [sx, 0.9, -0.24], 0.02, 4); g.rod([sx, 0.62, -0.2], [sx, 0.62, 0.18], 0.018, 4); g.rod([sx, 0.45, 0.18], [sx, 0.62, 0.18], 0.018, 4); }
    g.bx(-0.2, 0.86, -0.26, 0.2, 0.93, -0.22);
    for (const sx of [-0.09, 0, 0.09]) g.bx(sx - 0.025, 0.5, -0.25, sx + 0.025, 0.86, -0.23, 12);
  });
}

// ---------------------------------------------------------------- 212–214

/** Nos. 212 and 214: white two-storey corner house with a pierced parapet and an awning along Mosque Street. `f` sits at the centre of the front. */
function corner212(site: Site, L: G, f: Xf) {
  const g = site.g('facade'); g.f = f; const hi = site.hi;
  const W = 0xe6e6e2, T = 0xeeeeea, hw = 5.1, D = 15.5, GF = 4.3, TOP = 8.4, REC = 1.2;
  site.seed(212);
  // Core behind the openings.
  g.m(M.plaster, scaleHex(W, 0.92));
  g.bx(-hw, -0.3, -D, hw - 0.5, TOP, -6.5, 12 | 1 | 16, 0.75);
  g.bx(-hw, GF, -6.6, hw - 0.5, TOP, -6.5, 12);
  g.bx(-hw, -0.3, -6.5, -hw + 0.4, TOP, -0.4, 12 | 1, 0.75);
  g.bx(-hw, GF - 0.2, -6.5, hw - 0.5, TOP, -0.5, 8 | 4 | 2 | 1);
  g.m(M.roof, 0x6a6660).top(-hw, -D, hw, 0, TOP);
  g.m(M['clay-roof'], 0x8a5a48).quad([-hw + 0.4, TOP + 0.2, -1], [hw - 0.4, TOP + 0.2, -1], [hw - 0.4, TOP + 1.6, -5], [-hw + 0.4, TOP + 1.6, -5]);
  g.quad([hw - 0.4, TOP + 0.2, -9], [-hw + 0.4, TOP + 0.2, -9], [-hw + 0.4, TOP + 1.6, -5], [hw - 0.4, TOP + 1.6, -5]);

  // ---- front on South Bridge Road
  const front: Hole[] = [-3.6, -1.4, 1.4, 3.6].map((x) => [x - 0.55, x + 0.55, GF + 0.75, GF + 2.75]);
  g.m(M.plaster, W); wall(g, -hw, hw, GF, TOP, 0, front, weather([TOP], 1));
  front.forEach((h, i) => barred(g, h, 0, T, hi, i === 2 ? 1.2 : 0.05));
  g.m(M.plaster, T); g.mould(-hw, hw + 0.3, GF - 0.1, 0, CORNICE); g.mould(-hw, hw + 0.3, TOP - 0.4, 0, CORNICE);
  for (const x of [-hw + 0.25, 0, hw - 0.25]) {
    g.m(M.plaster, T).bx(x - 0.28, GF + 0.3, 0, x + 0.28, TOP - 0.4, 0.14, 32 | 12);
    g.bx(x - 0.34, GF + 0.3, 0, x + 0.34, GF + 0.6, 0.2, 32); g.bx(x - 0.34, TOP - 0.75, 0, x + 0.34, TOP - 0.4, 0.2, 32);
    g.bx(x - 0.3, TOP, -0.4, x + 0.3, TOP + 1.2, 0.1, 8);
    rusticated(g, x, 0.75, -0.2, GF - 0.9, -0.6, 0.12, W);
  }
  pierced(g, -hw + 0.55, -0.3, TOP + 0.1, TOP + 1.05, 0, T, hi); pierced(g, 0.3, hw - 0.55, TOP + 0.1, TOP + 1.05, 0, T, hi);
  g.m(M.plaster, W).bx(-hw, GF - 0.95, -0.5, hw, GF, 0.02);
  const shops: Hole[] = [[-hw + 0.65, -0.4, FL, GF - 0.95], [0.4, hw - 0.65, FL, GF - 0.95]];
  g.m(M['terracotta-floor'], 0x8a5a48).top(-hw, -REC, hw, 0.3, FL);
  g.enc = 0.4; g.m(M.plaster, 0xc8c8c4).under(-hw, -REC, hw, -0.5, GF - 0.95); g.enc = 0;
  shops.forEach((h, i) => {
    room(site, g, h, -REC, 4.6, i ? 0x6a5a4a : 0xb8b0a4, i ? [0.8, 0.62, 0.45] : [0.8, 0.72, 0.62], 1);
    g.m(M['timber-painted'], 0x1e2022);
    const [a, b, c, d] = h;
    for (let q = 0; q <= 4; q++) { const x = a + ((b - a) * q) / 4; g.bx(x - 0.05, c, -REC - 0.06, x + 0.05, d, -REC + 0.04, 12); }
    for (const y of [c, c + 0.9, c + 1.7, d - 0.6, d - 0.1]) g.bx(a, y, -REC - 0.06, b, y + 0.08, -REC + 0.04, 3);
    site.lamp(f.p((a + b) / 2, 2.6, 0.8), 0xffdcb8, 22, 10, f.z);
  });
  board(g, L, 'coffee', -4.1, GF - 0.9, -1.0, GF - 0.05, 0.02, 0x888888, 0.7);
  board(g, L, 'taj', 0.5, GF - 0.9, 4.6, GF - 0.05, 0.02, 0x1a4a40, 0.9);
  site.lamp(f.p(0, 5.5, 3), 0xffe8d0, 9, 10);

  // ---- Mosque Street side. x runs from the corner into the street.
  const s = f.at(hw, 0, 0, Math.PI / 2); g.f = s;
  const P1 = 2.3, P2 = 10.6, END = 10.9;
  const wins: Hole[] = [[4.0, 5.1, GF + 0.75, GF + 2.6], [8.0, 9.1, GF + 0.75, GF + 2.6]];
  g.m(M.plaster, W); wall(g, 0, END, GF, TOP, 0, wins, weather([TOP], 2));
  wins.forEach((h, i) => barred(g, h, 0, T, hi, i ? 1.0 : 0.05));
  g.m(M.plaster, T); g.mould(-0.3, END + 0.2, GF - 0.1, 0, CORNICE); g.mould(-0.3, END + 0.2, TOP - 0.4, 0, CORNICE);
  for (const x of [0.25, P1, 6.55, P2]) {
    const w = x === 6.55 ? 0.2 : 0.3;
    g.m(M.plaster, T).bx(x - w, GF + 0.35, 0, x + w, TOP - 0.4, 0.16, 32 | 12);
    g.bx(x - w - 0.07, GF + 0.35, 0, x + w + 0.07, GF + 0.62, 0.22, 32); g.bx(x - w - 0.07, TOP - 0.8, 0, x + w + 0.07, TOP - 0.4, 0.22, 32);
    if (x !== 6.55) {
      g.bx(x - 0.32, TOP, -0.4, x + 0.32, TOP + 1.2, 0.12, 8); g.bx(x - 0.37, TOP + 1.2, -0.45, x + 0.37, TOP + 1.3, 0.17);
      g.bx(x - 0.38, GF - 0.95, -0.4, x + 0.38, GF - 0.1, 0.16, 32);
      g.m(M.plaster, T).mould(x - 0.45, x + 0.45, GF - 0.1, 0.12, CORNICE);
    }
  }
  pierced(g, 0.57, P1 - 0.32, TOP + 0.1, TOP + 1.05, 0, T, hi); pierced(g, P1 + 0.32, P2 - 0.32, TOP + 0.1, TOP + 1.05, 0, T, hi);
  g.m(M.plaster, W).bx(0, GF - 0.95, -0.5, END, GF, 0);
  board(g, L, 'taj', 3.3, GF - 0.82, 7.3, GF - 0.08, 0, 0x1a4a40, 1.0);

  // Ground floor: open corner passage, glazed dining front, piers.
  rusticated(g, P1, 0.8, -0.2, GF - 0.95, -0.6, 0.14, W); rusticated(g, P2, 0.8, -0.2, GF - 0.95, -0.6, 0.14, W);
  const door: Hole = [3.3, 7.0, FL, GF - 1.0];
  g.m(M.plaster, W); wall(g, P1, P2, -0.3, GF - 0.9, 0, [door], (x, y) => weather([GF - 0.9], 3)(x, y) * 0.9);
  reveal(g, door, 0, 0.25, false);
  room(site, g, door, -0.25, 4.4, 0x5e5044, [0.9, 0.7, 0.5], 1);
  g.m(M['timber-painted'], 0x1c1e20);
  for (let q = 0; q <= 4; q++) { const x = door[0] + ((door[1] - door[0]) * q) / 4; g.bx(x - 0.05, FL, -0.3, x + 0.05, door[3], -0.2, 12); }
  for (const y of [FL, 1.0, 2.7]) g.bx(door[0], y, -0.3, door[1], y + 0.08, -0.2, 3);
  L.f = s; L.img(cell('dishes'), 0.5).panel(door[0] + 0.1, 2.8, door[1] - 0.1, door[3] - 0.02, -0.27);
  L.img(cell('menu'), 0.25).panel(P1 - 0.3, 1.3, P1 + 0.3, 2.7, 0.15);
  g.m(M['timber-painted'], 0x1e3a2a).bx(7.25, 2.0, 0, 7.85, 3.2, 0.06, 32);
  g.flat(0xc8b070, 0.5); for (let i = 0; i < 4; i++) g.panel(7.45, 2.15 + i * 0.25, 7.65, 2.3 + i * 0.25, 0.065);
  // Rear wing with a vent band and balustrade.
  g.m(M.plaster, mixHex(W, 0xd8d4cc, 0.4));
  const vent: Hole = [11.4, 15.0, 6.9, 7.7], side: Hole = [13.9, 15.0, FL, 2.5];
  wall(g, END, D, -0.3, TOP, -0.05, [vent, side], weather([TOP, 4.2], 4));
  g.m(M.plaster, W); reveal(g, vent, -0.05, 0.3); reveal(g, side, -0.05, 0.4);
  g.flat(0x1a1a1a, 0.9).panel(vent[0], vent[2], vent[1], vent[3], -0.35);
  g.m(M.concrete, 0xd8d8d4);
  for (let i = 1; i < 3; i++) { const y = vent[2] + (i * 0.8) / 3; g.bx(vent[0], y - 0.04, -0.3, vent[1], y + 0.04, -0.08, 3); }
  for (let x = vent[0] + 0.45; x < vent[1] - 0.1; x += 0.45) g.bx(x - 0.04, vent[2], -0.3, x + 0.04, vent[3], -0.08, 12);
  g.m(M['timber-painted'], 0x2a2420).panel(side[0], side[2], side[1], side[3], -0.45);
  g.m(M.plaster, T).mould(END, D, TOP - 0.3, -0.05, BAND); g.bx(D - 0.4, TOP, -0.4, D, TOP + 1.1, 0.05, 8);
  g.bx(12.9, TOP, -0.4, 13.2, TOP + 1.0, 0.05, 8);
  balusters(g, END, 12.9, TOP - 0.05, TOP + 0.9, -0.05, T); balusters(g, 13.2, D - 0.4, TOP - 0.05, TOP + 0.9, -0.05, T);
  g.flat(0xc8c8c4, 0.5).rod([END + 0.3, 4.1, 0.05], [D, 4.1, 0.05], 0.05, 6); g.rod([11.6, 4.1, 0.05], [11.6, 2.9, 0.05], 0.05, 6);
  g.m(M.paint, 0x3a5a8a).bx(11.3, 0.3, -0.05, 13.0, 2.9, 0.05, 32);
  L.f = s; L.img(cell('poster'), 0.2).panel(11.35, 0.35, 12.95, 2.85, 0.06);

  // Long awning.
  const A0 = 2.0, A1 = 12.6, AY = 3.42, AD = 1.9, drop = 0.55, n = hi ? 14 : 8;
  g.metal(0xc8cacc, 0.4).bx(A0, AY - 0.02, 0.05, A1, AY + 0.14, 0.3, 32);
  g.m(S.cloth, 0x2c3a38, 0.04);
  g.grid(n, 3, (u, v) => [A0 + u * (A1 - A0), AY - drop * (1 - v) - 0.05 * Math.sin(v * Math.PI) - 0.015 * Math.abs(Math.sin(u * Math.PI * n)), 0.2 + AD * (1 - v)], A1 - A0, AD, true);
  g.m(S.cloth, 0x1e2a2a, 0.04).quad2([A0, AY - drop - 0.28, AD + 0.2], [A1, AY - drop - 0.28, AD + 0.2], [A1, AY - drop, AD + 0.2], [A0, AY - drop, AD + 0.2]);
  g.metal(0xc8cacc, 0.4).rod([A0, AY - drop, AD + 0.2], [A1, AY - drop, AD + 0.2], 0.035, 6);
  for (const x of [A0 + 0.3, 7.3, A1 - 0.3]) g.rod([x, AY - 0.9, 0.05], [x, AY - drop, AD + 0.2], 0.02, 4);

  // Terrace with tables.
  const p = site.g('props'); p.f = s;
  p.m(M.concrete, 0x8e8a84).bx(1.9, -0.3, 0, 13.2, 0.3, 2.0, 8 | 4, 0.7);
  p.m(M['terracotta-floor'], 0x8e5444).top(1.9, 0, 13.2, 2.0, 0.3);
  p.f = s.at(0, 0.3, 0);
  [3.6, 5.9, 8.3, 10.9].forEach((x, i) => {
    table(site, p, x, 1.05, true, true);
    for (const sd of [-1, 1]) {
      const yaw = -sd * Math.PI / 2 + site.rng.r(-0.3, 0.3);
      whiteChair(p, x + sd * 0.68, 1.05 + site.rng.r(-0.1, 0.1), yaw);
      if ((i + (sd > 0 ? 1 : 0)) % 3 === 0) site.person(p.f, x + sd * 0.68, 1.05, yaw, 'eat', { seat: 0.45, style: 'tourist' });
    }
    site.blob(p.f, x, 1.05, 1.6, 0.9, 0.35);
    g.glow(0xffd8a8, 5).box(x, AY - 0.42, 1.1, 0.5, 0.05, 0.12, 4);
    site.lamp(s.p(x, 2.5, 1.3), 0xffd8b0, 9, 6);
  });
  plant(site, p, 14.2, 0.9, 1.3, 1);
  // Spill from the street lamps across Mosque Street keeps the relief readable after dark.
  for (const x of [2.5, 8, 13]) site.lamp(s.p(x, 6.0, 4.5), 0xfff0e0, 13, 13);
  // Boundary wall of the mosque beyond.
  g.m(M['plaster-rough'], 0xd8d6ce); wall(g, D, D + 14, -0.3, 3.0, -0.3, [], weather([3.0], 5));
  g.m(M.plaster, 0xe4e2dc).bx(D, 3.0, -0.65, D + 14, 3.15, -0.22);
  g.m(M.plaster, 0xd8d6ce).bx(D, -0.3, -0.6, D + 14, 3.0, -0.31, 12 | 16);
  for (let x = D + 0.3; x < D + 14; x += 4.5) g.m(M.plaster, 0xe0ded6).bx(x - 0.25, -0.3, -0.7, x + 0.25, 3.3, -0.15, 8, 0.7);
}

// ---------------------------------------------------------------- 199

/** The city's shell of No. 199: `f` at the rear end of its Cross Street wall, +x toward the corner. `next` is the width of No. 201 behind it, or 0. `room` is the free depth before the wall. */
export interface Shell { f: Xf; len: number; eave: number; gf: number; recess: number; width: number; next: number; room(x: number): number }

/** Repaints the Cross Street side of No. 199 over the city's shell: crimson gable above, white below, behind a covered walkway. */
function gable199(site: Site, L: G, { f, len: D, eave, gf, recess, width, next, room }: Shell) {
  site.at(460);
  const g = site.g('facade'); g.f = f;
  const W = 0xe2e0da, RED = 0xa81c30, E = eave + 0.3, RISE = 3.0, R = D - 10.2, SPLIT = 3.5, LOW = gf - 0.5, END = D - recess;
  const top = (x: number) => (x < R ? E + (RISE * x) / R : E + (RISE * (D - x)) / (D - R));
  const strip = (xa: number, xb: number, ya: number, yb: (x: number) => number, hex: number, mat: number, tone: (x: number, y: number, t: number) => number, z = 0, nx = Math.ceil((xb - xa) / 1.2)) => {
    g.m(mat, hex); const base = g.col, ny = 6, i0 = g.b.n;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = xa + ((xb - xa) * i) / nx, t = yb(x), y = ya + ((t - ya) * j) / ny, k = tone(x, y, t);
      g.col = [base[0] * k, base[1] * k, base[2] * k]; g.v(x, y, z, 0, 0, 1, x, y);
    }
    g.col = base;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = i0 + j * (nx + 1) + i; g.quadIdx(a, a + 1, a + nx + 2, a + nx + 1); }
  };
  const paint = (x: number, y: number, t: number) => (0.95 + 0.05 * Math.sin(x * 0.9 + 1) * Math.sin(y * 1.1 + x * 0.3)) * (0.9 + 0.1 * Math.min(1, (t - y) / 1.5));
  const spans = [[0, R], [R, D]];
  // White base, shaded under the canopy.
  strip(0, END, -0.4, () => SPLIT, W, M['plaster-rough'], (_x, y) => (y > 3.4 ? 1 : 0.5 + 0.25 * Math.max(0, 1 - y / 3)));
  strip(0, END, SPLIT, () => LOW, RED, M.plaster, paint);
  for (const [a, b] of spans) strip(a, b, LOW, top, RED, M.plaster, paint);
  // Darker repainted strip right of centre.
  const sx = R + 6.6;
  strip(sx, sx + 1.5, LOW, top, RED, M.plaster, (x, y, t) => 0.62 * paint(x, y, t), 0.012, 2);
  // Returns that close the skin against the shell.
  g.m(M.plaster, W).bx(0, -0.4, -0.8, END, LOW, -0.01, 16 | 12);
  g.m(M.plaster, RED).bx(0, LOW, -0.8, D, E, -0.01, 16 | 4);
  // The city's shells leave the rear of Nos. 199 and 201 low, so one roof and one rear wall close both.
  const BACK = -(width + next + 0.3), RX = -0.7, RY = E + RISE - 0.1, EX = D - 0.6;
  g.m(M['clay-roof'], 0x8a5440);
  const YEL = 0xdcc27a;
  g.quad2([RX - 0.5, E, 0.05], [RX - 0.5, E, BACK], [R, RY, BACK], [R, RY, 0.05]);
  g.quad([EX, E, -width], [EX, E, -0.3], [R, RY, -0.3], [R, RY, -width]);
  if (next) g.quad([EX, E, BACK], [EX, E, -width], [R, RY, -width], [R, RY, BACK]);
  g.m(M.plaster, 0xc8c4bc);
  g.tri([R, E, -0.3], [0, E, -0.3], [R, E + RISE, -0.3]); g.tri([D, E, -0.3], [R, E, -0.3], [R, E + RISE, -0.3]);
  g.m(M.plaster, YEL);
  g.tri([RX, E, BACK + 0.05], [R, RY, BACK + 0.05], [EX, E, BACK + 0.05]); g.tri([RX, E, BACK + 0.05], [EX, E, BACK + 0.05], [RX, E - 2, BACK + 0.05]);
  g.bx(RX, E - 2, BACK + 0.05, EX, E, -width, 4 | 8 | 16 | 2);
  g.bx(RX, -0.4, BACK + 0.05, 0, E, -0.05, 1 | 4 | 8);
  g.m(M.plaster, RED).bx(RX, LOW, -0.4, 0, E, 0, 1 | 4 | 32);
  g.m(M.plaster, W).bx(RX, -0.4, -0.4, 0, LOW, 0, 1 | 12 | 32);
  // Rear wall with air-con units, pipes and a service door.
  const RW = -BACK;
  g.in(f.at(RX, 0, BACK, -Math.PI / 2), () => {
    g.m(M.plaster, YEL); wall(g, 0, RW, -0.4, E + 0.1, 0.02, [], weather([E, 4.4], 9));
    g.m(M.plaster, 0xe6dcb8).bx(0, 4.3, 0, RW, 4.5, 0.12, 32);
    g.m(M.concrete, 0x9a968e).bx(0, -0.4, 0, RW, 0.4, 0.08, 32 | 8, 0.7);
    g.m(M.paint, 0x6a5a48).bx(RW - 2.6, 0.15, 0, RW - 1.5, 2.3, 0.06, 32 | 8);
    g.m(M.concrete, 0xa8a49c).bx(RW - 2.7, 2.3, 0, RW - 1.4, 2.42, 0.12, 32);
    for (const [x, y] of [[RW - 2.0, 6.6], [RW - 3.6, 5.0], [2.2, 6.2], [3.0, 2.9]]) {
      g.m(M.paint, 0xd6d6d0).bx(x - 0.45, y, 0.1, x + 0.45, y + 0.62, 0.45, 0, 0.8);
      g.flat(0x2a2c2e, 0.8).disc(x - 0.1, y + 0.31, 0.46, 0.24, 12);
      g.metal(0x77797a).bx(x - 0.36, y + 0.3, 0.46, x + 0.16, y + 0.32, 0.47, 32); g.bx(x - 0.11, y + 0.06, 0.46, x - 0.09, y + 0.56, 0.47, 32);
      for (const o of [-0.3, 0.3]) g.bx(x + o - 0.02, y - 0.05, 0, x + o + 0.02, y, 0.5, 32);
      g.flat(0xc8c4b8, 0.6).rod([x + 0.45, y + 0.2, 0.2], [x + 0.7, y + 0.2, 0.08], 0.04, 5); g.rod([x + 0.7, y + 0.2, 0.08], [x + 0.7, y + 1.4, 0.08], 0.04, 5);
    }
    g.flat(0x8a8478, 0.6).rod([RW - 0.5, 0, 0.12], [RW - 0.5, E, 0.12], 0.06, 6);
    g.m(M['timber-painted'], 0x5a4a3a);
    for (const x of [RW - 2.0, 4.6]) if (x < RW - 1) { g.panel(x - 0.5, 7.7, x + 0.5, 8.7, 0.04); }
  });
  site.lamp(f.p(RX - 4, 5, BACK / 2), 0xfff0e0, 14, 12);
  g.m(M.concrete, 0xa89a90);
  g.bar([RX, E + 0.06, -0.15], [0, E + 0.06, -0.15], 0.5, 0.16);
  for (const [a, b] of spans) g.bar([a, top(a) + 0.06, -0.15], [b, top(b) + 0.06, -0.15], 0.5, 0.16);
  g.m(M.concrete, 0x9a968e).bx(0, -0.4, 0, END, 0.3, 0.05, 32 | 8, 0.7);
  // White pier at the street end.
  g.m(M.plaster, W).bx(D - 0.1, LOW, -0.5, D + 0.35, E + 0.6, 0.12, 8);
  L.f = f; L.img(cell('gable'), 0.3, S.cut, 0xe8e4dc).panel(R - 7.5, E - 3.9, R + 7.5, E + 1.25, 0.03);
  for (const x of [5, 12, 18]) site.lamp(f.p(x, 6, 5), 0xfff0e0, 20, 14);

  // Two narrow yellow doors near the street end.
  for (const x of [END - 4.6, END - 3.7]) {
    g.m(M.concrete, 0x8e8a82).bx(x - 0.42, 0.15, 0, x + 0.42, 2.45, 0.1, 32 | 8);
    g.m(M.paint, 0xd8a020).bx(x - 0.34, 0.2, 0.1, x + 0.34, 2.37, 0.13, 32 | 8);
    g.m(M.paint, 0xb8861a); for (let i = 0; i < 5; i++) g.bx(x - 0.22, 0.45 + i * 0.09, 0.13, x + 0.22, 0.49 + i * 0.09, 0.15, 32);
    g.flat(0x1e1e1e).panel(x - 0.12, 1.75, x + 0.12, 1.95, 0.135);
    g.metal(0x555555).bx(x + 0.2, 1.1, 0.13, x + 0.26, 1.3, 0.18, 32);
  }
  g.m(M.concrete, 0x8e8a82).bx(END - 5.2, -0.3, 0, END - 3.1, 0.2, 0.5, 32 | 8);
  // Small louvred vents and a conduit.
  for (const x of [3.5, 9.5, END - 8]) {
    g.flat(0x2a2a2a, 0.9).panel(x - 0.25, 2.35, x + 0.25, 2.8, 0.01);
    g.m(M.paint, 0xd0cec8);
    g.bx(x - 0.3, 2.3, 0, x + 0.3, 2.35, 0.06, 32); g.bx(x - 0.3, 2.8, 0, x + 0.3, 2.85, 0.06, 32);
    for (const o of [-0.3, 0.25]) g.bx(x + o, 2.35, 0, x + o + 0.05, 2.8, 0.06, 32 | 12);
    for (let i = 1; i < 6; i++) g.bx(x - 0.25, 2.35 + i * 0.075 - 0.02, 0, x + 0.25, 2.35 + i * 0.075 + 0.01, 0.04, 32 | 3);
  }
  g.flat(0x6a6a68, 0.6).rod([0.2, 1.9, 0.06], [10, 1.9, 0.06], 0.03, 5); g.rod([10, 1.9, 0.06], [10, 2.2, 0.06], 0.03, 5); g.rod([10, 2.2, 0.06], [END - 1.5, 2.2, 0.06], 0.03, 5); g.rod([END - 1.5, 2.2, 0.06], [END - 1.5, 3.1, 0.06], 0.03, 5);

  // Covered walkway on dark posts, narrowing where the race corridor cuts across the corner.
  const C0 = -4, CY = 3.05, n = Math.round((D - C0) / 3.6), cx = (i: number) => C0 + ((D - C0) * i) / n;
  const dep = (x: number) => Math.max(0.6, Math.min(2.8, room(x) - 0.4));
  for (let i = 0; i < n; i++) {
    const a = cx(i), b = cx(i + 1), da = dep(a), db = dep(b);
    g.m(M.corrugated, 0x7c8084).quad([a, CY, da], [b, CY, db], [b, CY + 0.4, 0], [a, CY + 0.4, 0]);
    g.flat(0x55575a, 0.7).quad([b, CY - 0.08, db], [a, CY - 0.08, da], [a, CY + 0.32, 0], [b, CY + 0.32, 0]);
    g.m(M['steel-dark'], 0x2c2e30).bar([a, CY - 0.08, da], [b, CY - 0.08, db], 0.1, 0.24);
    g.m(M['terracotta-floor'], 0x9a5a48).quad([a, 0.17, da], [b, 0.17, db], [b, 0.17, 0], [a, 0.17, 0]);
    g.m(M.concrete, 0x8a8884).quad([a, -0.3, da], [b, -0.3, db], [b, 0.17, db], [a, 0.17, da], 0.7);
    if (i % 2 === 0) {
      const m = (a + b) / 2, z = dep(m) / 2;
      g.glow(0xfff0dc, 6).bx(m - 0.4, CY + 0.07, z - 0.06, m + 0.4, CY + 0.12, z + 0.06, 4);
      site.lamp(f.p(m, 2.5, z + 0.6), 0xfff0dc, 8, 6);
    }
  }
  g.m(M['steel-dark'], 0x2c2e30);
  for (let i = 0; i <= n; i++) {
    const x = cx(i), d = dep(x);
    g.bar([x, CY - 0.13, d], [x, CY + 0.27, 0], 0.08, 0.1);
    if (room(x) > 3.2) g.bx(x - 0.06, 0.1, d - 0.3, x + 0.06, CY - 0.08, d - 0.18, 12, 0.7);
  }
  // Tall sign at the corner.
  g.m(M['steel-dark'], 0x2c2e30);
  for (const y of [5.2, 8.8]) g.bx(D + 0.3, y, -0.2, D + 0.75, y + 0.06, -0.14);
  g.m(M.paint, 0x8a1c2c).bx(D + 0.7, 4.6, -0.24, D + 2.1, 9.5, -0.1);
  L.img(cell('blade'), 0.4).panel(D + 0.72, 4.62, D + 2.08, 9.48, -0.09); L.back(D + 0.72, 4.62, D + 2.08, 9.48, -0.25);

  // Grass verge and green railing before the rear of the walkway.
  const V1 = D - 11;
  g.m(M.foliage, 0x4e6a34).bx(C0 - 2, -0.3, 3.0, V1, 0.22, 5.2, 8);
  g.m(M.concrete, 0x8a8884).bx(C0 - 2, -0.3, 5.2, V1, 0.26, 5.35, 8);
  g.m(M.paint, 0x2e5a3c);
  const rz = 4.9, k = Math.round((V1 - C0 + 2) / 2.5), kw = (V1 - C0 + 2) / k;
  for (let i = 0; i <= k; i++) g.bx(C0 - 2 + i * kw - 0.04, 0.2, rz - 0.04, C0 - 2 + i * kw + 0.04, 1.25, rz + 0.04, 8);
  g.bx(C0 - 2, 1.18, rz - 0.03, V1, 1.24, rz + 0.03); g.bx(C0 - 2, 0.38, rz - 0.02, V1, 0.42, rz + 0.02);
  for (let x = C0 - 1.85; x < V1 - 0.05; x += site.hi ? 0.15 : 0.25) g.quad2([x - 0.015, 0.42, rz], [x + 0.015, 0.42, rz], [x + 0.015, 1.18, rz], [x - 0.015, 1.18, rz]);
  // Granite bollards at the open corner.
  g.m(M.granite, 0x6e6c6a);
  for (const x of [V1 + 1, V1 + 3, V1 + 5]) if (room(x) > 4.5) g.cyl(x, 0.1, 3.3, 0.16, 0.8, 8);
  for (const x of [-2, 2]) site.plants.push({ species: 'ixora', position: f.p(x, 0.2, 4), height: 1.1, crown: 1.8 });
}

/** Builds the authored corners. Returns the pen holding their lettering. */
export function buildCorners(site: Site, house: Xf | null, shell: Shell | null): G {
  const L = new G();
  if (shell) gable199(site, L, shell);
  if (house) { site.at(500); corner212(site, L, house); }
  return L;
}
