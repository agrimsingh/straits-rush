/** Signage of Bayfront station, after the 2026 wayfinding and the older teal concourse boards. */
import { Rng } from '../../../../core/rng';
import { arrow, exitBox, fill, letterBox, person, pills, rrect, text, wheel, type Atlas, type Dir, type G, type UV } from '../../kit/atlas';
import type { Platform } from '../../kit/signs';
import type { Network } from '../../network';

export const BLUE = '#1f55c0', AMBER = '#ee9a1c';
const INK = '#161a24', TEAL = '#123c4a', ZH = '海湾舫', TA = 'பேஃபிரண்ட்';
const isD = (p: Platform) => p.code.startsWith('DT');
export interface Head { p: Platform; route: string; codes: string[]; to: string; via: boolean }

function tag(g: G, letter: string, x: number, y: number, h: number, c: string) {
  rrect(g, '#fff', x - 2, y - h / 2 - 2, h + 4, h + 4, 4); rrect(g, c, x, y - h / 2, h, h, 3);
  const ink = c === AMBER ? '#111' : '#fff';
  text(g, letter, x + h / 2, y - h * 0.04, h * 0.68, ink, { a: 'center' }); fill(g, ink, x + h * 0.2, y + h * 0.3, h * 0.6, h * 0.1);
}

/** Name over a screen door with the warning strip beneath (aspect 3.4). */
export function doorName(A: Atlas, H: Head): UV {
  const { p } = H;
  return A.add('bn' + p.letter, 340, 100, (g, w, h) => {
    fill(g, INK, 0, 0, w, h); fill(g, p.color, 0, 72, w, 11);
    pills(g, [p.code], 62, 38, 34);
    text(g, 'Bayfront', 142, 30, 36, '#f2f2f2', { w: 600 });
    text(g, `${ZH}  ${TA}`, 144, 60, 16, '#e4e4e4', { w: 500, max: 180 });
    const d = isD(p);
    fill(g, d ? '#c4452c' : '#e0b020', 0, 84, w, 16);
    text(g, d ? '当讯号灯闪烁时，请不要上车' : 'Sila jangan naik apabila lampu penunjuk berkelip', w / 2, 93, 12, d ? '#fff' : '#111', { a: 'center', max: w - 30, w: 600 });
  });
}
/** White route map beside a door (aspect 3.7). */
export function routeMap(A: Atlas, H: Head, net: Network, short = false): UV {
  const { p } = H, most = short ? 8 : 16;
  return A.add('br' + p.letter + short, short ? 200 : 370, 100, (g, w, h) => {
    fill(g, '#eceeef', 0, 0, w, h); fill(g, p.color, 0, h - 14, w, 14);
    const r = net.route(H.route)!, k = r.stopIndex('bayfront');
    let stops = r.stops.slice(k, k + most).map((s) => ({ n: net.stations.get(s.station)?.name ?? '', c: s.code }));
    if (stops.length < 8) stops = r.stops.slice(Math.max(0, k - most / 2), k + most / 2).map((s) => ({ n: net.stations.get(s.station)?.name ?? '', c: s.code }));
    if (p.toward === 'l') stops.reverse();
    const n = stops.length, X = (i: number) => 24 + (i * (w - 70)) / Math.max(1, n - 1);
    fill(g, p.color, X(0), 62, X(n - 1) - X(0), 5);
    stops.forEach((s, i) => {
      const here = s.n === 'Bayfront';
      rrect(g, here ? '#fff' : p.color, X(i) - 8, 60, 16, 9, 3, here ? p.color : undefined, 2);
      g.save(); g.translate(X(i) + 2, 56); g.rotate(-0.8); text(g, s.n, 0, 0, 9, INK, { w: here ? 800 : 500, max: 62 }); g.restore();
      fill(g, '#b0b4b8', X(i) - 6, 74, 12, 4);
    });
  });
}
/** White destination panel with the platform letter (aspect 3.7). */
export function destPanel(A: Atlas, H: Head, short = false): UV {
  const { p } = H;
  if (short) return A.add('bds' + p.letter, 200, 100, (g, w, h) => {
    fill(g, '#eceeef', 0, 0, w, h); fill(g, p.color, 0, 0, w, 16); text(g, p.lineName, w / 2, 9, 11, isD(p) ? '#fff' : '#111', { a: 'center' });
    fill(g, '#c4452c', 0, h - 12, w, 12);
    tag(g, p.letter, 10, 50, 30, p.color);
    const x = 52 + text(g, H.via ? 'via' : 'to', 52, 38, 13, '#333', { w: 500 }) + 5; pills(g, H.codes.slice(0, 1), x, 38, 15, false);
    text(g, H.to, 52, 64, 20, INK, { max: w - 60 });
  });
  return A.add('bd' + p.letter, 370, 100, (g, w, h) => {
    fill(g, '#eceeef', 0, 0, w, h); fill(g, p.color, 0, h - 14, w, 14);
    tag(g, p.letter, 22, 43, 40, p.color); tag(g, p.letter, w - 62, 43, 40, p.color);
    const ax = p.toward === 'l' ? 96 : w - 96;
    g.fillStyle = p.color; g.beginPath(); g.arc(ax, 43, 17, 0, 7); g.fill(); arrow(g, ax, 43, 20, p.toward, isD(p) ? '#fff' : '#111');
    const x = p.toward === 'l' ? 124 : 84, end = p.toward === 'l' ? w - 80 : w - 122;
    text(g, H.via ? 'via' : 'to', x, 30, 14, '#333', { w: 500 }); pills(g, H.codes.slice(0, 2), x + 30, 30, 16, false);
    text(g, H.to, x, 56, 24, INK, { max: end - x });
  });
}
/** Dark transfer board on a platform pier (aspect 2). */
export function pierSign(A: Atlas, H: Head): UV {
  const { p } = H;
  return A.add('bp' + p.letter, 240, 120, (g, w, h) => {
    fill(g, INK, 0, 0, w, h); fill(g, p.color, 0, 0, w, 14); text(g, p.lineName, w / 2, 8, 11, isD(p) ? '#fff' : '#111', { a: 'center' });
    tag(g, p.letter, 14, 52, 40, p.color);
    const x = 68 + text(g, H.via ? 'via' : 'to', 68, 40, 16, '#fff', { w: 500 }) + 6; pills(g, H.codes.slice(0, 2), x, 40, 18);
    text(g, H.to, 68, 66, 26, '#fff', { max: w - 80 });
    fill(g, '#8a8e96', 14, 86, w - 28, 1); text(g, 'Bayfront  ' + ZH, w / 2, 103, 16, '#d8d8d8', { a: 'center', w: 500 });
  });
}

/** One row of the 2026 platform wayfinding. */
export interface Go { d: Dir; H: Head }
export function goSign(A: Atlas, rows: Go[]): UV {
  return A.add('bg' + rows.map((r) => r.d + r.H.p.letter).join(), 300, rows.length * 64 + 8, (g, w, h) => {
    fill(g, '#12141a', 0, 0, w, h);
    rows.forEach(({ d, H }, i) => {
      const y = 4 + i * 64 + 32, c = H.p.color;
      if (i) fill(g, '#e8e8e8', 14, y - 33, w - 28, 2);
      arrow(g, 30, y, 30, d);
      rrect(g, c, 58, y - 14, 62, 28, 14); text(g, isD(H.p) ? 'DTL' : 'CCL', 89, y + 1, 19, isD(H.p) ? '#fff' : '#111', { a: 'center' });
      tag(g, H.p.letter, 132, y, 28, c);
      let x = 174; if (H.via) x += text(g, 'via', x, y - 12, 15, '#fff', { w: 600 }) + 6;
      pills(g, H.codes.slice(0, H.via ? 2 : 2), x, y - 12, 15);
      text(g, H.to, 174, y + 13, 21, '#fff', { max: w - 184 });
    });
  });
}
export const goH = (n: number, w: number) => (w * (n * 64 + 8)) / 300;

/** Teal concourse direction board. A row without an arrow continues the one above. */
export interface Way { d?: Dir; t: string; ex?: string; i?: 'mbs' | 'garden' | 'svc' | 'lift'; rule?: boolean }
function icon(g: G, i: NonNullable<Way['i']>, x: number, y: number) {
  rrect(g, null, x, y - 12, 24, 24, 2, '#fff', 2);
  if (i === 'mbs') { for (let k = 0; k < 3; k++) fill(g, '#fff', x + 5 + k * 5.5, y - 4, 3.5, 12); fill(g, '#fff', x + 3, y - 7, 18, 3); }
  else if (i === 'garden') { fill(g, '#fff', x + 11, y - 2, 2.5, 10); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + 4, y - 7); g.lineTo(x + 20, y - 7); g.lineTo(x + 12, y + 2); g.fill(); }
  else if (i === 'lift') { person(g, x + 8, y, 16); person(g, x + 16, y, 16); }
  else { person(g, x + 8, y - 1, 15); fill(g, '#fff', x + 12, y + 1, 9, 8); }
}
export function waySign(A: Atlas, rows: Way[], wpx = 440): UV {
  return A.add('bw' + wpx + JSON.stringify(rows), wpx, rows.length * 36 + 12, (g, w, h) => {
    fill(g, '#0f2630', 0, 0, w, h);
    rows.forEach((r, i) => {
      const y = 6 + i * 36 + 18; let x = 46;
      if (r.rule) fill(g, '#e8ecee', 14, y - 19, w - 28, 2.5);
      if (r.d) arrow(g, 26, y, 24, r.d);
      if (r.ex) for (const e of r.ex) { letterBox(g, e, x, y, 24, '#fff'); x += 29; }
      if (r.i) { icon(g, r.i, x, y); x += 31; }
      text(g, r.t, x + 2, y + 1, 25, '#f4f4f4', { max: w - x - 14 });
    });
  });
}
export const wayH = (n: number, w: number, wpx = 440) => (w * (n * 36 + 12)) / wpx;
/** Hanging exit board led by a yellow letter (aspect 7). */
export function exitHang(A: Atlas, ex: string, t: string): UV {
  return A.add('be' + ex, 560, 80, (g, w, h) => {
    fill(g, '#0f2630', 0, 0, w, h); exitBox(g, ex, 0, h / 2, h);
    arrow(g, 104, 24, 22, 'u'); icon(g, 'mbs', 124, 24); text(g, t, 156, 25, 24, '#fff', { max: w - 168 });
    arrow(g, 104, 58, 20, 'u'); icon(g, 'lift', 124, 58); text(g, 'Lift via Marina Bay Sands', 156, 59, 20, '#fff', { w: 600 });
  });
}
/** Large teal exit board set into the cladding (aspect 4). */
export function exitWall(A: Atlas, ex: string, d: Dir, t: string, a: string, b: string): UV {
  return A.add('bx' + ex + t, 480, 120, (g, w, h) => {
    fill(g, TEAL, 0, 0, w, h); arrow(g, 34, 34, 30, d); letterBox(g, ex, 62, 34, 32, '#fff');
    text(g, t, 110, 36, 36, '#fff', { max: w - 124, w: 600 });
    text(g, '- ' + a, 112, 76, 20, '#e6ecee', { w: 500, max: w - 126 }); text(g, '- ' + b, 112, 102, 20, '#e6ecee', { w: 500, max: w - 126 });
  });
}
export function label(A: Atlas, s: string, bg = '#141b2a', fg = '#fff', w = 320, h = 56): UV {
  return A.add('blb' + s + bg + w, w, h, (g) => { fill(g, bg, 0, 0, w, h); text(g, s, w / 2, h / 2 + 2, h * 0.56, fg, { a: 'center', max: w - 16, w: 600 }); });
}
export function exitLamp(A: Atlas): UV {
  return A.add('bexit', 128, 56, (g, w, h) => { fill(g, '#1f9c66', 0, 0, w, h); arrow(g, 22, 28, 22, 'l'); text(g, 'EXIT', 76, 30, 32, '#fff', { a: 'center', w: 500 }); });
}
/** Blue lift direction plate (aspect 0.5). */
export function liftPlate(A: Atlas, d: Dir): UV {
  return A.add('blift' + d, 80, 160, (g, w, h) => {
    fill(g, '#1d3f8c', 0, 0, w, h); arrow(g, 40, 26, 30, d); rrect(g, null, 14, 52, 52, 52, 3, '#fff', 3); wheel(g, 40, 78, 38);
    text(g, 'Lift', 40, 124, 20, '#fff', { a: 'center' }); fill(g, '#c8d4ec', 16, 142, 48, 4);
  });
}
/** Yellow floor notice at escalator landings (aspect 2.6). */
export function floorNotice(A: Atlas): UV {
  return A.add('bfn', 208, 80, (g, w, h) => {
    fill(g, '#d8a51e', 0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const x = 44 + i * 60; g.fillStyle = i ? '#1f4f9c' : '#fff'; g.strokeStyle = i ? '#1f4f9c' : '#b3261e'; g.lineWidth = 5;
      g.beginPath(); g.arc(x, 32, 20, 0, 7); g.fill(); g.stroke(); person(g, x, 32, 24, i ? '#fff' : '#222');
      fill(g, '#333', x - 22, 62, 44, 4); fill(g, '#333', x - 16, 70, 32, 3);
    }
  });
}
/** Blue priority boarding square (aspect 1.3). */
export function accessFloor(A: Atlas): UV {
  return A.add('baf', 156, 120, (g, w, h) => { fill(g, '#2a5aa8', 0, 0, w, h); wheel(g, w / 2, 50, 70); text(g, 'Priority Boarding', w / 2, 104, 15, '#fff', { a: 'center', max: w - 12 }); });
}
/** Portrait locality map for platform stands (aspect 0.55). */
export function standMap(A: Atlas, k: number): UV {
  return A.add('bsm' + k, 132, 240, (g, w, h) => {
    const r = new Rng(300 + k);
    fill(g, '#eef0ee', 0, 0, w, h); fill(g, '#1a2436', 0, 0, w, 26); text(g, ['Locality Map', 'System Map', 'Information'][k], 8, 14, 13, '#fff', { max: w - 14 });
    if (k === 0) {
      fill(g, '#a8c8de', 8, 36, w - 16, 140); g.fillStyle = '#e4dfd2'; g.beginPath(); g.moveTo(40, 176); g.lineTo(70, 100); g.lineTo(124, 70); g.lineTo(124, 176); g.fill();
      fill(g, '#b4cfa4', 96, 120, 28, 56); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(60, 176); g.lineTo(110, 80); g.stroke();
      g.fillStyle = '#c33'; g.beginPath(); g.arc(88, 124, 5, 0, 7); g.fill();
    } else if (k === 1) {
      g.lineWidth = 4; g.strokeStyle = AMBER; g.beginPath(); g.ellipse(66, 106, 36, 44, 0, 0, 7); g.stroke();
      for (const [c, a] of [['#c8402a', [30, 50, 70, 90, 60, 170]], [BLUE, [14, 60, 80, 120, 120, 100]], ['#2a8a4a', [10, 120, 66, 130, 122, 80]], ['#8a3a9a', [40, 170, 60, 110, 110, 44]]] as [string, number[]][]) { g.strokeStyle = c; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(a[2], a[3]); g.lineTo(a[4], a[5]); g.stroke(); }
    } else for (let i = 0; i < 12; i++) fill(g, i % 4 ? '#9aa0a8' : '#2a5a9a', 10, 40 + i * 11, i % 4 ? r.range(70, 110) : 60, 4);
    for (let i = 0; i < 6; i++) fill(g, '#a0a4a8', 10, 188 + i * 8, r.range(60, 110), 3);
  });
}
/** Yellow exit directory (aspect 0.6). */
export function directory(A: Atlas): UV {
  return A.add('bdir', 180, 300, (g, w, h) => {
    fill(g, '#e8b422', 0, 0, w, h); text(g, 'Exits', 12, 22, 22, '#111');
    ([['A', 'Bayfront Ave'], ['B', 'Gardens by the Bay'], ['C', 'The Shoppes'], ['D', 'Marina Bay Sands'], ['E', 'Sands Expo']] as const).forEach(([e, t], i) => {
      const y = 62 + i * 34; letterBox(g, e, 12, y, 24); text(g, t, 46, y, 15, '#111', { max: 124, w: 600 });
    });
    fill(g, '#15181e', 0, 236, w, 64); fill(g, AMBER, 8, 246, w - 16, 20); fill(g, BLUE, 8, 272, w - 16, 20);
    text(g, 'Circle Line', 16, 257, 13, '#111'); text(g, 'Downtown Line', 16, 283, 13);
  });
}
export function kioskFace(A: Atlas): UV {
  return A.add('bkf', 96, 128, (g, w, h) => {
    fill(g, '#1f86b0', 0, 0, w, h); fill(g, '#1a2430', 12, 14, 72, 56); fill(g, '#dce8f0', 16, 18, 64, 48);
    for (let i = 0; i < 4; i++) fill(g, '#3a78b8', 20 + (i % 2) * 30, 24 + (i >> 1) * 20, 26, 14);
    fill(g, '#222', 14, 84, 30, 24); fill(g, '#e0b020', 56, 90, 24, 8);
  });
}
export function atmFace(A: Atlas): UV {
  return A.add('batm', 128, 256, (g, w, h) => {
    fill(g, '#1c3f8c', 0, 0, w, h); text(g, 'citibank', w / 2, 26, 26, '#fff', { a: 'center' }); g.strokeStyle = '#d33'; g.lineWidth = 3; g.beginPath(); g.arc(52, 20, 10, 3.6, 5.8); g.stroke();
    fill(g, '#c4c8cc', 16, 60, 96, 120); fill(g, '#2a4a70', 30, 74, 68, 46); fill(g, '#333', 40, 134, 48, 16); fill(g, '#222', 34, 162, 60, 5);
  });
}
/** Face of the card vending machine (aspect 0.5). */
export function cardMachine(A: Atlas): UV {
  return A.add('bcm', 128, 256, (g, w, h) => {
    const r = new Rng(8); fill(g, '#1e3a8a', 0, 0, w, h); fill(g, '#4a8a3a', 92, 0, 36, h);
    fill(g, '#dfe6ec', 8, 24, 78, 150); text(g, 'Travel cards', 47, 13, 12, '#fff', { a: 'center', max: 80 });
    for (let s = 0; s < 6; s++) { for (let k = 0; k < 5; k++) fill(g, r.pick(['#c86a5a', '#6a8ac0', '#d8b060', '#8aa88a']), 12 + k * 14.5, 32 + s * 24, 11, 14); fill(g, '#888', 8, 48 + s * 24, 78, 2); }
    fill(g, '#eef', 97, 30, 26, 60); fill(g, '#222', 102, 110, 16, 20); fill(g, '#15181e', 14, 196, 66, 30);
  });
}
/** Striped convenience store sign. */
export function storeSign(A: Atlas, wide: boolean): UV {
  return A.add('bss' + wide, wide ? 192 : 80, wide ? 72 : 96, (g, w, h) => {
    fill(g, '#f4f4f0', 0, 0, w, h);
    if (wide) { fill(g, '#e07a28', 0, 10, w, 16); fill(g, '#1a7a50', 0, 30, w, 16); fill(g, '#c8302c', 0, 50, w, 12); fill(g, '#f4f4f0', w / 2 - 32, 4, 64, 64); }
    else { fill(g, '#e07a28', 0, 0, w, 8); fill(g, '#1a7a50', 0, h - 8, w, 8); }
    text(g, '7', w / 2, h * 0.46, h * 0.8, '#d8402a', { a: 'center', w: 900 }); text(g, 'ELEVEN', w / 2, h * 0.56, wide ? 11 : 14, '#1a7a50', { a: 'center', w: 800 });
  });
}
export function promo(A: Atlas, k: number): UV {
  return A.add('bpr' + k, 96, 128, (g, w, h) => {
    const c = ['#5a9a4a', '#d05a8a', '#7a4ab0', '#d88a3a', '#3a8ac0', '#c84a3a'][k % 6];
    fill(g, c, 0, 0, w, h); fill(g, '#f4f0e8', 0, 0, w, 40); text(g, ['$2.50', '2 for $3', 'New', '$1.80', 'Save', 'Hot'][k % 6], w / 2, 21, 24, c, { a: 'center', max: w - 8 });
    rrect(g, '#efe8dc', 32, 56, 32, 56, 8); fill(g, '#333', 38, 50, 20, 8); fill(g, c, 32, 76, 32, 16);
  });
}
/** Distant mall interior behind the modelled passages. */
export function mallBack(A: Atlas, k: number): UV {
  return A.add('bmb' + k, 512, 192, (g, w, h) => {
    const r = new Rng(60 + k), warm = k === 0;
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, warm ? '#c8a878' : '#b8b0a8'); q.addColorStop(0.55, warm ? '#e8c890' : '#d8d0c8'); q.addColorStop(1, warm ? '#a88c68' : '#a09a94');
    g.fillStyle = q; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w;) {
      const bw = r.range(40, 90); fill(g, warm ? '#6a5034' : '#5a5654', x, 70, bw, 80);
      g.fillStyle = grad(g, 0, 88, 0, 148, warm ? '#fff0cc' : '#f4f0e8', r.pick(warm ? ['#e8c088', '#d8a868', '#f0d0a0'] : ['#d8c8b8', '#b8c4d8', '#e8d0b0'])); g.fillRect(x + 5, 88, bw - 10, 60);
      fill(g, '#fff8ec', x + bw * 0.3, 76, bw * 0.4, 5);
      for (let i = 0; i < 9; i++) fill(g, r.pick(['rgba(80,60,40,.4)', 'rgba(160,80,50,.4)', 'rgba(60,80,120,.35)', 'rgba(255,255,255,.6)']), x + r.range(8, bw - 14), r.range(98, 132), r.range(4, 9), r.range(8, 16));
      fill(g, 'rgba(255,220,160,.25)', x + 5, 150, bw - 10, 40);
      x += bw;
    }
    for (let i = 0; i < 30; i++) fill(g, '#fff6e4', r.range(0, w), r.range(8, 60), 10, 2);
    for (let i = 0; i < 14; i++) person(g, r.range(20, w - 20), 140 + r.range(0, 14), r.range(22, 40), r.pick(['#3a3a40', '#6a5a50', '#8a8078', '#4a5a70']));
  });
}
/** Overhead information screen (aspect 1.78). */
export function tvScreen(A: Atlas, k: number): UV {
  return A.add('btv' + k, 192, 108, (g, w, h) => {
    const r = new Rng(70 + k);
    if (k) { fill(g, '#dfe6ee', 0, 0, w, h); for (let i = 0; i < 12; i++) fill(g, r.pick(['#c86a5a', '#6a8ac0', '#d8b060', '#8aa88a', '#9a7ab0']), 8 + (i % 6) * 30, 28 + Math.floor(i / 6) * 38, 26, 32); fill(g, '#1c3a78', 0, 0, w, 18); }
    else { fill(g, '#0c1a48', 0, 0, w, h); text(g, 'Service information', 10, 14, 12); for (let i = 0; i < 7; i++) fill(g, i % 3 ? '#6a8ad8' : '#e0c060', 10, 30 + i * 10, r.range(80, 170), 4); }
  });
}
export function artLabel(A: Atlas): UV {
  return A.add('bart', 160, 200, (g, w, h) => {
    fill(g, '#e6e4de', 0, 0, w, h); text(g, 'Art in Transit', 12, 20, 12, '#8a2a22');
    text(g, 'When the Ship', 12, 46, 17, '#222', { max: w - 24 }); text(g, 'Comes In', 12, 68, 17, '#222'); text(g, 'Lee Wen', 12, 92, 13, '#444', { w: 500 });
    for (let i = 0; i < 11; i++) fill(g, '#999', 12, 112 + i * 7, w - 24 - ((i * 7) % 5) * 8, 2);
  });
}

// ---------- invented advertising ----------
const grad = (g: G, x0: number, y0: number, x1: number, y1: number, ...c: string[]) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((s, i) => q.addColorStop(i / (c.length - 1), s)); return q; };
const disc = (g: G, x: number, y: number, r: number, c: string | CanvasGradient) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const soft = (g: G, x: number, y: number, r: number, c: string) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); disc(g, x, y, r, q); };
function fine(g: G, r: Rng, x: number, y: number, w: number, n: number, c: string) { g.globalAlpha = 0.6; for (let i = 0; i < n; i++) fill(g, c, x, y + i * 6, w * r.range(0.5, 1), 2); g.globalAlpha = 1; }
function bottle(g: G, x: number, y: number, s: number, body: [string, string, string], cap: string, label: string, ink: string) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(6, 92, 44, 8, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(-12, -80); g.lineTo(12, -80); g.lineTo(13, -55); g.bezierCurveTo(40, -40, 38, -25, 38, -10); g.lineTo(38, 80); g.quadraticCurveTo(38, 92, 26, 92); g.lineTo(-26, 92); g.quadraticCurveTo(-38, 92, -38, 80); g.lineTo(-38, -10); g.bezierCurveTo(-38, -25, -40, -40, -13, -55); g.closePath();
  g.fillStyle = grad(g, -38, 0, 38, 0, body[0], body[1], body[0], body[2]); g.fill();
  g.save(); g.clip();
  g.fillStyle = grad(g, -38, 0, 38, 0, '#cfcfcf', '#ffffff', '#b8b8b8'); g.fillRect(-40, 5, 80, 55);
  disc(g, 0, 32, 20, ink); text(g, label, 0, 33, 13, '#fff', { a: 'center', max: 36 });
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(-26, -30, 7, 115); g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(26, -30, 14, 125);
  g.restore();
  g.fillStyle = grad(g, -14, 0, 14, 0, cap, '#ffffff', cap, cap); g.fillRect(-14, -100, 28, 22);
  g.restore();
}
function skyline(g: G, r: Rng, w: number, base: number, c: string, lit: string) {
  for (let x = -5; x < w;) {
    const bw = r.range(14, 34), bh = r.range(30, 130); fill(g, c, x, base - bh, bw, bh + 200);
    for (let i = 0; i < 14; i++) fill(g, lit, x + r.range(2, bw - 5), base - r.range(0, bh - 6), 3, 2);
    x += bw + r.range(0, 4);
  }
}

const ADS = 8;
/** Campaign artwork in a 256×408 frame. */
function drawAd(g: G, k: number, w: number, h: number) {
  const r = new Rng(40 + k);
  const head = (a: string, b: string, c: string, y = 44) => { text(g, a, 20, y, 34, c, { max: w - 40, w: 800 }); text(g, b, 20, y + 36, 26, c, { max: w - 40, w: 500 }); };
  switch (k) {
    case 0: // household cleaner
      g.fillStyle = grad(g, 0, 0, w, h, '#2f9a52', '#15703a', '#0c4a28'); g.fillRect(0, 0, w, h);
      soft(g, 150, 250, 150, 'rgba(190,255,200,0.5)');
      for (let i = 0; i < 26; i++) { const x = r.range(0, w), y = r.range(120, h), q = r.range(3, 14); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, q, 0, 7); g.stroke(); disc(g, x - q / 3, y - q / 3, q / 4, 'rgba(255,255,255,0.7)'); }
      disc(g, 46, 50, 28, '#fff'); text(g, 'pura', 46, 51, 17, '#15703a', { a: 'center' });
      text(g, 'Clean hands,', 84, 40, 24, '#fff', { max: 160 }); text(g, 'happy home', 84, 66, 24, '#fff', { max: 160, w: 500 });
      g.save(); g.translate(128, 250); g.rotate(0.12); bottle(g, 0, 0, 1.25, ['#e8a020', '#ffd870', '#a06010'], '#2f9a52', 'pura', '#15703a'); g.restore();
      fine(g, r, 20, 388, 120, 2, '#fff'); break;
    case 1: // iced tea
      g.fillStyle = grad(g, 0, 0, 0, h, '#f6a21e', '#ee6a1a', '#c8321e'); g.fillRect(0, 0, w, h);
      soft(g, 128, 230, 160, 'rgba(255,240,180,0.7)');
      head('Brewed', 'for the long ride', '#fff');
      for (let i = 0; i < 9; i++) { const x = r.range(20, 236), y = r.range(130, 360); g.save(); g.translate(x, y); g.rotate(r.range(0, 3)); g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.roundRect(-12, -12, 24, 24, 5); g.fill(); g.restore(); }
      bottle(g, 128, 250, 1.3, ['#7a3a10', '#c8782a', '#4a2008'], '#f4e8c8', 'TEH', '#c8321e');
      fill(g, '#fff', 0, 376, w, 32); text(g, 'Now at every kopitiam', w / 2, 393, 16, '#c8321e', { a: 'center' }); break;
    case 2: // night festival
      g.fillStyle = grad(g, 0, 0, 0, h, '#0c1230', '#2a1e50', '#7a2a4a'); g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) soft(g, r.range(0, w), r.range(100, 300), r.range(6, 22), r.pick(['rgba(255,190,90,0.6)', 'rgba(255,90,120,0.5)', 'rgba(120,180,255,0.5)']));
      skyline(g, r, w, 320, '#120e24', 'rgba(255,210,120,0.7)');
      for (let i = 0; i < 5; i++) { const x = 30 + i * 50, y = 150 + Math.sin(i) * 14; soft(g, x, y, 40, 'rgba(255,120,40,0.6)'); g.fillStyle = grad(g, x - 14, 0, x + 14, 0, '#a81e14', '#ff7a3a', '#a81e14'); g.beginPath(); g.ellipse(x, y, 15, 19, 0, 0, 7); g.fill(); fill(g, '#e8b040', x - 8, y - 21, 16, 4); fill(g, '#e8b040', x - 8, y + 17, 16, 4); }
      head('Lantern', 'Nights in town', '#ffd890');
      text(g, 'FRI – SUN  ·  7PM', w / 2, 360, 20, '#fff', { a: 'center' }); fine(g, r, 60, 382, 136, 2, '#fff'); break;
    case 3: // bakery
      g.fillStyle = grad(g, 0, 0, w, h, '#b8322a', '#8a1e1e'); g.fillRect(0, 0, w, h);
      soft(g, 128, 240, 150, 'rgba(255,200,150,0.45)');
      head('Freshly', 'baked every morning', '#fff1e0');
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(132, 318, 110, 22, 0, 0, 7); g.fill();
      g.fillStyle = grad(g, 0, 280, 0, 330, '#ffffff', '#cfc8c0'); g.beginPath(); g.ellipse(128, 305, 108, 24, 0, 0, 7); g.fill();
      for (const [x, y, q] of [[88, 280, 46], [168, 282, 44], [128, 236, 50]]) {
        const b = g.createRadialGradient(x - q * 0.3, y - q * 0.4, 4, x, y, q); b.addColorStop(0, '#f6d090'); b.addColorStop(0.6, '#c8823a'); b.addColorStop(1, '#7a4018');
        g.fillStyle = b; g.beginPath(); g.ellipse(x, y, q, q * 0.68, 0, 0, 7); g.fill();
        g.strokeStyle = 'rgba(255,240,210,0.6)'; g.lineWidth = 3; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(x + i * 16 - 6, y - 14); g.lineTo(x + i * 16 + 6, y + 2); g.stroke(); }
      }
      rrect(g, '#f2c94c', 150, 120, 90, 44, 22); text(g, '2 for $5', 195, 143, 18, '#8a1e1e', { a: 'center' });
      fine(g, r, 20, 370, 150, 3, '#fff'); break;
    case 4: // courtesy
      fill(g, '#f4f1ea', 0, 0, w, h); fill(g, '#1f7a8c', 0, 0, w, 150);
      head('Give way', 'graciously', '#fff', 60);
      disc(g, 128, 240, 78, '#f2b632');
      g.fillStyle = '#1f7a8c'; g.beginPath(); g.moveTo(128, 285); g.bezierCurveTo(60, 240, 80, 185, 128, 218); g.bezierCurveTo(176, 185, 196, 240, 128, 285); g.fill();
      text(g, 'Offer your seat to those', w / 2, 345, 17, '#23404a', { a: 'center', w: 600 }); text(g, 'who need it more', w / 2, 368, 17, '#23404a', { a: 'center', w: 600 }); break;
    case 5: // headphones
      g.fillStyle = grad(g, 0, 0, w, h, '#3a2a7a', '#7a3aa0', '#e0608a'); g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 3; g.beginPath(); g.arc(128, 240, 70 + i * 22, 0, 7); g.stroke(); }
      head('Hear', 'every detail', '#fff');
      g.lineCap = 'round'; g.strokeStyle = grad(g, 60, 0, 200, 0, '#111', '#555', '#111'); g.lineWidth = 16; g.beginPath(); g.arc(128, 245, 68, Math.PI, 0); g.stroke();
      for (const s of [-1, 1]) { g.fillStyle = grad(g, 128 + s * 50, 0, 128 + s * 90, 0, '#555', '#1a1a1a', '#3a3a3a'); g.beginPath(); g.roundRect(128 + s * 68 - 18, 235, 36, 70, 16); g.fill(); fill(g, '#e0608a', 128 + s * 68 - 3, 255, 6, 30); }
      text(g, 'SONA ONE', w / 2, 365, 24, '#fff', { a: 'center', w: 300 }); break;
    case 6: // banking
      g.fillStyle = grad(g, 0, 0, w, h, '#0e2a4a', '#14508a'); g.fillRect(0, 0, w, h);
      head('Tap. Ride.', 'Earn as you go.', '#fff');
      g.save(); g.translate(128, 240); g.rotate(-0.25);
      rrect(g, 'rgba(0,0,0,0.3)', -86, -48, 184, 116, 12);
      g.fillStyle = grad(g, -90, -60, 90, 60, '#f0c860', '#c88a2a', '#f6dc90'); g.beginPath(); g.roundRect(-92, -58, 184, 116, 12); g.fill();
      rrect(g, '#e8e0c0', -70, -24, 30, 24, 4); text(g, '••••  2048', -70, 26, 18, '#5a3a10'); disc(g, 60, 32, 12, 'rgba(200,40,40,0.8)'); disc(g, 72, 32, 12, 'rgba(240,150,30,0.8)');
      g.restore();
      rrect(g, '#fff', 58, 340, 140, 36, 18); text(g, 'Apply today', 128, 359, 17, '#14508a', { a: 'center' }); break;
    default: // travel
      g.fillStyle = grad(g, 0, 0, 0, 260, '#3a8ad0', '#9ad0ec', '#f6e6c8'); g.fillRect(0, 0, w, h);
      soft(g, 180, 200, 90, 'rgba(255,250,220,0.9)');
      for (let i = 0; i < 8; i++) soft(g, r.range(0, w), r.range(110, 180), r.range(20, 40), 'rgba(255,255,255,0.6)');
      g.fillStyle = '#5a7a8a'; g.beginPath(); g.moveTo(0, 260); g.quadraticCurveTo(60, 170, 110, 230); g.quadraticCurveTo(150, 200, 200, 260); g.fill();
      g.fillStyle = grad(g, 0, 250, 0, h, '#2aa0b0', '#0e5a78'); g.fillRect(0, 250, w, h - 250);
      for (let i = 0; i < 40; i++) fill(g, 'rgba(255,255,255,0.35)', r.range(0, w), r.range(255, 340), r.range(6, 20), 1.5);
      g.fillStyle = '#e8d0a0'; g.beginPath(); g.moveTo(0, 330); g.quadraticCurveTo(120, 300, w, 360); g.lineTo(w, h); g.lineTo(0, h); g.fill();
      head('Escape', 'this weekend', '#fff');
      text(g, 'ISLAND AIR', 20, 380, 22, '#0e5a78', { w: 800 });
  }
}
export function wrapAd(A: Atlas, i: number): UV {
  const k = i % ADS;
  return A.add(`bad${k}`, 256, 408, (g, w, h) => drawAd(g, k, w, h));
}
/** Stocked shelving. */
export function shelves(A: Atlas, kind: number): UV {
  return A.add('bsh' + kind, 256, 192, (g: G, w, h) => {
    const r = new Rng(90 + kind);
    fill(g, kind === 2 ? '#cfe2ee' : '#d9d5cc', 0, 0, w, h);
    for (let s = 0; s < 5; s++) {
      const y = 36 + s * 38;
      for (let x = 4; x < w - 12;) {
        const ww = r.range(8, 16), hh = r.range(16, 30), hue = kind === 1 ? r.pick([20, 35, 45, 0]) : kind === 2 ? r.pick([200, 120, 0, 40]) : r.int(0, 360);
        const col = `hsl(${hue},${kind === 1 ? 65 : 62}%,${r.int(40, 65)}%)`, n = r.int(2, 4);
        for (let k = 0; k < n && x < w - 12; k++) { fill(g, col, x, y - hh, ww - 2, hh); fill(g, 'rgba(255,255,255,.6)', x + 2, y - hh * 0.6, ww - 6, 5); x += ww; }
      }
      fill(g, '#6a6a6a', 0, y, w, 3); fill(g, '#f4f4f4', 0, y + 3, w, 2);
    }
  });
}
