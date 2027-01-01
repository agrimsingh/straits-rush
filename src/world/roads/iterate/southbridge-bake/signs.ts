// Sign sheet for the baked models. Cells are shared with build.py. Posters and menus are invented.
import * as THREE from 'three';
import cells from './cells.json';

const CELLS = cells as unknown as Record<string, [number, number, number, number]>;
const PLATE = ['#6a3c8a', '#d07a20', '#b8322e', '#2f7f4c'];
const A = ['61', '166', '197'], B = ['10', '10e', '97', '97e', '106', '133', '196', '196e', '646', '647', '648', '650'];
const STREETS = ['South Bridge Rd', 'Cross St', 'Mosque St', 'Pagoda St', 'Temple St', 'Smith St', 'Mohamed Ali Ln', 'Boon Tat St'];

export function signSheet(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024;
  const c = cv.getContext('2d')!;
  let seed = 17; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const fill = (col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (s: string, x: number, y: number, px: number, col: string, max?: number, align: CanvasTextAlign = 'center', wt = 700) => {
    c.fillStyle = col; c.font = `${wt} ${px}px Arial, Helvetica, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y, max);
  };
  const disc = (x: number, y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const ring = (x: number, y: number, r: number, col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); };
  const path = (pts: number[], col: string, w = 0) => {
    c.beginPath(); for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
    if (w) { c.strokeStyle = col; c.lineWidth = w; c.stroke(); } else { c.closePath(); c.fillStyle = col; c.fill(); }
  };
  const frame = (col: string, w: number, h: number, i = 6, lw = 4) => { c.strokeStyle = col; c.lineWidth = lw; c.strokeRect(i, i, w - 2 * i, h - 2 * i); };
  const lines = (x: number, y: number, w: number, n: number, gap: number, col: string) => { for (let i = 0; i < n; i++) fill(col, x, y + i * gap, w * (0.5 + rnd() * 0.5), gap * 0.4); };
  const arrow = (x: number, y: number, l: number, t: number, col: string, dir = 1) => path([x - dir * l, y - t, x + dir * l * 0.3, y - t, x + dir * l * 0.3, y - t * 2.6, x + dir * l, y, x + dir * l * 0.3, y + t * 2.6, x + dir * l * 0.3, y + t, x - dir * l, y + t], col);
  const walker = (x: number, y: number, k: number, col: string) => {
    disc(x, y - 26 * k, 9 * k, col); c.lineCap = 'round';
    path([x, y - 14 * k, x - 2 * k, y + 8 * k, x - 14 * k, y + 30 * k], col, 9 * k); path([x - 2 * k, y + 8 * k, x + 14 * k, y + 30 * k], col, 9 * k);
    path([x - 16 * k, y + 4 * k, x, y - 8 * k, x + 16 * k, y + 2 * k], col, 8 * k); c.lineCap = 'butt';
  };
  const bus = (x: number, y: number, k: number, col: string, bg: string) => {
    fill(col, x - 22 * k, y - 22 * k, 44 * k, 38 * k); fill(bg, x - 17 * k, y - 15 * k, 34 * k, 16 * k);
    fill(col, x - 18 * k, y + 16 * k, 9 * k, 8 * k); fill(col, x + 9 * k, y + 16 * k, 9 * k, 8 * k);
    disc(x - 13 * k, y + 8 * k, 3.5 * k, bg); disc(x + 13 * k, y + 8 * k, 3.5 * k, bg);
  };
  const car = (x: number, y: number, k: number, col: string, bg: string) => {
    path([x - 30 * k, y + 12 * k, x - 30 * k, y - 4 * k, x - 20 * k, y - 8 * k, x - 13 * k, y - 22 * k, x + 13 * k, y - 22 * k, x + 20 * k, y - 8 * k, x + 30 * k, y - 4 * k, x + 30 * k, y + 12 * k], col);
    fill(col, x - 8 * k, y - 30 * k, 16 * k, 7 * k); fill(bg, x - 12 * k, y - 17 * k, 24 * k, 10 * k);
    disc(x - 18 * k, y + 14 * k, 8 * k, col); disc(x + 18 * k, y + 14 * k, 8 * k, col); disc(x - 20 * k, y + 2 * k, 4 * k, bg); disc(x + 20 * k, y + 2 * k, 4 * k, bg);
  };
  const draw = (name: string, fn: (w: number, h: number) => void) => {
    const [x0, y0, x1, y1] = CELLS[name]!;
    c.save(); c.translate(x0, y0); c.beginPath(); c.rect(0, 0, x1 - x0, y1 - y0); c.clip(); fn(x1 - x0, y1 - y0); c.restore();
  };
  fill('#777', 0, 0, 2048, 1024);

  const stop = (name: string, code: string, list: string[], title: string) => draw(name, (w, h) => {
    fill('#2c4656', 0, 0, w, h); fill('#1f5fa0', 0, 0, w, 130);
    path([w / 2, 10, w / 2 + 26, 24, w / 2, 38, w / 2 - 26, 24], '#e8a830');
    bus(w / 2, 82, 1.3, '#f0f0f0', '#1f5fa0');
    text(code, w / 2, 152, 30, '#fff'); text(title, w / 2, 180, 15, '#d8e0e4', w - 14);
    const rows = Math.ceil(list.length / 2), ph = Math.min(46, 200 / rows);
    fill('#8ab84a', 10, 196, w - 20, rows * ph + 12);
    list.forEach((s, i) => { const x = 18 + (i % 2) * 64, y = 203 + Math.floor(i / 2) * ph; fill(PLATE[i % 4]!, x, y, 60, ph - 6); text(s, x + 30, y + ph / 2 - 2, Math.min(28, ph - 10), '#fff', 54); });
    const y = 222 + rows * ph; fill('#e2e4e4', 12, y, w - 24, h - y - 14); lines(24, y + 14, w - 48, Math.floor((h - y - 36) / 14), 14, '#8a9096');
  });
  stop('stopA', '05189', A, 'Opp Sri Mariamman Tp'); stop('stopB', '03071', B, '80 Robinson Rd'); stop('stopC', '03071', B.slice(0, 8), '80 Robinson Rd');

  draw('lane', (w, h) => {
    fill('#e4b41c', 0, 0, w, h); frame('#111', w, h, 8, 6);
    text('BUS', w / 2, 70, 56, '#111'); text('LANE', w / 2, 130, 50, '#111', w - 30);
    fill('#b8261c', 16, 176, w - 32, 56); text('FULL DAY', w / 2, 205, 30, '#fff', w - 40);
    ['MON - SAT', '7.30 am', 'to', '11.00 pm'].forEach((t, i) => text(t, w / 2, 290 + i * 52, 32, '#111', w - 30));
  });

  const info = (name: string, title: string, list: string[]) => draw(name, (w, h) => {
    fill('#eceeee', 0, 0, w, h); fill('#1f4f8a', 0, 0, w, 50); text(title, w / 2, 26, 26, '#fff', w - 20);
    const gap = Math.min(60, 200 / list.length);
    list.forEach((s, k) => {
      const y = 64 + k * gap; fill(PLATE[k % 4]!, 14, y, 56, gap - 8); text(s, 42, y + gap / 2 - 3, Math.min(24, gap - 12), '#fff', 50);
      fill('#8a9096', 82, y + gap / 2 - 6, 150 - (k % 3) * 20, 5); for (let j = 0; j < 5; j++) disc(90 + j * 28, y + gap / 2 - 3, 5, '#444');
    });
    fill('#cfd8d4', 14, 272, w - 28, 98);
    path([24, 350, 110, 300, 230, 312], '#7a8a90', 7); path([80, 276, 160, 366], '#7a8a90', 7); path([24, 320, 230, 340], '#c0302a', 4); disc(130, 330, 7, '#c0302a');
  });
  info('infoA', 'South Bridge Rd', A); info('infoB', '80 Robinson Rd', B.slice(0, 6));
  draw('infoC', (w, h) => {
    fill('#e8dcb8', 0, 0, w, h); fill('#b8322e', 0, 0, w, 54); text('NOTICE', w / 2, 28, 30, '#fff');
    lines(24, 80, w - 48, 6, 20, '#6a6458'); fill('#f4f0e4', 24, 210, w - 48, 150);
    for (let i = 0; i < 6; i++) { fill(PLATE[i % 4]!, 36, 224 + i * 22, 40, 14); fill('#8a8a84', 88, 229 + i * 22, 120 - (i % 3) * 20, 5); }
  });

  draw('poster', (w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#b8322a'); g.addColorStop(0.55, '#d8603a'); g.addColorStop(1, '#f0d8b8');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    disc(128, 190, 70, 'rgba(255,226,170,0.9)'); disc(128, 190, 48, '#e8a040');
    path([0, 300, 70, 240, 130, 280, 190, 230, 256, 280, 256, 384, 0, 384], '#7a2a24');
    text('CITY', w / 2, 52, 50, '#fff'); text('LIGHTS', w / 2, 100, 40, '#fff'); lines(40, 330, 170, 2, 18, '#f0d8c8');
  });
  draw('poster2', (w, h) => {
    fill('#e8e0d0', 0, 0, w, h);
    ['#d8603a', '#e8a040', '#3a6a8a', '#2a3a50'].forEach((col, i) => disc(70 + (i % 2) * 110, 150 + Math.floor(i / 2) * 90, 62, col));
    text('OPEN STUDIO', w / 2, 48, 32, '#2a2a2a', w - 30); lines(40, 330, 170, 3, 14, '#555');
  });

  // roundels
  draw('noped', () => { fill('#f0f0ec', 0, 0, 128, 128); walker(64, 64, 1, '#111'); ring(64, 64, 55, '#c0241e', 13); path([26, 26, 102, 102], '#c0241e', 12); });
  draw('noentry', () => { fill('#c0241e', 0, 0, 128, 128); ring(64, 64, 60, '#f0f0ec', 5); fill('#f4f4f0', 22, 52, 84, 24); });
  draw('turn', () => { fill('#1d5aa8', 0, 0, 128, 128); ring(64, 64, 60, '#f0f0ec', 5); path([46, 100, 46, 54, 80, 54], '#f4f4f0', 16); path([74, 32, 104, 54, 74, 76], '#f4f4f0'); });
  draw('stop', () => { fill('#c0241e', 0, 0, 128, 128); text('STOP', 64, 66, 38, '#fff', 100); });
  draw('warn', () => { fill('#9a9d9c', 0, 0, 128, 128); path([6, 114, 122, 114, 64, 10], '#111'); path([20, 106, 108, 106, 64, 32], '#e8b820'); text('!', 64, 82, 56, '#111'); });
  draw('label', (w, h) => {
    fill('#b8bcb4', 0, 0, w, h); fill('#2c5a40', 8, 8, w - 16, h - 16); walker(48, 66, 1.1, '#e6e8e2'); fill('#e6e8e2', 76, 76, 24, 26); fill('#e6e8e2', 84, 60, 8, 8);
  });
  draw('ped', (w, h) => { fill('#121314', 0, 0, w, h); c.save(); c.scale(1, 0.5); walker(64, 64, 1.3, '#f04030'); c.restore(); c.save(); c.translate(0, 64); c.scale(1, 0.5); walker(64, 64, 1.3, '#2a3a30'); c.restore(); });
  const petals = (n: number, r: number, col: string, k: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; disc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, k, col); } };
  draw('rosette', () => { fill('#9a1814', 0, 0, 128, 128); petals(16, 46, '#d02a20', 14); petals(12, 32, '#e8442e', 11); disc(64, 64, 20, '#e8b040'); disc(64, 64, 9, '#c86a20'); });
  draw('crest', () => { fill('#9a1814', 0, 0, 128, 128); petals(18, 48, '#d02a20', 13); petals(14, 34, '#e8442e', 11); disc(64, 64, 24, '#e8b040'); petals(8, 14, '#f4d070', 6); disc(64, 64, 7, '#c86a20'); });
  draw('cab', (w, h) => {
    fill('#9a9c98', 0, 0, w, h); c.strokeStyle = '#5a5c5c'; c.lineWidth = 3; c.strokeRect(8, 8, 54, h - 16); c.strokeRect(66, 8, 54, h - 16);
    for (let k = 0; k < 5; k++) for (const x of [18, 76]) fill('#4e5052', x, 84 + k * 6, 34, 3);
    path([35, 22, 49, 46, 21, 46], '#dcae24'); text('!', 35, 38, 16, '#111'); fill('#333', 54, 58, 4, 14); fill('#333', 70, 58, 4, 14);
    fill('#e8e8e0', 78, 24, 30, 18); lines(82, 29, 22, 2, 6, '#555');
  });
  draw('oneway', (w, h) => { fill('#1d5aa8', 0, 0, w, h); frame('#eee', w, h); arrow(64, 50, 40, 9, '#fff', -1); text('ONE WAY', 64, 98, 22, '#fff', 104); });
  for (const n of ['chev', 'chev2']) draw(n, (w, h) => { fill('#e0b020', 0, 0, w, h); for (let y = -20; y < 140; y += 40) path([0, y + 20, 32, y, 64, y + 20, 64, y + 40, 32, y + 20, 0, y + 40], '#151515'); });
  draw('time', (w, h) => { fill('#f0f0ec', 0, 0, w, h); frame('#111', w, h, 6, 4); text('MON - FRI', 64, 36, 20, '#111', 108); text('7am - 7pm', 64, 66, 20, '#111', 108); text('Except PH', 64, 94, 16, '#111', 108); });

  draw('taxi', (w, h) => {
    fill('#1d4f9c', 0, 0, w, h); frame('#eee', w, h, 8, 6);
    text('TAXI', w / 2, 62, 70, '#fff'); car(w / 2, 140, 1.7, '#f2c230', '#1d4f9c'); text('STAND  D16', w / 2, 214, 32, '#fff', w - 40);
  });
  draw('queue', (w, h) => {
    fill('#1d4f9c', 0, 0, w, h); frame('#eee', w, h, 7, 5);
    text('Queue', w / 2, 48, 38, '#fff'); text('Here For', w / 2, 94, 32, '#fff', w - 30); text('TAXI', w / 2, 146, 50, '#f2c230'); arrow(w / 2, 208, 56, 10, '#fff');
  });
  draw('camera', (w, h) => {
    fill('#f0f0ec', 0, 0, w, h); frame('#111', w, h, 8, 6);
    fill('#111', 70, 50, 116, 70); fill('#111', 100, 36, 50, 16); disc(128, 86, 26, '#f0f0ec'); disc(128, 86, 16, '#111'); disc(168, 66, 7, '#c0241e');
    text('RED LIGHT', w / 2, 164, 38, '#c0241e', w - 40); text('CAMERA', w / 2, 210, 40, '#111', w - 40);
  });
  draw('scramble', (w, h) => {
    fill('#1d5aa8', 0, 0, w, h); frame('#eee', w, h, 7, 5);
    fill('#f0f0ec', 36, 26, 120, 120); path([48, 38, 144, 134], '#1d5aa8', 10); path([144, 38, 48, 134], '#1d5aa8', 10); disc(96, 86, 34, '#f0f0ec'); walker(96, 88, 0.85, '#111');
    text('SCRAMBLE', w / 2, 180, 30, '#fff', w - 30); text('CROSSING', w / 2, 218, 30, '#fff', w - 30);
  });
  draw('timing', (w, h) => {
    fill('#e4b41c', 0, 0, w, h); frame('#111', w, h, 8, 6);
    ['CHANGE IN', 'TRAFFIC', 'LIGHT', 'TIMING'].forEach((t, i) => text(t, w / 2, 56 + i * 50, 40, '#111', w - 44));
  });
  const menu = (n: string, bg: string, fg: string, ac: string, title: string) => draw(n, (w, h) => {
    fill(bg, 0, 0, w, h); frame(ac, w, h, 10, 4); text(title, w / 2, 46, 34, ac, w - 40);
    disc(w / 2, 112, 34, ac); disc(w / 2, 112, 22, bg); fill(ac, w / 2 + 30, 104, 16, 8);
    for (let i = 0; i < 4; i++) { fill(fg, 30, 166 + i * 18, 90 - (i % 2) * 20, 6); fill(fg, 140, 166 + i * 18, 22, 6); }
  });
  menu('menu', '#26282a', '#d8d4c8', '#e8b860', 'COFFEE'); menu('menu2', '#e8e2d4', '#444', '#b8322e', 'NOODLES');
  draw('poi', (w, h) => {
    fill('#6a3e24', 0, 0, w, h); frame('#eee', w, h, 8, 6);
    text('Chinatown', w / 2, 70, 44, '#fff', w - 40); text('Food Street', w / 2, 126, 38, '#fff', w - 40); arrow(w / 2, 196, 60, 11, '#fff');
  });
  const arrive = (n: string, rows: [string, string][]) => draw(n, (w, h) => {
    fill('#101214', 0, 0, w, h); rows.forEach(([a, b], i) => { text(a, 20, 26 + i * 38, 30, '#f0a020', 80, 'left'); text(b, w - 20, 26 + i * 38, 30, '#f0a020', 120, 'right'); });
  });
  arrive('arrive', [['61', 'Arr'], ['166', '4 min'], ['197', '9 min']]); arrive('arrive2', [['10', '2 min'], ['97', 'Arr'], ['133', '6 min']]);

  STREETS.forEach((s, i) => draw(`st${i}`, (w, h) => { fill('#1d6a45', 0, 0, w, h); frame('#eee', w, h, 5, 3); text(s, w / 2, h / 2 + 2, 34, '#f2f2f2', w - 30, 'center', 600); }));
  draw('nameB', (w, h) => { fill('#c8cacc', 0, 0, w, h); text('80 ROBINSON RD', w / 2, h / 2 + 2, 46, '#1c1e22', w - 40, 'center', 800); });
  draw('nameA', (w, h) => { fill('#1f4f8a', 0, 0, w, h); bus(36, 32, 0.9, '#fff', '#1f4f8a'); text('BUS STOP', w / 2 + 28, h / 2 + 2, 36, '#fff', w - 80); });
  draw('arrow', (w, h) => { fill('#f0f0ec', 0, 0, w, h); frame('#c0241e', w, h, 5, 5); arrow(w / 2, h / 2, 66, 6, '#c0241e'); });
  draw('band', (w, h) => { fill('#dcae24', 0, 0, w, h); for (let x = -32; x < w + 32; x += 32) path([x, -4, x + 22, h / 2, x, h + 4], '#161616', 11); });
  draw('taxiend', (w, h) => { fill('#1d4f9c', 0, 0, w, h); car(44, 36, 0.8, '#f2c230', '#1d4f9c'); text('TAXI STAND D16', w / 2 + 30, h / 2 + 2, 36, '#f2c230', w - 100); });

  for (const [n, t] of [['map', 'Chinatown'], ['map2', 'Raffles Place']] as const) draw(n, (w, h) => {
    fill('#dfe3dc', 0, 0, w, h); fill('#1d4f9c', 0, 0, w, 22); text(t, w / 2, 12, 15, '#fff');
    for (let i = 0; i < 14; i++) fill(rnd() < 0.8 ? '#b8bcc0' : '#9cc08c', 8 + (i % 7) * 35, 30 + Math.floor(i / 7) * 48, 26, 38);
    fill('#d8a040', 0, 71, w, 5); disc(60 + rnd() * 120, 74, 7, '#d02020');
  });
  draw('drape', (w, h) => { fill('#a8241e', 0, 0, w, h); for (let i = 0; i < 8; i++) fill('#7e1816', 0, i * 16, w, 5); });
  draw('flowers', (w, h) => { fill('#6a1a20', 0, 0, w, h); for (let i = 0; i < 60; i++) disc(rnd() * w, rnd() * h, 8 + rnd() * 12, ['#e06090', '#f0a0b0', '#f0c050', '#d03040'][i % 4]!); });
  draw('mrt', (w, h) => { fill('#f0f0ec', 0, 0, w, h); frame('#111', w, h); text('MRT Station', w / 2, 44, 34, '#111', w - 30); text('Ahead', w / 2, 88, 30, '#111', w - 30); });
  draw('plates', (w, h) => { fill('#333', 0, 0, w, h); for (let i = 0; i < 3; i++) { fill(i ? '#e8e6e0' : '#1f6a45', 8, 8 + i * 40, w - 16, 32); lines(18, 18 + i * 40, w - 40, 2, 10, '#555'); } });
  draw('notice', (w, h) => { fill('#e8e6e0', 0, 0, w, h); fill('#b8322e', 0, 0, w, 26); lines(16, 44, w - 32, 5, 15, '#666'); });
  draw('binno', (w, h) => { fill('#2f5a3c', 0, 0, w, h); text('2 1 7', w / 2, 56, 40, '#d8dcd4', w - 20); fill('#d8dcd4', 30, 90, w - 60, 6); });
  draw('hazard', (w, h) => { fill('#e0b020', 0, 0, w, h); for (let y = -40; y < h; y += 40) path([0, y, w, y + 30, w, y + 50, 0, y + 20], '#151515'); });

  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
