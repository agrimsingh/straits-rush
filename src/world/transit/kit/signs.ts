import { Rng } from '../../../core/rng';
import type { NetStation } from '../network';
import { Atlas, NAVY, TEAL, arrow, exitBox, fill, letterBox, measure, person, pills, rrect, text, trainIcon, wheel, type Dir, type G, type UV } from './atlas';

/** Simplified original roundel standing in for the public transport mark. */
function mark(g: G, x: number, y: number, s: number, c = '#f2b21b') {
  g.save(); g.translate(x, y); g.rotate(Math.PI / 5); rrect(g, null, -s * 0.45, -s * 0.25, s * 0.9, s * 0.5, s * 0.2, c, s * 0.13); fill(g, c, -s * 0.2, -s * 0.05, s * 0.4, s * 0.1); g.restore();
}

export function entranceSign(A: Atlas, st: NetStation, exit: string): UV {
  return A.add(`ent${st.id}${exit}`, 512, 72, (g, w, h) => {
    fill(g, TEAL, 0, 0, w, h); mark(g, 38, h / 2, 46); trainIcon(g, 88, h / 2, 34);
    text(g, st.name, 114, h / 2 + 2, 40, '#fff', { max: 190 });
    pills(g, st.codes, w - h - 14 - st.codes.length * 26 * 1.9, h / 2, 26);
    exitBox(g, exit, w - h, h / 2, h);
  });
}
export function pylon(A: Atlas, st: NetStation, exit: string): UV {
  return A.add(`py${st.id}${exit}`, 96, 192, (g, w, h) => {
    fill(g, TEAL, 0, 0, w, h); mark(g, w / 2, 40, 60); trainIcon(g, w / 2, 100, 36); text(g, st.name, w / 2, 130, 16, '#fff', { a: 'center', max: 88 });
    pills(g, st.codes.slice(0, 2), (w - Math.min(2, st.codes.length) * 38) / 2, 152, 20); exitBox(g, exit, w / 2 - 13, 178, 26);
  });
}

export interface Platform { letter: string; code: string; color: string; lineName: string; dest: string; toward: 'l' | 'r'; st: NetStation; next: string }

export function nameSign(A: Atlas, p: Platform): UV {
  return A.add(`nm${p.code}${p.letter}`, 400, 64, (g, w, h) => {
    fill(g, NAVY, 0, 0, w, h); fill(g, p.color, 0, h - 7, w, 7);
    pills(g, [p.code], 16, 29, 30);
    text(g, p.st.name, 92, 21, 32, '#fff', { max: 200 });
    text(g, `${p.st.zh ?? ''}   ${p.st.ta ?? ''}`, 92, 45, 15, '#e8ecf2', { w: 500, max: 290 });
  });
}
export function routeHeader(A: Atlas, p: Platform, variant: number): UV {
  return A.add(`rh${p.code}${p.letter}${variant}`, 400, 64, (g, w, h) => {
    fill(g, '#f3f4f5', 0, 0, w, h); fill(g, p.color, 0, 0, w, 12); fill(g, p.color, 0, h - 14, w, 14);
    text(g, p.lineName, 10, 7, 10, p.code.startsWith('CC') ? '#111' : '#fff');
    for (const x of [52, w - 76]) { rrect(g, p.color, x, 16, 24, 32, 3); text(g, p.letter, x + 12, 33, 24, '#fff', { a: 'center' }); }
    const tw = measure(g, p.dest, 17) + 34 + 28, x = (w - tw) / 2;
    if (p.toward === 'l') { g.fillStyle = p.color; g.beginPath(); g.arc(x + 11, 32, 12, 0, 7); g.fill(); arrow(g, x + 11, 32, 15, 'l'); }
    else { g.fillStyle = p.color; g.beginPath(); g.arc(x + tw - 11, 32, 12, 0, 7); g.fill(); arrow(g, x + tw - 11, 32, 15, 'r'); }
    const tx = x + (p.toward === 'l' ? 28 : 0);
    text(g, p.dest, tx, 32, 17, NAVY, { max: 150 }); pills(g, [p.code], tx + Math.min(150, measure(g, p.dest, 17)) + 5, 32, 16, false);
    text(g, '— · — · — · — · —', w / 2, h - 6, 11, '#fff', { a: 'center', w: 400 });
  });
}
export function smallHeader(A: Atlas, kind: 'queue' | 'prio' | 'exit' | 'accessible' | 'doors'): UV {
  return A.add(`sh${kind}`, 256, 40, (g, w, h) => {
    if (kind === 'queue') { fill(g, '#d8452a', 0, 0, w, h); text(g, 'Let passengers alight first', w / 2, h / 2 + 1, 18, '#fff', { a: 'center', max: w - 12 }); }
    else if (kind === 'prio') { fill(g, '#1c3f8f', 0, 0, w, h); for (let i = 0; i < 4; i++) person(g, 100 + i * 18, 12, 20); fill(g, '#fff', 70, 25, 116, 14); text(g, 'Priority Boarding', w / 2, 33, 12, '#1c3f8f', { a: 'center' }); }
    else if (kind === 'exit') { fill(g, '#0c8a55', 0, 0, w, h); text(g, 'EXIT', w / 2, h / 2 + 1, 30, '#fff', { a: 'center' }); }
    else if (kind === 'accessible') { fill(g, '#1f5fb5', 0, 0, w, h); wheel(g, 40, 20, 30); text(g, 'Please Stand Back', 70, 21, 18, '#fff', { max: 176 }); }
    else { fill(g, '#12408a', 0, 0, w, h); arrow(g, 24, 20, 24, 'r'); text(g, 'Mind the platform gap', 46, 21, 19, '#fff', { max: 200 }); }
  });
}

export type Row = { d?: Dir; t: string; ex?: string; codes?: string[]; to?: boolean; i?: 'esc' | 'lift' | 'shop' };
export function dirSign(A: Atlas, rows: Row[], wpx = 384): UV {
  const rh = 34;
  return A.add('d' + JSON.stringify(rows) + wpx, wpx, rh * rows.length + 12, (g, w, h) => {
    fill(g, '#141b2a', 0, 0, w, h); rrect(g, null, 1, 1, w - 2, h - 2, 4, '#39404e', 2);
    rows.forEach((r, i) => {
      const y = 6 + rh * (i + 0.5); let x = 10;
      if (i) fill(g, '#8a92a2', 12, y - rh / 2, w - 24, 1.5);
      if (r.d) arrow(g, x + 12, y, 22, r.d); x += 32;
      if (r.ex) for (const e of r.ex) { letterBox(g, e, x, y, 22, '#fff'); x += 26; }
      if (r.ex) x += 4;
      if (r.i) { rrect(g, '#fff', x, y - 11, 22, 22, 2); if (r.i === 'esc') arrow(g, x + 11, y, 15, 'ur', '#141b2a'); else if (r.i === 'lift') { person(g, x + 8, y, 15, '#141b2a'); person(g, x + 15, y, 15, '#141b2a'); } else { fill(g, '#141b2a', x + 5, y - 6, 12, 3); fill(g, '#141b2a', x + 6, y - 2, 10, 9); } x += 28; }
      if (r.to) x += text(g, 'to', x, y, 18, '#cfd6e2', { w: 500 }) + 7;
      if (r.codes) x += pills(g, r.codes, x, y, 20, false) + 8;
      text(g, r.t, x, y + 1, 22, '#fff', { max: w - x - 10 });
    });
  });
}

export function board(A: Atlas, kind: 'map' | 'info' | 'local' | 'ad0' | 'ad1' | 'ad2' | 'ad3' | 'ticket' | 'psc' | 'shop' | 'toilet' | 'atm' | 'hydrant' | 'noentry' | 'notice' | 'artlabel' | 'mall' | 'wayout' | 'garden' | 'simplygo'): UV {
  const key = 'b' + kind;
  switch (kind) {
    case 'map': case 'local': return A.add(key, 256, 256, (g, w, h) => drawMap(g, w, h, kind === 'local'));
    case 'info': return A.add(key, 128, 192, (g, w, h) => { fill(g, '#f4f4f0', 0, 0, w, h); fill(g, NAVY, 0, 0, w, 26); text(g, 'Information', 8, 14, 14); for (let i = 0; i < 14; i++) { fill(g, i % 4 === 0 ? '#2a6fc0' : '#9aa0a8', 10, 38 + i * 10, i % 4 === 0 ? 60 : 108 - (i % 3) * 14, 4); } });
    case 'ticket': return A.add(key, 96, 192, (g, w, h) => { fill(g, '#b9bec3', 0, 0, w, h); fill(g, '#2a8a4a', 0, 0, w, 30); text(g, 'Top-up', w / 2, 16, 16, '#fff', { a: 'center' }); fill(g, '#1b2330', 12, 44, 72, 54); fill(g, '#4a86d8', 16, 48, 64, 46); for (let i = 0; i < 4; i++) fill(g, '#e8f0ff', 22 + (i % 2) * 28, 56 + (i >> 1) * 18, 24, 12); fill(g, '#333', 64, 108, 18, 12); fill(g, '#222', 16, 110, 30, 4); fill(g, '#2b2e31', 26, 136, 44, 24); fill(g, '#f0c020', 0, 176, w, 8); });
    case 'atm': return A.add(key, 128, 160, (g, w, h) => { fill(g, '#c8202a', 0, 0, w, h); text(g, 'ATM', w / 2, 20, 26, '#fff', { a: 'center' }); fill(g, '#cfd3d6', 18, 44, 92, 116); fill(g, '#28466e', 34, 58, 60, 40); fill(g, '#333', 40, 112, 48, 14); });
    case 'psc': return A.add(key, 384, 48, (g, w, h) => { fill(g, '#141b2a', 0, 0, w, h); text(g, 'Passenger Service Centre', w / 2, 25, 28, '#fff', { a: 'center', max: w - 20 }); });
    case 'simplygo': return A.add(key, 256, 48, (g, w, h) => { fill(g, '#fff', 0, 0, w, h); text(g, 'Ticket Office', w / 2, 25, 28, '#c3262d', { a: 'center' }); });
    case 'shop': return A.add(key, 256, 160, (g, w, h) => {
      fill(g, '#e9ebe6', 0, 0, w, h); fill(g, '#1d7a48', 0, 0, w, 34); text(g, 'Convenience Store', w / 2, 18, 20, '#fff', { a: 'center', max: w - 20 }); fill(g, '#f08a24', 0, 32, w, 4);
      const r = new Rng(7); for (let s = 0; s < 5; s++) { for (let x = 6; x < w - 10;) { const ww = r.range(5, 12), hh = r.range(10, 18); fill(g, `hsl(${r.int(0, 360)},60%,${r.int(35, 65)}%)`, x, 62 + s * 22 - hh, ww, hh); x += ww + 1; } fill(g, '#888', 0, 62 + s * 22, w, 3); }
    });
    case 'toilet': return A.add(key, 128, 64, (g, w, h) => { fill(g, '#141b2a', 0, 0, w, h); person(g, 30, 32, 40); person(g, 62, 32, 40); wheel(g, 98, 32, 36); });
    case 'hydrant': return A.add(key, 128, 40, (g, w, h) => { fill(g, '#b3261e', 0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(20, 20, 12, 0, 7); g.stroke(); g.beginPath(); g.arc(20, 20, 5, 0, 7); g.stroke(); text(g, 'HOSE REEL', 38, 21, 17, '#fff', { max: 84 }); });
    case 'noentry': return A.add(key, 128, 64, (g, w, h) => { fill(g, '#fff', 0, 0, w, h); g.fillStyle = '#c22'; g.beginPath(); g.arc(30, 32, 22, 0, 7); g.fill(); fill(g, '#fff', 14, 27, 32, 10); text(g, 'No Entry', 58, 32, 16, '#111', { max: 66 }); });
    case 'notice': return A.add(key, 192, 32, (g, w, h) => { fill(g, '#f2c014', 0, 0, w, h); for (let i = 0; i < 3; i++) { g.strokeStyle = '#c22'; g.lineWidth = 2.5; g.beginPath(); g.arc(20 + i * 28, 16, 10, 0, 7); g.moveTo(13 + i * 28, 9); g.lineTo(27 + i * 28, 23); g.stroke(); } fill(g, '#222', 100, 10, 80, 4); fill(g, '#222', 100, 19, 60, 4); });
    case 'artlabel': return A.add(key, 96, 128, (g, w, h) => { fill(g, '#eeeae2', 0, 0, w, h); text(g, 'When the Ship', 8, 16, 11, '#222', { max: 82 }); text(g, 'Comes In', 8, 30, 11, '#222'); for (let i = 0; i < 12; i++) fill(g, '#888', 8, 46 + i * 6, 80 - (i % 5) * 8, 2); });
    case 'mall': return A.add(key, 512, 192, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d8c6a4'); gr.addColorStop(0.6, '#b79a70'); gr.addColorStop(1, '#8c7a62'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const r = new Rng(11);
      for (let s = 0; s < 2; s++) for (let i = 0; i < 6; i++) {
        const k = 1 - i * 0.15, k2 = 1 - (i + 1) * 0.15, sx = s ? 1 : -1, cx = w / 2;
        const X = (q: number) => cx + sx * 280 * q, Y = (v: number, q: number) => 96 + v * q;
        g.fillStyle = r.pick(['#f4e2c0', '#e9d3b0', '#c9a878', '#f7ecd8']); g.beginPath(); g.moveTo(X(k), Y(-70, k)); g.lineTo(X(k2), Y(-70, k2)); g.lineTo(X(k2), Y(60, k2)); g.lineTo(X(k), Y(60, k)); g.fill();
        g.fillStyle = '#5a4630'; g.fillRect(X(k) - 3 * k, Y(-90, k), 6 * k, 160 * k);
      }
      fill(g, '#fff6e0', cx0(w) - 30, 86, 60, 20);
      for (let i = 0; i < 18; i++) fill(g, '#fff8e8', r.range(60, 450), r.range(8, 70), 14, 3);
    });
    case 'garden': return A.add(key, 384, 48, (g, w, h) => { fill(g, '#17181a', 0, 0, w, h); arrow(g, 26, 24, 24, 'u'); text(g, 'Gardens by the Bay', 50, 25, 26, '#e8dcc0', { w: 500, max: 320 }); });
    case 'wayout': return A.add(key, 256, 48, (g, w, h) => { fill(g, '#141b2a', 0, 0, w, h); arrow(g, 40, 24, 28, 'u'); rrect(g, null, 66, 10, 28, 28, 3, '#fff', 3); arrow(g, 80, 24, 18, 'ur'); text(g, 'Way out', 106, 25, 30); });
    default: return A.add(key, 128, 192, (g, w, h) => drawAd(g, w, h, Number(kind.slice(2))));
  }
}
const cx0 = (w: number) => w / 2;

function drawAd(g: G, w: number, h: number, i: number) {
  const pal = [['#1b5f7a', '#bfe0e6', 'Island weekends', 'Take the slow way'], ['#5a1c2c', '#e7a15c', 'Night markets', 'Open till late'], ['#24543a', '#d7e6b8', 'Keep left', 'on escalators'], ['#2c3a6e', '#f3c1a0', 'City in bloom', 'This season']][i % 4];
  const r = new Rng(40 + i), gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, pal[1]); gr.addColorStop(0.75, pal[0]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,250,235,.8)'; g.beginPath(); g.arc(r.range(30, 98), r.range(60, 90), 16, 0, 7); g.fill();
  for (let l = 0; l < 3; l++) {
    g.fillStyle = `rgba(10,20,30,${0.18 + l * 0.2})`; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, 100 + l * 22 + (i === 1 ? r.range(-30, 10) : Math.sin(x * 0.05 + l * 2 + i) * 9));
    g.lineTo(w, h); g.fill();
  }
  fill(g, pal[0], 0, 148, w, 44);
  text(g, pal[2], 10, 163, 15, '#fff', { max: w - 20 }); text(g, pal[3], 10, 180, 10, pal[1], { w: 500, max: w - 20 });
}

/** Self-made rendition after the concourse artwork: children's ship drawings scattered on blue enamel. */
export function shipArt(A: Atlas, i: number): UV {
  return A.add('art' + i, 1024, 176, (g, w, h) => {
    fill(g, '#274f96', 0, 0, w, h);
    const r = new Rng(900 + i);
    g.strokeStyle = 'rgba(160,200,255,.18)'; g.lineWidth = 2;
    for (let k = 0; k < 46; k++) { const y = k * 4; g.strokeStyle = k % 2 ? 'rgba(150,195,255,.2)' : 'rgba(10,30,80,.25)'; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.08 + k) * 3); g.stroke(); }
    const cols = ['#d8453c', '#eeb53a', '#eeeae0', '#e07a3a', '#6aa860', '#e09aa0', '#88b8e0', '#8a6a50', '#c8a070', '#f0e0c0', '#3a3f55'];
    const pts: [number, number, number][] = [];
    for (let t = 0; t < 6000 && pts.length < 230; t++) {
      const s = r.range(10, 19), x = r.range(16, w - 16), y = r.range(20, h - 10);
      if (pts.some(([a, b, c]) => Math.hypot(a - x, (b - y) * 1.5) < (s + c) * 0.95)) continue;
      pts.push([x, y, s]);
      g.save(); g.translate(x, y); g.rotate(r.range(-0.15, 0.15)); if (r.chance(0.5)) g.scale(-1, 1);
      const c1 = r.pick(cols), c2 = r.pick(cols), kind = r.int(0, 4);
      g.lineWidth = 1.1; g.strokeStyle = '#1a2340';
      const poly = (c: string, p: number[]) => { g.fillStyle = c; g.beginPath(); for (let q = 0; q < p.length; q += 2) g.lineTo(p[q] * s + r.range(-1, 1), p[q + 1] * s + r.range(-1, 1)); g.closePath(); g.fill(); g.stroke(); };
      if (kind === 0) { poly(c1, [-1, 0, 1.1, 0, 0.7, 0.45, -0.75, 0.45]); poly(c2, [-0.5, 0, -0.45, -0.4, 0.45, -0.42, 0.5, 0]); poly(r.pick(cols), [-0.15, -0.4, -0.15, -0.75, 0.15, -0.75, 0.15, -0.4]); }
      else if (kind === 1) { poly(c1, [-1, 0.1, 1, 0.1, 0.6, 0.5, -0.6, 0.5]); poly(c2, [0, 0.05, 0, -0.85, 0.7, 0.05]); poly('#fff', [-0.1, 0.05, -0.1, -0.65, -0.65, 0.05]); }
      else if (kind === 2) { g.fillStyle = c1; g.beginPath(); g.ellipse(0, 0.1, s, s * 0.45, 0, 0, 7); g.fill(); g.stroke(); poly(c1, [-0.9, 0.1, -1.3, -0.3, -1.3, 0.5]); g.fillStyle = '#fff'; g.beginPath(); g.arc(s * 0.5, 0, s * 0.15, 0, 7); g.fill(); poly(c2, [-0.3, -0.3, -0.2, -0.7, 0.3, -0.7, 0.3, -0.3]); }
      else { poly(c1, [-1.1, 0.1, -0.8, -0.1, 0.9, -0.1, 1.2, 0.15, 0.8, 0.45, -0.9, 0.45]); for (let q = 0; q < 4; q++) poly(r.pick(cols), [-0.7 + q * 0.35, -0.1, -0.7 + q * 0.35, -0.45 - (q % 2) * 0.2, -0.4 + q * 0.35, -0.45, -0.4 + q * 0.35, -0.1]); }
      for (let q = 0; q < 3; q++) { g.fillStyle = '#fff8'; g.beginPath(); g.arc((q - 1) * s * 0.35, s * 0.22, 2, 0, 7); g.fill(); }
      g.restore();
    }
    for (let x = 128; x < w; x += 128) fill(g, 'rgba(10,15,30,.55)', x - 1, 0, 2, h);
  });
}

/** Original floral mosaic for the underpass columns. */
export function linkArt(A: Atlas, i: number): UV {
  const pal = [[44, 12, '#3a2c08'], [110, 40, '#0f2414'], [335, 25, '#2c0c18'], [18, 18, '#2a140a'], [200, 30, '#0c1c2c']][i % 5] as [number, number, string];
  return A.add('lk' + i, 128, 256, (g, w, h) => {
    const r = new Rng(70 + i); fill(g, pal[2], 0, 0, w, h);
    for (let k = 0; k < 700; k++) {
      const x = r.range(0, w), y = r.range(0, h), s = r.range(2.5, 5.5), hue = pal[0] + r.range(-pal[1], pal[1]), l = r.int(38, 68);
      g.fillStyle = `hsl(${hue},55%,${l - 8}%)`;
      for (let q = 0; q < 5; q++) { const a = q * 1.257 + k; g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.55, s * 0.3, a, 0, 7); g.fill(); }
      g.fillStyle = `hsl(${hue + 30},80%,${l > 52 ? 25 : 80}%)`; g.beginPath(); g.arc(x, y, s * 0.25, 0, 7); g.fill();
    }
  });
}

export function platDisplay(g: G, w: number, h: number, color: string, dest: string, eta: string, second: string) {
  fill(g, '#0b2a66', 0, 0, w, h); fill(g, color, 0, 0, w, 10);
  text(g, 'to', 10, 32, 16, '#bcd0f0', { w: 500 }); text(g, dest, 32, 32, 24, '#fff', { max: w - 44 });
  text(g, eta, w / 2, 66, 28, '#ffd34d', { a: 'center' });
  fill(g, '#06163a', 0, h - 24, w, 24); text(g, second, 10, h - 11, 15, '#d0dcf0', { w: 500, max: w - 20 });
}

export interface RouteStop { code: string; name: string; zh?: string; ta?: string; codes: string[] }

export function drawDest(g: G, w: number, h: number, s: string) { fill(g, '#080808', 0, 0, w, h); text(g, s, w / 2, h / 2 + 1, 22, '#ffb020', { a: 'center', max: w - 10 }); }

/** Shelving seen through glazing: 0 convenience store, 1 vending machine. */
export function shopfront(A: Atlas, i: number): UV {
  if (i === 1) return A.add('vend', 96, 140, (g, w, h) => {
    const r = new Rng(5); fill(g, '#dfe6ea', 0, 0, w, h);
    for (let s = 0; s < 5; s++) { for (let k = 0; k < 6; k++) { fill(g, `hsl(${r.int(0, 360)},70%,50%)`, 6 + k * 15, 8 + s * 27, 10, 20); fill(g, '#fff', 6 + k * 15, 15 + s * 27, 10, 5); } fill(g, '#777', 0, 28 + s * 27, w, 3); }
  });
  return A.add('sf0', 512, 200, (g, w, h) => {
    const r = new Rng(7); fill(g, '#e6e4dc', 0, 0, w, h);
    for (let b = 0; b < 6; b++) {
      const x0 = 8 + b * 84; fill(g, b > 3 ? '#cfe0ea' : '#b9b6ae', x0, 70, 78, 100);
      for (let s = 0; s < 5; s++) { for (let x = x0 + 2; x < x0 + 70;) { const ww = r.range(4, 9), hh = r.range(9, 15); fill(g, `hsl(${r.int(0, 360)},55%,${r.int(38, 68)}%)`, x, 88 + s * 20 - hh, ww, hh); x += ww + 1; } fill(g, '#6d6d6d', x0, 88 + s * 20, 78, 2); }
    }
    fill(g, '#c9c4b8', 0, 172, w, 28); fill(g, '#8a8f94', 150, 150, 160, 40); fill(g, '#eee', 146, 146, 168, 6);
    for (let k = 0; k < 8; k++) fill(g, '#fff', 20 + k * 62, 52, 40, 5);
    fill(g, '#f7f7f4', 0, 0, w, 42); fill(g, '#ef7d22', 0, 8, 150, 8); fill(g, '#0b7a4b', 0, 18, 150, 8); fill(g, '#d8232a', 0, 28, 150, 6);
    fill(g, '#ef7d22', 362, 8, 150, 8); fill(g, '#0b7a4b', 362, 18, 150, 8); fill(g, '#d8232a', 362, 28, 150, 6);
    text(g, '7-Eleven', w / 2, 22, 30, '#0b7a4b', { a: 'center' });
  });
}
export function notice(A: Atlas): UV {
  return A.add('ntc', 256, 96, (g, w, h) => { fill(g, '#d9a91c', 0, 0, w, h); text(g, 'CAUTION', w / 2, 30, 28, '#111', { a: 'center' }); text(g, 'Hold the handrail', w / 2, 66, 22, '#111', { a: 'center', w: 600, max: w - 16 }); });
}
function drawMap(g: G, w: number, h: number, local: boolean) {
  fill(g, local ? '#e9e6dc' : '#f6f6f2', 0, 0, w, h); fill(g, NAVY, 0, 0, w, 28); text(g, local ? 'Locality Map' : 'System Map', 10, 15, 17);
  const r = new Rng(local ? 5 : 3);
  if (local) {
    fill(g, '#a9cde3', 150, 40, 100, 120); for (let i = 0; i < 26; i++) fill(g, r.pick(['#cfc7b4', '#b9d3a4', '#d8d0c0']), r.range(10, 200), r.range(45, 220), r.range(15, 40), r.range(15, 35));
    g.strokeStyle = '#fff'; g.lineWidth = 6; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(r.range(0, w), 30); g.lineTo(r.range(0, w), h); g.stroke(); g.beginPath(); g.moveTo(0, r.range(40, h)); g.lineTo(w, r.range(40, h)); g.stroke(); }
    g.fillStyle = '#d22'; g.beginPath(); g.arc(128, 140, 7, 0, 7); g.fill(); return;
  }
  g.fillStyle = '#e4e0d2'; g.beginPath(); g.ellipse(128, 135, 120, 85, 0, 0, 7); g.fill();
  const L: [string, number[][]][] = [['#d42e12', [[50, 140], [70, 80], [130, 65], [140, 120], [140, 195]]], ['#009645', [[20, 160], [80, 145], [130, 180], [235, 130]]], ['#9900aa', [[110, 205], [125, 170], [190, 75]]],
    ['#005ec4', [[70, 95], [120, 140], [150, 200], [130, 160], [230, 150]]], ['#9d5b25', [[125, 60], [118, 150], [160, 205], [230, 175]]]];
  g.lineWidth = 5; g.lineJoin = 'round';
  g.strokeStyle = '#fa9e0d'; g.beginPath(); g.ellipse(128, 160, 42, 40, 0, 0, 7); g.stroke();
  for (const [c, p] of L) { g.strokeStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); for (const [x, y] of p) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); } }
  for (let i = 0; i < 8; i++) fill(g, '#999', 12 + (i % 4) * 60, 232 + (i >> 2) * 10, 44, 4);
}

