/** Door adverts and posters for invented brands: studio product shots, soft-focus scenes and graphic layouts. */
import { Rng } from '../../../../core/rng';
import { fill, text, type G } from '../../kit/atlas';

type Draw = (g: G, r: Rng, w: number, h: number) => void;
interface Ad { head: string[]; sub: string; brand: string; fg: string; acc: string; draw: Draw; mid?: boolean }

const lin = (g: G, x0: number, y0: number, x1: number, y1: number, ...s: string[]) => { const q = g.createLinearGradient(x0, y0, x1, y1); s.forEach((c, i) => q.addColorStop(i / (s.length - 1), c)); return q; };
const bg = (g: G, w: number, h: number, ...s: string[]) => { g.fillStyle = lin(g, 0, 0, 0, h, ...s); g.fillRect(0, 0, w, h); };
const glow = (g: G, x: number, y: number, r: number, a: string, b = 'rgba(0,0,0,0)') => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
const ell = (g: G, c: string | CanvasGradient, x: number, y: number, rx: number, ry: number, a = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); };
const box = (g: G, c: string | CanvasGradient, x: number, y: number, w: number, h: number, r: number) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const rgba = (c: string, a: number) => `rgba(${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${a})`;
/** Shading across a cylinder lit from the left. */
const cyl = (g: G, x0: number, x1: number, dark: string, mid: string, hi: string) => { const q = g.createLinearGradient(x0, 0, x1, 0); [[0, dark], [0.18, mid], [0.3, hi], [0.42, mid], [0.85, dark], [1, mid]].forEach(([o, c]) => q.addColorStop(o as number, c as string)); return q; };
const shadow = (g: G, x: number, y: number, r: number, a = 0.45) => { g.save(); g.translate(x, y); g.scale(1, 0.16); glow(g, 0, 0, r, `rgba(0,0,0,${a})`); g.restore(); };
const at = (g: G, x: number, y: number, s: number, a: number, fn: () => void) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); fn(); g.restore(); };

/** Out-of-focus lights. */
function bokeh(g: G, r: Rng, x: number, y: number, w: number, h: number, n: number, cols: string[], size = 40) {
  g.save(); g.globalCompositeOperation = 'screen';
  for (let i = 0; i < n; i++) {
    const c = r.pick(cols), s = size * r.range(0.3, 1.4), px = x + r.range(0, w), py = y + r.range(0, h), q = g.createRadialGradient(px, py, 0, px, py, s);
    q.addColorStop(0, rgba(c, 0.35)); q.addColorStop(0.8, rgba(c, 0.45)); q.addColorStop(1, rgba(c, 0)); g.fillStyle = q; g.fillRect(px - s, py - s, s * 2, s * 2);
  }
  g.restore();
}
function studio(g: G, w: number, h: number, a: string, b: string, floor = 0.74) {
  bg(g, w, h, a, b); glow(g, w * 0.45, h * 0.55, w * 0.8, 'rgba(255,255,255,.28)');
  g.fillStyle = lin(g, 0, h * floor, 0, h, 'rgba(0,0,0,0)', 'rgba(0,0,0,.28)'); g.fillRect(0, h * floor, w, h);
}
/** Flowing ribbons of light. */
function ribbons(g: G, r: Rng, w: number, h: number, y: number, cols: string[], n = 40) {
  g.save(); g.globalCompositeOperation = 'screen';
  const ph = r.range(0, 6);
  for (let i = 0; i < n; i++) {
    const t = i / n; g.strokeStyle = rgba(cols[i % cols.length], 0.25 + 0.3 * Math.sin(t * 3.14)); g.lineWidth = 2 + 6 * Math.sin(t * 3.14); g.beginPath();
    for (let x = -20; x <= w + 20; x += 20) g.lineTo(x, y + Math.sin(x / 160 + ph + t * 2) * 90 + Math.sin(x / 90 + t * 4) * 20 + (t - 0.5) * 160 * Math.cos(x / 220 + ph));
    g.stroke();
  }
  g.restore();
}
function skyline(g: G, r: Rng, w: number, base: number, tall: number, body: string, win: string, haze: string) {
  for (let L = 0; L < 3; L++) {
    for (let x = -30; x < w;) {
      const bw = r.range(40, 90) * (1 + L * 0.3), bh = tall * r.range(0.35, 1) * (1 - L * 0.22), y = base - bh;
      fill(g, body, x, y, bw, bh + 4);
      fill(g, 'rgba(255,255,255,.08)', x, y, bw * 0.35, bh);
      if (r.chance(0.3)) fill(g, body, x + bw * 0.45, y - 40, 4, 40);
      for (let yy = y + 8; yy < base - 6; yy += 11) for (let xx = x + 5; xx < x + bw - 8; xx += 10) if (r.chance(0.45)) fill(g, rgba(win, r.range(0.3, 0.95)), xx, yy, 6, 5);
      x += bw + r.range(-6, 14);
    }
    g.fillStyle = lin(g, 0, base - tall, 0, base, rgba(haze, 0), rgba(haze, 0.55 - L * 0.2)); g.fillRect(0, base - tall, w, tall + 4);
  }
}
function water(g: G, r: Rng, w: number, y: number, h: number, a: string, b: string, glint: string) {
  g.fillStyle = lin(g, 0, y, 0, h, a, b); g.fillRect(0, y, w, h - y);
  for (let i = 0; i < 500; i++) { const d = r.next() ** 1.5; fill(g, rgba(glint, r.range(0.05, 0.4)), r.range(0, w), y + d * (h - y), 6 + d * 60, 1 + d * 3); }
}
function phone(g: G, a: string, b: string, r: Rng) {
  g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 30; g.shadowOffsetY = 16;
  box(g, cyl(g, -110, 110, '#555', '#aaa', '#fff'), -112, -222, 224, 444, 36); g.shadowColor = 'transparent';
  box(g, '#0a0a0c', -107, -217, 214, 434, 32);
  g.save(); g.beginPath(); g.roundRect(-100, -210, 200, 420, 26); g.clip();
  g.fillStyle = lin(g, -100, -210, 100, 210, a, b); g.fillRect(-100, -210, 200, 420);
  glow(g, 40, -60, 160, 'rgba(255,255,255,.4)');
  for (let i = 0; i < 4; i++) { box(g, 'rgba(255,255,255,.22)', -84, -90 + i * 66, 168, 54, 12); ell(g, 'rgba(255,255,255,.8)', -58, -63 + i * 66, 14, 14); fill(g, 'rgba(255,255,255,.85)', -34, -72 + i * 66, r.range(60, 100), 8); fill(g, 'rgba(255,255,255,.5)', -34, -58 + i * 66, 50, 6); }
  fill(g, 'rgba(255,255,255,.9)', -60, -160, 120, 22);
  g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.moveTo(-100, -210); g.lineTo(60, -210); g.lineTo(-100, 60); g.fill(); g.restore();
  box(g, '#000', -30, -202, 60, 16, 8);
}
function bottle(g: G, dark: string, mid: string, hi: string, label: string, name: string) {
  box(g, cyl(g, -26, 26, '#222', '#666', '#ddd'), -28, -250, 56, 40, 6);
  g.fillStyle = cyl(g, -80, 80, dark, mid, hi); g.beginPath(); g.moveTo(-24, -212); g.lineTo(24, -212); g.bezierCurveTo(26, -140, 80, -140, 80, -80); g.lineTo(80, 180); g.quadraticCurveTo(80, 200, 60, 200); g.lineTo(-60, 200); g.quadraticCurveTo(-80, 200, -80, 180); g.lineTo(-80, -80); g.bezierCurveTo(-80, -140, -26, -140, -24, -212); g.fill();
  g.fillStyle = cyl(g, -80, 80, '#8a8a8a', label, '#ffffff'); g.fillRect(-80, -20, 160, 140);
  text(g, name, 0, 40, 30, dark, { a: 'center', max: 130 }); fill(g, dark, -40, 72, 80, 4);
  fill(g, 'rgba(255,255,255,.5)', -44, -90, 8, 60);
}
function cup(g: G) {
  ell(g, lin(g, 0, 120, 0, 190, '#f4f0ea', '#a8a096'), 0, 150, 210, 52); ell(g, '#cfc8be', 0, 146, 130, 30);
  g.strokeStyle = '#d8d0c6'; g.lineWidth = 22; g.beginPath(); g.arc(130, 30, 52, -1.5, 1.6); g.stroke();
  g.fillStyle = cyl(g, -140, 140, '#9a9288', '#e6e0d8', '#ffffff'); g.beginPath(); g.moveTo(-140, -60); g.bezierCurveTo(-140, 100, -90, 150, 0, 150); g.bezierCurveTo(90, 150, 140, 100, 140, -60); g.fill();
  ell(g, '#f8f4ee', 0, -60, 140, 40); ell(g, lin(g, -120, 0, 120, 0, '#5a2e14', '#a8683a', '#6a3a1a'), 0, -56, 126, 33);
  for (let i = 0; i < 5; i++) ell(g, 'rgba(250,235,210,.85)', 0, -56 + i * 3, 70 - i * 13, 18 - i * 3);
  ell(g, '#a8683a', 0, -44, 30, 6);
}
function card3(g: G, a: string, b: string, name: string) {
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 30; g.shadowOffsetY = 18;
  box(g, lin(g, -200, -125, 200, 125, a, b, a), -200, -125, 400, 250, 18); g.shadowColor = 'transparent';
  g.save(); g.beginPath(); g.roundRect(-200, -125, 400, 250, 18); g.clip(); glow(g, -60, -80, 260, 'rgba(255,255,255,.3)');
  for (let i = 0; i < 8; i++) { g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 3; g.beginPath(); g.arc(200, 125, 60 + i * 30, 0, 7); g.stroke(); } g.restore();
  box(g, lin(g, -150, -40, -90, 10, '#f0d890', '#a88040'), -150, -40, 62, 48, 8);
  text(g, name, -160, -85, 30, '#fff'); text(g, '••••  ••••  ••••  4821', -150, 60, 24, 'rgba(255,255,255,.85)', { w: 500 });
  box(g, 'rgba(255,255,255,.8)', 120, 70, 44, 44, 10); box(g, a, 132, 82, 20, 20, 5);
}
function watch(g: G) {
  g.fillStyle = cyl(g, -70, 70, '#3a3c40', '#9a9ca0', '#e0e0e4'); g.fillRect(-70, -320, 140, 640);
  for (let y = -320; y < 320; y += 26) fill(g, 'rgba(0,0,0,.3)', -70, y, 140, 4);
  g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 30; ell(g, lin(g, -150, -150, 150, 150, '#fff', '#777', '#ddd', '#555'), 0, 0, 165, 165); g.shadowColor = 'transparent';
  ell(g, lin(g, -100, -140, 100, 140, '#2a5a8a', '#0c1c34'), 0, 0, 140, 140);
  for (let i = 0; i < 12; i++) at(g, 0, 0, 1, (i / 12) * 6.283, () => fill(g, '#e8e8e8', -4, -128, 8, i % 3 ? 18 : 30));
  at(g, 0, 0, 1, -1.0, () => fill(g, '#fff', -5, -80, 10, 90)); at(g, 0, 0, 1, 1.0, () => fill(g, '#fff', -4, -115, 8, 125)); at(g, 0, 0, 1, 2.6, () => fill(g, '#e84', -1.5, -120, 3, 140));
  ell(g, '#ddd', 0, 0, 9, 9); ell(g, 'rgba(255,255,255,.1)', -40, -50, 90, 50, -0.6);
}
function bowl(g: G, r: Rng) {
  shadow(g, 10, 20, 280, 0.6);
  ell(g, lin(g, -200, -200, 200, 200, '#4a4a50', '#151518'), 0, 0, 220, 220);
  const q = g.createRadialGradient(0, 0, 20, 0, 0, 195); q.addColorStop(0, '#e8a050'); q.addColorStop(1, '#a8501c'); ell(g, q, 0, 0, 195, 195);
  g.save(); g.beginPath(); g.arc(0, 0, 190, 0, 7); g.clip();
  for (let i = 0; i < 60; i++) { g.strokeStyle = rgba(r.pick(['#f4dc9a', '#e8c070', '#fff0c0']), 0.9); g.lineWidth = 6; g.beginPath(); const y = r.range(-180, 180); g.moveTo(-200, y); g.bezierCurveTo(-80, y + r.range(-60, 60), 60, y + r.range(-60, 60), 200, y + r.range(-40, 40)); g.stroke(); }
  for (let i = 0; i < 3; i++) { ell(g, '#7a3a20', -90 + i * 30, 60 + i * 30, 70, 46, 0.5); ell(g, '#c07a58', -90 + i * 30, 60 + i * 30, 58, 36, 0.5); }
  for (const [x, y] of [[80, -70], [110, 20]]) { ell(g, '#fbf4e6', x, y, 52, 40, 0.4); ell(g, '#f08a10', x, y, 26, 22); ell(g, '#ffc040', x - 6, y - 6, 10, 8); }
  for (let i = 0; i < 70; i++) ell(g, r.pick(['#4a9a3a', '#7ac04a', '#2a6a2a']), r.range(-120, 60), r.range(-130, 0), 7, 5, r.range(0, 3));
  glow(g, -60, -80, 160, 'rgba(255,255,255,.25)'); g.restore();
  at(g, 60, 150, 1, -0.5, () => { fill(g, '#2a1a10', -260, 0, 520, 12); fill(g, '#3a2414', -260, 24, 520, 12); });
}

const S = (w: number, h: number) => Math.min(w / 640, h / 800);

const ADS: Ad[] = [
  { head: ['Stream every stop', 'of the way.'], sub: '5G ON EVERY LINE', brand: 'waveline', fg: '#fff', acc: '#ffd84a',
    draw: (g, r, w, h) => { bg(g, w, h, '#e8203a', '#a0105a'); ribbons(g, r, w, h, h * 0.62, ['#ff80b0', '#ffb060', '#c060ff']); at(g, w * 0.55, h * 0.62, S(w, h) * 0.95, 0.22, () => phone(g, '#ff4a6a', '#5a1a9a', r)); } },
  { head: ['Money that moves', 'as fast as you.'], sub: 'OPEN AN ACCOUNT IN 3 MINUTES', brand: 'kora bank', fg: '#fff', acc: '#fff0c0',
    draw: (g, _r, w, h) => { studio(g, w, h, '#ff7a1a', '#d8400a'); at(g, w * 0.45, h * 0.58, S(w, h), -0.3, () => card3(g, '#1a1a24', '#4a4a60', 'kora')); at(g, w * 0.58, h * 0.7, S(w, h), 0.12, () => card3(g, '#6a2a8a', '#c05aa0', 'kora')); } },
  { head: ['The city,', 'after hours.'], sub: 'ROOFTOP DINING FROM 6PM', brand: 'LEVEL 62', fg: '#fff', acc: '#ffc070',
    draw: (g, r, w, h) => { bg(g, w, h, '#0c1438', '#5a3a7a', '#f08a50', '#f08a50'); glow(g, w * 0.7, h * 0.68, 300, 'rgba(255,190,110,.7)'); skyline(g, r, w, h * 0.74, h * 0.42, '#1a1c34', '#ffd890', '#c07080'); water(g, r, w, h * 0.74, h, '#6a4a6a', '#10142a', '#ffc080'); } },
  { head: ['Slow coffee for', 'fast mornings.'], sub: 'NOW BREWING UPSTAIRS', brand: 'ember roasters', fg: '#2a1a10', acc: '#a04a20',
    draw: (g, r, w, h) => { studio(g, w, h, '#efe4d2', '#c8a888'); for (let i = 0; i < 40; i++) ell(g, r.pick(['#3a2010', '#4a2a18']), r.range(0, w), r.range(h * 0.8, h), 12, 8, r.range(0, 3)); shadow(g, w / 2, h * 0.62 + 190 * S(w, h), 260); at(g, w / 2, h * 0.62, S(w, h) * 1.05, 0, () => cup(g)); } },
  { head: ['Three hours', 'to this.'], sub: 'ISLAND FARES FROM $89', brand: 'roam air', fg: '#fff', acc: '#fff',
    draw: (g, r, w, h) => { bg(g, w, h, '#1a6ab8', '#8ac8e8', '#e8f4f0', '#e8f4f0'); for (let i = 0; i < 30; i++) glow(g, r.range(0, w), r.range(h * 0.3, h * 0.5), r.range(40, 110), 'rgba(255,255,255,.35)');
      g.fillStyle = '#3a6a6a'; g.beginPath(); g.moveTo(w * 0.45, h * 0.56); g.quadraticCurveTo(w * 0.7, h * 0.42, w, h * 0.52); g.lineTo(w, h * 0.56); g.fill();
      water(g, r, w, h * 0.56, h, '#1a7aa8', '#5ad0c8', '#ffffff'); g.fillStyle = lin(g, 0, h * 0.78, 0, h, '#f0e0c0', '#c8a878'); g.beginPath(); g.moveTo(0, h * 0.8); g.quadraticCurveTo(w * 0.5, h * 0.76, w, h * 0.9); g.lineTo(w, h); g.lineTo(0, h); g.fill(); } },
  { head: ['Hear the city', 'differently.'], sub: 'NEW WIRELESS AUDIO', brand: 'SONO', fg: '#fff', acc: '#ff7ad0',
    draw: (g, r, w, h) => { bg(g, w, h, '#0c0c18', '#2a1a4a'); bokeh(g, r, 0, h * 0.3, w, h * 0.7, 50, ['#ff40a0', '#4080ff', '#a060ff'], 50);
      at(g, w / 2, h * 0.62, S(w, h) * 1.1, -0.15, () => { g.lineCap = 'round'; g.strokeStyle = lin(g, -150, -150, 150, 0, '#f4f4f8', '#8a8a98'); g.lineWidth = 30; g.beginPath(); g.arc(0, 0, 150, 3.3, 6.13); g.stroke();
        for (const s of [-1, 1]) at(g, s * 145, 70, 1, s * 0.12, () => { box(g, '#1a1a20', -s * 30 - 25, -90, 50, 180, 25); box(g, cyl(g, -45, 45, '#6a6a78', '#c8c8d4', '#ffffff'), -45, -95, 90, 190, 42); }); }); } },
  { head: ['Let others', 'alight first.'], sub: 'GRACIOUSNESS ON THE MOVE', brand: 'Travel Well', fg: '#161616', acc: '#c8102e',
    draw: (g, _r, w, h) => { bg(g, w, h, '#ffd21a', '#f5b800'); at(g, w / 2, h * 0.62, S(w, h), 0, () => {
      const arr = (x: number, c: string, d: number) => at(g, x, 0, 1, d, () => { g.fillStyle = c; g.beginPath(); [[-40, 150], [-40, -30], [-100, -30], [0, -150], [100, -30], [40, -30], [40, 150]].forEach(([a, b]) => g.lineTo(a, b)); g.fill(); });
      arr(0, '#1f8a50', 3.1416); arr(-190, '#161616', 0); arr(190, '#161616', 0); }); } },
  { head: ['Homes above', 'the river.'], sub: 'SHOWFLAT OPEN THIS WEEKEND', brand: 'THE QUAYSIDE', fg: '#0e2a50', acc: '#c0402a',
    draw: (g, r, w, h) => { bg(g, w, h, '#dcecf8', '#a8ccec', '#f4e4d4', '#f4e4d4'); skyline(g, r, w, h * 0.76, h * 0.45, '#5a7898', '#e8f4ff', '#d8e4ec'); water(g, r, w, h * 0.76, h, '#8aa8c0', '#2a4a68', '#ffffff'); } },
  { head: ['3.8%'], sub: 'A YEAR ON EVERY DOLLAR SAVED', brand: 'meridian', fg: '#fff', acc: '#7affc8', mid: true,
    draw: (g, _r, w, h) => { bg(g, w, h, '#0a3a3a', '#06201e'); for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(120,255,200,${0.05 + i * 0.012})`; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h * 0.5, 80 + i * 34, 0, 7); g.stroke(); } glow(g, w / 2, h / 2, 320, 'rgba(60,220,160,.35)'); } },
  { head: ['Time, kept', 'beautifully.'], sub: 'THE AUTOMATIC COLLECTION', brand: 'AUREL', fg: '#f0e6d0', acc: '#c8a868',
    draw: (g, _r, w, h) => { studio(g, w, h, '#1c2430', '#3a4658'); g.save(); g.beginPath(); g.rect(0, h * 0.3, w, h); g.clip(); at(g, w / 2, h * 0.64, S(w, h) * 0.95, 0.35, () => watch(g)); g.restore(); g.fillStyle = lin(g, 0, h * 0.3, 0, h * 0.4, '#232c3a', 'rgba(35,44,58,0)'); g.fillRect(0, h * 0.29, w, h * 0.12); } },
  { head: ['Broth worth', 'the detour.'], sub: 'NOW OPEN AT #B1-12', brand: 'menya kaze', fg: '#fff', acc: '#ffb040',
    draw: (g, r, w, h) => { bg(g, w, h, '#3a1410', '#7a2a14'); glow(g, w / 2, h * 0.65, 400, 'rgba(255,140,60,.35)'); at(g, w / 2, h * 0.66, S(w, h) * 1.05, 0, () => bowl(g, r)); } },
  { head: ['Cold. Crisp.', 'Nothing added.'], sub: 'SPARKLING YUZU', brand: 'fizz&leaf', fg: '#0e3a2a', acc: '#0e6a4a',
    draw: (g, r, w, h) => { studio(g, w, h, '#e8f4a0', '#8ac860'); for (let i = 0; i < 70; i++) { g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(r.range(0, w), r.range(h * 0.3, h), r.range(3, 16), 0, 7); g.stroke(); }
      for (const [x, a, s] of [[0.36, -0.2, 0.8], [0.62, 0.12, 0.95]]) at(g, w * x, h * 0.64, S(w, h) * s, a, () => bottle(g, '#8a6a00', '#e8c020', '#fff8b0', '#f4f4e8', 'yuzu')); } },
  { head: ['Chase the', 'long light.'], sub: 'AUTUMN IN THE NORTH', brand: 'roam air', fg: '#fff', acc: '#ffe0b0',
    draw: (g, r, w, h) => { bg(g, w, h, '#2a3a6a', '#c86a6a', '#ffc080', '#ffc080'); glow(g, w * 0.5, h * 0.6, 260, 'rgba(255,240,200,.9)');
      for (let L = 0; L < 5; L++) { const y0 = h * (0.58 + L * 0.08), ph = r.range(0, 9); g.fillStyle = ['#c88a8a', '#a06a80', '#704a70', '#46305a', '#24183a'][L]; g.beginPath(); g.moveTo(0, h);
        for (let x = 0; x <= w + 10; x += 10) g.lineTo(x, y0 - 60 * Math.sin(x / 130 + ph) - 25 * Math.sin(x / 47 + ph * 2) - 8 * Math.sin(x / 13 + ph)); g.lineTo(w, h); g.fill();
        g.fillStyle = lin(g, 0, y0 - 40, 0, y0 + 140, 'rgba(255,200,170,0)', 'rgba(255,200,170,.2)', 'rgba(255,200,170,0)'); g.fillRect(0, y0 - 40, w, 180); } } },
  { head: ['Your whole office', 'in one pocket.'], sub: 'TRY IT FREE FOR 30 DAYS', brand: 'tandem', fg: '#10183a', acc: '#3a4ae0',
    draw: (g, r, w, h) => { bg(g, w, h, '#f2f4ff', '#c8d0ff'); glow(g, w * 0.2, h * 0.7, 300, 'rgba(120,90,255,.6)'); glow(g, w * 0.85, h * 0.5, 260, 'rgba(60,200,255,.6)'); at(g, w * 0.4, h * 0.64, S(w, h) * 0.8, -0.18, () => phone(g, '#40c0ff', '#3040c0', r)); at(g, w * 0.62, h * 0.62, S(w, h) * 0.9, 0.12, () => phone(g, '#a070ff', '#3020a0', r)); } },
  { head: ['Night market', 'festival.'], sub: '12 – 28 MARCH  ·  FREE ENTRY', brand: 'city nights', fg: '#fff', acc: '#ffcc40',
    draw: (g, r, w, h) => { bg(g, w, h, '#1a0a10', '#5a1410', '#c04a10'); bokeh(g, r, 0, h * 0.3, w, h * 0.7, 90, ['#ff6020', '#ffb030', '#ff3020', '#ffe0a0'], 45);
      for (let k = 0; k < 3; k++) for (let i = 0; i < 7; i++) { const t = i / 6, x = t * w, y = h * (0.42 + k * 0.17) + Math.sin(t * 3.14) * 50, s = 22 + k * 10; glow(g, x, y, s * 3, 'rgba(255,120,40,.5)'); const q = g.createRadialGradient(x, y, 2, x, y, s); q.addColorStop(0, '#ffe080'); q.addColorStop(1, '#d02a10'); ell(g, q, x, y, s, s * 0.85); } } },
  { head: ['Skin, simply.'], sub: 'THE DAILY SERUM', brand: 'lumen', fg: '#5a2a2a', acc: '#a0504a',
    draw: (g, _r, w, h) => { studio(g, w, h, '#f8e4dc', '#e0a898'); ell(g, 'rgba(255,255,255,.4)', w / 2, h * 0.6, w * 0.36, w * 0.36); g.fillStyle = cyl(g, w * 0.2, w * 0.8, '#b88a80', '#f0d0c4', '#fff4ee'); g.fillRect(w * 0.22, h * 0.82, w * 0.56, h * 0.2); ell(g, '#fbe8e0', w / 2, h * 0.82, w * 0.28, 26);
      at(g, w * 0.44, h * 0.82 - 170 * S(w, h), S(w, h) * 0.85, 0, () => bottle(g, '#7a3a20', '#d88a60', '#ffe0c8', '#fff4ee', 'lumen')); at(g, w * 0.64, h * 0.82 - 110 * S(w, h), S(w, h) * 0.55, 0, () => bottle(g, '#a07a70', '#f0d8d0', '#ffffff', '#e8c0b0', 'lumen')); } },
];
export const AD_COUNT = ADS.length;
export const serum = (g: G, x: number, y: number, s: number) => at(g, x, y, s, 0, () => bottle(g, '#7a3a20', '#d88a60', '#ffe0c8', '#fff4ee', 'lumen'));

/** Lays out advert `i` to fill any upright panel. */
export function advert(g: G, w: number, h: number, i: number) {
  const A = ADS[i % AD_COUNT], r = new Rng(900 + i), m = w * 0.08, px = Math.min(w * 0.1, h * 0.075);
  A.draw(g, r, w, h);
  if (A.mid) {
    text(g, A.head[0], w / 2, h * 0.46, w * 0.3, A.fg, { a: 'center', w: 800, max: w - 2 * m });
    text(g, A.sub, w / 2, h * 0.46 + w * 0.22, px * 0.45, A.acc, { a: 'center', max: w - 2 * m });
  } else {
    A.head.forEach((t, k) => text(g, t, m, h * 0.1 + k * px * 1.15, px, A.fg, { w: 700, max: w - 2 * m }));
    text(g, A.sub, m, h * 0.1 + A.head.length * px * 1.15, px * 0.4, A.acc, { w: 700, max: w - 2 * m });
  }
  const fy = h - px * 1.1;
  g.fillStyle = lin(g, 0, fy - px * 0.6, 0, h, 'rgba(0,0,0,0)', 'rgba(0,0,0,.6)'); g.fillRect(0, fy - px * 0.6, w, h);
  text(g, A.brand, m, fy + px * 0.35, px * 0.6, '#fff');
  const q = px * 0.9, qx = w - m - q, qy = fy - px * 0.1; fill(g, '#fff', qx, qy, q, q);
  for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) if (r.chance(0.5)) fill(g, '#111', qx + q * 0.08 + a * q * 0.084, qy + q * 0.08 + b * q * 0.084, q * 0.084, q * 0.084);
}
