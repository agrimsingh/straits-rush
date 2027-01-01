/**
 * Artwork drawn for Bayfront. The ship collage follows the manner of "When the Ship Comes In" (children's crayon
 * drawings cut out on a streaked blue sea) with original figures. No pixels are copied from photographs.
 */
import { Rng } from '../../../../core/rng';
import { fill, person, text, wheel, type G, type UV } from '../../kit/atlas';

const W = 4096, H = 2560, STRIP = 400;
const uv = (x: number, y: number, w: number, h: number): UV => [(x + 2) / W, 1 - (y + h - 2) / H, (x + w - 2) / W, 1 - (y + 2) / H];
/** Each strip covers 16.4 m of wall at 1.6 m high. */
export const shipUV = (i: number, metres: number): UV => { const r = uv(0, (i % 4) * STRIP, W, STRIP); return [r[0], r[1], r[0] + (r[2] - r[0]) * Math.min(1, metres / 16.38), r[3]]; };
export const rainbowUV = uv(0, 1600, 2048, 560);
export const bloomUV = (i: number): UV => uv(2048 + (i % 6) * 340, 1600, 340, 700);
export const prioUV = uv(0, 2180, 512, 160);

const CRAYON = ['#e0742a', '#e8a02a', '#ecc23a', '#c83a2c', '#e8e4da', '#8a5434', '#d8b060', '#e88a3a', '#c85a3a', '#6a8a4a', '#e0c8b0', '#5a4a48', '#f0d070', '#b8402e'];

/** A filled shape with wobbly edges and crayon hatching. */
function crayon(g: G, r: Rng, pts: number[], c: string, ink: string) {
  const P: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const j = (i + 2) % pts.length, n = Math.max(1, Math.round(Math.hypot(pts[j] - pts[i], pts[j + 1] - pts[i + 1]) / 8));
    for (let k = 0; k < n; k++) P.push(pts[i] + ((pts[j] - pts[i]) * k) / n + r.range(-0.9, 0.9), pts[i + 1] + ((pts[j + 1] - pts[i + 1]) * k) / n + r.range(-0.9, 0.9));
  }
  g.beginPath(); for (let i = 0; i < P.length; i += 2) g.lineTo(P[i], P[i + 1]); g.closePath();
  g.fillStyle = c; g.fill();
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); }
  g.save(); g.clip(); g.lineWidth = 1.4;
  for (const s of ['rgba(255,250,235,.28)', 'rgba(40,20,10,.22)']) {
    g.strokeStyle = s; g.beginPath();
    for (let x = x0 - 10; x < x1 + 10; x += 3.2) { g.moveTo(x + r.range(-2, 2), y0); g.lineTo(x + 9, y1); }
    g.stroke();
  }
  for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x0, y0 + r.range(0, 1) * (y1 - y0), x1 - x0, 2 + r.next() * 4); }
  g.restore();
  g.beginPath(); for (let i = 0; i < P.length; i += 2) g.lineTo(P[i], P[i + 1]); g.closePath();
  g.strokeStyle = ink; g.lineWidth = 1.3; g.stroke();
}

function ship(g: G, r: Rng, x: number, y: number, s: number) {
  const pick = () => r.pick(CRAYON), hull = pick(), top = r.chance(0.5) ? '#ece6d8' : pick(), ink = r.pick(['#3a2a22', '#2a2a3a', '#6a3a22', '#f0e8d8']);
  g.save(); g.translate(x, y); g.rotate(r.range(-0.14, 0.14)); g.scale((r.chance(0.5) ? -1 : 1) * r.range(0.85, 1.15), r.range(0.95, 1.3));
  const C = (c: string, ...p: number[]) => crayon(g, r, p.map((v) => v * s), c, ink);
  const box = (c: string, a: number, b: number, d: number, e: number) => C(c, a, b, d, b, d, e, a, e);
  const dots = (n: number, yy: number, span: number, c = '#2a2a3a') => { g.fillStyle = c; for (let i = 0; i < n; i++) { g.beginPath(); g.arc((-span + ((i + 0.5) * 2 * span) / n) * s, yy * s, s * 0.06, 0, 7); g.fill(); } };
  const line = (a: number, b: number, c: number, d: number, col = '#3a2a22') => { g.strokeStyle = col; g.lineWidth = Math.max(1.5, s * 0.06); g.beginPath(); g.moveTo(a * s, b * s); g.lineTo(c * s, d * s); g.stroke(); };
  const kind = r.int(0, 9);
  switch (kind) {
    case 0: // steamer
      box(top, -0.6, -0.35, 0.5, 0); box(pick(), -0.3, -0.6, 0.25, -0.35); box(pick(), -0.15, -0.95, 0.1, -0.6); box('#2a2a3a', -0.15, -0.95, 0.1, -0.85);
      C(hull, -1, 0, 1.1, -0.05, 0.8, 0.42, -0.85, 0.42); dots(5, 0.18, 0.7); dots(4, -0.18, 0.45); break;
    case 1: // junk
      for (const m of [-0.4, 0.3]) { line(m, 0, m, -1.1); C(pick(), m - 0.3, -0.15, m - 0.25, -0.8, m + 0.1, -1.1, m + 0.35, -0.2); for (let k = 1; k < 4; k++) line(m - 0.28, -0.15 - k * 0.2, m + 0.3, -0.2 - k * 0.2); }
      C(hull, -1, -0.25, -0.6, 0, 0.7, 0, 1.05, -0.15, 0.7, 0.4, -0.7, 0.4); break;
    case 2: // sailing ship
      line(0, 0, 0, -1.2); C(top, 0.06, -1.1, 0.75, -0.1, 0.06, -0.1); C(pick(), -0.06, -0.9, -0.06, -0.1, -0.65, -0.1);
      C('#c8402e', 0, -1.25, 0.3, -1.17, 0, -1.1); C(hull, -0.95, 0, 1, 0, 0.6, 0.4, -0.65, 0.4); break;
    case 3: // container ship
      box(top, -0.9, -0.6, -0.55, 0); for (let i = 0; i < 4; i++) for (let k = 0; k < r.int(1, 2); k++) box(pick(), -0.45 + i * 0.33, -0.25 - k * 0.25, -0.14 + i * 0.33, -k * 0.25);
      C(hull, -1.1, 0, 1.15, 0, 0.95, 0.38, -1, 0.38); break;
    case 4: // submarine
      box(top, -0.2, -0.6, 0.25, -0.2); line(0.1, -0.6, 0.1, -0.85); line(0.1, -0.85, 0.3, -0.85);
      C(hull, ...Array.from({ length: 12 }, (_, i) => [Math.cos(i * 0.5236) * 1.05, Math.sin(i * 0.5236) * 0.36]).flat()); C(hull, -0.95, 0, -1.3, -0.3, -1.3, 0.3); dots(3, 0, 0.55, '#f0e8c0'); break;
    case 5: // liner
      box(top, -0.8, -0.22, 0.7, -0.22); box(top, -0.6, -0.42, 0.5, -0.42); for (const m of [-0.4, 0, 0.3]) box(pick(), m, -0.7, m + 0.16, -0.42);
      C(hull, -1.2, 0, 1.25, -0.08, 1, 0.35, -1.05, 0.35); dots(8, -0.11, 0.7); dots(7, 0.15, 0.9, '#f0e8d8'); break;
    case 6: // bumboat
      for (const m of [-0.5, 0.4]) line(m, 0, m, -0.45); C(top, -0.7, -0.45, 0.6, -0.45, 0.5, -0.65, -0.6, -0.65);
      C(hull, -1, -0.1, 0, 0.05, 1.1, -0.2, 0.7, 0.38, -0.7, 0.38); dots(1, 0.15, 0.1, '#fff'); break;
    case 7: // tug
      box(top, -0.3, -0.55, 0.4, 0); box(pick(), -0.15, -0.8, 0.25, -0.55); box('#c83a2c', -0.6, -0.75, -0.38, 0); dots(2, -0.3, 0.25);
      C(hull, -0.9, -0.05, 1.0, -0.2, 0.75, 0.4, -0.7, 0.42); C(pick(), -0.85, 0.15, 0.85, 0.1, 0.8, 0.25, -0.8, 0.28); break;
    case 8: // fishing boat
      line(-0.1, 0, -0.1, -1.0); line(-0.1, -0.9, 0.8, -0.1); line(-0.1, -0.9, -0.9, 0); box(top, -0.5, -0.4, 0.2, 0); C('#e8c040', -0.1, -1.0, 0.3, -0.9, -0.1, -0.8);
      C(hull, -1, -0.1, 1.1, -0.25, 0.7, 0.35, -0.8, 0.35); for (let i = 0; i < 4; i++) line(-0.6 + i * 0.35, 0, -0.6 + i * 0.35, 0.3); break;
    default: // fantasy craft
      C(top, -0.5, 0, 0, -1, 0.5, 0); box(pick(), -0.12, -0.5, 0.12, -0.25); line(0, -1, 0, -1.25);
      C(hull, -1, 0, 1, 0, 0.8, 0.3, 0.3, 0.5, -0.3, 0.5, -0.8, 0.3); for (let i = -2; i <= 2; i++) line(i * 0.3, 0.05, i * 0.25, 0.4, '#f0e8d8');
  }
  g.restore();
}

function sea(g: G, r: Rng, y0: number) {
  g.save(); g.beginPath(); g.rect(0, y0, W, STRIP); g.clip();
  fill(g, '#34548e', 0, y0, W, STRIP);
  // cloudy patches of lighter and darker blue
  for (let i = 0; i < 90; i++) {
    const x = r.range(0, W), y = y0 + r.range(0, STRIP), q = r.range(80, 260), c = r.pick(['30,55,120', '120,150,200', '70,95,165', '150,170,210']);
    const gr = g.createRadialGradient(x, y, 0, x, y, q); gr.addColorStop(0, `rgba(${c},.45)`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  g.lineCap = 'round';
  const cols = ['rgba(25,45,110,.35)', 'rgba(110,140,195,.28)', 'rgba(200,212,235,.18)', 'rgba(55,80,150,.35)', 'rgba(85,112,175,.3)'];
  for (const c of cols) {
    g.strokeStyle = c; g.lineWidth = 3; g.beginPath();
    for (let i = 0; i < 2600; i++) {
      const x = r.range(-40, W), y = y0 + r.range(0, STRIP), l = r.range(15, 70), a = r.range(-0.35, 0.2);
      g.moveTo(x, y); g.lineTo(x + l, y + a * l);
    }
    g.stroke();
  }
  // loose, staggered rows of drawings
  const rows = 7;
  for (let j = 0; j < rows; j++) for (let x = r.range(-20, 80); x < W + 40;) {
    const s = r.chance(0.15) ? r.range(40, 50) : r.range(24, 36);
    ship(g, r, x, y0 + 62 + (j * (STRIP - 88)) / (rows - 1) + r.range(-14, 14), s);
    x += s * r.range(2.0, 2.9);
  }
  g.restore();
}

function rainbow(g: G) {
  const w = 2048, h = 560, cols = ['#a8443c', '#c07c40', '#c8ac50', '#54885a', '#4a6298', '#64508a'];
  g.save(); g.translate(0, 1600); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  fill(g, '#55588a', 0, 0, w, h);
  fill(g, '#a8443c', 80, 70, 420, 420);
  for (const [cx, cy, r0, t] of [[900, 600, 120, 62], [1500, -40, 80, 58], [2100, 600, 100, 55]]) cols.forEach((c, i) => {
    g.strokeStyle = c; g.lineWidth = t + 1; g.beginPath(); g.arc(cx, cy, r0 + i * t, 0, 7); g.stroke();
  });
  g.restore();
}

function bloom(g: G, i: number) {
  const [hue, spread, bg, light, sat] = ([[48, 6, '#1e1806', 52, 75], [100, 25, '#0c160c', 34, 40], [352, 10, '#3a1018', 48, 60], [270, 12, '#3a2c58', 62, 35], [22, 8, '#2e1208', 50, 70], [325, 12, '#5a3048', 70, 40]] as [number, number, string, number, number][])[i];
  const r = new Rng(500 + i), leaf = i === 1;
  g.save(); g.translate(2048 + i * 340, 1600); g.beginPath(); g.rect(0, 0, 340, 700); g.clip(); fill(g, bg, 0, 0, 340, 700);
  for (let k = 0; k < (leaf ? 700 : 1300); k++) {
    const x = r.range(-10, 350), y = r.range(-10, 710), depth = k / (leaf ? 700 : 1300);
    const hh = hue + r.range(-spread, spread), l = light * (0.55 + 0.6 * depth) + r.range(-8, 8);
    if (leaf) {
      const s = r.range(14, 40), a = r.range(0, 6.3);
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = `hsl(${hh},${sat}%,${l}%)`; g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 0.6, s, 0); g.quadraticCurveTo(0, s * 0.6, -s, 0); g.fill();
      g.fillStyle = `hsl(${hh},${sat}%,${l + 10}%)`; g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 0.6, s, 0); g.fill();
      g.restore(); continue;
    }
    const s = r.range(7, 15), n = i === 0 ? 10 : 6;
    g.fillStyle = `hsl(${hh},${sat * 0.8}%,${l}%)`;
    for (let q = 0; q < n; q++) { const a = (q / n) * 6.283 + k; g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.55, s * (n > 6 ? 0.2 : 0.32), a, 0, 7); g.fill(); }
    g.fillStyle = i === 0 ? '#2a1a08' : `hsl(${hh + 40},60%,${i % 2 ? 75 : 85}%)`; g.beginPath(); g.arc(x, y, s * (i === 0 ? 0.38 : 0.2), 0, 7); g.fill();
  }
  g.restore();
}

/** `ships` false leaves the top rows free for other artwork. */
let standIn = false;
/** Runs `attach` with the station's own artwork left blank, for a caller that supplies the texture. */
export function withoutArt<T>(attach: () => T): T {
  standIn = true;
  try { return attach(); } finally { standIn = false; }
}

export function drawArt(ships = true) {
  if (standIn) { const c = document.createElement('canvas'); c.width = c.height = 1; return c; }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, r = new Rng('bayfront-ships');
  fill(g, '#333', 0, 0, W, H);
  if (ships) for (let i = 0; i < 4; i++) sea(g, r, i * STRIP);
  rainbow(g);
  for (let i = 0; i < 6; i++) bloom(g, i);
  g.save(); g.translate(0, 2180); fill(g, '#1c3478', 0, 0, 512, 160);
  wheel(g, 170, 58, 70); for (let i = 0; i < 4; i++) person(g, 230 + i * 42, 60 + (i === 2 ? 12 : 0), i === 2 ? 50 : 74);
  fill(g, '#f0f0f0', 96, 108, 320, 40); text(g, 'Priority Boarding', 256, 129, 32, '#1c3478', { a: 'center' }); g.restore();
  return c;
}
