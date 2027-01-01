import * as THREE from 'three';
import { Rng } from '../../../core/rng';

type Rect = [number, number, number, number];
const W = 1024, H = 1024;
/** Atlas rectangle from canvas pixels (origin top left) to uv (u0, v0 bottom, u1, v1 top). */
const rect = (x: number, y: number, w: number, h: number): Rect => [(x + 1.5) / W, 1 - (y + h - 1.5) / H, (x + w - 1.5) / W, 1 - (y + 1.5) / H];

/** Side strips run from stern (u 0) to bow (u 1). */
export const UV = {
  hull: rect(0, 0, 1024, 128),
  hullStep: -128 / H,
  /** Digits of the first registration, three across and two down. */
  num: rect(0, 256, 128, 64),
  /** The same digits stacked for the front posts. */
  numStack: rect(384, 256, 64, 128),
  /** Small white notice. */
  notice: rect(904, 832, 112, 112),
  bow: rect(0, 384, 256, 128),
  stern: rect(256, 384, 384, 128),
  wood: rect(640, 384, 384, 128),
  planks: rect(0, 512, 256, 256),
  roof: rect(256, 512, 256, 512),
  hair: rect(640, 512, 128, 128),
  cloth: rect(768, 512, 128, 128),
  plate: rect(0, 768, 256, 64),
  /** First of six registrations, laid out two across and three down. */
  reg: rect(512, 640, 256, 64),
  exit: rect(512, 832, 128, 48),
  noSmoke: rect(640, 832, 128, 48),
  jackets: rect(768, 832, 128, 48),
  seated: rect(0, 840, 256, 48),
  clock: rect(512, 888, 128, 128),
  gauges: rect(648, 888, 256, 128),
  louvre: rect(0, 896, 128, 128),
  radio: rect(128, 896, 128, 64),
  white: [1000 / W, 1 - 1000 / H, 1000 / W, 1 - 1000 / H] as Rect,
};

/** Invented hull numbers. */
export const REGISTRATIONS = ['RC 518', 'RC 526', 'RC 531', 'RC 547', 'RC 562', 'RC 574'];

let tex: THREE.Texture | null = null;

export function atlas(): THREE.Texture {
  if (tex) return tex;
  if (typeof document === 'undefined') {
    tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); tex.needsUpdate = true; return tex;
  }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const r = new Rng(77);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const clip = (x: number, y: number, w: number, h: number, fn: () => void) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(); g.restore(); };
  const grain = (w: number, h: number, n: number, len: number, a: number, vert = false) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = r.chance(0.6) ? `rgba(0,0,0,${a * r.next()})` : `rgba(255,255,255,${a * r.next()})`;
      const l = len * (0.3 + r.next());
      g.fillRect(r.next() * w, r.next() * h, vert ? 1.2 : l, vert ? l : 1.2);
    }
  };
  const blot = (w: number, h: number, n: number, rad: number, rgb: string, a: number) => {
    for (let i = 0; i < n; i++) {
      const x = r.next() * w, y = r.next() * h, s = rad * (0.4 + r.next()), gr = g.createRadialGradient(x, y, 0, x, y, s);
      gr.addColorStop(0, `rgba(${rgb},${a * r.next()})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
    }
  };
  const eye = (cx: number, cy: number, rx: number, ry: number) => {
    const e = (k: number, c: string, dx = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(cx + dx, cy, rx * k, ry * k, 0, 0, 7); g.fill(); };
    e(1.14, '#161616'); e(1, '#e4e0d6'); e(0.6, '#141414', rx * 0.08);
  };
  // Hull: 14 m over 1024 px, 0.9 m over 128 px.
  const pxm = 1024 / 14, pym = 128 / 0.9, X = (m: number) => m * pxm, Y = (m: number) => (0.9 - m) * pym;
  const hullBase = (w: number, h: number) => {
    g.fillStyle = '#302c2c'; g.fillRect(0, 0, w, h); grain(w, h, w / 2, 100, 0.07);
    for (let y = 18; y < h; y += 26) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, y, w, 1.5); }
  };
  const wet = (w: number, h: number) => {
    const gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(10,12,8,0)'); gr.addColorStop(0.5, 'rgba(10,12,8,0.2)'); gr.addColorStop(1, 'rgba(8,10,6,0.75)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  };
  // The bow panel ends aft in a notch: a short upper tail and a long lower sweep.
  ['#22735a', '#7a2a24'].forEach((panel, row) => clip(0, row * 128, 1024, 128, () => {
    hullBase(1024, 128);
    const shape = (g0: number, t: number, b: number) => {
      g.beginPath();
      g.moveTo(X(11.0 + g0), Y(b)); g.lineTo(X(11.55 + g0), Y(0.62)); g.lineTo(X(11.3 + g0), Y(t)); g.lineTo(1030, Y(t)); g.lineTo(1030, Y(b)); g.closePath(); g.fill();
    };
    g.fillStyle = '#d6d2c6'; shape(0, 0.85, 0.24);
    g.fillStyle = row ? '#c39a34' : '#a5302a'; shape(0.07, 0.83, 0.26);
    g.fillStyle = '#d6d2c6'; shape(0.15, 0.77, 0.3);
    g.fillStyle = panel; shape(0.2, 0.75, 0.32);
    eye(X(12.6), Y(0.535), 0.3 * pxm, 0.14 * pym);
    // Draught marks and a load-line triangle.
    g.fillStyle = 'rgba(225,220,210,0.75)'; g.strokeStyle = 'rgba(225,220,210,0.7)'; g.lineWidth = 2.5;
    for (const m of [3.6, 7.4]) { g.fillRect(X(m), Y(0.72), 3, Y(0.36) - Y(0.72)); for (let k = 0; k < 3; k++) g.fillRect(X(m), Y(0.7 - k * 0.16), 8, 3); }
    g.beginPath(); g.moveTo(X(6.3), Y(0.4)); g.lineTo(X(6.42), Y(0.52)); g.lineTo(X(6.54), Y(0.4)); g.closePath(); g.stroke();
    // Faint scuffs under the fenders.
    blot(800, 128, 40, 26, '110,100,92', 0.16);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(160,150,140,${0.05 + r.next() * 0.12})`; g.fillRect(r.next() * 780, Y(0.35 + r.next() * 0.45), 4 + r.next() * 26, 1.5 + r.next() * 2); }
    wet(1024, 128);
  }));
  // Bow transom, 1.9 m wide.
  clip(0, 384, 256, 128, () => {
    hullBase(256, 128);
    for (const [c, t, b] of [['#d6d2c6', 0.85, 0.24], ['#a5302a', 0.83, 0.26], ['#d6d2c6', 0.77, 0.3], ['#22735a', 0.75, 0.32]] as [string, number, number][]) { g.fillStyle = c; g.fillRect(0, Y(t), 256, Y(b) - Y(t)); }
    g.fillStyle = '#2c3a78'; g.beginPath(); g.moveTo(112, 0); g.lineTo(144, 0); g.lineTo(138, 128); g.lineTo(118, 128); g.fill();
    wet(256, 128);
  });
  clip(256, 384, 384, 128, () => {
    hullBase(384, 128);
    blot(384, 128, 20, 30, '120,110,100', 0.12);
    wet(384, 128);
  });
  const label = (x: number, y: number, w: number, h: number) => clip(x, y, w, h, () => {
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h); grain(w, h, 160, 80, 0.05);
    const gr = g.createLinearGradient(0, h * 0.5, 0, h); gr.addColorStop(0, 'rgba(60,50,40,0)'); gr.addColorStop(1, 'rgba(60,50,40,0.18)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  label(0, 768, 256, 64);

  clip(640, 384, 384, 128, () => { g.fillStyle = '#e0d4c8'; g.fillRect(0, 0, 384, 128); grain(384, 128, 700, 160, 0.22); });
  clip(0, 512, 256, 256, () => {
    g.fillStyle = '#d8d0c8'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(60,40,20,${r.next() * 0.22})`; g.fillRect(i * 16, 0, 16, 256); g.fillStyle = 'rgba(30,20,10,0.6)'; g.fillRect(i * 16, 0, 1.5, 256); g.fillRect(i * 16, r.next() * 250, 16, 1.5); }
    grain(256, 256, 400, 60, 0.16, true);
  });
  clip(256, 512, 256, 512, () => {
    g.fillStyle = '#d6d3cc'; g.fillRect(0, 0, 256, 512);
    blot(256, 512, 70, 40, '110,100,88', 0.16); grain(256, 512, 220, 50, 0.06, true);
    g.fillStyle = 'rgba(80,75,70,0.28)';
    for (let i = 1; i < 7; i++) g.fillRect(0, (i * 512) / 7, 256, 2);
    g.fillRect(127, 0, 2, 512);
    for (const x of [0, 236]) { const gr = g.createLinearGradient(x, 0, x + 20, 0); gr.addColorStop(x ? 1 : 0, 'rgba(90,80,70,0.3)'); gr.addColorStop(x ? 0 : 1, 'rgba(90,80,70,0)'); g.fillStyle = gr; g.fillRect(x, 0, 20, 512); }
  });
  clip(640, 512, 128, 128, () => { g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, 128, 128); grain(128, 128, 500, 50, 0.5, true); });
  clip(768, 512, 128, 128, () => {
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 128, 128);
    blot(128, 128, 30, 22, '0,0,0', 0.22);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 112, 128, 16); g.fillRect(62, 20, 4, 40);
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 70 + i * 7, 128, 3); }
  });

  const text = (t: string, x: number, y: number, px: number, c: string, sx = 1) => {
    g.fillStyle = c; g.font = `700 ${px}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(x, y); g.scale(sx, 1); g.fillText(t, 0, 0); g.restore();
  };
  // White letters on black; the shader keys out the black.
  REGISTRATIONS.forEach((t, i) => clip(512 + (i % 2) * 256, 640 + Math.floor(i / 2) * 64, 256, 64, () => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 64); text(t.replace(' ', ''), 128, 34, 54, '#fff', 1.1);
  }));
  REGISTRATIONS.forEach((t, i) => {
    const d = t.slice(3);
    clip((i % 3) * 128, 256 + Math.floor(i / 3) * 64, 128, 64, () => { g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64); text(d, 64, 34, 58, '#fff', 1.05); });
    clip(384 + i * 64, 256, 64, 128, () => { g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128); for (let k = 0; k < 3; k++) text(d[k], 32, 25 + k * 40, 40, '#fff', 1.5); });
  });
  clip(904, 832, 112, 112, () => {
    g.fillStyle = '#e6e2d8'; g.fillRect(0, 0, 112, 112); g.strokeStyle = '#a83228'; g.lineWidth = 5; g.strokeRect(6, 6, 100, 100);
    g.beginPath(); g.arc(56, 40, 20, 0, 7); g.moveTo(42, 26); g.lineTo(70, 54); g.stroke();
    g.fillStyle = '#333'; for (let i = 0; i < 4; i++) g.fillRect(20, 70 + i * 8, 72 - (i % 2) * 16, 4);
  });
  const sign = (x: number, y: number, w: number, bg: string, fg: string, t: string, px: number) => clip(x, y, w, 48, () => {
    g.fillStyle = bg; g.fillRect(0, 0, w, 48); g.strokeStyle = fg; g.lineWidth = 2; g.strokeRect(4, 4, w - 8, 40); text(t, w / 2, 26, px, fg);
  });
  sign(512, 832, 128, '#1f6a3c', '#f0f0e8', 'EXIT', 28);
  sign(640, 832, 128, '#e0b830', '#1c1a18', 'NO SMOKING', 16);
  sign(768, 832, 128, '#c8501e', '#f4f0e8', 'LIFE JACKETS', 15);
  sign(0, 840, 256, '#e8e4d8', '#7a1e18', 'PLEASE REMAIN SEATED', 18);
  clip(512, 888, 128, 128, () => {
    g.fillStyle = '#ece6d6'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#222'; g.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.lineWidth = i % 3 ? 3 : 6; g.beginPath(); g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); g.stroke(); }
    g.lineWidth = 6; g.beginPath(); g.moveTo(64, 64); g.lineTo(88, 50); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(64, 64); g.lineTo(40, 34); g.stroke();
  });
  clip(648, 888, 256, 128, () => {
    g.fillStyle = '#1e2022'; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 3; i++) {
      const x = 48 + i * 80; g.fillStyle = '#b8b4a8'; g.beginPath(); g.arc(x, 52, 32, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(x, 52, 28, 0, 7); g.fill();
      g.strokeStyle = '#ddd'; g.lineWidth = 2; for (let k = 0; k < 9; k++) { const a = 2.4 + k * 0.58; g.beginPath(); g.moveTo(x + Math.cos(a) * 20, 52 + Math.sin(a) * 20); g.lineTo(x + Math.cos(a) * 25, 52 + Math.sin(a) * 25); g.stroke(); }
      g.strokeStyle = '#e05030'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 52); g.lineTo(x + 14 - i * 12, 34); g.stroke();
    }
    for (let i = 0; i < 8; i++) { g.fillStyle = ['#c33', '#3a5', '#ccc', '#d93'][i % 4]; g.fillRect(30 + i * 26, 100, 12, 14); }
  });
  clip(0, 896, 128, 128, () => { g.fillStyle = '#d8c8b8'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(20,10,5,0.75)'; for (let i = 0; i < 10; i++) g.fillRect(14, 14 + i * 10.5, 100, 5); });
  clip(128, 896, 128, 64, () => { g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#5a8a70'; g.fillRect(16, 12, 70, 16); g.fillStyle = '#888'; for (let i = 0; i < 6; i++) g.fillRect(16 + i * 13, 40, 9, 8); g.beginPath(); g.arc(106, 30, 10, 0, 7); g.fill(); });

  tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
