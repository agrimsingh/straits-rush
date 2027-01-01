/**
 * Ship collage in the manner of "When the Ship Comes In": hundreds of small children's drawings packed on a soft,
 * brushed blue sea. Every figure is drawn here; nothing is copied from the artwork or from photographs.
 */
import { Rng } from '../../../../../core/rng';
import { fill, type G, type UV } from '../../../kit/atlas';
import { ART_H, ART_W } from './texture';

/** Two strips at the top of the shared artwork texture. Drawing happens in units of a 400-high strip. */
const W = 4096, STRIP = 400, N = 2, K = 0.8;
/** Rows of the artwork texture taken by the mural. */
export const MURAL_ROWS = STRIP * N * K;
/** Metres covered by one strip at the mural's height. */
export const MURAL_H = 1.4, MURAL_LEN = (MURAL_H * W) / STRIP;
export const muralUV = (i: number, metres: number): UV => {
  const y = (i % N) * STRIP * K, w = (W * K - 8) * Math.min(1, metres / MURAL_LEN);
  return [4 / ART_W, 1 - (y + STRIP * K - 4) / ART_H, (4 + w) / ART_W, 1 - (y + 4) / ART_H];
};

const HULLS = ['#ece8e0', '#e2dcd2', '#d8a0a8', '#d8b4b4', '#c88890', '#a8a8ac', '#8c8e96', '#c4c0b8', '#d8c8a8', '#c8705a', '#c89a58', '#b04a40', '#7a5a4c', '#5e5a64', '#84987a', '#d8b870', '#e8d0c8', '#b8b0a8'];
const SAILS = ['#f0ece4', '#e8e0d0', '#e4c8c8', '#d8d4cc', '#e0c898', '#d8a8a0', '#c8c8cc', '#f4f0ea'];

type Pts = number[];
function shape(g: G, r: Rng, p: Pts, c: string, ink: string) {
  const q: Pts = [];
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, n = Math.max(1, Math.round(Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) / 10));
    for (let k = 0; k < n; k++) q.push(p[i] + ((p[j] - p[i]) * k) / n + r.range(-1, 1), p[i + 1] + ((p[j + 1] - p[i + 1]) * k) / n + r.range(-1, 1));
  }
  const path = () => { g.beginPath(); for (let i = 0; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.closePath(); };
  path(); g.fillStyle = c; g.fill();
  // crayon tooth
  g.save(); g.clip();
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  g.strokeStyle = 'rgba(60,30,20,.18)'; g.lineWidth = 1.5; g.beginPath();
  for (let x = x0 - 12; x < x1; x += 4) { g.moveTo(x, y1); g.lineTo(x + 12, y0); }
  g.stroke(); g.restore();
  path(); g.strokeStyle = ink; g.lineWidth = 1.4; g.stroke();
}

function boat(g: G, r: Rng, x: number, y: number, s: number) {
  const hull = r.pick(HULLS), sail = r.pick(SAILS), alt = r.pick(HULLS), ink = r.pick(['rgba(50,30,25,.7)', 'rgba(40,40,60,.6)', 'rgba(240,230,210,.6)']);
  g.save(); g.translate(x, y); g.rotate(r.range(-0.16, 0.16)); g.scale(r.chance(0.5) ? -1 : 1, r.range(0.9, 1.2));
  const C = (c: string, ...p: number[]) => shape(g, r, p.map((v) => v * s), c, ink);
  const B = (c: string, a: number, b: number, d: number, e: number) => C(c, a, b, d, b, d, e, a, e);
  const L = (a: number, b: number, c: number, d: number, col = '#3a2c28', w = 0.05) => { g.strokeStyle = col; g.lineWidth = Math.max(1.3, s * w); g.beginPath(); g.moveTo(a * s, b * s); g.lineTo(c * s, d * s); g.stroke(); };
  const dots = (n: number, yy: number, a: number, b: number, c = '#2e2a30') => { g.fillStyle = c; for (let i = 0; i < n; i++) { g.beginPath(); g.arc((a + ((i + 0.5) * (b - a)) / n) * s, yy * s, Math.max(1.2, s * 0.06), 0, 7); g.fill(); } };
  const flag = (m: number, t: number) => C(r.pick(['#c84a40', '#e0b040', '#f0ece4']), m, t, m + 0.28, t + 0.08, m, t + 0.16);
  switch (r.int(0, 10)) {
    case 0: case 1: { // galleon with square sails
      const masts = r.int(2, 4);
      for (let i = 0; i < masts; i++) {
        const m = -0.55 + (i * 1.1) / (masts - 1), t = -r.range(0.9, 1.25), c = r.chance(0.7) ? sail : alt;
        L(m, 0, m, t - 0.1); C(c, m - 0.24, t + 0.45, m + 0.24, t + 0.45, m + 0.28, -0.1, m - 0.28, -0.1); C(c, m - 0.18, t, m + 0.18, t, m + 0.22, t + 0.4, m - 0.22, t + 0.4);
        if (r.chance(0.4)) { L(m, t + 0.5, m, -0.15, '#b44a40', 0.07); L(m - 0.2, t + 0.7, m + 0.2, t + 0.7, '#b44a40', 0.07); }
        flag(m, t - 0.2);
      }
      C(hull, -1.05, -0.3, -0.6, -0.3, -0.55, 0, 0.7, 0, 1.1, -0.15, 0.75, 0.4, -0.8, 0.4); dots(5, 0.17, -0.6, 0.6); break;
    }
    case 2: // junk
      for (const m of [-0.45, 0.1, 0.6]) { const t = m === 0.1 ? -1.15 : -0.85; L(m, 0, m, t); C(r.chance(0.5) ? sail : '#c8804a', m - 0.25, -0.15, m - 0.2, t + 0.25, m + 0.15, t, m + 0.3, -0.2); for (let k = 1; k < 4; k++) L(m - 0.24, -0.15 - k * 0.18, m + 0.27, -0.2 - k * 0.2); }
      C(hull, -1, -0.3, -0.6, 0, 0.8, 0, 1.05, -0.2, 0.75, 0.38, -0.75, 0.38); break;
    case 3: // yacht
      L(0, 0, 0, -1.3); C(sail, 0.06, -1.25, 0.8, -0.1, 0.06, -0.1); C(r.chance(0.5) ? sail : alt, -0.06, -1.0, -0.06, -0.1, -0.7, -0.1);
      C(hull, -0.9, 0, 1, -0.03, 0.6, 0.35, -0.65, 0.35); break;
    case 4: // steamer
      B(sail, -0.65, -0.32, 0.55, 0); B(alt, -0.35, -0.55, 0.3, -0.32); for (const m of r.chance(0.5) ? [-0.2, 0.1] : [-0.05]) { B('#b44a40', m, -0.95, m + 0.2, -0.55); B('#2e2a30', m, -0.95, m + 0.2, -0.85); }
      C(hull, -1.05, 0, 1.15, -0.08, 0.85, 0.42, -0.9, 0.42); dots(6, 0.18, -0.75, 0.75, '#f0e8d8'); dots(5, -0.16, -0.55, 0.45); break;
    case 5: // cargo
      B(sail, -0.95, -0.65, -0.6, 0); for (let i = 0; i < 5; i++) for (let k = 0, n = r.int(1, 3); k < n; k++) B(r.pick(HULLS), -0.5 + i * 0.3, -0.24 - k * 0.24, -0.22 + i * 0.3, -k * 0.24);
      C(hull, -1.15, 0, 1.2, 0, 1.0, 0.36, -1.05, 0.36); break;
    case 6: // liner
      B('#ece4d4', -0.9, -0.2, 0.8, 0); B('#ece4d4', -0.7, -0.4, 0.6, -0.2); B(sail, -0.45, -0.58, 0.35, -0.4); B(alt, -0.3, -0.85, -0.1, -0.58);
      C(hull, -1.25, 0, 1.3, -0.1, 1.05, 0.34, -1.1, 0.34); dots(10, -0.1, -0.85, 0.75); dots(8, -0.3, -0.65, 0.55); break;
    case 7: // longship
      L(0, 0, 0, -1.1); C(sail, -0.45, -1.0, 0.45, -1.0, 0.5, -0.25, -0.5, -0.25); for (const m of [-0.25, 0, 0.25]) L(m, -0.98, m, -0.27, alt, 0.1);
      C(hull, -1.15, -0.45, -0.8, 0, 0.8, 0, 1.15, -0.45, 0.85, 0.32, -0.85, 0.32); dots(6, 0.1, -0.7, 0.7, '#e0c070'); break;
    case 8: // bumboat or tug
      for (const m of [-0.5, 0.4]) L(m, 0, m, -0.5); C(sail, -0.75, -0.45, 0.65, -0.45, 0.5, -0.7, -0.6, -0.7);
      C(hull, -1, -0.12, 0, 0.05, 1.1, -0.25, 0.7, 0.38, -0.7, 0.38); dots(1, 0.12, 0.5, 0.7, '#fff'); break;
    default: // houseboat
      B(sail, -0.6, -0.5, 0.5, 0); C(alt, -0.75, -0.5, -0.05, -0.95, 0.65, -0.5); B('#4a5a78', -0.4, -0.38, -0.15, -0.12); B('#4a5a78', 0.05, -0.38, 0.3, -0.12);
      C(hull, -1, 0, 1, 0, 0.8, 0.35, -0.8, 0.35);
  }
  g.restore();
}

function sea(g: G, r: Rng, y0: number) {
  g.save(); g.beginPath(); g.rect(0, y0, W, STRIP); g.clip();
  fill(g, '#3f5f9c', 0, y0, W, STRIP);
  for (let i = 0; i < 120; i++) {
    const x = r.range(0, W), y = y0 + r.range(0, STRIP), q = r.range(60, 220), c = r.pick(['40,70,140', '120,150,200', '75,105,170', '160,175,210']);
    const gr = g.createRadialGradient(x, y, 0, x, y, q); gr.addColorStop(0, `rgba(${c},.5)`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  g.lineCap = 'round';
  for (const c of ['rgba(55,80,135,.35)', 'rgba(135,155,195,.35)', 'rgba(215,220,232,.25)', 'rgba(80,105,160,.4)']) {
    g.strokeStyle = c; g.lineWidth = 3; g.beginPath();
    for (let i = 0; i < 2400; i++) { const x = r.range(-40, W), y = y0 + r.range(0, STRIP), l = r.range(15, 80), a = r.range(-0.3, 0.15); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 5, x + l, y + a * l); }
    g.stroke();
  }
  // Scatter large boats first, then fill the gaps with smaller ones, so no rows form.
  const placed: [number, number, number][] = [];
  const free = (x: number, y: number, s: number, k: number) => placed.every(([a, b, c]) => Math.abs(a - x) > (s + c) * k || Math.abs(b - y) > (s + c) * k * 0.72);
  for (const [lo, hi, tries, k] of [[50, 70, 500, 1.4], [30, 46, 1600, 0.85], [15, 28, 3000, 0.8]]) {
    for (let i = 0; i < tries; i++) {
      const s = r.range(lo, hi), x = r.range(-s * 0.3, W + s * 0.3), y = r.range(s * 0.55, STRIP - s * 0.55);
      if (free(x, y, s, k)) placed.push([x, y, s]);
    }
  }
  placed.sort((p, q) => p[1] - q[1]);
  for (const [x, y, s] of placed) boat(g, r, x, y0 + y + s * 0.4, s);
  g.restore();
}

/** Paints the mural into the top rows of the artwork texture. */
export function drawMural(g: G) {
  const r = new Rng('bayfront-mural');
  g.save(); g.scale(K, K);
  for (let i = 0; i < N; i++) sea(g, r, i * STRIP);
  g.restore();
}
