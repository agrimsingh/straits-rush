// Paints sign faces into the shared atlas.
import { manWalk } from './glyphs';
import { paintHero } from './hero/paint';
import { BAND, CONDENSE, HEAD, LEG_PAD, legRows, overHeight, overWidth, ROW, shieldOf, type Arrow, type Face, type Leg } from './legend';

type C2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const GREEN = '#1b6b4b', BLUE = '#24508f', BROWN = '#6e4430', WHITE = '#f1f1ec', RED = '#c8202a', BLACK = '#1a1a1a', AMBER = '#ffb41e';
const FONT = '"DIN Alternate", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';

function text(c: C2, s: string, x: number, y: number, size: number, col: string, maxW = Infinity, align: CanvasTextAlign = 'center', weight = 700) {
  c.font = `${weight} ${size}px ${FONT}`;
  c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle';
  const w = c.measureText(s).width;
  if (w > maxW) {
    c.save(); c.translate(x, y); c.scale(maxW / w, 1); c.fillText(s, 0, size * 0.04); c.restore();
  } else c.fillText(s, x, y + size * 0.04);
}
function rr(c: C2, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, r)); }
function poly(c: C2, p: number[][], fill?: string) {
  c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
}
function line(c: C2, p: number[][], w: number, col: string) {
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'butt'; c.lineJoin = 'miter';
  c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
}
function disc(c: C2, x: number, y: number, r: number, col: string) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }

const ANG: Record<string, number> = { U: 0, UR: Math.PI / 4, R: Math.PI / 2, DR: Math.PI * 0.75, D: Math.PI, DL: -Math.PI * 0.75, L: -Math.PI / 2, UL: -Math.PI / 4 };
/** Straight arrow of total length s centred at (x, y). */
function arrow(c: C2, a: Arrow | string, x: number, y: number, s: number, col = WHITE) {
  c.save(); c.translate(x, y); c.rotate(ANG[a] ?? 0); c.scale(s / 2, s / 2);
  poly(c, [[0, -1], [0.62, -0.2], [0.2, -0.2], [0.2, 1], [-0.2, 1], [-0.2, -0.2], [-0.62, -0.2]], col);
  c.restore();
}
/** Directional arrow to LTA drawing SDRE14/7/DIR6: 64 long, 38 across, shaft 12. */
function dirArrow(c: C2, a: Arrow, x: number, y: number, s: number, col: string) {
  c.save(); c.translate(x, y); c.rotate(ANG[a] ?? 0); c.scale(s / 64, s / 64);
  poly(c, [[0, -32], [19, -13], [19, 3], [6, -10], [6, 32], [-6, 32], [-6, -10], [-19, 3], [-19, -13]], col);
  c.restore();
}
/** Chevron of a confirmatory sign. */
function chevron(c: C2, dir: number, x: number, y: number, s: number, col: string) {
  c.save(); c.translate(x, y); c.scale(dir * s, s);
  poly(c, [[0.45, 0], [-0.1, -0.6], [-0.45, -0.6], [0.1, 0], [-0.45, 0.6], [-0.1, 0.6]], col);
  c.restore();
}
/** Bent turning arrow. */
function bent(c: C2, dir: number, x: number, y: number, s: number, col: string) {
  c.save(); c.translate(x, y); c.scale(dir * s / 2, s / 2);
  poly(c, [[-0.55, 1], [-0.55, -0.25], [-0.3, -0.5], [0.25, -0.5], [0.25, -0.95], [0.95, -0.32], [0.25, 0.3], [0.25, -0.14], [-0.18, -0.14], [-0.18, 1]], col);
  c.restore();
}
function motorway(c: C2, x: number, y: number, s: number, col = WHITE) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = col; c.fillRect(-0.5, -0.12, 1, 0.14);
  for (const k of [-1, 1]) {
    poly(c, [[k * 0.06, -0.5], [k * 0.14, -0.5], [k * 0.2, -0.18], [k * 0.06, -0.18]], col);
    poly(c, [[k * 0.06, 0.08], [k * 0.26, 0.08], [k * 0.42, 0.5], [k * 0.08, 0.5]], col);
  }
  c.restore();
}
function man(c: C2, x: number, y: number, s: number, col: string) {
  c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = c.strokeStyle = col; manWalk(c as CanvasRenderingContext2D); c.restore();
}
function panel(c: C2, w: number, h: number, bg: string, b: number, edge = WHITE) {
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.strokeStyle = edge; c.lineWidth = b; rr(c, b * 1.3, b * 1.3, w - b * 2.6, h - b * 2.6, b * 2); c.stroke();
}

const SIGN_FONT = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
/** Condensed sign lettering. Returns the drawn width. */
function measure(c: C2, s: string, size: number) { c.font = `700 ${size}px ${SIGN_FONT}`; return c.measureText(s).width * CONDENSE; }
function legend(c: C2, s: string, x: number, y: number, size: number, col: string, maxW: number, align: CanvasTextAlign = 'center') {
  const w = measure(c, s, size), k = Math.min(1, maxW / (w || 1));
  c.save(); c.translate(x, y); c.scale(CONDENSE * k, Math.max(0.85, Math.min(1, k * 1.15)));
  c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, 0, size * 0.05);
  c.restore();
  return w * k;
}
/** Wide, squat lane arrow pointing down. */
function laneArrow(c: C2, x: number, y: number, h: number) {
  c.save(); c.translate(x, y); c.scale(h / 2, h / 2);
  poly(c, [[-0.62, -1], [0.62, -1], [0.62, -0.1], [1.45, -0.1], [0, 1], [-1.45, -0.1], [-0.62, -0.1]], WHITE);
  c.restore();
}

/** Legend rows; consecutive expressway rows share one blue inset with a single symbol. */
function rows(c: C2, l: Leg, x0: number, cy: number, em: number, maxW: number, centre = false) {
  const n = legRows(l), pitch = ROW * em, Y = (i: number) => cy + (i - (n - 1) / 2) * pitch;
  for (let i = 0; i < l.names.length; i++) {
    const r = l.names[i];
    if (shieldOf(r) === null) { legend(c, r, centre ? x0 + maxW / 2 : x0, Y(i), em, WHITE, maxW, centre ? 'center' : 'left'); continue; }
    let j = i;
    while (j + 1 < l.names.length && shieldOf(l.names[j + 1]) !== null) j++;
    const group = l.names.slice(i, j + 1).map((q) => shieldOf(q)!);
    const fs = em * 0.94, tw = Math.max(...group.map((q) => measure(c, q, fs)));
    const w = Math.min(maxW, centre ? Math.max(tw + em * 2.4, Math.min(maxW * 0.7, tw + em * 5)) : tw + em * 2.1), h = (j - i + 1) * pitch - em * 0.08, top = Y(i) - h / 2 + ((j - i) * pitch) / 2;
    const x = centre ? x0 + (maxW - w) / 2 : x0, mid = top + h / 2;
    c.fillStyle = BLUE; rr(c, x, top, w, h, em * 0.12); c.fill();
    c.strokeStyle = WHITE; c.lineWidth = Math.max(1, em * 0.07); rr(c, x + em * 0.05, top + em * 0.05, w - em * 0.1, h - em * 0.1, em * 0.1); c.stroke();
    group.forEach((q, k) => legend(c, q, centre ? x + (w - em * 1.1) / 2 + em * 0.1 : x + em * 0.3, Y(i + k), fs, WHITE, w - em * 1.75, centre ? 'center' : 'left'));
    const sx = x + w - em * 0.72, q = em * 0.46;
    c.lineWidth = Math.max(1, em * 0.05); c.strokeStyle = WHITE; c.strokeRect(sx - q, mid - q, q * 2, q * 2);
    motorway(c, sx, mid, em * 0.66);
    i = j;
  }
}

function leg(c: C2, l: Leg, x: number, y: number, w: number, h: number, em: number, confirm = false) {
  const cy = y + h / 2, right = l.arrow === 'R' || l.arrow === 'UR';
  const pad = em * 0.5, aw = l.arrow ? em * 1.7 : 0;
  const tx = x + pad + (right ? 0 : aw), tw = w - pad * 2 - aw;
  const ax = right ? x + w - pad - em * 0.7 : x + pad + em * 0.7;
  if (confirm && l.arrow) chevron(c, right ? 1 : -1, ax, cy, Math.min(em * 1.5, h * 0.62), WHITE);
  else if (l.arrow) dirArrow(c, l.arrow, ax, cy, Math.min(em * 1.5, h * 0.75), WHITE);
  rows(c, l, tx, cy, em, tw);
}

function overLeg(c: C2, l: Leg, x: number, w: number, h: number, em: number, bg: string) {
  const band = em * BAND, top = h - band, cx = x + w / 2, tw = w - em * 0.8;
  // Each section sizes its own legend to fill the space it has.
  const units = (legRows(l) + (l.exit ? 1 : 0)) * ROW;
  const natural = Math.max(1, ...l.names.map((r) => { const q = shieldOf(r); return q === null ? measure(c, r, 100) / 100 : measure(c, q, 94) / 100 + 2.1; }));
  const e = Math.min(em * 1.5, (top - em * 0.5) / units, (tw * (tw < em * 5 ? 1.25 : 1.08)) / natural);
  const body = legRows(l) * ROW * e, head = l.exit ? ROW * e : 0, y = (top - body - head) / 2 + em * 0.05;
  if (l.exit) {
    const label = 'EXIT ' + l.exit, bw = Math.min(tw, measure(c, label, e * 0.85) + e * 0.8);
    c.fillStyle = WHITE; rr(c, cx - bw / 2, y + e * 0.05, bw, e * 1.1, e * 0.12); c.fill();
    legend(c, label, cx, y + e * 0.6, e * 0.85, bg, bw - e * 0.4);
  }
  rows(c, l, cx - tw / 2, y + head + body / 2, e, tw, true);
  c.fillStyle = WHITE; c.fillRect(x, top - em * 0.04, w, em * 0.09);
  const n = l.arrow === 'U' ? Math.max(1, Math.floor(w / (em * 5))) : 1;
  const marks = l.marks ?? Array.from({ length: n }, (_, i) => (i + 0.5) / n);
  const ay = top + band / 2 - em * 0.04;
  for (const f of marks) {
    if (l.arrow === 'U') laneArrow(c, x + w * f, ay, band * 0.6);
    else arrow(c, l.arrow, x + w * f, ay, band * (l.arrow.length > 1 ? 0.82 : 1.25));
  }
}

function paintDir(c: C2, f: Extract<Face, { k: 'dir' }>, w: number, h: number) {
  const tone = (l: Leg) => (l.tone === 'brown' ? BROWN : l.tone === 'blue' ? BLUE : GREEN);
  c.fillStyle = tone(f.legs[0]); c.fillRect(0, 0, w, h);
  const size = (l: Leg) => (f.over ? l.span ?? overWidth(l) : legRows(l) * ROW + LEG_PAD);
  const units = f.legs.reduce((s, l) => s + size(l), 0);
  const em = f.over ? h / overHeight(f.legs) : h / (units + (f.head ? HEAD : 0));
  let o = 0;
  if (f.head) {
    o = HEAD * em;
    c.fillStyle = WHITE; c.fillRect(0, 0, w, em * 1.3);
    legend(c, f.head, w / 2, em * 0.68, em * 0.9, BLACK, w - em);
    // Travel-time displays: destination, minutes and a traffic-flow bar.
    const dest = [...new Set([...f.legs.flatMap((l) => l.names).map((n) => (shieldOf(n) ?? n).replace(/ \(.*\)/, '')), 'City', 'Changi'])];
    const mins = [4, 7, 9];
    const screen = (x: number, y: number, sw: number, sh: number) => {
      c.fillStyle = '#0b0d10'; c.fillRect(x, y, sw, sh);
      c.strokeStyle = '#8fb4ea'; c.lineWidth = em * 0.08; c.strokeRect(x, y, sw, sh);
    };
    const row = (i: number, y: number, size: number) => {
      legend(c, (dest[i % dest.length] ?? '').toUpperCase(), w * 0.12, y, size, AMBER, w * 0.36, 'left');
      legend(c, `${mins[i]} min`, w * 0.72, y, size, '#5be37a', w * 0.2, 'right');
    };
    screen(w * 0.08, em * 1.55, w * 0.68, em * 0.85); row(0, em * 1.98, em * 0.6);
    screen(w * 0.08, em * 2.6, w * 0.68, em * 1.35); row(1, em * 2.98, em * 0.55); row(2, em * 3.58, em * 0.55);
    screen(w * 0.81, em * 2.85, w * 0.13, em * 0.85);
    c.fillStyle = '#5be37a'; c.fillRect(w * 0.83, em * 3.15, w * 0.09, em * 0.25);
  }
  const span = f.over ? w : h - o;
  f.legs.forEach((l, i) => {
    const len = (size(l) / units) * span;
    const [x, y, lw, lh] = f.over ? [o, 0, len, h] : [0, o, w, len];
    c.fillStyle = tone(l); c.fillRect(x, y, lw, lh);
    if (f.over) overLeg(c, l, x, lw, h, em, tone(l)); else leg(c, l, x, y, lw, lh, em, f.chevron);
    if (i || f.head) { c.fillStyle = WHITE; if (f.over) c.fillRect(x - em * 0.05, 0, em * 0.1, h - BAND * em); else c.fillRect(0, y - em * 0.05, w, em * 0.1); }
    o += len;
  });
  const b = Math.max(1.5, em * 0.1);
  c.strokeStyle = WHITE; c.lineWidth = b; rr(c, b * 1.2, b * 1.2, w - b * 2.4, h - b * 2.4, b * 2); c.stroke();
}

function ring(c: C2, w: number, bg = WHITE) { const r = w / 2; c.fillStyle = RED; c.fillRect(0, 0, w, w); disc(c, r, r, r * 0.76, bg); }
function slash(c: C2, w: number, dir = 1) { const k = w * 0.3; line(c, [[w / 2 - k * dir, w / 2 - k], [w / 2 + k * dir, w / 2 + k]], w * 0.1, RED); }
function tri(c: C2, w: number, h: number, down = false) {
  c.fillStyle = RED; c.fillRect(0, 0, w, h);
  const P = (x: number, y: number) => [x * w, (down ? 1 - y : y) * h];
  poly(c, [P(0.5, 0.24), P(0.85, 0.89), P(0.15, 0.89)], WHITE);
}
function lines(c: C2, v: string, w: number, h: number, col: string, y0 = 0) {
  const L = v.split('|'), step = (h - y0) * 0.8 / L.length, size = Math.min(step * 0.85, h * 0.4);
  L.forEach((s, i) => text(c, s, w / 2, y0 + (h - y0) / 2 + (i - (L.length - 1) / 2) * step, size, col, w * 0.86));
}

function paintSym(c: C2, sym: string, v: string, w: number, h: number) {
  const m = w / 2, n = h / 2;
  switch (sym) {
    case 'stop': {
      c.fillStyle = WHITE; c.fillRect(0, 0, w, h);
      poly(c, Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) * Math.PI / 4; return [m + Math.cos(a) * m, n + Math.sin(a) * m]; }), RED);
      text(c, 'STOP', m, n, h * 0.36, WHITE, w * 0.74); return;
    }
    case 'giveWay': tri(c, w, h, true); text(c, 'GIVE', m, h * 0.28, h * 0.14, BLACK); text(c, 'WAY', m, h * 0.43, h * 0.14, BLACK); return;
    case 'noEntry': c.fillStyle = WHITE; c.fillRect(0, 0, w, h); disc(c, m, n, m * 0.95, RED); c.fillStyle = WHITE; c.fillRect(w * 0.16, n - h * 0.1, w * 0.68, h * 0.2); return;
    case 'speed': ring(c, w); text(c, v, m, n, h * 0.5, BLACK, w * 0.62); return;
    case 'noLeft': case 'noRight': ring(c, w); bent(c, sym === 'noLeft' ? -1 : 1, m, n + h * 0.04, w * 0.5, BLACK); slash(c, w, sym === 'noLeft' ? -1 : 1); return;
    case 'noCross': ring(c, w); man(c, m, n, w * 0.3, BLACK); slash(c, w); return;
    case 'lorry': ring(c, w); c.fillStyle = BLACK; c.fillRect(w * 0.26, h * 0.36, w * 0.34, h * 0.22); c.fillRect(w * 0.62, h * 0.43, w * 0.12, h * 0.15); disc(c, w * 0.36, h * 0.62, w * 0.05, BLACK); disc(c, w * 0.65, h * 0.62, w * 0.05, BLACK); return;
    case 'noWait': if (v) { paintHero(c, sym, v, w, h); return; } ring(c, w, BLUE); slash(c, w, -1); return;
    case 'noStop': if (v) { paintHero(c, sym, v, w, h); return; } ring(c, w, BLUE); slash(c, w); slash(c, w, -1); return;
    case 'keepLeft': case 'keepRight': case 'turnLeft': case 'turnRight': case 'either':
      c.fillStyle = WHITE; c.fillRect(0, 0, w, h); disc(c, m, n, m * 0.96, BLUE);
      if (sym === 'either') { arrow(c, 'DL', m * 0.66, n * 1.08, w * 0.5); arrow(c, 'DR', m * 1.34, n * 1.08, w * 0.5); line(c, [[m, h * 0.15], [m, h * 0.5]], w * 0.1, WHITE); }
      else arrow(c, { keepLeft: 'DL', keepRight: 'DR', turnLeft: 'L', turnRight: 'R' }[sym]!, m, n, w * 0.68);
      return;
    case 'wLeft': case 'wRight': {
      tri(c, w, h); c.save(); c.translate(m, 0); c.scale(sym === 'wLeft' ? -1 : 1, 1);
      line(c, [[-w * 0.05, h * 0.84], [-w * 0.05, h * 0.66], [w * 0.07, h * 0.52]], w * 0.07, BLACK); c.restore(); return;
    }
    case 'wMerge': tri(c, w, h); line(c, [[m - w * 0.04, h * 0.85], [m - w * 0.04, h * 0.45]], w * 0.08, BLACK); line(c, [[m - w * 0.04, h * 0.6], [m + w * 0.12, h * 0.84]], w * 0.05, BLACK); return;
    case 'wRound': tri(c, w, h); c.strokeStyle = BLACK; c.lineWidth = w * 0.05; c.beginPath(); c.arc(m, h * 0.67, w * 0.1, 0.3, 5.6); c.stroke(); return;
    case 'wSignal': tri(c, w, h); c.fillStyle = BLACK; rr(c, m - w * 0.07, h * 0.42, w * 0.14, h * 0.43, 3); c.fill(); [RED, AMBER, '#1a9a50'].forEach((k, i) => disc(c, m, h * (0.5 + i * 0.135), w * 0.045, k)); return;
    case 'wPed': tri(c, w, h); man(c, m, h * 0.64, w * 0.2, BLACK); return;
    case 'wHeight': tri(c, w, h); poly(c, [[m - 0.05 * w, 0.4 * h], [m + 0.05 * w, 0.4 * h], [m, 0.52 * h]], BLACK); poly(c, [[m - 0.06 * w, 0.88 * h], [m + 0.06 * w, 0.88 * h], [m, 0.77 * h]], BLACK); text(c, v, m, h * 0.65, h * 0.2, BLACK, w * 0.4); return;
    case 'wErp': tri(c, w, h); text(c, 'R', m, h * 0.68, h * 0.42, BLACK, w * 0.4); return;
    case 'heightLimit': ring(c, w); poly(c, [[m - w * 0.09, h * 0.14], [m + w * 0.09, h * 0.14], [m, h * 0.3]], BLACK); poly(c, [[m - w * 0.09, h * 0.86], [m + w * 0.09, h * 0.86], [m, h * 0.7]], BLACK); text(c, v, m, n, h * 0.3, BLACK, w * 0.62); return;
    case 'erpAhead': panel(c, w, h, WHITE, w * 0.03, BLACK); poly(c, [[m, h * 0.1], [w * 0.84, h * 0.6], [w * 0.16, h * 0.6]], RED); poly(c, [[m, h * 0.2], [w * 0.74, h * 0.55], [w * 0.26, h * 0.55]], WHITE); text(c, 'R', m, h * 0.43, h * 0.2, BLACK); text(c, 'ERP Ahead', m, h * 0.78, h * 0.15, BLACK, w * 0.8); return;
    case 'ped': panel(c, w, h, BLUE, 2); poly(c, [[m, h * 0.1], [w * 0.92, h * 0.86], [w * 0.08, h * 0.86]], WHITE); man(c, m, h * 0.6, w * 0.24, BLACK); return;
    case 'uturn': panel(c, w, h, BLUE, 3); c.strokeStyle = WHITE; c.lineWidth = w * 0.1; c.beginPath(); c.moveTo(w * 0.34, h * 0.78); c.lineTo(w * 0.34, h * 0.42); c.arc(m, h * 0.42, w * 0.16, Math.PI, 0); c.stroke(); arrow(c, 'D', w * 0.66, h * 0.6, w * 0.4); return;
    case 'taxi': panel(c, w, h, BLUE, 3); text(c, 'TAXI', m, n, h * 0.32, WHITE, w * 0.8); return;
    case 'xway': case 'xwayEnd': panel(c, w, h, BLUE, 3); motorway(c, m, n, w * 0.7); if (sym === 'xwayEnd') slash(c, w, -1); return;
    case 'camera': panel(c, w, h, BLUE, 3); c.fillStyle = WHITE; c.fillRect(w * 0.2, h * 0.25, w * 0.6, h * 0.36); disc(c, m, h * 0.43, w * 0.12, BLUE); text(c, 'Camera', m, h * 0.76, h * 0.17, WHITE, w * 0.8); return;
    case 'pass': { const [t, a] = v.split('|'); panel(c, w, h, BLUE, 3); text(c, t, m, h * 0.3, h * 0.18, WHITE, w * 0.82); arrow(c, a, m, h * 0.65, w * 0.5); return; }
    case 'restrict': panel(c, w, h, BLUE, 3); lines(c, v, w, h, WHITE); return;
    case 'lanes': {
      panel(c, w, h, BLUE, 3); const L = v.split(','), cw = (w * 0.9) / L.length;
      L.forEach((s, i) => {
        const x = w * 0.05 + cw * (i + 0.5);
        if (i) for (let k = 0; k < 4; k++) { c.fillStyle = WHITE; c.fillRect(x - cw / 2 - 1, h * (0.12 + k * 0.2), 2.5, h * 0.12); }
        if (s.includes('U')) arrow(c, 'U', x, n, h * 0.66);
        if (s.includes('L')) bent(c, -1, x - cw * 0.12, n + h * 0.05, h * 0.5, WHITE);
        if (s.includes('R')) bent(c, 1, x + cw * 0.12, n + h * 0.05, h * 0.5, WHITE);
      });
      return;
    }
    case 'oneWay': panel(c, w, h, BLACK, 2); arrow(c, v, m, n, w * 0.8); c.fillStyle = WHITE; c.fillRect(w * 0.15, h * 0.3, w * 0.6, h * 0.4); text(c, 'ONE WAY', m, n, h * 0.32, BLACK, w * 0.55); return;
    case 'chevron': c.fillStyle = '#e8b820'; c.fillRect(0, 0, w, h); line(c, [[w * 0.7, h * 0.2], [w * 0.3, n], [w * 0.7, h * 0.8]], w * 0.22, BLACK); return;
    case 'marker': c.fillStyle = WHITE; c.fillRect(0, 0, w, h); for (let k = -1; k < 5; k++) { const y = k * h / 4, d = (v === 'R' ? -1 : 1) * h / 8; poly(c, [[0, y], [w, y + d], [w, y + d + h / 8], [0, y + h / 8]], BLACK); } return;
    case 'busFull': case 'busPart': {
      const full = sym === 'busFull'; panel(c, w, h, BLUE, 3);
      c.fillStyle = WHITE; rr(c, w * 0.38, h * 0.1, w * 0.4, h * 0.32, 6); c.fill(); c.fillStyle = BLUE; c.fillRect(w * 0.43, h * 0.15, w * 0.3, h * 0.12);
      c.fillStyle = full ? RED : AMBER; c.fillRect(w * 0.2, h * 0.08, w * 0.06, h * 0.38);
      text(c, 'Bus Lane', m, h * 0.57, h * 0.13, WHITE, w * 0.84);
      text(c, 'Mon - Fri', m, h * 0.72, h * 0.09, WHITE, w * 0.8);
      text(c, full ? '7.30am - 11pm' : '7.30-9.30am, 5-8pm', m, h * 0.84, h * 0.09, WHITE, w * 0.84); return;
    }
    case 'school': panel(c, w, h, '#d6e02a', 3, BLACK); man(c, m, h * 0.32, w * 0.25, BLACK); lines(c, v.replace(' ', '|'), w, h, BLACK, h * 0.5); return;
    case 'mrt': { const [d, a] = v.split('|'); panel(c, w, h, '#20232a', 2); text(c, 'MRT ' + d, w * 0.4, n, h * 0.36, WHITE, w * 0.62); arrow(c, a, w * 0.84, n, h * 0.45); return; }
    case 'timing': case 'yellowPlate': paintHero(c, sym, v, w, h); return;
    case 'arrowPlate': panel(c, w, h, '#e6c23a', 2, BLACK); arrow(c, 'L', w * 0.3, n, h * 0.8, BLACK); arrow(c, 'R', w * 0.7, n, h * 0.8, BLACK); return;
    case 'weight': ring(c, w); text(c, v, m, n, h * 0.34, BLACK, w * 0.62); return;
    case 'notice': panel(c, w, h, WHITE, 3, RED); lines(c, v, w, h, BLACK); return;
    default: panel(c, w, h, WHITE, 2, BLACK); lines(c, v, w, h, BLACK);
  }
}

export function paintFace(c: C2, f: Face, w: number, h: number) {
  switch (f.k) {
    case 'dir': paintDir(c, f, w, h); break;
    case 'name':
      panel(c, w, h, GREEN, Math.max(2, h * 0.05));
      if (f.alt) { text(c, f.text, w / 2, h * 0.33, h * 0.4, WHITE, w * 0.88); text(c, f.alt, w / 2, h * 0.71, h * 0.3, WHITE, w * 0.88, 'center', 500); }
      else text(c, f.text, w / 2, h / 2, h * 0.62, WHITE, w * 0.88);
      break;
    case 'sym': {
      const v = f.v ?? '';
      if (v === 'h' || v.startsWith('h:')) { const u = v.slice(2); if (!paintHero(c, f.sym, u, w, h)) paintSym(c, f.sym, u, w, h); }
      else paintSym(c, f.sym, v, w, h);
      break;
    }
    case 'vms': {
      c.fillStyle = '#101112'; c.fillRect(0, 0, w, h);
      const step = (h * 0.86) / f.rows.length;
      f.rows.forEach((r, i) => {
        const y = h * 0.07 + step * (i + 0.5);
        text(c, r.toUpperCase(), w * 0.06, y, step * 0.7, AMBER, w * 0.62, 'left');
        c.fillStyle = '#3ddc5a'; c.fillRect(w * 0.74, y - step * 0.14, w * 0.2, step * 0.28);
      });
      break;
    }
    case 'erp': {
      c.fillStyle = '#1f4f9a'; c.fillRect(0, 0, w, h);
      const size = h * 0.98;
      c.font = `900 ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
      const tw = c.measureText('ERP').width;
      c.save(); c.translate(w / 2, h / 2); c.scale((w * 0.74) / tw, 1);
      c.fillStyle = c.strokeStyle = WHITE; c.lineWidth = size * 0.05; c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.strokeText('ERP', 0, size * 0.06); c.fillText('ERP', 0, size * 0.06);
      c.restore();
      break;
    }
    case 'erpLed': {
      c.fillStyle = '#0c0d10'; c.fillRect(0, 0, w, h);
      if (f.top) { c.fillStyle = '#1b1d22'; for (let x = h; x < w; x += w / 6) c.fillRect(x, 0, Math.max(1, h * 0.06), h); break; }
      c.fillStyle = '#1f4f9a'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) { c.fillStyle = '#0c0d10'; c.fillRect(w * (0.04 + i * 0.32), h * 0.18, w * 0.28, h * 0.64); }
      break;
    }
  }
}
