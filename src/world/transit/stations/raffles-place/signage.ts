/** Wayfinding and boards specific to Raffles Place. */
import { Rng } from '../../../../core/rng';
import { CODE_COL, arrow, exitBox, fill, measure, person, pills, rrect, text, wheel, type Atlas, type Dir, type G, type UV } from '../../kit/atlas';
import { directory, mapBoard } from './graphics';

/** Draws at a reduced resolution to fit the shared atlas. */
const add = (A: Atlas, key: string, w: number, h: number, fn: (g: G, w: number, h: number) => void, k = 0.75): UV =>
  A.add(key, Math.round(w * k), Math.round(h * k), (g, W, H) => { g.scale(W / w, H / h); fn(g, w, h); });

export interface Dest { l: string; code: string; t: string; sub?: string }
export const DEST: Record<string, Dest> = {
  A: { l: 'A', code: 'EW1', t: 'Pasir Ris', sub: 'Changi Airport' },
  B: { l: 'B', code: 'NS1', t: 'Jurong East', sub: 'via Woodlands' },
  C: { l: 'C', code: 'EW33', t: 'Tuas Link' },
  D: { l: 'D', code: 'NS28', t: 'Marina South Pier' },
};
export const colOf = (code: string) => CODE_COL[code.slice(0, 2)] ?? '#666';

/** One row: a platform destination or plain text with exit letters. */
export type Ln = { d?: Dir; p?: string; esc?: boolean; t?: string; ex?: string; codes?: string[]; lift?: boolean };
const SW = 512, RH = 64;
export const signH = (n: number, w: number) => (w * (n * RH + 12)) / SW;

function escIcon(g: G, x: number, y: number, s: number) {
  g.strokeStyle = '#fff'; g.lineWidth = s * 0.12; g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x - s * 0.45, y + s * 0.3); g.lineTo(x - s * 0.25, y + s * 0.3); g.lineTo(x + s * 0.25, y - s * 0.2); g.lineTo(x + s * 0.45, y - s * 0.2); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x - s * 0.08, y - s * 0.32, s * 0.1, 0, 7); g.fill();
}

export function way(A: Atlas, rows: Ln[]): UV {
  return add(A, 'rpw' + JSON.stringify(rows), SW, rows.length * RH + 12, (g, w, h) => {
    fill(g, '#101216', 0, 0, w, h);
    rows.forEach((r, i) => {
      const y = 6 + RH * (i + 0.5), right = r.d === 'r' || r.d === 'ur' || r.d === 'dr';
      if (i) fill(g, '#c8ccd2', 14, y - RH / 2, w - 28, 2);
      if (r.d) arrow(g, right ? w - 32 : 32, y, 36, r.d);
      const x0 = r.d && !right ? 62 : 16, x1 = right ? w - 62 : w - 14;
      // lay out left to right, then shift right-pointing rows to the right edge
      const parts: [number, (x: number) => void][] = [];
      const D = r.p ? DEST[r.p] : null;
      if (r.esc) parts.push([46, (x) => escIcon(g, x + 20, y, 40)]);
      if (r.lift) parts.push([44, (x) => wheel(g, x + 18, y, 36)]);
      if (D) {
        parts.push([46, (x) => { rrect(g, colOf(D.code), x, y - 20, 40, 40, 5, '#fff', 2); text(g, D.l, x + 20, y + 2, 30, '#fff', { a: 'center' }); }]);
        parts.push([62, (x) => pills(g, [D.code], x, y, 28, false)]);
      }
      if (r.ex) for (const e of r.ex) parts.push([38, (x) => exitBox(g, e, x, y, 34)]);
      if (r.codes) parts.push([r.codes.length * 28 * 1.9 + 10, (x) => pills(g, r.codes!, x, y, 28, false)]);
      const used = parts.reduce((a, p) => a + p[0], 0) + (r.ex ? 8 : 0), t = D ? D.t : r.t ?? '';
      const sub = D?.sub, tw = t ? Math.min(x1 - x0 - used, measure(g, t, sub ? 30 : 34)) : 0;
      let x = right ? x1 - used - tw : x0;
      for (const [pw, fn] of parts) { fn(x); x += pw; }
      if (r.ex) x += 8;
      if (t && sub) { text(g, t, x, y - 9, 30, '#fff', { max: tw }); text(g, sub, x, y + 18, 19, '#d8dce2', { w: 500, max: Math.max(tw, 120) }); }
      else if (t) text(g, t, x, y + 2, 34, '#fff', { max: tw });
    });
  });
}

/** Single-row header over the exit directory. */
export function dirHead(A: Atlas): UV {
  return add(A, 'rpdh', 1024, 72, (g, w, h) => {
    fill(g, '#101216', 0, 0, w, h);
    arrow(g, 36, h / 2, 40, 'l'); [...'ACDEFIJK'].forEach((e, i) => exitBox(g, e, 70 + i * 54, h / 2, 46));
    person(g, 548, h / 2, 48); person(g, 596, h / 2, 48); wheel(g, 648, h / 2, 44);
    arrow(g, w - 36, h / 2, 40, 'r'); [...'BGHLM'].forEach((e, i) => exitBox(g, e, w - 70 - (5 - i) * 54 + 8, h / 2, 46));
  }, 1);
}

export interface HeadInfo { l: string; code: string; color: string; dest: string; toward: 'l' | 'r'; stops: string[]; at: number }

export function headName(A: Atlas, code: string): UV {
  return add(A, 'rpn' + code, 512, 128, (g, w, h) => {
    fill(g, '#24272c', 0, 0, w, h); fill(g, colOf(code), 0, h - 16, w, 16);
    pills(g, [code], 18, 56, 44);
    text(g, 'Raffles Place', 124, 42, 48, '#fff', { w: 500, max: 370 });
    text(g, '莱佛士坊   ராஃபிள்ஸ் பிளேஸ்', 126, 88, 24, '#e6e8ea', { w: 400, max: 370 });
  });
}
export function headRoute(A: Atlas, H: HeadInfo): UV {
  return add(A, 'rpr' + H.l, 768, 128, (g, w, h) => {
    const c = colOf(H.code);
    fill(g, '#c4c4c0', 0, 0, w, h); fill(g, c, 0, h - 22, w, 22);
    text(g, `${H.toward === 'l' ? '←  ' : ''}to ${H.dest}${H.toward === 'r' ? '  →' : ''}`, w / 2, h - 10, 17, '#fff', { a: 'center' });
    const n = H.stops.length, dx = (w - 80) / Math.max(1, n - 1);
    const X = (i: number) => 30 + i * dx;
    fill(g, c, 20, 88, w - 40, 7);
    H.stops.forEach((s, i) => {
      const x = X(i), past = H.toward === 'r' ? i < H.at : i > H.at;
      g.fillStyle = i === H.at ? '#111' : '#fff'; g.strokeStyle = past ? '#aaa' : c; g.lineWidth = 3;
      g.beginPath(); g.arc(x, 91, i === H.at ? 8 : 5, 0, 7); g.fill(); g.stroke();
      g.save(); g.translate(x + 2, 80); g.rotate(-0.9); text(g, s, 0, 0, 12, past ? '#999' : '#222', { w: i === H.at ? 800 : 500, max: 92 }); g.restore();
    });
  });
}
export function headLetter(A: Atlas, H: HeadInfo): UV {
  return add(A, 'rpl' + H.l, 384, 128, (g, w, h) => {
    const c = colOf(H.code);
    fill(g, '#c4c4c0', 0, 0, w, h); fill(g, c, 0, h - 16, w, 16);
    rrect(g, c, 16, 22, 60, 60, 6); text(g, H.l, 46, 54, 44, '#fff', { a: 'center' });
    g.fillStyle = c; g.beginPath(); g.arc(H.toward === 'l' ? 112 : w - 36, 54, 22, 0, 7); g.fill(); arrow(g, H.toward === 'l' ? 112 : w - 36, 54, 28, H.toward);
    const x = H.toward === 'l' ? 146 : 92;
    pills(g, [DEST[H.l].code], x, 36, 26, false); text(g, H.dest, x, 80, 28, '#222', { max: 180 });
  });
}

export type Board = 'exits' | 'local' | 'bus' | 'notice' | 'clock' | 'caution' | 'exit' | 'psc' | 'ticket' | 'atm' | 'xchange' | 'colname' | 'colname2' | 'rules' | 'toilet' | 'artlabel' | 'artlabel2' | 'lift' | 'kiosk' | 'corridor' | 'fire' | 'blast';

export function card(A: Atlas, k: Board): UV {
  const key = 'rpc' + k;
  switch (k) {
    case 'exits': return add(A, key, 512, 256, (g, w, h) => { fill(g, '#c8c4ba', 0, 0, w, h); for (let i = 0; i < 3; i++) { g.save(); g.translate(52 + i * 138, 0); g.scale(132 / 426, h / 832); directory(g, 426, 832, i); g.restore(); } });
    case 'local': return add(A, key, 320, 256, (g, w, h) => { g.scale(w / 768, h / 832); mapBoard(g, 768, 832); });
    case 'bus': return add(A, key, 384, 96, (g, w, h) => {
      fill(g, '#f2c200', 0, 0, w, h); text(g, 'Bus Services', 12, 22, 24, '#111'); text(g, 'towards Marina South Pier', 12, 48, 18, '#111', { w: 600 });
      ['10', '57', '70', '100', '130', '196'].forEach((b, i) => { fill(g, '#1d5fae', 12 + i * 52, 62, 46, 26); text(g, b, 35 + i * 52, 76, 18, '#fff', { a: 'center' }); }); arrow(g, w - 30, 30, 36, 'ur', '#111');
    });
    case 'notice': return add(A, key, 256, 192, (g, w, h) => {
      fill(g, '#1f4a44', 0, 0, w, h); const r = new Rng(4);
      for (let i = 0; i < 9; i++) { const x = 10 + (i % 5) * 49, y = 12 + Math.floor(i / 5) * 90; fill(g, r.pick(['#fff', '#f6e7a0', '#f2b8b0', '#bcd8f0']), x, y, 42, 60); fill(g, '#555', x + 5, y + 8, 30, 5); for (let j = 0; j < 5; j++) fill(g, '#999', x + 5, y + 20 + j * 7, 32, 2); }
    });
    case 'clock': return add(A, key, 96, 96, (g) => {
      fill(g, '#222', 0, 0, 96, 96); g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(48, 48, 45, 0, 7); g.fill(); g.strokeStyle = '#111';
      for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; g.lineWidth = 3; g.beginPath(); g.moveTo(48 + Math.cos(a) * 36, 48 + Math.sin(a) * 36); g.lineTo(48 + Math.cos(a) * 42, 48 + Math.sin(a) * 42); g.stroke(); }
      g.lineWidth = 5; g.beginPath(); g.moveTo(30, 36); g.lineTo(48, 48); g.lineTo(70, 30); g.stroke();
    });
    case 'caution': return add(A, key, 192, 64, (g, w, h) => { fill(g, '#f0c014', 0, 0, w, h); text(g, 'CAUTION', w / 2, 22, 26, '#111', { a: 'center' }); text(g, 'Hold the handrail', w / 2, 48, 17, '#111', { a: 'center', w: 600 }); });
    case 'exit': return add(A, key, 128, 48, (g, w, h) => { fill(g, '#0c8a4a', 0, 0, w, h); person(g, 24, 24, 34); text(g, 'EXIT', 76, 26, 30, '#fff', { a: 'center' }); });
    case 'psc': return add(A, key, 512, 64, (g, w, h) => { fill(g, '#14171c', 0, 0, w, h); person(g, 40, 32, 40); text(g, 'Passenger Service', 280, 34, 42, '#fff', { a: 'center', max: 420 }); });
    case 'ticket': return add(A, key, 384, 64, (g, w, h) => { fill(g, '#f4f4f2', 0, 0, w, h); text(g, 'Ticket Office', w / 2, 34, 40, '#c8102e', { a: 'center' }); });
    case 'atm': return add(A, key, 128, 256, (g, w, h) => { fill(g, '#123a8c', 0, 0, w, h); fill(g, '#d0202a', 20, 18, 20, 24); text(g, 'ATM', 78, 31, 30, '#fff', { a: 'center' }); fill(g, '#0c1c40', 16, 70, 96, 170); fill(g, '#6fa8e8', 32, 96, 64, 48); fill(g, '#c8ccd0', 36, 160, 56, 20); fill(g, '#000', 40, 200, 48, 8); });
    case 'xchange': return add(A, key, 512, 80, (g, w, h) => { fill(g, '#1a1a1c', 0, 0, w, h); text(g, 'Raffles', 210, 42, 52, '#f4efe4', { a: 'right', w: 500 }); text(g, 'X', 236, 42, 60, '#e8a020', { a: 'center' }); text(g, 'change', 262, 42, 52, '#f4efe4', { w: 500 }); });
    case 'colname': case 'colname2': return add(A, key, 256, 96, (g, w, h) => {
      const c = k === 'colname' ? 'EW14' : 'NS26'; fill(g, '#c9cdd2', 0, 0, w, h);
      pills(g, [c], 8, 26, 28, false); text(g, 'Raffles Place', 70, 27, 28, '#111', { w: 500, max: 180 });
      pills(g, [c], 8, 70, 28, false); text(g, '莱佛士坊  ராஃபிள்ஸ் பிளேஸ்', 70, 71, 20, '#111', { w: 500, max: 180 });
    });
    case 'rules': return add(A, key, 192, 64, (g, w, h) => { fill(g, '#fff', 0, 0, w, h); fill(g, '#c22', 0, 46, w, 18); for (let i = 0; i < 3; i++) { g.strokeStyle = '#c22'; g.lineWidth = 4; g.beginPath(); g.arc(40 + i * 56, 23, 17, 0, 7); g.moveTo(28 + i * 56, 11); g.lineTo(52 + i * 56, 35); g.stroke(); } });
    case 'toilet': return add(A, key, 128, 64, (g, w, h) => { fill(g, '#14171c', 0, 0, w, h); person(g, 28, 32, 42); person(g, 62, 32, 42); wheel(g, 100, 32, 38); });
    case 'artlabel': case 'artlabel2': return add(A, key, 128, 160, (g, w, h) => { fill(g, '#e8e2d4', 0, 0, w, h); text(g, k === 'artlabel' ? 'Scenes of' : 'Old Commercial', 10, 20, 14, '#222', { max: 108 }); text(g, 'Singapore', 10, 38, 14, '#222'); for (let i = 0; i < 12; i++) fill(g, '#888', 10, 60 + i * 7, 108 - (i % 4) * 12, 3); });
    case 'lift': return add(A, key, 256, 48, (g, w, h) => { fill(g, '#14171c', 0, 0, w, h); wheel(g, 70, 24, 34); text(g, 'Lift', 100, 26, 32); });
    case 'kiosk': return add(A, key, 128, 192, (g, w, h) => { fill(g, '#c4c8cc', 0, 0, w, h); fill(g, '#1f8a4a', 0, 0, w, 34); text(g, 'Top-up', w / 2, 18, 22, '#fff', { a: 'center' }); fill(g, '#1b2330', 16, 48, 96, 66); fill(g, '#4a86d8', 20, 52, 88, 58); for (let i = 0; i < 4; i++) fill(g, '#eef', 28 + (i % 2) * 40, 60 + (i >> 1) * 24, 32, 18); fill(g, '#222', 30, 130, 68, 10); fill(g, '#f0c020', 0, 176, w, 8); });
    case 'corridor': return add(A, key, 384, 256, (g, w, h) => {
      fill(g, '#7c7c7c', 0, 0, w, h);
      const q = (c: string, p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 8; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
      q('#9a9c9e', [0, 0, w, 0, 230, 100, 154, 100]); q('#b4b2ae', [0, h, w, h, 230, 160, 154, 160]); q('#8c8c8c', [0, 0, 154, 100, 154, 160, 0, h]); q('#848484', [w, 0, 230, 100, 230, 160, w, h]);
      fill(g, '#2a4ad8', 154, 100, 76, 60); fill(g, '#6a8aff', 170, 112, 44, 30);
      for (let i = 0; i < 6; i++) { const t = 1 - i * 0.16; fill(g, '#ffffff', 192 - 60 * t, 128 - 120 * t, 120 * t, 6 * t + 1); fill(g, i % 2 ? '#e8b878' : '#4a6ae8', 192 - 190 * t, 128 - 40 * t, 18 * t, 110 * t); fill(g, i % 2 ? '#5a7af0' : '#e0a060', 192 + 172 * t, 128 - 40 * t, 18 * t, 110 * t); }
    });
    case 'fire': return add(A, key, 128, 32, (g, w, h) => { fill(g, '#b3261e', 0, 0, w, h); text(g, 'HOSE REEL', w / 2, 17, 20, '#fff', { a: 'center' }); });
    case 'blast': return add(A, key, 192, 48, (g, w, h) => { fill(g, '#e07a10', 0, 0, w, h); g.fillStyle = '#1a3a8a'; g.beginPath(); g.moveTo(26, 8); g.lineTo(44, 40); g.lineTo(8, 40); g.fill(); text(g, 'SHELTER', 116, 25, 26, '#fff', { a: 'center' }); });
  }
  throw new Error(k);
}

export function fascia(A: Atlas, name: string, bg: string, fg: string): UV {
  return add(A, 'rpf' + name, 512, 80, (g, w, h) => { fill(g, bg, 0, 0, w, h); text(g, name, w / 2, h / 2 + 3, 50, fg, { a: 'center', w: 600, max: w - 60 }); });
}
