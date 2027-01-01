/** Printed matter: the locality map, exit directory, stickers and exit totems. */
import { Rng } from '../../../../core/rng';
import { CODE_COL, FONT, arrow, fill, pills, rrect, text, type G } from '../../kit/atlas';
import { serum } from './adverts';
import { BLOCKS, EXITS, GREEN, MAJOR, MINOR, PLACES, RAIL, STREETS, WATER } from './mapdata';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const decoded = new Map<string, number[][]>();
function decode(s: string) {
  let d = decoded.get(s);
  if (!d) {
    d = s.split(' ').filter(Boolean).map((p) => { const o: number[] = []; for (let i = 0; i < p.length; i += 2) o.push((ALPHA.indexOf(p[i]) * 64 + ALPHA.indexOf(p[i + 1])) / 3 - 600); return o; });
    decoded.set(s, d);
  }
  return d;
}
const RAIL_COL: Record<string, string> = { E: CODE_COL.EW, N: CODE_COL.NS, D: CODE_COL.DT, T: CODE_COL.TE, C: CODE_COL.CC };
const YELLOW = '#f2c200';

/** Map of the streets around the station, `span` metres across. */
export function drawMap(g: G, x: number, y: number, w: number, h: number, span = 1000, labels = true) {
  const k = w / span, X = (u: number) => x + w / 2 + u * k, Y = (v: number) => y + h / 2 + v * k, u = w / 700;
  const path = (list: number[][], close: boolean) => {
    g.beginPath();
    for (const p of list) { g.moveTo(X(p[0]), Y(p[1])); for (let i = 2; i < p.length; i += 2) g.lineTo(X(p[i]), Y(p[i + 1])); if (close) g.closePath(); }
  };
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.lineJoin = 'round'; g.lineCap = 'round';
  fill(g, '#eceae4', x, y, w, h);
  g.fillStyle = '#a8cfe8'; path(decode(WATER), true); g.fill();
  g.fillStyle = '#bcdca8'; path(decode(GREEN), true); g.fill();
  path(decode(BLOCKS), true); g.fillStyle = '#dccfb8'; g.fill(); g.strokeStyle = '#b0a088'; g.lineWidth = 1.2 * u; g.stroke();
  for (const [s, lw] of [[MINOR, 7], [MAJOR, 12]] as [string, number][]) {
    path(decode(s), false);
    g.strokeStyle = '#bdb9b0'; g.lineWidth = (lw + 2.5) * k * 1.3; g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = lw * k * 1.3; g.stroke();
  }
  for (const r of RAIL.split(' ')) {
    path(decode(r.slice(1)), false); g.strokeStyle = RAIL_COL[r[0]] ?? '#888'; g.globalAlpha = 0.85; g.lineWidth = 4 * u; g.stroke();
  }
  g.globalAlpha = 1;
  if (labels) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [n, a, b, ang] of STREETS) {
      g.save(); g.translate(X(a), Y(b)); g.rotate((ang * Math.PI) / 180); g.font = `500 ${11 * u}px ${FONT}`;
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3 * u; g.strokeText(n, 0, 0); g.fillStyle = '#555'; g.fillText(n, 0, 0); g.restore();
    }
    for (const [n, a, b] of PLACES) {
      const words = n.split(' '), half = Math.ceil(words.length / 2), rows = n.length > 14 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [n];
      g.font = `600 ${10.5 * u}px ${FONT}`;
      rows.forEach((r, i) => { const yy = Y(b) + (i - (rows.length - 1) / 2) * 11 * u; g.strokeStyle = 'rgba(240,240,236,.85)'; g.lineWidth = 2.5 * u; g.strokeText(r, X(a), yy); g.fillStyle = '#333'; g.fillText(r, X(a), yy); });
    }
  }
  // station footprint and exits
  rrect(g, '#5a5e66', X(-70), Y(-14), 140 * k, 28 * k, 4 * u);
  const s = Math.max(13 * u, Math.min(26 * u, 30 * k));
  for (const [e, a, b] of EXITS) {
    // fan the markers out a little so neighbours stay legible
    const sp = span > 600 ? 1.35 : 1, px = X(a * sp), py = Y(b * sp * 1.3);
    fill(g, YELLOW, px - s / 2, py - s / 2, s, s); g.strokeStyle = '#111'; g.lineWidth = Math.max(1, u); g.strokeRect(px - s / 2, py - s / 2, s, s);
    text(g, e, px, py + s * 0.05, s * 0.8, '#111', { a: 'center' });
  }
  g.fillStyle = '#d22'; g.strokeStyle = '#fff'; g.lineWidth = 2 * u; g.beginPath(); g.arc(X(0), Y(0), 7 * u, 0, 7); g.fill(); g.stroke();
  // north points right
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x + w - 30 * u, y + 30 * u, 20 * u, 0, 7); g.fill();
  arrow(g, x + w - 26 * u, y + 30 * u, 18 * u, 'r', '#111'); text(g, 'N', x + w - 42 * u, y + 31 * u, 13 * u, '#111', { a: 'center' });
  g.restore();
}

export function mapBoard(g: G, w: number, h: number) {
  fill(g, '#fff', 0, 0, w, h);
  fill(g, '#111', 0, 0, w, 70); text(g, 'Locality Map', 24, 37, 36, '#fff', { w: 500 });
  drawMap(g, 14, 84, w - 28, h - 84 - 90);
  fill(g, YELLOW, 0, h - 78, w, 78);
  ['Bus stop', 'Taxi', 'Car park', 'ATM', 'Toilet', 'You are here'].forEach((t, i) => {
    const x = 24 + i * ((w - 40) / 6); rrect(g, i === 5 ? '#d22' : i ? '#1d5fae' : '#2a8a4a', x, h - 52, 24, 24, 4); text(g, t, x + 32, h - 39, 16, '#111', { w: 600 });
  });
}

const DIR = [
  "18 Robinson|F;20 Collyer Quay|B;30 Raffles Place (CIMB Plaza)|M;51@Telok Ayer (China Square)|F;6 Raffles Quay|I;AIA Tower|I;Amoy Hotel|F;Ascott Raffles Place|I;Asia Square|I;Asian Civilisations Museum|H;Bank of China Building|H;Bank of Singapore Centre|AB;Battery Road|BH;Bharat Building|A;Boat Quay|G;CapitaGreen|F;Capital Square|F;CapitaSpring|A;Cecil Street|F;Chulia Street|G;CIMB Plaza|M;City House|F;Clifford Centre|A;Clifford Pier|BA;Collyer Quay|E;Collyer Quay Centre|B;Cross Street Exchange|F;Customs House|ABJ;D'almeida Street|E;Far East Square|F",
  'Finlayson Green|I;Fuk Tak Chi Museum|F;Great Eastern Centre|B;Hong Leong Building|I;HSBC Building|B;IOI Central Boulevard Towers|I;ISCA Building|F;Lau Pa Sat|I;Malacca Centre|A;Malacca Street|A;Manulife Tower|F;Marina Bay Financial Centre|J;Marina Bay Link Mall|J;Market Street Hawker Centre (CapitaSpring)|D;Masjid Moulana Mohamed Ali|G;Maybank Tower|H;Merlion Park|H;MYP Centre|D;OCBC Centre|G;Ocean Financial Centre|C;One Finlayson Green|I;One Fullerton|B;One Marina Boulevard (NTUC Centre)|J;One Raffles Place|KL;One Raffles Quay|J;OUE Bayfront, Link & Tower|AB;PLUS|AC;Prudential Tower|F;Raffles Place Post Office (Ocean Financial Centre)|C;RB Capital Building|A',
  'Republic Plaza|D;Robinson Road|F;Samsung Hub|F;SGX Centre|I;Singapore Land Tower|B;Six Battery Road|H;Hotel Telegraph|F;The Arcade|A;The Arts House at The Old Parliament|H;The Fullerton Bay Hotel|AB;The Fullerton Hotel|H;The Fullerton Waterboat House|H;The House Of Eden|F;The Octagon|A;The Promontory@Marina Bay|J;Tong Eng Building|F;UOB Plaza|G;Victoria Theatre & Concert Hall|H;Yueh Hai Ching Temple|B;Clarke Quay|GB;Chinatown|F;Telok Ayer|F;Downtown|F',
];

function exitMark(g: G, e: string, x: number, y: number, s: number) {
  rrect(g, null, x, y - s / 2, s, s, 2, '#111', Math.max(1, s * 0.1)); text(g, e, x + s / 2, y + s * 0.06, s * 0.72, '#111', { a: 'center' });
}

export function directory(g: G, w: number, h: number, i: number) {
  fill(g, YELLOW, 0, 0, w, h); fill(g, '#111', 0, 0, w, 64); text(g, `Exit Directory (${i + 1})`, 22, 34, 30, '#fff', { w: 500 });
  const rows = DIR[i].split(';'), rh = (h - 120) / 30;
  for (let r = 0; r < (i === 2 ? 25 : 30); r++) {
    const y = 84 + r * rh;
    fill(g, 'rgba(60,45,0,.45)', 18, y + rh / 2 - 1, w - 36, 1.2);
    if (!rows[r]) continue;
    const [n, e] = rows[r].split('|');
    let x = 22;
    if (i === 2 && r >= 19) { const c = ['NE5', 'NE4', 'DT18', 'DT17'][r - 19]; x += pills(g, [c], x, y, 17, false) + 8; }
    text(g, n, x, y + 1, 18, '#111', { w: 500, max: w - 110 - x });
    [...e].reverse().forEach((c, k) => exitMark(g, c, w - 40 - k * 22, y, 18));
  }
  if (i === 2) {
    const y = h - 170; fill(g, 'rgba(60,45,0,.5)', 18, y, w - 36, 1.5); fill(g, 'rgba(60,45,0,.5)', w - 110, y + 10, 1.5, 120);
    text(g, 'Bus Stops', (w - 110) / 2, y + 40, 18, '#111', { a: 'center', w: 600 });
    [['03011', 'B'], ['03019', 'B'], ['03031', 'F']].forEach(([n, e], k) => { const x = 26 + k * 92; rrect(g, '#2a8a4a', x, y + 68, 16, 18, 3); text(g, n, x + 20, y + 78, 14, '#111', { w: 600 }); exitMark(g, e, x + 66, y + 77, 17); });
    text(g, 'Taxi', w - 60, y + 40, 18, '#111', { a: 'center', w: 600 }); exitMark(g, 'B', w - 82, y + 77, 18); exitMark(g, 'E', w - 58, y + 77, 18);
  }
}

/** Exit totem: letter, station name and the trains from each platform. */
export function totem(g: G, w: number, h: number, e: string) {
  fill(g, '#111', 0, 0, w, h); fill(g, YELLOW, 0, 0, w, 150);
  rrect(g, null, w / 2 - 50, 25, 100, 100, 6, '#111', 7); text(g, e, w / 2, 79, 72, '#111', { a: 'center' });
  pills(g, ['NS26', 'EW14'], 16, 180, 28, false); text(g, 'Raffles Place', 134, 181, 30, '#fff', { w: 600, max: w - 146 });
  text(g, '莱佛士坊   ராஃபிள்ஸ் பிளேஸ்', 134, 212, 17, '#ddd', { w: 500, max: w - 146 });
  const blocks: [string, string, string[]][] = [['NS', 'North South Line', ['B  Jurong East', 'D  Marina South Pier', 'City Hall', 'Dhoby Ghaut', 'Orchard', 'Marina Bay']], ['EW', 'East West Line', ['A  Pasir Ris', 'C  Tuas Link', 'City Hall', 'Tanjong Pagar', 'Bugis', 'Outram Park']]];
  blocks.forEach(([c, n, rows], b) => {
    const y = 236 + b * 200; fill(g, '#f4f4f2', 8, y, w - 16, 190); fill(g, CODE_COL[c], 8, y, w - 16, 34); text(g, n, 20, y + 18, 20);
    rows.forEach((r, k) => { const yy = y + 50 + k * 24; fill(g, CODE_COL[c], 20, yy - 8, 16, 16); text(g, r, 46, yy + 1, 16, '#222', { w: k < 2 ? 700 : 500 }); fill(g, '#999', 210, yy - 2, 40 + ((k * 17) % 40), 4); fill(g, '#ccc', 16, yy + 11, w - 32, 1); });
  });
}
export function totemMap(g: G, w: number, h: number) {
  fill(g, '#fff', 0, 0, w, h); fill(g, '#111', 0, 0, w, 44); text(g, 'Lift to MRT', 16, 23, 24, '#fff', { w: 500 });
  drawMap(g, 0, 44, w, h - 94, 520); fill(g, YELLOW, 0, h - 50, w, 50); fill(g, '#111', 14, h - 36, 70, 22);
  for (let i = 0; i < 4; i++) rrect(g, i % 2 ? '#1d5fae' : '#2a8a4a', 110 + i * 50, h - 36, 22, 22, 3);
}

/** Small safety stickers on the door glass. */
export function sticker(g: G, w: number, h: number, i: number) {
  fill(g, '#f6f6f2', 0, 0, w, h); fill(g, '#f0c414', 0, 0, w, 26); fill(g, '#f0c414', 0, h - 8, w, 8);
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(16, 5); g.lineTo(26, 21); g.lineTo(6, 21); g.fill();
  text(g, ['CAUTION', 'STAND BEHIND', 'MIND THE GAP', 'PRIORITY'][i], 30, 14, 12, '#111', { max: w - 34 });
  const cx = w / 2, cy = 66;
  if (i === 0 || i === 3) {
    g.fillStyle = '#222'; g.beginPath(); g.arc(cx, cy - 12, 8, 0, 7); g.fill(); fill(g, '#222', cx - 10, cy - 2, 20, 24);
    g.strokeStyle = '#d22'; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, 30, 0, 7); g.moveTo(cx - 21, cy - 21); g.lineTo(cx + 21, cy + 21); g.stroke();
  } else {
    fill(g, '#888', cx + 6, cy - 30, 8, 60);
    for (const [dx, c] of [[-20, '#222'], [28, '#1d5fae']] as [number, string][]) { g.fillStyle = c; g.beginPath(); g.arc(cx + dx, cy - 18, 7, 0, 7); g.fill(); rrect(g, c, cx + dx - 7, cy - 9, 14, 24, 4); fill(g, c, cx + dx - 6, cy + 12, 5, 16); fill(g, c, cx + dx + 1, cy + 12, 5, 16); }
  }
  for (let k = 0; k < 3; k++) fill(g, '#777', 12, 106 + k * 9, w - 24 - k * 14, 4);
}
export function qrSticker(g: G, w: number, h: number) {
  fill(g, '#e0408a', 0, 0, w, h); text(g, 'Report', w / 2, 18, 15, '#fff', { a: 'center' });
  fill(g, '#fff', 12, 70, w - 24, w - 24); const r = new Rng(5);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) if (r.chance(0.5)) fill(g, '#111', 16 + i * ((w - 32) / 10), 74 + j * ((w - 32) / 10), (w - 32) / 10, (w - 32) / 10);
  for (let k = 0; k < 3; k++) fill(g, '#fff', 12, 36 + k * 10, w - 24 - k * 10, 4);
}

const lin = (g: G, x0: number, y0: number, x1: number, y1: number, ...s: string[]) => { const q = g.createLinearGradient(x0, y0, x1, y1); s.forEach((c, i) => q.addColorStop(i / (s.length - 1), c)); return q; };
const rad = (g: G, x: number, y: number, r: number, a: string, b = 'rgba(0,0,0,0)') => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };

/** Lit menu and display boards for the shopfronts. */
export function shopBoard(g: G, w: number, h: number, i: number) {
  const r = new Rng(40 + i);
  if (i === 0) { // menu screens
    fill(g, '#111', 0, 0, w, h);
    for (let k = 0; k < 4; k++) {
      const x = k * (w / 4) + 4, pw = w / 4 - 8; fill(g, k % 2 ? '#f6efe2' : '#2a2420', x, 4, pw, h - 8);
      const fg = k % 2 ? '#3a2a20' : '#f0e0c8'; text(g, ['Coffee', 'Bakes', 'Lunch sets', 'Cold drinks'][k], x + 12, 26, 22, fg);
      for (let j = 0; j < 3; j++) {
        const y = 70 + j * 62; g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 40, y, 24, 0, 7); g.fill();
        rad(g, x + 40, y, 22, r.pick(['#b5652a', '#7a8a3a', '#a83a2a', '#d8a040']), 'rgba(120,70,30,.6)');
        fill(g, fg, x + 76, y - 10, pw - 130, 7); fill(g, fg, x + 76, y + 4, pw - 170, 4); text(g, `$${(3 + j * 1.5 + k).toFixed(2)}`, x + pw - 10, y + 18, 15, fg, { a: 'right' });
      }
    }
  } else if (i === 1) { // drinks chiller
    fill(g, '#e8eef2', 0, 0, w, h);
    for (let d = 0; d < 6; d++) {
      const x = d * (w / 6);
      for (let s = 0; s < 5; s++) for (let b = 0; b < 8; b++) {
        const c = ['#b8322a', '#e8e4dc', '#3a6aa8', '#e0a040', '#4a8a5a', '#6a4a3a', '#d8d0b0', '#c86a7a'][(d * 3 + s * 5 + (b >> 2)) % 8], bx = x + 10 + b * 19, by = 14 + s * 48;
        rrect(g, c, bx, by + 8, 15, 34, 4); fill(g, c, bx + 4, by, 7, 10); fill(g, 'rgba(255,255,255,.7)', bx, by + 20, 15, 10);
      }
      for (let s = 0; s < 5; s++) fill(g, '#9aa0a6', x, 56 + s * 48, w / 6, 4);
      fill(g, '#2a2e32', x, 0, 6, h); fill(g, 'rgba(255,255,255,.12)', x + 20, 0, 30, h);
    }
  } else if (i === 2) { // beauty lightbox
    g.fillStyle = lin(g, 0, 0, w, 0, '#f6e6e0', '#e8c8c0', '#f8f0ea'); g.fillRect(0, 0, w, h);
    serum(g, 150, 140, 0.45); serum(g, 230, 165, 0.34); serum(g, 800, 140, 0.45); serum(g, 880, 165, 0.34);
    text(g, 'Care for every day', 510, 110, 40, '#6a3a3a', { a: 'center', w: 400 }); text(g, 'NEW SEASON COLLECTION', 510, 160, 18, '#a06060', { a: 'center' });
  } else { // bakery case
    fill(g, '#3a2a20', 0, 0, w, h);
    for (let s = 0; s < 3; s++) {
      const y = 80 + s * 84; g.fillStyle = lin(g, 0, y - 80, 0, y, '#fff0d0', '#c8a070'); g.fillRect(0, y - 80, w, 80);
      for (let x = 10; x < w - 50; x += 62) {
        const c = r.pick(['#c8843a', '#a8602a', '#e0b070', '#f0e0d0', '#7a3a2a', '#e8a0a8']);
        g.fillStyle = lin(g, 0, y - 50, 0, y, c, '#5a3018'); g.beginPath(); if (s === 2) g.roundRect(x, y - 44, 50, 44, 6); else g.ellipse(x + 25, y - 18, 27, 20, 0, Math.PI, 0); g.fill();
        if (s === 2) { fill(g, '#fff8f0', x, y - 46, 50, 10); g.fillStyle = '#c22'; g.beginPath(); g.arc(x + 25, y - 50, 6, 0, 7); g.fill(); }
      }
      fill(g, '#ddd', 0, y, w, 5);
    }
  }
}
