// Painted details drawn in code: Coleman Bridge's cast balustrade, its name plaque, planting,
// the underpass murals and small street signs. The shared surface shader samples them as `M.card`.
import * as THREE from 'three';
import { add, cross, norm, sub, type Soup, type V } from './meshkit';

import { M } from './surface';

type Rect = [number, number, number, number];
const W = 1024, H = 2048;
const rect = (x: number, y: number, w: number, h: number): Rect => [(x + 2) / W, 1 - (y + h - 2) / H, (x + w - 2) / W, 1 - (y + 2) / H];

export const A = {
  rail: rect(0, 0, 256, 256),
  leaves: rect(256, 0, 256, 256),
  bloom: rect(512, 0, 256, 256),
  trail: rect(768, 0, 256, 256),
  plaque: rect(0, 256, 512, 96),
  sign: rect(512, 256, 512, 96),
  hedge: rect(0, 1920, 512, 128),
  elgin: rect(512, 1920, 512, 128),
};
/** Six different underpass paintings. */
export const MURALS: Rect[] = [0, 1, 2, 3, 4, 5].map((i) => rect(0, 384 + i * 256, 1024, 256));

/** Selects the atlas on `g`. `light` is the underpass lighting, `glow` a faint self-light. */
export const ink = (g: Soup, rough: number, glow = 0, light = 0) => g.surf(M.card, rough, light, glow);

/** Card with its lower-left corner at `o`, spanning `r` (right) and `u` (up), visible from both sides unless `single`. */
export function card(g: Soup, o: V, r: V, u: V, t: Rect, k = 1, n?: V, single = false) {
  const out = cross(r, u), q = [o, add(o, r), add(add(o, r), u), add(o, u)];
  const uv: [number, number][] = [[t[0], t[1]], [t[2], t[1]], [t[2], t[3]], [t[0], t[3]]], nn = n && [n, n, n, n];
  g.face(q, out, k, uv, nn);
  if (!single) g.face(q, [-out[0], -out[1], -out[2]], k, uv, nn);
}

/** Card between two bottom corners. */
export const span = (g: Soup, a: V, b: V, h: number, t: Rect, k = 1) => card(g, a, sub(b, a), [0, h, 0], t, k);

/** A clump of crossed leaf cards standing on `o`. */
export function clump(g: Soup, o: V, w: number, h: number, t: Rect, turn: number, k = 1, cards = 2) {
  for (let i = 0; i < cards; i++) {
    const a = turn + (i * Math.PI) / cards, r: V = [Math.cos(a) * w, 0, Math.sin(a) * w];
    card(g, add(o, r, -0.5), r, [0, h, 0], t, k, norm([r[2] * 0.3, w, -r[0] * 0.3]));
  }
}

export function drawAtlas(): THREE.Texture {
  if (typeof document === 'undefined') { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  let seed = 1886;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const clip = (x: number, y: number, w: number, h: number, fn: () => void) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(); g.restore(); };
  const line = (pts: number[]) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
  const ring = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };

  // Balustrade bay: framed panel with a saltire, a wheel and four fleur spokes.
  clip(0, 0, 256, 256, () => {
    const bay = (c: string, k: number, o: number) => {
      g.save(); g.translate(o, o); g.strokeStyle = g.fillStyle = c; g.lineCap = 'round';
      g.lineWidth = 14 * k; g.strokeRect(14, 14, 228, 228);
      g.lineWidth = 12 * k; line([16, 16, 240, 240]); line([240, 16, 16, 240]);
      g.lineWidth = 16 * k; ring(128, 128, 80);
      g.lineWidth = 9 * k; ring(128, 128, 16);
      for (let i = 0; i < 4; i++) {
        g.save(); g.translate(128, 128); g.rotate((i * Math.PI) / 2);
        g.lineWidth = 8 * k; line([0, -15, 0, -62]); line([-12, -48, 0, -40, 12, -48]);
        g.beginPath(); g.arc(0, -60, 6 * k, 0, 7); g.fill();
        g.restore();
      }
      g.restore();
    };
    bay('#56626e', 1, 0); bay('#84909c', 0.5, -1.5);
  });

  const leaf = (x: number, y: number, l: number, a: number, c: string) => {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c;
    g.beginPath(); g.ellipse(0, 0, l, l * 0.45, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(20,30,10,0.35)'; g.lineWidth = 1; line([-l, 0, l, 0]); g.restore();
  };
  const greens = ['#3c5a26', '#4a6a2c', '#587a34', '#334d22', '#66863a'];
  const bush = (flowers: boolean) => {
    g.strokeStyle = '#4a3e2c'; g.lineWidth = 3;
    for (let i = 0; i < 9; i++) line([128 + (rnd() - 0.5) * 60, 256, 30 + rnd() * 196, 60 + rnd() * 80]);
    for (let i = 0; i < 520; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()), x = 128 + Math.cos(a) * d * 112, y = 140 + Math.sin(a) * d * 100;
      leaf(x, y, 8 + rnd() * 7, rnd() * 6.3, greens[Math.floor(rnd() * (y > 170 ? 2 : 5))]);
    }
    if (flowers) for (let i = 0; i < 26; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.85, x = 128 + Math.cos(a) * d * 105, y = 125 + Math.sin(a) * d * 85;
      g.fillStyle = rnd() < 0.7 ? '#b83a78' : '#c9568c';
      for (let j = 0; j < 6; j++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * 18, y + (rnd() - 0.5) * 14, 4.5, 0, 7); g.fill(); }
    }
  };
  clip(256, 0, 256, 256, () => bush(false));
  clip(512, 0, 256, 256, () => bush(true));
  // Trailing strands hanging from the top edge.
  clip(768, 0, 256, 256, () => {
    for (let i = 0; i < 11; i++) {
      let x = 14 + i * 23 + rnd() * 8; const len = 70 + rnd() * 170;
      for (let y = 4; y < len; y += 11) { x += (rnd() - 0.5) * 7; leaf(x, y, 7 + rnd() * 5, rnd() * 6.3, greens[Math.floor(rnd() * 5)]); }
      if (rnd() < 0.6) { g.fillStyle = '#b83a78'; for (let j = 0; j < 7; j++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * 16, len * 0.5 + (rnd() - 0.5) * 16, 4.5, 0, 7); g.fill(); } }
    }
  });

  const text = (s: string, w: number, h: number, bg: string, fg: string, size: number, squeeze = 1) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg; g.font = `700 ${size}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(w / 2, h / 2 + 2); g.scale(squeeze, 1); g.fillText(s, 0, 0); g.restore();
  };
  clip(0, 256, 512, 96, () => text('COLEMAN BRIDGE', 512, 96, '#dedbd2', '#23262a', 58, 0.92));
  clip(512, 256, 512, 96, () => text('Race Route  >', 512, 96, '#1f6a4a', '#e6e6e0', 62));

  clip(512, 1920, 512, 128, () => text('ELGIN BRIDGE', 512, 128, '#e4e1d8', '#3a3c3e', 64, 0.95));

  // A clipped hedge, seen from the side.
  clip(0, 1920, 512, 128, () => {
    g.fillStyle = '#2a3f1c'; g.fillRect(0, 34, 512, 94);
    for (let i = 0; i < 1500; i++) {
      const x = rnd() * 512, y = 128 - Math.pow(rnd(), 0.8) * (104 + 10 * Math.sin(x / 23));
      leaf(x, y, 5 + rnd() * 5, rnd() * 6.3, greens[Math.floor(rnd() * (y > 80 ? 2 : 5))]);
    }
  });

  // Six paintings in the spirit of the underpass series: earth, wildlife, greening, night sky, smoke and a kaleidoscope.
  const fill = (c: string) => { g.fillStyle = c; g.fillRect(0, 0, 1024, 256); };
  const sky = (a: string, b: string) => { const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 1024, 256); };
  const dot = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const wave = (y: number, a: number, f: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y + Math.sin(x / f + y) * a); g.lineTo(1024, 256); g.fill(); };
  const swirl = (x: number, y: number, r: number, c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let t = 0; t < 12; t += 0.2) g.lineTo(x + Math.cos(t) * r * t / 12, y + Math.sin(t) * r * t / 12); g.stroke(); };
  const fish = (x: number, y: number, s: number, c: string) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, 30 * s, 12 * s, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + 24 * s, y); g.lineTo(x + 48 * s, y - 14 * s); g.lineTo(x + 48 * s, y + 14 * s); g.fill(); dot(x - 16 * s, y - 3 * s, 3 * s, '#222'); };
  const scenes: (() => void)[] = [
    () => {
      sky('#f0a030', '#f6d060'); dot(512, 150, 110, '#2f78c8');
      for (let i = 0; i < 9; i++) dot(450 + rnd() * 130, 90 + rnd() * 110, 18 + rnd() * 22, '#4f9a48');
      for (let i = 0; i < 6; i++) swirl(i < 3 ? 80 + i * 110 : 724 + (i - 3) * 110, 110 + (i % 2) * 40, 60, ['#e0602a', '#f8e8a0', '#3a8ac0'][i % 3], 10);
      wave(215, 10, 60, '#3f8a4a'); wave(235, 8, 40, '#2c6a3c');
    },
    () => {
      sky('#2f8ad0', '#7cc4e8'); wave(150, 14, 90, '#2a6ab0'); wave(200, 10, 50, '#1f4f90');
      for (let i = 0; i < 16; i++) fish(rnd() * 1000, 60 + rnd() * 180, 0.6 + rnd() * 1.1, ['#f08a2a', '#f4c040', '#e85a3a', '#f2efe0'][i % 4]);
      for (let i = 0; i < 30; i++) { g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2; ring(rnd() * 1024, rnd() * 256, 3 + rnd() * 8); }
    },
    () => {
      sky('#bfe0c0', '#f0e6b0');
      for (let i = 0; i < 14; i++) { const h = 70 + rnd() * 120, x = i * 76; g.fillStyle = ['#6a8aa8', '#8aa0b0', '#5a7a90'][i % 3]; g.fillRect(x, 256 - h, 60, h); g.fillStyle = '#4f9a48'; g.fillRect(x - 4, 250 - h, 68, 12); for (let y = 280 - h; y < 250; y += 26) g.fillRect(x + 6, y, 48, 7); }
      for (let i = 0; i < 220; i++) leaf(rnd() * 1024, 200 + rnd() * 60, 10 + rnd() * 12, rnd() * 6.3, ['#3c8a3a', '#6aaa40', '#2c6a3c', '#a0c850'][i % 4]);
    },
    () => {
      sky('#1c2a6a', '#7a4a9a');
      for (let i = 0; i < 140; i++) dot(rnd() * 1024, rnd() * 200, 1 + rnd() * 2.5, '#fff4c8');
      dot(200, 80, 44, '#f8e8a8'); dot(218, 70, 40, '#2a3274');
      for (let i = 0; i < 4; i++) swirl(420 + i * 160, 100 + (i % 2) * 40, 70, ['#e87aa0', '#f0b060', '#80c0f0', '#c890e0'][i], 8);
      wave(220, 12, 70, '#141c48');
    },
    () => {
      sky('#e8d8b8', '#d8a070');
      for (let i = 0; i < 10; i++) { const x = i * 105; g.fillStyle = ['#c86a4a', '#d8a040', '#5a8aa0', '#7aa070'][i % 4]; g.fillRect(x, 90, 100, 100); g.fillStyle = '#8a4a34'; g.beginPath(); g.moveTo(x - 6, 92); g.lineTo(x + 50, 55); g.lineTo(x + 106, 92); g.fill(); g.fillStyle = '#3a4a40'; for (let j = 0; j < 3; j++) g.fillRect(x + 12 + j * 30, 110, 16, 30); }
      wave(185, 6, 50, '#4a7a8a');
      for (let i = 0; i < 5; i++) { const x = 100 + i * 210; g.fillStyle = '#3a2c26'; g.beginPath(); g.moveTo(x - 60, 205); g.lineTo(x + 65, 205); g.lineTo(x + 45, 228); g.lineTo(x - 45, 228); g.fill(); g.fillStyle = '#e8dcc0'; g.fillRect(x - 30, 186, 60, 18); }
      for (let i = 0; i < 40; i++) dot(rnd() * 1024, rnd() * 70, 15 + rnd() * 25, 'rgba(250,245,235,0.35)');
    },
    () => {
      fill('#f4e8d0');
      const cols = ['#e8503a', '#f0a030', '#f4d040', '#40a070', '#3080c8', '#9050b0'];
      for (let i = 0; i < 5; i++) for (let r = 5; r > 0; r--) for (let j = 0; j < 12; j++) {
        const a = (j / 12) * 6.283 + r * 0.26, x = 102 + i * 205, y = 128;
        g.fillStyle = cols[(r + (j % 2) * 2 + i) % 6]; g.beginPath(); g.moveTo(x, y);
        g.lineTo(x + Math.cos(a - 0.26) * r * 26, y + Math.sin(a - 0.26) * r * 26); g.lineTo(x + Math.cos(a + 0.26) * r * 26, y + Math.sin(a + 0.26) * r * 26); g.fill();
      }
    },
  ];
  scenes.forEach((fn, i) => clip(0, 384 + i * 256, 1024, 256, () => {
    fn();
    for (let j = 0; j < 700; j++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.07)'; g.fillRect(rnd() * 1024, rnd() * 256, 6 + rnd() * 20, 3); }
  }));

  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
