/** Artwork for the baked cabins, drawn at runtime into the cells named by the model. */
import { CODE_COL, arrow, fill, person, rrect, text, wheel, type G } from '../../kit/atlas';
import type { Network } from '../../network';

export type Cells = Record<string, [number, number, number, number]>;
export const ART_SIZE = 2048;
/** Rows of the sheet that hold artwork; the rest is never allocated. */
export const artHeight = (cells: Cells) => Math.min(ART_SIZE, Math.ceil((Math.max(64, ...Object.values(cells).map(([, y, , h]) => y + h)) + 4) / 64) * 64);

export const dot = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
export const path = (g: G, c: string, w: number, p: number[]) => {
  g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke();
};
export const lines = (g: G, x: number, y: number, w: number, n: number, gap: number, c: string, th = 3) => {
  for (let i = 0; i < n; i++) fill(g, c, x, y + i * gap, w * (i === n - 1 ? 0.6 : 0.85 + 0.15 * Math.abs(Math.sin(i * 3.1 + y))), th);
};
const GREEN = '#1f7a48', RED = '#c4262c', INK = '#26282b';

/** Schematic anchors; stations between them are spaced evenly. */
const ANCHOR: Record<string, [number, number]> = {
  'jurong-east': [0.24, 0.56], 'tuas-link': [0.05, 0.86], 'choa-chu-kang': [0.24, 0.3], woodlands: [0.4, 0.14], 'woodlands-north': [0.37, 0.08],
  yishun: [0.55, 0.14], bishan: [0.55, 0.36], caldecott: [0.47, 0.38], newton: [0.55, 0.56], stevens: [0.47, 0.52], 'botanic-gardens': [0.41, 0.47],
  'bukit-panjang': [0.31, 0.27], 'buona-vista': [0.38, 0.66], harbourfront: [0.5, 0.86], 'outram-park': [0.5, 0.72], chinatown: [0.55, 0.7],
  'raffles-place': [0.6, 0.74], 'city-hall': [0.64, 0.68], 'dhoby-ghaut': [0.59, 0.63], 'little-india': [0.6, 0.56], bugis: [0.66, 0.6],
  promenade: [0.71, 0.66], bayfront: [0.68, 0.76], 'marina-bay': [0.62, 0.83], 'marina-south-pier': [0.62, 0.92], downtown: [0.62, 0.78],
  'paya-lebar': [0.78, 0.6], macpherson: [0.76, 0.52], serangoon: [0.68, 0.39], 'punggol-coast': [0.76, 0.16], tampines: [0.9, 0.48],
  'pasir-ris': [0.93, 0.4], expo: [0.92, 0.62], 'changi-airport': [0.96, 0.55], 'tanah-merah': [0.86, 0.62], 'sungei-bedok': [0.9, 0.74], 'gardens-by-the-bay': [0.7, 0.83],
  orchard: [0.52, 0.6], 'one-north': [0.39, 0.74], 'fort-canning': [0.56, 0.65], bencoolen: [0.62, 0.61], 'jalan-besar': [0.65, 0.55],
};
function layout(ids: string[]): [number, number][] {
  const out: [number, number][] = [], known = ids.map((id, i) => (ANCHOR[id] ? i : -1)).filter((i) => i >= 0);
  for (let k = 0; k + 1 < known.length; k++) {
    const a = known[k], b = known[k + 1], A = ANCHOR[ids[a]], B = ANCHOR[ids[b]];
    for (let i = a; i <= b; i++) { const t = (i - a) / (b - a); out[i] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }
  }
  return out;
}

/** The system map as printed on the wall: lines and stops only, no heading or frame. */
function systemMap(g: G, w: number, h: number, net: Network) {
  const X = (v: number) => 20 + v * (w - 40), Y = (v: number) => v * (h - 90) + 6;
  const nodes = new Map<string, [number, number]>();
  for (const l of net.lines) {
    const ids = l.stations.filter(([, c]) => !c.startsWith('CG')).map(([id]) => id);
    const runs = [l.loop ? [...ids, 'promenade'] : ids];
    const cg = l.stations.filter(([, c]) => c.startsWith('CG')).map(([id]) => id);
    if (cg.length) runs.push(['tanah-merah', ...cg]);
    const col = CODE_COL[l.stations[0][1].slice(0, 2)] ?? l.color;
    for (const run of runs) {
      const P = layout(run).map(([x, y]) => [X(x), Y(y)] as [number, number]);
      if (!P.length || P.some((p) => !p)) continue;
      path(g, col, 7, P.flat());
      P.forEach(([x, y], i) => {
        if ((net.stations.get(run[i])?.codes.length ?? 0) > 1) nodes.set(run[i], [x, y]);
        else { dot(g, x, y, 3.2, col); dot(g, x, y, 1.8, '#fff'); fill(g, 'rgba(30,30,30,.7)', x + 6, y - 1.5, 12 + ((i * 7) % 10), 3); }
      });
    }
  }
  for (const [id, [x, y]] of nodes) {
    dot(g, x, y, 6, INK); dot(g, x, y, 3.5, '#fff');
    if (['jurong-east', 'bishan', 'serangoon', 'harbourfront', 'tampines', 'buona-vista', 'woodlands', 'city-hall'].includes(id)) text(g, net.stations.get(id)!.name, x + 8, y - 9, 11, INK, { w: 600 });
  }
  net.lines.slice(0, 8).forEach((l, i) => {
    const x = 40 + (i % 4) * 130, y = h - 52 + Math.floor(i / 4) * 22;
    fill(g, CODE_COL[l.stations[0][1].slice(0, 2)] ?? l.color, x, y - 4, 26, 8); text(g, l.name, x + 32, y, 11, INK, { w: 500, max: 92 });
  });
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) if ((i * 5 + j * 3 + i * j) % 3 === 0 || (i < 3 && j < 3)) fill(g, INK, w - 70 + i * 4, h - 62 + j * 4, 4, 4);
}

function figure(g: G, kind: number, x: number, y: number, s: number, c: string) {
  const X = (v: number) => x + v * s, Y = (v: number) => y + v * s, w = s * 0.11;
  const L = (p: number[], k = 1) => path(g, c, w * k, p.map((v, i) => (i % 2 ? Y(v) : X(v))));
  if (kind === 0) { dot(g, X(0.08), Y(-0.34), s * 0.1, c); L([0.02, -0.18, -0.1, 0.08, -0.04, 0.42]); L([-0.1, 0.08, -0.2, 0.42]); L([0.02, -0.16, 0.16, 0.02]); L([0.2, 0.02, 0.24, 0.44], 0.6); }
  else if (kind === 1) { dot(g, X(-0.04), Y(-0.36), s * 0.1, c); L([-0.05, -0.2, -0.05, 0.12]); dot(g, X(0.06), Y(0), s * 0.13, c); L([-0.08, 0.12, -0.1, 0.42]); L([0.02, 0.12, 0.04, 0.42]); }
  else if (kind === 2) { dot(g, X(-0.14), Y(-0.36), s * 0.1, c); L([-0.14, -0.2, -0.14, 0.1, -0.22, 0.42]); L([-0.14, 0.1, -0.06, 0.42]); L([-0.14, -0.16, 0.1, 0.08]); dot(g, X(0.22), Y(-0.04), s * 0.075, c); L([0.22, 0.08, 0.22, 0.26, 0.16, 0.42]); L([0.22, 0.26, 0.28, 0.42]); }
  else { dot(g, X(0), Y(-0.36), s * 0.1, c); L([0, -0.2, 0, 0.1, -0.06, 0.42]); L([0, 0.1, 0.1, 0.28]); L([-0.2, -0.16, -0.24, 0.44], 0.55); L([0.2, -0.16, 0.24, 0.44], 0.55); L([-0.2, -0.12, 0.2, -0.12]); }
}

export function banned(g: G, kind: number, x: number, y: number, r: number) {
  const k = INK;
  if (kind === 0) { fill(g, k, x - r * 0.25, y - r * 0.25, r * 0.5, r * 0.7); path(g, k, r * 0.1, [x + r * 0.05, y - r * 0.25, x + r * 0.2, y - r * 0.6]); }
  else if (kind === 1) { fill(g, k, x - r * 0.55, y - r * 0.05, r * 0.9, r * 0.2); fill(g, k, x + r * 0.45, y - r * 0.05, r * 0.12, r * 0.2); path(g, k, r * 0.08, [x + r * 0.4, y - r * 0.2, x + r * 0.3, y - r * 0.5]); }
  else if (kind === 2) { g.fillStyle = k; g.beginPath(); g.ellipse(x, y + r * 0.05, r * 0.45, r * 0.38, 0, 0, 7); g.fill(); fill(g, k, x - r * 0.06, y - r * 0.55, r * 0.12, r * 0.3); }
  else { g.fillStyle = k; g.beginPath(); g.moveTo(x, y - r * 0.55); g.quadraticCurveTo(x + r * 0.6, y + r * 0.2, x, y + r * 0.5); g.quadraticCurveTo(x - r * 0.6, y + r * 0.2, x, y - r * 0.55); g.fill(); }
  g.strokeStyle = RED; g.lineWidth = r * 0.15; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  path(g, RED, r * 0.15, [x - r * 0.7, y - r * 0.7, x + r * 0.7, y + r * 0.7]);
}

/** A friendly round mascot, drawn for this cabin. */
function mascot(g: G, x: number, y: number, s: number, body: string, flip = 1) {
  g.save(); g.translate(x, y); g.scale(flip * s, s);
  rrect(g, body, -0.32, 0.05, 0.64, 0.7, 0.28);
  path(g, body, 0.14, [0.25, 0.25, 0.5, 0.05]);
  dot(g, -0.28, -0.52, 0.13, body); dot(g, 0.28, -0.52, 0.13, body);
  dot(g, 0, -0.25, 0.38, body);
  g.fillStyle = '#f6e3cf'; g.beginPath(); g.ellipse(0, -0.17, 0.27, 0.22, 0, 0, 7); g.fill();
  dot(g, -0.12, -0.27, 0.05, '#2a1c1c'); dot(g, 0.12, -0.27, 0.05, '#2a1c1c');
  g.strokeStyle = '#2a1c1c'; g.lineWidth = 0.035; g.beginPath(); g.arc(0, -0.16, 0.09, 0.2, 2.9); g.stroke();
  g.restore();
}

function care(g: G, w: number, h: number, alt: boolean) {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#c23a5c'); gr.addColorStop(1, '#9c2448');
  g.fillStyle = gr; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 26); g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 260; i++) { const x = (i * 97) % w, y = h - ((i * 53) % 90); dot(g, x, y, 2.2, 'rgba(255,255,255,.35)'); }
  const tx = alt ? w - 150 : 140;
  g.save(); g.translate(tx, 70); g.rotate(-0.08);
  text(g, 'Show You', 0, 0, 50, '#fff', { a: 'center', w: 800, max: 230 });
  text(g, 'Care', 10, 62, 84, '#fff', { a: 'center', w: 800 });
  g.restore();
  text(g, 'Offer this seat', tx + (alt ? -10 : 30), 196, 26, '#fff', { a: 'center', w: 600 });
  mascot(g, alt ? w - 62 : 62, 250, 120, alt ? '#e8a23a' : '#7a3b3a', alt ? -1 : 1);
  for (let i = 0; i < 4; i++) {
    const x = (alt ? 50 : 150) + (i % 2) * 90 - (alt ? 0 : 0), y = 250 + Math.floor(i / 2) * 74;
    dot(g, x + (alt ? 10 : 0), y, 32, '#3f8fc4'); figure(g, i, x + (alt ? 10 : 0), y, 46, '#fff');
  }
  g.restore();
}

export type Draw = (g: G, w: number, h: number) => void;

export function paintArt(cells: Cells, net: Network, nums: string[], own: Record<string, Draw> = {}, codes = 12): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = ART_SIZE; c.height = artHeight(cells);
  const g = c.getContext('2d')!;
  const D: Record<string, Draw> = {
    map: (g, w, h) => systemMap(g, w, h, net),
    care: (g, w, h) => care(g, w, h, false),
    care2: (g, w, h) => care(g, w, h, true),
    pcu: (g, w, h) => {
      rrect(g, GREEN, 4, 4, w - 8, h - 8, 12);
      rrect(g, '#e9e9e4', 22, 22, w - 44, 190, 8);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) dot(g, 55 + j * 12.5, 50 + i * 12, 3.5, '#555');
      dot(g, w / 2, 160, 26, '#333'); dot(g, w / 2, 160, 19, '#c42a2a'); dot(g, w / 2 - 5, 155, 6, 'rgba(255,255,255,.3)');
      fill(g, RED, 4, 232, w - 8, 80);
      text(g, 'Penalty for misuse', 16, 254, 17, '#fff', { max: w - 32 }); lines(g, 16, 274, w - 32, 3, 11, 'rgba(255,255,255,.8)');
      text(g, 'EMERGENCY', 16, 338, 18, '#fff', { max: w - 32 }); text(g, 'Press to speak', 16, 362, 16, '#fff', { w: 500, max: w - 32 });
      lines(g, 16, 386, w - 32, 10, 12, 'rgba(255,255,255,.75)');
    },
    unlock: (g, w, h) => {
      rrect(g, null, 6, 6, w - 12, h - 30, 6, 'rgba(60,60,60,.55)', 2.5);
      g.fillStyle = 'rgba(60,60,60,.5)'; g.beginPath(); g.arc(w / 2, h - 24, 20, 0, Math.PI); g.fill();
      rrect(g, GREEN, 34, 50, w - 68, 150, 8);
      text(g, 'DOOR UNLOCK', w / 2, 68, 13, '#fff', { a: 'center', max: w - 80 }); text(g, 'HANDLE', w / 2, 84, 13, '#fff', { a: 'center' });
      lines(g, 44, 100, w - 88, 4, 11, 'rgba(255,255,255,.8)');
      fill(g, RED, 34, 150, w - 68, 44); lines(g, 44, 160, w - 88, 3, 10, 'rgba(255,255,255,.85)');
      fill(g, RED, w - 70, 196, 44, 12);
    },
    bans: (g, w, h) => {
      const names = ['No eating or drinking', 'No smoking', 'No flammable goods', 'No durians'];
      for (let i = 0; i < 4; i++) { const x = 70 + i * 140; banned(g, i, x, 52, 38); text(g, names[i], x, 106, 13, INK, { a: 'center', w: 600, max: 130 }); }
      fill(g, RED, 8, 120, w - 16, 22);
      ['Fine $500', 'Fine $1000', 'Fine $5000', ''].forEach((t, i) => t && text(g, t, 70 + i * 140, 132, 14, '#fff', { a: 'center' }));
    },
    fire: (g, w, h) => {
      rrect(g, '#b8232a', 4, 4, w - 8, h - 8, 12);
      rrect(g, '#fff', 30, 62, 44, 86, 12); fill(g, '#fff', 44, 44, 16, 22); fill(g, '#b8232a', 38, 92, 28, 32);
      path(g, '#fff', 7, [26, 72, 34, 40, 52, 38, 78, 30]); path(g, '#fff', 7, [52, 44, 78, 44]);
      g.fillStyle = '#fff';
      for (const [x, y, k] of [[108, 140, 2.2], [128, 128, 1.5]]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - 14 * k, y - 14 * k, x - 6 * k, y - 36 * k); g.quadraticCurveTo(x + 2 * k, y - 22 * k, x + 4 * k, y - 26 * k); g.quadraticCurveTo(x + 10 * k, y - 10 * k, x, y); g.fill(); }
      arrow(g, w / 2, 182, 44, 'd');
    },
    cctv: (g, w, h) => {
      const B = '#1f4fa8';
      fill(g, B, 40, 22, 60, 10); fill(g, B, 64, 30, 12, 40);
      g.save(); g.translate(80, 88); g.rotate(0.5); rrect(g, B, -44, -18, 80, 36, 6); fill(g, B, 38, -10, 14, 20); g.restore();
      fill(g, B, 20, 140, w - 40, 50); text(g, 'CCTV', w / 2, 158, 22, '#fff', { a: 'center' }); text(g, 'IN OPERATION', w / 2, 178, 12, '#fff', { a: 'center' });
    },
    plate: (g, w, h) => {
      rrect(g, '#55595d', 4, 4, w - 8, h - 8, 10);
      text(g, 'BOMBARDIER', w / 2, 40, 36, '#e4e6e8', { a: 'center', w: 800, max: w - 40 });
      text(g, 'Changchun Bombardier Railway Vehicles', w / 2, 80, 13, '#c8cacc', { a: 'center', w: 500, max: w - 40 });
      lines(g, 40, 100, w - 80, 3, 11, 'rgba(220,220,220,.6)');
    },
    exit: (g, w, h) => {
      rrect(g, '#f2f2ee', 4, 4, w - 8, h - 8, 8, '#999', 3);
      fill(g, GREEN, w / 2 - 44, 20, 88, 90); person(g, w / 2, 65, 70);
      arrow(g, 58, 65, 60, 'd', GREEN); arrow(g, w - 58, 65, 60, 'd', GREEN);
    },
    wheel: (g, w, h) => { rrect(g, '#1f5fb5', 6, 6, w - 12, h - 12, 12); wheel(g, w / 2, h / 2, 110); },
    campaign: (g, w) => {
      g.save(); g.translate(w / 2, 110); g.rotate(-0.15);
      rrect(g, '#f2c230', -90, -30, 180, 64, 14);
      text(g, 'Bag down,', 0, -52, 40, '#2a78c8', { a: 'center', w: 800, max: 190 });
      text(g, 'Buddy', 0, 4, 54, '#2a78c8', { a: 'center', w: 800, max: 170 });
      rrect(g, '#2a78c8', -70, 44, 140, 28, 8); text(g, 'Hands up', 0, 59, 18, '#fff', { a: 'center' });
      g.restore();
    },
    notice: (g, w, h) => {
      rrect(g, '#f0cf3a', 4, 4, w - 8, h - 8, 10); figure(g, 2, 60, h / 2, 110, INK);
      text(g, 'Give this seat', 116, 56, 20, INK, { max: 112 }); text(g, 'to those who', 116, 82, 18, INK, { w: 600, max: 112 }); text(g, 'need it more', 116, 106, 18, INK, { w: 600, max: 112 });
    },
    clear0: (g, w, h) => { fill(g, '#e0b020', 0, 0, w, h); text(g, 'KEEP CLEAR OF DOORS', 16, h / 2 + 1, 28, '#1a1a1a', { w: 800 }); text(g, '请勿靠近车门', w - 16, h / 2 + 1, 28, '#1a1a1a', { a: 'right' }); },
    clear1: (g, w, h) => { fill(g, '#e0b020', 0, 0, w, h); text(g, 'JANGAN BERDIRI DEKAT PINTU', w / 2, h / 2 + 1, 28, '#1a1a1a', { a: 'center', w: 800, max: w - 40 }); },
    extlabel: (g, w, h) => { fill(g, '#eee', 0, 0, w, h); fill(g, RED, 0, 0, w, 50); text(g, 'FIRE', w / 2, 26, 30, '#fff', { a: 'center' }); lines(g, 24, 70, w - 48, 8, 14, '#666', 5); },
  };
  nums.forEach((n, i) => { D[`num${i}`] = (g, w, h) => text(g, n, w / 2, h / 2 + 3, 76, '#1e2023', { a: 'center', w: 800 }); });
  for (let i = 0; i < codes * 2; i++) D[`code${i}`] = (g, w, h) => text(g, `${i < codes ? 'A' : 'B'}${(i % codes) + 1}`, w / 2, h / 2 + 2, 44, '#33363a', { a: 'center', w: 600, ...(codes > 12 ? { max: w - 12 } : {}) });
  Object.assign(D, own);
  for (const [k, [x, y, w, h]] of Object.entries(cells)) {
    const d = D[k]; if (!d) continue;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); d(g, w, h); g.restore();
  }
  return c;
}
