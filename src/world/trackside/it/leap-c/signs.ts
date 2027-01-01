// Wayfinding signs and surfaces painted over unused cells of a copy of the kit atlas.
import * as THREE from 'three';
import type { Kit, Rect } from '../street-b/kit';

type G = CanvasRenderingContext2D;
const FONT = '"Avenir Next", "Helvetica Neue", Arial, sans-serif';

function text(g: G, s: string, x: number, y: number, w: number, h: number, col: string, weight = 600) {
  g.font = `${weight} 100px ${FONT}`;
  const m = g.measureText(s), th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 72;
  const k = Math.min(w / m.width, h / th);
  g.save(); g.translate(x, y); g.scale(k, k); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText(s, 0, th / 2 - m.actualBoundingBoxDescent); g.restore();
}
/** Stroked arrow centred on (x, y), pointing along angle `a`. */
function arrow(g: G, x: number, y: number, r: number, a: number, col: string) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.strokeStyle = col; g.lineWidth = r * 0.28; g.lineCap = 'butt'; g.lineJoin = 'miter';
  g.beginPath(); g.moveTo(-r, 0); g.lineTo(r * 0.9, 0); g.moveTo(r * 0.2, -r * 0.75); g.lineTo(r, 0); g.lineTo(r * 0.2, r * 0.75); g.stroke();
  g.restore();
}

/** Returns a kit whose atlas carries the extra signs. */
export function withSigns(kit: Kit): { kit: Kit; dispose(): void } {
  const src = kit.atlas.image as ImageBitmap, N = src.width;
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d')!;
  // The source bitmap is stored bottom-up.
  g.save(); g.translate(0, N); g.scale(1, -1); g.drawImage(src, 0, 0); g.restore();
  const rects: Record<string, Rect> = { ...kit.rects };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Cells of the sheet this kit has no other use for.
  const over = (old: string, name: string, bg: string, draw: (w: number, h: number) => void) => {
    const r = kit.rects[old]; if (!r) return;
    const pad = 6, x = Math.round(r[0] * N) - 7, y = Math.round((1 - r[3]) * N) - 7;
    const w = Math.round((r[2] - r[0]) * N) + 14 - pad * 2, h = Math.round((r[3] - r[1]) * N) + 14 - pad * 2;
    g.fillStyle = bg; g.fillRect(x, y, w + pad * 2, h + pad * 2);
    g.save(); g.translate(x + pad, y + pad); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    draw(w, h);
    // Faint streaks and grime toward the lower edge.
    for (let i = 0; i < 22; i++) { g.fillStyle = `rgba(40,36,30,${0.02 + rnd() * 0.04})`; g.fillRect(rnd() * w, 0, 1 + rnd() * 5, h * (0.3 + rnd() * 0.7)); }
    const gr = g.createLinearGradient(0, h * 0.65, 0, h); gr.addColorStop(0, 'rgba(40,36,30,0)'); gr.addColorStop(1, 'rgba(40,36,30,0.18)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.restore();
    rects[name] = [(x + pad + 1) / N, 1 - (y + pad + h - 1) / N, (x + pad + w - 1) / N, 1 - (y + pad + 1) / N];
  };
  const W = '#e6e4dd', K = '#33373c', GOLD = '#c8962f', TEAL = '#2f8f82', RUST = '#c4643a';
  // Wayfinding plates: a coloured block with an arrow beside plain lettering.
  const plate = (old: string, name: string, s: string, col: string, dir: number, a: number, bg = K, fg = W) => over(old, name, bg, (w, h) => {
    const x0 = dir < 0 ? 0 : w - h;
    g.fillStyle = col; g.fillRect(x0, 0, h, h);
    arrow(g, x0 + h / 2, h / 2, h * 0.28, a, W);
    text(g, s, dir < 0 ? (w + h) / 2 : (w - h) / 2, h / 2, w - h * 1.5, h * 0.4, fg);
  });
  plate('b3', 'low', 'LOW LINE', TEAL, -1, Math.PI);
  plate('b4', 'high', 'THERMAL', RUST, 1, 0);
  plate('b6', 'gate', 'BAY GLIDE', GOLD, -1, -Math.PI / 2);
  plate('b5', 'landing', 'LANDING', GOLD, -1, Math.PI / 2, '#d9d7d0', K);
  over('g0', 'leap', K, (w, h) => { g.fillStyle = GOLD; g.fillRect(0, h * 0.9, w, h * 0.1); text(g, 'SKYLINE LEAP', w / 2, h * 0.46, w * 0.6, h * 0.5, W); });
  // Named fabric sleeves for the gates.
  const sleeve = (old: string, name: string, col: string, s: string) => over(old, name, '#dcdad3', (w, h) => {
    g.fillStyle = col; g.fillRect(0, 0, w * 0.07, h); g.fillRect(w * 0.93, 0, w * 0.07, h);
    text(g, s, w / 2, h / 2, w * 0.7, h * 0.46, K);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 0, w, h * 0.06); g.fillRect(0, h * 0.94, w, h * 0.06);
    g.fillStyle = '#8d8f90';
    for (let i = 0; i < 9; i++) for (const y of [0.03, 0.97]) { g.beginPath(); g.arc(w * (0.04 + i * 0.115), h * y, h * 0.016, 0, 7); g.fill(); }
  });
  sleeve('b8', 'skinGold', GOLD, 'BAY GLIDE'); sleeve('b11', 'skinTeal', TEAL, 'LOW LINE'); sleeve('b15', 'skinRust', RUST, 'THERMAL');
  // Grey grating for pontoon decks and anti-slip panels for the fallback ramp.
  over('c2', 'grating', '#4a4d50', (w, h) => {
    for (let x = 0; x < w; x += 8) { g.fillStyle = '#8b8e90'; g.fillRect(x, 0, 4, h); }
    for (let y = 0; y < h; y += 24) { g.fillStyle = '#74777a'; g.fillRect(0, y, w, 3); }
    for (let q = 0; q < 30; q++) { g.fillStyle = `rgba(40,38,34,${0.05 + rnd() * 0.1})`; g.fillRect(rnd() * w, rnd() * h, 20 + rnd() * 80, 6 + rnd() * 20); }
  });
  over('c5', 'grip', '#2e3033', (w, h) => {
    for (let i = 0; i < 4; i++) {
      const k = 92 + rnd() * 14; g.fillStyle = `rgb(${k},${k + 3},${k + 6})`; g.fillRect(i * (w / 4) + 1.5, 1.5, w / 4 - 3, h - 3);
      g.fillStyle = 'rgba(30,30,30,0.8)';
      for (const e of [10, w / 4 - 12]) for (const y of [0.1, 0.5, 0.9]) g.fillRect(i * (w / 4) + e, h * y, 3, 3);
    }
  });
  const sq = (old: string, name: string, col: string, s: string, a: number) => over(old, name, K, (w) => {
    g.fillStyle = col; g.fillRect(0, 0, w, w * 0.68);
    arrow(g, w / 2, w * 0.34, w * 0.22, a, W);
    text(g, s, w / 2, w * 0.84, w * 0.7, w * 0.17, W);
  });
  sq('closed', 'updraft', RUST, 'LIFT', -Math.PI / 2);
  sq('turn', 'down', GOLD, 'LAND', Math.PI / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = kit.atlas.anisotropy;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { kit: { ...kit, rects, atlas: tex }, dispose: () => tex.dispose() };
}
