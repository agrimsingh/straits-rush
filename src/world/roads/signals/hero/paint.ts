// Close-range sign artwork in the Singapore style seen on Fullerton Road, plus weathering.
import { manWalk } from '../glyphs';

type C2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const BLUE = '#1f55a5', RED = '#c4262c', WHITE = '#f4f4ef', BLACK = '#1c1c1c', YELLOW = '#e6c23a', GREEN = '#1d6c4c';
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

function text(c: C2, s: string, x: number, y: number, size: number, col: string, maxW: number, align: CanvasTextAlign = 'center', weight = 700, squeeze = 0.86) {
  c.font = `${weight} ${size}px ${FONT}`;
  const w = c.measureText(s).width * squeeze, k = Math.min(1, maxW / (w || 1));
  c.save(); c.translate(x, y); c.scale(squeeze * k, 1);
  c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, 0, size * 0.05);
  c.restore();
}
function fill(c: C2, col: string, x: number, y: number, w: number, h: number, r = 0) { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }
function stroke(c: C2, col: string, lw: number, x: number, y: number, w: number, h: number, r = 0) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.roundRect(x, y, w, h, r); c.stroke(); }
function disc(c: C2, x: number, y: number, r: number, col: string) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
function poly(c: C2, p: number[][], col: string, round = 0) {
  c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  c.fillStyle = col; c.fill();
  if (round) { c.strokeStyle = col; c.lineJoin = 'round'; c.lineWidth = round; c.stroke(); }
}
function board(c: C2, w: number, h: number, bg: string, edge = WHITE) {
  const u = Math.min(w, h), b = Math.max(2, u * 0.028);
  fill(c, bg, 0, 0, w, h); stroke(c, edge, b, b * 1.4, b * 1.4, w - b * 2.8, h - b * 2.8, u * 0.05);
}
function arrow(c: C2, x: number, y: number, s: number, dir: number, col: string) {
  c.save(); c.translate(x, y); c.scale((dir * s) / 2, s / 2);
  poly(c, [[1, 0], [0.15, -0.7], [0.15, -0.22], [-1, -0.22], [-1, 0.22], [0.15, 0.22], [0.15, 0.7]], col); c.restore();
}
function stack(c: C2, L: string[], x: number, y0: number, y1: number, maxW: number, col: string, cap = 1) {
  const step = (y1 - y0) / L.length;
  L.forEach((s, i) => text(c, s, x, y0 + step * (i + 0.5), Math.min(step * 0.92, cap), col, maxW));
}
/** Bold condensed lettering that stays legible at a distance. */
function heavy(c: C2, L: string[], w: number, y0: number, y1: number, span = 0.84) {
  const step = (y1 - y0) / L.length;
  L.forEach((s, i) => text(c, s, w / 2, y0 + step * (i + 0.5), Math.min(step * 1.05, w * 0.3), BLACK, w * span, 'center', 900, 0.72));
}
function ringed(c: C2, w: number, bg = WHITE) { disc(c, w / 2, w / 2, w, WHITE); disc(c, w / 2, w / 2, w * 0.485, RED); disc(c, w / 2, w / 2, w * 0.375, bg); }
function slash(c: C2, w: number, d: number) {
  c.save(); c.translate(w / 2, w / 2); c.rotate((d * Math.PI) / 4); fill(c, RED, -w * 0.42, -w * 0.05, w * 0.84, w * 0.1); c.restore();
}
/** White arrow low in a no-stopping or no-waiting disc, to LTA drawing SDRE14/16/TFP5. */
function spanArrow(c: C2, w: number, v: string, shift: number) {
  if (v !== 'L' && v !== 'R' && v !== 'B') return;
  const y = w * 0.74, x = w * (0.5 + (v === 'L' ? 0 : shift)), L = w * (v === 'B' ? 0.16 : 0.15), t = w * 0.018, k = w * 0.06;
  fill(c, WHITE, x - L + k * 0.8, y - t, (L - k * 0.8) * 2, t * 2);
  for (const d of v === 'B' ? [-1, 1] : [v === 'L' ? -1 : 1]) poly(c, [[x + d * L, y], [x + d * (L - k * 1.3), y - k], [x + d * (L - k * 1.3), y + k]], WHITE);
  if (v !== 'B') fill(c, WHITE, v === 'L' ? x : x - L, y - t, L, t * 2);
}
function triangle(c: C2, w: number, h: number) {
  fill(c, WHITE, 0, 0, w, h);
  poly(c, [[w / 2, h * 0.1], [w * 0.93, h * 0.88], [w * 0.07, h * 0.88]], RED, w * 0.06);
  poly(c, [[w / 2, h * 0.27], [w * 0.79, h * 0.8], [w * 0.21, h * 0.8]], WHITE, w * 0.015);
}

/** Side view of a single-deck bus. */
function bus(c: C2, x: number, y: number, w: number, h: number) {
  fill(c, WHITE, x, y, w, h * 0.82, h * 0.14);
  for (let i = 0; i < 6; i++) fill(c, BLUE, x + w * (0.04 + i * 0.155), y + h * 0.12, w * 0.13, h * 0.32, 2);
  for (const k of [0.2, 0.78]) { disc(c, x + w * k, y + h * 0.84, h * 0.2, BLUE); disc(c, x + w * k, y + h * 0.84, h * 0.15, WHITE); }
}

/** Paints a detailed symbol. Returns false when the shared painter should draw it. */
export function paintHero(c: C2, sym: string, v: string, w: number, h: number): boolean {
  const m = w / 2, n = h / 2;
  switch (sym) {
    case 'noEntryBox': fill(c, WHITE, 0, 0, w, h); disc(c, m, n, m * 0.93, RED); fill(c, WHITE, w * 0.17, n - h * 0.1, w * 0.66, h * 0.2); return true;
    case 'blueText': board(c, w, h, BLUE); stack(c, v.split('|'), m, h * 0.1, h * 0.9, w * 0.82, WHITE, w * 0.24); return true;
    case 'yellowPlate': board(c, w, h, YELLOW, BLACK); heavy(c, v.split('|'), w, h * 0.14, h * 0.86); return true;
    case 'timing': board(c, w, h, YELLOW, BLACK); heavy(c, ['CHANGE', 'IN', 'TRAFFIC', 'LIGHT', 'TIMING'], w, h * 0.1, h * 0.9); return true;
    case 'enforce':
      board(c, w, h, BLUE);
      fill(c, WHITE, w * 0.3, h * 0.09, w * 0.4, h * 0.17, w * 0.03); disc(c, m, h * 0.175, w * 0.08, BLUE);
      stack(c, ['Parking', 'Enforcement', 'Camera'], m, h * 0.29, h * 0.64, w * 0.84, WHITE);
      fill(c, YELLOW, w * 0.07, h * 0.67, w * 0.86, h * 0.27, w * 0.02);
      heavy(c, ['Fine up to $300', '& 3 Demerit points'], w, h * 0.69, h * 0.92, 0.78); return true;
    case 'speed': ringed(c, w); text(c, v, m, n, h * 0.5, BLACK, w * 0.6, 'center', 700, 0.8); return true;
    case 'weight': ringed(c, w); text(c, v, m, n, h * 0.36, BLACK, w * 0.62); return true;
    case 'noStop': ringed(c, w, BLUE); slash(c, w, 1); slash(c, w, -1); spanArrow(c, w, v, 0); return true;
    case 'noWait': ringed(c, w, BLUE); slash(c, w, 1); spanArrow(c, w, v, -0.05); return true;
    case 'noCross':
      ringed(c, w); c.save(); c.translate(m, n); c.scale(w * 0.29, w * 0.29); c.fillStyle = c.strokeStyle = BLACK; manWalk(c as CanvasRenderingContext2D); c.restore();
      slash(c, w, 1); return true;
    case 'arrowPlate':
      board(c, w, h, YELLOW, BLACK);
      if (v === 'B') { arrow(c, w * 0.3, n, h * 0.75, -1, BLACK); arrow(c, w * 0.7, n, h * 0.75, 1, BLACK); fill(c, BLACK, w * 0.3, n - h * 0.08, w * 0.4, h * 0.16); }
      else { const d = v === 'L' ? -1 : 1; arrow(c, m + d * w * 0.17, n, h * 0.75, d, BLACK); fill(c, BLACK, d > 0 ? w * 0.2 : m, n - h * 0.08, w * 0.3, h * 0.16); }
      return true;
    case 'wSignalBox':
      triangle(c, w, h); fill(c, BLACK, m - w * 0.065, h * 0.4, w * 0.13, h * 0.36, w * 0.02);
      [RED, '#f2a51c', '#1c9a55'].forEach((k, i) => disc(c, m, h * (0.465 + i * 0.115), w * 0.045, k)); return true;
    case 'wHeightBox':
      triangle(c, w, h);
      poly(c, [[m - w * 0.04, h * 0.4], [m + w * 0.04, h * 0.4], [m, h * 0.5]], BLACK); poly(c, [[m - w * 0.06, h * 0.79], [m + w * 0.06, h * 0.79], [m, h * 0.71]], BLACK);
      text(c, v, m, h * 0.61, h * 0.17, BLACK, w * 0.34); return true;
    case 'busLane':
      board(c, w, h, BLUE);
      bus(c, w * 0.27, h * 0.09, w * 0.46, h * 0.17);
      text(c, 'Bus Lane', m, h * 0.39, h * 0.21, WHITE, w * 0.88);
      text(c, v === 'part' ? 'Mon - Fri' : 'Mon - Sat', m, h * 0.57, h * 0.14, WHITE, w * 0.8);
      if (v === 'part') { text(c, '7.30am - 9.30am', m, h * 0.69, h * 0.1, WHITE, w * 0.86); text(c, '5.00pm - 8.00pm', m, h * 0.79, h * 0.1, WHITE, w * 0.86); }
      else text(c, '7.30am - 11pm', m, h * 0.73, h * 0.15, WHITE, w * 0.86);
      text(c, 'Except Public Holidays', m, h * 0.875, h * 0.075, WHITE, w * 0.84, 'center', 600); return true;
    case 'cctv':
      board(c, w, h, BLUE);
      c.save(); c.translate(m, h * 0.3); c.rotate(0.3); fill(c, WHITE, -w * 0.25, -h * 0.07, w * 0.45, h * 0.13, 3); poly(c, [[w * 0.2, -h * 0.04], [w * 0.3, -h * 0.08], [w * 0.3, h * 0.07], [w * 0.2, h * 0.03]], WHITE); c.restore();
      fill(c, WHITE, w * 0.3, h * 0.33, w * 0.05, h * 0.12);
      text(c, 'POLICE', m, h * 0.58, h * 0.11, WHITE, w * 0.8); text(c, 'CAMERA', m, h * 0.7, h * 0.11, WHITE, w * 0.8);
      fill(c, YELLOW, w * 0.08, h * 0.79, w * 0.84, h * 0.14); text(c, 'IN OPERATION', m, h * 0.86, h * 0.08, BLACK, w * 0.78); return true;
    case 'closure': {
      const [t, a, b, d] = v.split('|');
      board(c, w, h, YELLOW, BLACK);
      text(c, t, m, h * 0.08, h * 0.085, BLACK, w * 0.86);
      fill(c, BLACK, w * 0.06, h * 0.135, w * 0.88, h * 0.008);
      text(c, a, m, h * 0.22, h * 0.075, BLACK, w * 0.84); text(c, b, m, h * 0.3, h * 0.06, BLACK, w * 0.8, 'center', 600); text(c, d, m, h * 0.38, h * 0.075, BLACK, w * 0.84);
      for (let i = 0; i < 4; i++) { c.save(); c.translate(w * (0.2 + i * 0.2), h * 0.52); c.rotate(-Math.PI / 2); arrow(c, 0, 0, h * 0.12, 1, i < 2 ? RED : BLACK); c.restore(); }
      text(c, '11.00pm - 5.00am', m, h * 0.66, h * 0.055, RED, w * 0.84); text(c, 'Follow diversion signs', m, h * 0.73, h * 0.045, BLACK, w * 0.84, 'center', 600);
      fill(c, BLACK, w * 0.06, h * 0.79, w * 0.88, h * 0.008);
      stack(c, ['Temporary Traffic', 'Diversion Notice'], m, h * 0.82, h * 0.94, w * 0.8, BLACK); return true;
    }
    case 'parking': {
      board(c, w, h, WHITE, BLACK);
      const L = v.split('|');
      c.strokeStyle = BLACK; c.lineWidth = h * 0.07; c.lineJoin = 'miter'; c.beginPath(); c.moveTo(w * 0.17, h * 0.22); c.lineTo(w * 0.08, n); c.lineTo(w * 0.17, h * 0.78); c.stroke();
      L.forEach((s, i) => text(c, s, w * 0.22, h * (0.14 + (0.72 * (i + 0.5)) / L.length), (h * 0.66) / L.length, BLACK, w * 0.52, 'left'));
      fill(c, BLUE, w * 0.78, h * 0.3, w * 0.17, h * 0.4, h * 0.03); text(c, 'P', w * 0.865, n, h * 0.34, WHITE, w * 0.15, 'center', 700, 1); return true;
    }
    case 'place': {
      const [a, ...L] = v.split('|');
      board(c, w, h, GREEN);
      arrow(c, a === 'R' ? w * 0.86 : w * 0.13, n, Math.min(h * 0.45, w * 0.17), a === 'R' ? 1 : -1, WHITE);
      L.forEach((s, i) => text(c, s, a === 'R' ? w * 0.07 : w * 0.25, h * (0.1 + (0.8 * (i + 0.5)) / L.length), Math.min((h * 0.72) / L.length, h * 0.4), WHITE, w * 0.68, 'left'));
      return true;
    }
    case 'noThrough':
      board(c, w, h, BLUE); fill(c, WHITE, m - w * 0.07, h * 0.3, w * 0.14, h * 0.58); fill(c, WHITE, w * 0.55, h * 0.5, w * 0.3, h * 0.12); fill(c, RED, w * 0.72, h * 0.4, w * 0.13, h * 0.32); return true;
  }
  return false;
}

/** Sun fade, grime toward the lower edge, faint streaks and fixing rivets. */
export function weather(c: C2, w: number, h: number, seed: number, rivets: boolean) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  fill(c, `rgba(235,232,220,${0.04 + rnd() * 0.05})`, 0, 0, w, h);
  const g = c.createLinearGradient(0, h * 0.55, 0, h);
  g.addColorStop(0, 'rgba(70,60,45,0)'); g.addColorStop(1, 'rgba(70,60,45,0.16)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 7; i++) {
    const x = rnd() * w, len = h * (0.15 + rnd() * 0.4), q = c.createLinearGradient(0, 0, 0, len);
    q.addColorStop(0, 'rgba(60,55,45,0.10)'); q.addColorStop(1, 'rgba(60,55,45,0)');
    c.fillStyle = q; c.fillRect(x, 0, 1 + rnd() * w * 0.02, len);
  }
  for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(50,45,40,${0.03 + rnd() * 0.05})`; c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3); }
  if (rivets) for (const y of [0.26, 0.74]) { disc(c, w / 2, h * y, Math.max(1.5, w * 0.012), 'rgba(40,40,40,0.55)'); disc(c, w / 2 - 0.5, h * y - 0.5, Math.max(1, w * 0.008), '#b9bcbe'); }
}
