/** Artwork and live displays of the R151. */
import { CODE_COL, arrow, fill, measure, person, pills, rrect, text, type G } from '../../kit/atlas';
import { windowStart, type DisplayState } from '../ride';
import { banned, dot, lines, path, type Draw } from './art';
import type { Displays } from './stocks';

const GREEN = '#1d7446', RED = '#c4262c', INK = '#26282b';

function banner(g: G, w: number, h: number, right: boolean) {
  fill(g, '#c8202c', 0, 0, w, h);
  const ix = right ? w - 120 : 120, tx = right ? w / 2 - 50 : w / 2 + 50, y = h * 0.66;
  rrect(g, '#fff', ix - 34, y - 40, 68, 72, 18);
  rrect(g, INK, ix - 26, y - 33, 52, 58, 14);
  fill(g, '#fff', ix - 18, y - 22, 36, 8);
  dot(g, ix - 14, y + 12, 5, '#fff'); dot(g, ix + 14, y + 12, 5, '#fff');
  text(g, right ? 'Sila berhati-hati di ruang platform' : 'Please mind the platform gap', tx, y - 14, 30, '#fff', { a: 'center', w: 600, max: 390 });
  text(g, right ? 'நடைமேடை இடைவெளியில் கவனம்' : '请 留 意 月 台 的 空 隙', tx, y + 22, 26, '#fff', { a: 'center', w: 500, max: 380 });
}

function extinguisher(g: G, x: number, y: number, s: number) {
  rrect(g, '#fff', x - s * 0.16, y - s * 0.2, s * 0.32, s * 0.6, s * 0.1);
  fill(g, '#fff', x - s * 0.06, y - s * 0.32, s * 0.12, s * 0.16);
  path(g, '#fff', s * 0.07, [x - s * 0.28, y + s * 0.05, x - s * 0.24, y - s * 0.3, x, y - s * 0.36, x + s * 0.25, y - s * 0.42]);
}

export const R151_ART: Record<string, Draw> = {
  banner0: (g, w, h) => banner(g, w, h, false),
  banner1: (g, w, h) => banner(g, w, h, true),
  help: (g, w, h) => {
    fill(g, GREEN, 0, 0, w, h);
    fill(g, RED, 0, 0, w, 120);
    text(g, 'Penalty for', 14, 26, 20, '#fff', { max: w - 28 }); text(g, 'misuse', 14, 50, 20, '#fff');
    lines(g, 14, 72, w - 28, 3, 13, 'rgba(255,255,255,.8)', 4);
    text(g, 'EMERGENCY', 14, 150, 22, '#fff', { max: w - 28 }); text(g, 'Press to speak', 14, 180, 19, '#fff', { w: 500, max: w - 28 });
    lines(g, 14, 210, w - 28, 12, 15, 'rgba(255,255,255,.75)', 4);
  },
  evac: (g, w, h) => {
    fill(g, GREEN, 4, 4, w - 8, h - 8);
    text(g, 'EMERGENCY EXIT', w / 2, 28, 24, '#fff', { a: 'center', max: w - 30 });
    lines(g, 30, 50, w - 60, 2, 12, 'rgba(255,255,255,.8)', 4);
    fill(g, '#fff', w / 2 - 30, 84, 60, 76); person(g, w / 2, 122, 60, GREEN);
    arrow(g, 62, 122, 70, 'l'); arrow(g, w - 62, 122, 70, 'r');
    lines(g, 30, 180, w - 60, 2, 13, 'rgba(255,255,255,.8)', 5);
  },
  evacbig: (g, w, h) => {
    fill(g, GREEN, 0, 0, w, h);
    text(g, 'EMERGENCY', w / 2, 28, 28, '#fff', { a: 'center' }); text(g, 'EXIT', w / 2, 60, 28, '#fff', { a: 'center' });
    for (let i = 0; i < 4; i++) {
      const y = 110 + i * 60;
      dot(g, 36, y, 18, '#fff'); text(g, String(i + 1), 36, y + 1, 22, GREEN, { a: 'center' });
      lines(g, 68, y - 14, w - 90, 3, 13, 'rgba(255,255,255,.85)', 5);
    }
  },
  firesign: (g, w, h) => {
    rrect(g, '#c0202a', 2, 2, w - 4, h - 4, 8); fill(g, '#fff', w / 2 - 2, 8, 4, h - 16);
    extinguisher(g, w / 4, h / 2, 90); arrow(g, w * 0.75, h / 2, 80, 'dr');
  },
  exitlit: (g, w, h) => {
    fill(g, '#1fd070', 0, 0, w, h); fill(g, '#f4fff6', w / 2 - 36, 10, 72, h - 20); person(g, w / 2, h / 2, 66, '#1fd070');
  },
  fault: (g, w, h) => {
    rrect(g, '#1f5fc0', 2, 2, w - 4, h - 4, 10);
    text(g, 'Report a fault', w / 2, 40, 28, '#fff', { a: 'center', max: w - 30 });
    lines(g, 40, 70, w - 80, 3, 16, 'rgba(255,255,255,.85)', 6);
  },
  caution: (g, w, h) => {
    fill(g, '#f0c020', 0, 0, w, h); fill(g, '#f4f2ea', 8, 46, w - 16, h - 54);
    text(g, 'CAUTION', w / 2, 25, 24, INK, { a: 'center', w: 800, max: w - 16 });
    banned(g, 0, w / 2, 110, 44); banned(g, 2, w / 2, 225, 44);
  },
  plate: (g, w, h) => {
    fill(g, '#b4b7ba', 0, 0, w, h);
    text(g, 'ALSTOM', w / 2, 80, 56, '#2a2c30', { a: 'center', w: 800, max: w - 50 });
    text(g, '2022', w / 2, 140, 28, '#4a4d52', { a: 'center', w: 600 });
  },
  clear0: (g, w, h) => { fill(g, '#e0b020', 0, 0, w, h); text(g, 'KEEP CLEAR OF DOORS', 20, h / 2 + 1, 30, '#1a1a1a', { w: 800 }); text(g, '不要靠近车门', w - 20, h / 2 + 1, 30, '#1a1a1a', { a: 'right' }); },
  clear1: (g, w, h) => { fill(g, '#e0b020', 0, 0, w, h); text(g, 'JANGAN BERDIRI DEKAT PINTU', 20, h / 2 + 1, 28, '#1a1a1a', { w: 800, max: 470 }); text(g, 'கதவுகளுக்கு அருகில் நிற்க வேண்டாம்', w - 20, h / 2 + 1, 20, '#1a1a1a', { a: 'right', max: 240 }); },
};

const BG = '#1c2027', FG = '#c4ccd6', DIM = '#7d8793', GO = '#4cc448';
const codesOf = (c: string[]) => c.filter((q) => CODE_COL[q.slice(0, 2)]).slice(0, 2);
const tri = (g: G, x: number, y: number, s: number, d: 'l' | 'r' | 'd', c = GO) => {
  g.save(); g.translate(x, y); g.rotate(d === 'l' ? Math.PI : d === 'd' ? Math.PI / 2 : 0);
  g.fillStyle = c; g.beginPath(); g.moveTo(s * 0.5, 0); g.lineTo(-s * 0.4, -s * 0.5); g.lineTo(-s * 0.4, s * 0.5); g.fill(); g.restore();
};

/** Over-door display, 4:1. */
function door(g: G, w: number, h: number, d: DisplayState, here: boolean, flip: boolean) {
  const F = d.stops[d.focus], note = d.doors && here;
  fill(g, BG, 0, 0, w, h);
  fill(g, '#3a424e', 0, 52, w, 2); fill(g, '#3a424e', 400, 0, 2, 52);
  const tw = text(g, 'to', 24, 27, 24, DIM, { w: 500 });
  const pw = d.destCode ? pills(g, [d.destCode], 36 + tw, 26, 26) : 0;
  text(g, d.dest, 50 + tw + pw, 27, 26, FG, { w: 500, max: 330 - tw - pw });
  if (note) { tri(g, w - 44, 27, 30, 'd'); text(g, d.dwelling ? 'Doors open on this side' : 'Doors will open on this side', w - 76, 27, 28, FG, { a: 'right', w: 500, max: 500 }); }
  else text(g, 'Next station', w - 30, 27, 28, FG, { a: 'right', w: 500 });
  const codes = codesOf(F.codes), cw = codes.length * 76;
  if (d.dwelling) {
    const nw = Math.min(560, measure(g, F.name, 56, 500)), x = (w - cw - 20 - nw) / 2, y = 150;
    pills(g, codes, x, y, 40);
    text(g, F.name, x + cw + 20, y - 14, 56, FG, { w: 500, max: 560 });
    text(g, [F.zh, F.ta].filter(Boolean).join('   '), x + cw + 22, y + 34, 26, '#b8c0ca', { w: 500, max: 560 });
    if (note) for (const cx of [90, w - 90]) { dot(g, cx, y, 40, '#b8c0c8'); arrow(g, cx, y, 54, flip ? 'l' : 'r', '#15181d'); }
    return;
  }
  pills(g, codes, 24, 110, 34);
  text(g, F.name, 24, 168, 40, FG, { w: 500, max: 270 });
  text(g, F.zh ?? '', 24, 210, 24, '#b8c0ca', { w: 500, max: 270 });
  const n = 9, from = windowStart(d, n), last = Math.min(d.stops.length, from + n) - 1, y = 180;
  const X = (i: number) => { const v = 350 + (i - from) * 72; return flip ? 350 + 926 - v : v; };
  const col = CODE_COL[F.code.slice(0, 2)] ?? '#d42e12';
  path(g, '#4a525e', 8, [X(from), y, X(d.focus), y]); path(g, col, 8, [X(d.focus), y, X(last), y]);
  for (let i = from; i <= last; i++) {
    const s = d.stops[i], x = X(i), on = i === d.focus, past = i < d.focus;
    dot(g, x, y, on ? 13 : 9, on ? GO : past ? '#6a7280' : '#fff');
    g.save(); g.translate(x + 4, y - 20); g.rotate(-0.7);
    text(g, s.name, 0, 0, 20, past ? '#6a7280' : on ? GO : FG, { w: on ? 700 : 500, max: 125 });
    g.restore();
    rrect(g, past ? '#4a525e' : col, x - 24, y + 20, 48, 22, 11);
    text(g, s.code, x, y + 32, 15, '#fff', { a: 'center' });
  }
}

/** Ceiling display. `right` is the side of the screen on which the doors open. */
function ceiling(g: G, w: number, h: number, d: DisplayState, right: boolean) {
  const F = d.stops[d.focus];
  fill(g, BG, 0, 0, w, h);
  const codes = codesOf(F.codes), lead = d.dwelling ? '' : 'Next';
  const lw = lead ? measure(g, lead, 54, 500) + 24 : 0, cw = codes.length * 84, nw = Math.min(520, measure(g, F.name, 54, 600));
  let x = (w - lw - cw - 24 - nw) / 2;
  if (lead) text(g, lead, x, h / 2 + 2, 54, FG, { w: 500 });
  x += lw; pills(g, codes, x, h / 2, 44);
  text(g, F.name, x + cw + 24, h / 2 + 2, 54, FG, { w: 600, max: 520 });
  if (d.doors) for (const o of [0, 40]) tri(g, right ? w - 50 - o : 50 + o, h / 2, 44, right ? 'r' : 'l');
}

export const R151_DISPLAYS: Displays = {
  door: [1024, 256], ceiling: [1024, 112],
  paint(g, slot, w, h, d, side) {
    // slot 0 hangs on +x; slot 2 faces +z, where +x is on the viewer's right
    if (slot < 2) door(g, w, h, d, (slot === 0) === side > 0, slot === 0);
    else ceiling(g, w, h, d, (slot === 2) === side > 0);
  },
};
