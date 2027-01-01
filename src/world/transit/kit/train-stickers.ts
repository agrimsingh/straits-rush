/** Small labels, plates and notices found inside the cars, packed on one sheet of the atlas. */
import { arrow, fill, person, rrect, text, type Atlas, type G, type UV } from './atlas';

export interface Stickers {
  /** Car number, one per car index. */
  num: string[];
  exit: UV; exitSmall: UV; fire: UV; cctv: UV; plate: UV; caution: UV; unlock: UV; bans: UV; fault: UV; qr: UV; care: UV;
  /** Operator's mark for the cab front. */
  mark: UV;
  /** Checker fade for the C151B livery. */
  fade?: UV;
}

const NUMS: Record<string, string[]> = {
  DTL: ['90061', '90062', '90063'], CCL: ['8341', '8342', '8343'], NSL: ['13807', '11807', '12807'], EWL: ['3607', '1607', '2607'], NEL: ['71014', '72014', '73014'],
};

const W = 1000, H = 200;
type Cell = [string, number, number, number, number, (g: G, w: number, h: number) => void];

function ban(g: G, x: number, y: number, r: number, k: number) {
  g.fillStyle = '#2a2a2a';
  if (k === 0) { g.fillRect(x - r * 0.25, y - r * 0.2, r * 0.5, r * 0.65); g.fillRect(x, y - r * 0.55, r * 0.1, r * 0.35); }
  else if (k === 1) g.fillRect(x - r * 0.55, y - r * 0.08, r * 1.1, r * 0.2);
  else if (k === 2) { g.beginPath(); g.arc(x, y + r * 0.05, r * 0.4, 0, 7); g.fill(); }
  else { g.beginPath(); g.moveTo(x, y - r * 0.55); g.quadraticCurveTo(x + r * 0.6, y + r * 0.2, x, y + r * 0.5); g.quadraticCurveTo(x - r * 0.6, y + r * 0.2, x, y - r * 0.55); g.fill(); }
  g.strokeStyle = '#c4282c'; g.lineWidth = r * 0.17; g.beginPath(); g.arc(x, y, r, 0, 7); g.moveTo(x - r * 0.7, y - r * 0.7); g.lineTo(x + r * 0.7, y + r * 0.7); g.stroke();
}

export function carStickers(A: Atlas, line: string): Stickers {
  const nums = NUMS[line] ?? NUMS.DTL, nel = line === 'NEL', wall = '#c8c8c4';
  const cells: Cell[] = [
    ['mark', 0, 0, 192, 48, (g, w, h) => {
      fill(g, '#fff', 0, 0, w, h);
      if (nel) { text(g, 'SBS', 52, 26, 36, '#d8502a', { a: 'center', w: 800 }); text(g, 'Transit', 132, 27, 28, '#5a3a8a', { a: 'center', w: 700, max: 100 }); return; }
      g.strokeStyle = '#c23a2c'; g.lineWidth = 5; g.beginPath(); g.arc(40, 24, 15, 0, 7); g.stroke(); fill(g, '#c23a2c', 18, 21.5, 44, 5);
      text(g, 'SMRT', 118, 26, 36, '#c23a2c', { a: 'center', w: 800 });
    }],
    ['exit', 492, 0, 128, 56, (g, w, h) => {
      fill(g, nel ? '#2f8a4e' : '#eef2ec', 0, 0, w, h);
      if (nel) {
        text(g, 'EMERGENCY EXIT AT BOTH ENDS OF TRAIN', w / 2, 8, 8, '#fff', { a: 'center', max: w - 8 }); text(g, '紧急出口在列车两端', w / 2, 18, 8, '#fff', { a: 'center' });
        fill(g, '#fff', 14, 32, 100, 3); arrow(g, 14, 33, 14, 'l'); arrow(g, 114, 33, 14, 'r'); fill(g, '#fff', 56, 25, 16, 17); person(g, 64, 33, 14, '#2f8a4e');
        fill(g, 'rgba(255,255,255,.8)', 10, 46, w - 20, 2); fill(g, 'rgba(255,255,255,.8)', 16, 51, w - 32, 2); return;
      }
      fill(g, '#2f8a4e', 44, 8, 40, 40); person(g, 64, 28, 30); arrow(g, 22, 28, 28, 'd', '#2f8a4e'); arrow(g, 106, 28, 28, 'd', '#2f8a4e');
    }],
    ['plate', 624, 0, 128, 64, (g, w, h) => {
      fill(g, '#6d7175', 0, 0, w, h); fill(g, 'rgba(255,255,255,.08)', 0, 0, w, 20);
      text(g, ({ DTL: 'BOMBARDIER', NSL: 'ALSTOM', CCL: 'ALSTOM', EWL: 'KAWASAKI CSR' } as Record<string, string>)[line] ?? 'ALSTOM', w / 2, 26, 15, '#d6d8da', { a: 'center', max: w - 14 });
      text(g, `No. ${nums[0]}`, w / 2, 46, 10, '#c4c6c8', { a: 'center', w: 500 });
    }],
    ['fire', 756, 0, 72, 96, (g, w, h) => {
      fill(g, '#b3282c', 0, 0, w, h); rrect(g, '#fff', 13, 26, 20, 36, 6); fill(g, '#fff', 19, 18, 8, 10); fill(g, '#b3282c', 16, 38, 14, 14);
      g.strokeStyle = '#fff'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(10, 30); g.quadraticCurveTo(14, 14, 23, 16); g.lineTo(34, 12); g.moveTo(23, 18); g.lineTo(34, 18); g.stroke();
      g.fillStyle = '#fff';
      for (const [x, y, k] of [[48, 58, 1], [58, 52, 0.7]]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - 14 * k, y - 14 * k, x - 6 * k, y - 36 * k); g.quadraticCurveTo(x + 2 * k, y - 22 * k, x + 4 * k, y - 26 * k); g.quadraticCurveTo(x + 10 * k, y - 10 * k, x, y); g.fill(); }
      arrow(g, 36, 78, 26, 'd');
    }],
    ['cctv', 832, 0, 64, 80, (g, w, h) => {
      fill(g, '#f4f4f0', 0, 0, w, h); fill(g, '#2a5aa8', 8, 54, w - 16, 18);
      g.save(); g.translate(32, 24); g.rotate(0.35); fill(g, '#2a5aa8', -18, -8, 32, 14); fill(g, '#2a5aa8', 14, -4, 6, 8); g.restore(); fill(g, '#2a5aa8', 28, 30, 5, 14);
      text(g, 'CCTV', w / 2, 64, 12, '#fff', { a: 'center' });
    }],
    ['qr', 900, 0, 48, 96, (g, w, h) => {
      fill(g, '#a23a6a', 0, 0, w, h); fill(g, '#fff', 8, 40, 32, 32);
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i * 7 + j * 13 + i * j) % 5 < 2 || (i < 2 && j < 2)) fill(g, '#222', 10 + i * 3.5, 42 + j * 3.5, 3.5, 3.5);
      text(g, 'Scan', w / 2, 14, 11, '#fff', { a: 'center' }); text(g, 'me', w / 2, 28, 11, '#fff', { a: 'center' }); fill(g, 'rgba(255,255,255,.7)', 8, 80, 32, 4);
    }],
    ['unlock', 0, 52, 64, 144, (g, w, h) => {
      fill(g, '#2c7a4c', 0, 0, w, h); fill(g, '#b8323a', 0, 84, w, 36);
      text(g, 'DOOR', w / 2, 12, 10, '#fff', { a: 'center' }); text(g, 'UNLOCK', w / 2, 24, 10, '#fff', { a: 'center' });
      fill(g, '#e8e8e4', 16, 36, 32, 40); fill(g, '#b8323a', 28, 44, 8, 24);
      for (let i = 0; i < 6; i++) fill(g, 'rgba(255,255,255,.75)', 8, (i < 3 ? 92 : 104) + i * 9, 48 - (i % 3) * 8, 4);
    }],
    ['care', 68, 52, 112, 144, (g, w, h) => {
      fill(g, '#b04a72', 0, 0, w, h); fill(g, '#9a3c64', 0, 90, w, 54);
      text(g, 'Show you', 10, 22, 17); text(g, 'care', 10, 48, 30); text(g, 'Give up this seat', 10, 76, 11, '#fff', { w: 500, max: w - 20 });
      for (let i = 0; i < 4; i++) { const x = 18 + i * 25; g.fillStyle = '#4a78b8'; g.beginPath(); g.arc(x, 112, 11, 0, 7); g.fill(); person(g, x, 112, 16); }
    }],
    ['bans', 184, 52, 192, 60, (g, w, h) => {
      fill(g, '#f6f6f2', 0, 0, w, h); for (let i = 0; i < 4; i++) ban(g, 26 + i * 46.6, 24, 17, i); fill(g, '#c4282c', 6, 48, w - 12, 6);
    }],
    ['fault', 184, 116, 160, 80, (g, w, h) => {
      fill(g, '#2450a8', 0, 0, w, h); rrect(g, null, 4, 4, w - 8, h - 8, 6, '#fff', 1.5);
      text(g, 'Spotted a fault?', w / 2, 22, 15, '#fff', { a: 'center', w: 600 }); text(g, 'Snap a picture', w / 2, 42, 13, '#fff', { a: 'center', w: 500 }); text(g, 'and tell us about it', w / 2, 60, 13, '#fff', { a: 'center', w: 500 });
    }],
    ['caution', 380, 68, 372, 16, (g, w, h) => {
      fill(g, '#e2b52a', 0, 0, w, h);
      for (let i = 0; i < 3; i++) text(g, ['KEEP CLEAR OF DOORS', '不要靠近车门', 'JANGAN BERDIRI DEKAT PINTU'][i], 62 + i * 124, 9, 9, '#222', { a: 'center', max: 114 });
    }],
    ['exitSmall', 348, 130, 64, 66, (g, w, h) => {
      fill(g, '#2c7a4c', 0, 0, w, h); fill(g, '#b8323a', 0, 0, w, 12);
      text(g, 'EMERGENCY', w / 2, 24, 9, '#fff', { a: 'center', max: w - 10 }); text(g, 'EXIT', w / 2, 36, 9, '#fff', { a: 'center' });
      for (let i = 0; i < 3; i++) fill(g, 'rgba(255,255,255,.75)', 10, 46 + i * 5, w - 20 - i * 6, 2.5);
    }],
  ];
  if (line === 'EWL') cells.push(['fade', 560, 100, 436, 96, (g, w, h) => {
    // 4.16 x 0.59 m: yellow, orange, red and black bands dissolving toward a white centre
    const q = 6, band = (y: number) => (y < 13 ? '#dca82c' : y < 36 ? '#d8702a' : y < 88 ? '#c23a2c' : '#1c1d20');
    for (let y = 0; y < h; y++) fill(g, band(y), 0, y, w, 1);
    for (let j = 0; j * q < h; j++) for (let i = 0; i * q < w; i++) {
      const d = Math.abs(i * q + q / 2 - w / 2) / (w / 2), r = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      const keep = (d - 0.38) / 0.5 + ((i + j) % 2 ? 0.08 : -0.08);
      if (r > keep) fill(g, '#d4d6d6', i * q, j * q, q, q);
      else if (d < 0.85 && r > 0.8) fill(g, r > 0.9 ? '#1c1d20' : '#dc9a2c', i * q, j * q, q, q);
    }
    // the sheet is stretched about 1.55x across the body
    g.save(); g.translate(w / 2, h / 2); g.scale(0.645, 1);
    g.strokeStyle = '#c23a2c'; g.lineWidth = 6; g.beginPath(); g.arc(-62, 0, 20, 0, 7); g.stroke(); fill(g, '#c23a2c', -90, -3, 56, 6);
    text(g, 'SMRT', 30, 2, 44, '#26282b', { a: 'center', w: 800 }); g.restore();
  }]);
  const S = A.add('stickers', W, H, (g) => {
    fill(g, wall, 0, 0, W, H);
    for (const [, x, y, w, h, draw] of cells) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(g, w, h); g.restore(); }
  });
  const uv: Record<string, UV> = {};
  for (const [k, x, y, w, h] of cells) {
    const U = (v: number) => S[0] + ((S[2] - S[0]) * v) / W, V = (v: number) => S[3] - ((S[3] - S[1]) * v) / H;
    uv[k] = [U(x + 1), V(y + h - 1), U(x + w - 1), V(y + 1)];
  }
  return { num: nums, mark: uv.mark, exit: uv.exit, exitSmall: uv.exitSmall, fire: uv.fire, cctv: uv.cctv, plate: uv.plate, caution: uv.caution, unlock: uv.unlock, bans: uv.bans, fault: uv.fault, qr: uv.qr, care: uv.care, fade: uv.fade };
}
