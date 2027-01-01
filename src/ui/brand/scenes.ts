/** Illustrated scenes for tracks and modes on a 400×240 grid. */
import type { TrackInfo } from '../core/catalog';
import { fitOutline, outlinePath } from '../core/dom';
import { cupBody } from './badges';
import { courseOf } from './course';
import { kartBody } from './karts';
import { ci, dark, el, f1, g, hashId, light, ln, mix, op, p, rc, seeded } from './paint';

let seq = 0;
const uid = () => 'sra' + (++seq).toString(36);
const grad = (id: string, stops: [number, string, number?][]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;

interface Sky { top: string; mid: string; low: string; far: string; near: string; ground: string; glow: string; lit: boolean }
function sky(h = 16.5, weather = ''): Sky {
  let s: Sky;
  if (h < 5.5 || h >= 20) s = { top: '#070F1C', mid: '#0F2340', low: '#27466A', far: '#1C3350', near: '#0D1A2B', ground: '#0A1420', glow: '#FFC56A', lit: true };
  else if (h < 8) s = { top: '#3D5277', mid: '#A07C8C', low: '#F2B48A', far: '#8A7088', near: '#4B4762', ground: '#2C3044', glow: '#FFE0B0', lit: false };
  else if (h < 17.5) s = { top: '#2F6E9E', mid: '#6FA6C4', low: '#CFE1E2', far: '#8FB0BE', near: '#4E6E78', ground: '#27434A', glow: '#FFF4D8', lit: false };
  else if (h < 19) s = { top: '#3A4E78', mid: '#C9806A', low: '#FFC27A', far: '#B07A72', near: '#5C4458', ground: '#2E2A3A', glow: '#FFE2A0', lit: false };
  else s = { top: '#141C3E', mid: '#5A3F6E', low: '#E07E62', far: '#5E4266', near: '#2A2744', ground: '#16182C', glow: '#FFB870', lit: true };
  if (weather === 'rain' || weather === 'storm' || weather === 'overcast' || weather === 'haze') {
    const k = weather === 'haze' ? 0.4 : 0.55, grey = s.lit ? '#1A222C' : '#7E8C92';
    s = { ...s, top: mix(s.top, grey, k), mid: mix(s.mid, grey, k), low: mix(s.low, grey, k), far: mix(s.far, grey, 0.3) };
  }
  return s;
}

type R = () => number;
const HZ = 150;

function towers(s: Sky, r: R, x0: number, x1: number, hmax: number, c: string, lights: boolean) {
  let d = '', w = '', x = x0;
  while (x < x1) {
    const bw = 12 + r() * 20, bh = hmax * (0.35 + r() * 0.65);
    d += `M${f1(x)} ${HZ}v${f1(-bh)}h${f1(bw)}v${f1(bh)}z`;
    if (r() < 0.3) d += `M${f1(x + bw * 0.2)} ${f1(HZ - bh)}v-6h${f1(bw * 0.6)}v6z`;
    if (lights) for (let y = HZ - bh + 6; y < HZ - 4; y += 7) for (let i = x + 3; i < x + bw - 4; i += 6) if (r() < 0.35) w += `M${f1(i)} ${f1(y)}h3v3h-3z`;
    x += bw + r() * 3;
  }
  return p(d, c) + (w ? p(w, s.glow, op(0.75)) : '');
}
const wheelOfLight = (x: number, y: number, R0: number, c: string, gl: string) => {
  let sp = '', caps = '';
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; sp += `M${x} ${y}L${f1(x + Math.cos(a) * R0)} ${f1(y + Math.sin(a) * R0)}`; caps += ci(f1(x + Math.cos(a) * R0), f1(y + Math.sin(a) * R0), 2.6, gl); }
  return ln(`M${x} ${y}L${x - 18} ${HZ}M${x} ${y}L${x + 18} ${HZ}`, c, 3) + ln(sp, gl, 0.7, op(0.5)) + `<circle cx="${x}" cy="${y}" r="${R0}" fill="none" stroke="${gl}" stroke-width="2.4"/>` + caps + ci(x, y, 5, c);
};
const triad = (x: number, k: number, c: string, s: Sky) => g(`translate(${x} ${HZ}) scale(${k})`, p('M0 0l6-70h16v70zM28 0l6-70h16v70zM56 0l6-70h16v70z', c) + p('M-14 -72h100v-6H4z', c) + p('M-14 -78l6-2h20v4z', c)
  + (s.lit ? ln('M-10 -80h92', '#FFE7B0', 2) + ln('M12 -62v56M40 -62v56M68 -62v56', s.glow, 2, 'stroke-dasharray="2 4" opacity=".7"') : ''));
const supertree = (x: number, h: number, c: string, gl: string, lit: boolean) => p(`M${x - 4} ${HZ + 4}V${HZ - h * 0.55}L${x - h * 0.38} ${HZ - h}h${h * 0.76}L${x + 4} ${HZ - h * 0.55}V${HZ + 4}z`, c)
  + el(x, HZ - h, f1(h * 0.38), f1(h * 0.09), lit ? gl : light(c, 0.2), op(0.85)) + ln(`M${x - h * 0.3} ${HZ - h + 3}L${x} ${HZ - h * 0.5}L${x + h * 0.3} ${HZ - h + 3}M${x - h * 0.12} ${HZ - h + 4}L${x} ${HZ - h * 0.5}L${x + h * 0.12} ${HZ - h + 4}`, lit ? gl : light(c, 0.35), 1.6, op(0.8));
const trees = (r: R, x0: number, x1: number, base: number, c: string, n = 8) => { let o = ''; for (let i = 0; i < n; i++) { const x = x0 + (x1 - x0) * (i / (n - 1)) + r() * 10, rad = 14 + r() * 14; o += el(f1(x), f1(base - rad * 0.5), f1(rad * 1.4), f1(rad * 0.8), c); } return o + rc(x0 - 30, base - 8, x1 - x0 + 60, 30, c); };
const shops = (s: Sky, r: R, x0: number, n: number) => {
  let o = ''; const cols = ['#C9705A', '#E2B45C', '#6FA89A', '#D98E8A', '#7C9CC0', '#E6D3B0'];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 34, c = mix(cols[Math.floor(r() * cols.length)], s.near, s.lit ? 0.6 : 0.15), t = HZ - 46 - (i % 2) * 4;
    o += p(`M${x - 3} ${t + 4}l8-14h24l8 14z`, mix('#9A4A32', s.near, s.lit ? 0.65 : 0.2)) + rc(x, t, 33, HZ - t + 6, c);
    for (let j = 0; j < 3; j++) o += rc(x + 5 + j * 9, t + 9, 6, 13, s.lit ? s.glow : dark(c, 0.45), 2) + p(`M${x + 3 + j * 10} ${HZ + 6}v-14a4 4 0 0 1 8 0v14z`, s.lit ? mix(s.glow, c, 0.3) : dark(c, 0.55));
  }
  return o;
};

export type Motif = 'lights' | 'canopy' | 'river' | 'shops' | 'hill' | 'skyline' | 'shore' | 'estate' | 'park' | 'circuit';
export function motifOf(t: { id?: string; artId?: string; area?: string; name?: string; inCity?: boolean }): Motif {
  const k = `${t.artId} ${t.id} ${t.name} ${t.area}`.toLowerCase();
  const table: [RegExp, Motif][] = [[/flyer|light|night|marina centre/, 'lights'], [/canopy|supertree|garden/, 'canopy'], [/bumboat|river|quay|kallang|basin/, 'river'], [/foot|chinatown|telok|kampong|bugis|tekka|india|deco|tiong/, 'shops'],
    [/canning|climb|hill|ridge/, 'hill'], [/skyline|leap|glide|raffles|bay|tanjong|cbd/, 'skyline'], [/shore|sentosa|beach|coast/, 'shore'], [/heartland|hdb|estate/, 'estate'], [/orchard|park|botanic/, 'park']];
  for (const [re, m] of table) if (re.test(k)) return m;
  if (t.inCity === false) return 'circuit';
  return (['skyline', 'shops', 'estate', 'river', 'park'] as Motif[])[hashId(k) % 5];
}

function motif(m: Motif, s: Sky, r: R): string {
  const green = mix('#3F7F4E', s.near, s.lit ? 0.75 : 0.35), greenF = mix('#5E9468', s.far, 0.6);
  switch (m) {
    case 'lights': return towers(s, r, -20, 200, 100, s.far, s.lit) + triad(150, 0.9, s.near, s) + wheelOfLight(320, 92, 52, s.near, s.lit ? '#8FD8FF' : light(s.near, 0.5)) + p('M60 150l-50-170h20zM380 150l20-170h20z', '#CFE8FF', op(s.lit ? 0.08 : 0));
    case 'canopy': return p(`M-10 ${HZ}C10 100 70 100 90 ${HZ}zM70 ${HZ}c14-36 70-36 84 0z`, mix(s.far, '#9FC0D8', 0.25)) + ln(`M40 112v38M20 122q-6 12-6 28M60 122q6 12 6 28`, s.near, 1.2, op(0.5))
      + ln(`M150 108q60-10 230-4`, s.glow, 2, op(0.7)) + supertree(190, 80, s.far, '#C77DFF', s.lit) + supertree(350, 96, s.far, '#FFB04A', s.lit) + supertree(270, 124, s.near, '#FF6FB0', s.lit) + supertree(130, 56, s.near, '#7FD8FF', s.lit) + trees(r, 0, 400, 158, s.near);
    case 'river': return towers(s, r, -20, 420, 110, s.far, s.lit) + shops(s, r, -6, 7) + ln(`M230 146q80-40 180 0`, s.near, 5) + ln('M230 142h190M270 130v16M310 126v20M350 128v18', s.near, 2.5);
    case 'shops': return towers(s, r, 120, 420, 120, s.far, s.lit) + towers(s, r, 250, 360, 90, mix(s.far, s.near, 0.5), s.lit) + shops(s, r, -8, 13);
    case 'hill': return towers(s, r, 240, 420, 80, s.far, s.lit) + p(`M-20 ${HZ + 10}C40 50 170 40 280 ${HZ + 10}z`, greenF) + p('M150 74V50h36v24zM156 50V38h24v12z', light(s.near, 0.5)) + p('M146 52l22-6 22 6zM153 40l15-10 15 10z', mix('#A5533A', s.near, 0.4)) + rc(156, 60, 6, 10, s.near) + rc(165, 60, 6, 10, s.near) + rc(174, 60, 6, 10, s.near)
      + trees(r, -10, 260, 130, green, 8) + trees(r, 200, 420, 158, dark(green, 0.2), 7);
    case 'skyline': return towers(s, r, -20, 260, 130, s.far, s.lit) + towers(s, r, -20, 180, 100, s.near, s.lit) + triad(270, 1.35, s.near, s) + p(`M226 ${HZ}l-12-20 14 6 2-16 10 14 8-12 2 16 14-6-12 20z`, s.near) + ln('M150 70Q230 0 330 40', s.glow, 2, 'stroke-dasharray="5 6" opacity=".8"');
    case 'shore': return p(`M-10 ${HZ}q80-50 180 0zM260 ${HZ}q70-30 160 0z`, greenF) + ln('M40 70L400 40', s.near, 1.5) + rc(200, 58, 16, 14, '#D9534A', 3) + rc(320, 48, 16, 14, '#F0B43A', 3)
      + [60, 100, 340].map((x) => ln(`M${x} ${HZ}q4-30-4-56`, s.near, 4) + p(`M${x - 4} ${HZ - 56}q-24-10-30 8 16-10 30-8 16-4 30 8-6-18-30-8-6-18-18-14 12 2 18 14 4-16 18-14-12 4-18 14z`, s.near)).join('');
    case 'estate': { let o = ''; for (const [x, h] of [[10, 90], [110, 120], [220, 100], [320, 110]]) { o += rc(x, HZ - h, 76, h, light(s.near, 0.35)) + rc(x + 30, HZ - h, 12, h, mix('#E07A5A', s.near, s.lit ? 0.6 : 0.1)); let d = ''; for (let y = HZ - h + 8; y < HZ - 12; y += 10) d += `M${x + 6} ${y}h18v4h-18zM${x + 48} ${y}h22v4h-22z`; o += p(d, s.lit ? s.glow : s.near, op(0.6)); } return o + trees(r, 0, 400, 160, green); }
    case 'park': return towers(s, r, -20, 420, 110, s.far, s.lit) + trees(r, 0, 400, 145, greenF) + trees(r, -10, 410, 162, green, 9);
    case 'circuit': return p(`M-10 ${HZ}L60 90l50 30 70-60 80 60 60-40 100 70z`, s.far) + p(`M-10 ${HZ}h120l20-36h80l20 36h200z`, s.near) + ln(`M150 114h80M160 124h60M155 134h70`, s.glow, 2, op(0.6)) + ln(`M300 ${HZ}V80h80v${HZ - 80}M300 92h80`, s.near, 5) + [320, 340, 360].map((x) => ci(x, 100, 5, '#FF6A4D')).join('');
  }
}

function backdrop(s: Sky, r: R, m: Motif, h: number, weather = '') {
  const a = uid(), b = uid();
  let o = `<defs>${grad(a, [[0, s.top], [0.55, s.mid], [1, s.low]])}${grad(b, [[0, mix(s.low, s.ground, 0.45)], [1, s.ground]])}</defs>` + rc(-400, -300, 1200, 300, s.top) + rc(-400, -10, 1200, HZ + 14, `url(#${a})`) + rc(-400, -9, 1200, 2, s.top);
  const wet = weather === 'rain' || weather === 'storm';
  if (!wet && weather !== 'overcast') {
    const y = h >= 20 || h < 5.5 ? 42 : h > 11 && h < 16 ? 36 : 104;
    o += ci(120, y, h >= 20 || h < 5.5 ? 10 : 18, s.glow, op(h >= 20 || h < 5.5 ? 0.85 : 0.95)) + ci(120, y, 40, s.glow, op(0.12));
    for (let i = 0; i < 4; i++) o += el(f1(r() * 400), f1(30 + r() * 60), f1(40 + r() * 50), f1(5 + r() * 6), mix(s.mid, '#fff', s.lit ? 0.1 : 0.5), op(0.28));
  }
  o += motif(m, s, r) + rc(-400, HZ, 1200, 120, `url(#${b})`) + rc(-400, HZ + 118, 1200, 400, s.ground);
  if (s.lit) for (let i = 0; i < 16; i++) o += rc(f1(r() * 400), f1(HZ + 6 + r() * 40), f1(10 + r() * 26), 1.6, r() < 0.3 ? '#7FD8FF' : s.glow) ;
  if (wet) { let d = ''; for (let i = 0; i < 70; i++) d += `M${f1(r() * 440)} ${f1(r() * 240)}l-5 14`; o += ln(d, '#DCEBF0', 1, op(0.4)); }
  return o;
}

const frame = (o: string) => `<svg class="sr-scene" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${o}</svg>`;

/** Illustrated scene and the true course outline as two layers, so any container shape keeps the whole course. */
export function trackScene(t: Partial<TrackInfo>, hero: boolean, over: { timeOfDay?: number; weather?: string } = {}): string {
  const h = over.timeOfDay ?? t.timeOfDay ?? 16.5, w = over.weather ?? t.weather ?? '';
  const s = sky(h, w), r = seeded(hashId(t.artId ?? t.id ?? '')), m = motifOf(t);
  const v = uid();
  const bg = backdrop(s, r, m, h, w) + `<defs>${grad(v, [[0, '#0C1B21', 0], [1, '#0C1B21', 0.75]])}</defs>` + rc(-400, HZ - 10, 1200, 110, `url(#${v})`) + p('M-400 248h1200v400H-400z', '#0C1B21', op(0.75)) + p('M-400 -300h1200v1000H-400z', '#0C1B21', op(hero ? 0.25 : 0.2));
  return frame(bg) + courseSvg(t, hero);
}

export const hasWater = (t: Partial<TrackInfo>) => (t.outline?.length ?? 0) > 1 && courseOf(t, t.layout !== 'sprint' && t.layout !== 'open').wet.some(Boolean);

/** The course outline alone. `bold` thickens it for small insets over photos; `plate` crops to the course and enlarges the arrow. */
export function courseSvg(t: Partial<TrackInfo>, hero: boolean, bold = 1, plate = false): string {
  if ((t.outline?.length ?? 0) < 2) return '';
  const closed = t.layout !== 'sprint' && t.layout !== 'open', { pts, wet } = courseOf(t, closed);
  const W = 300, H = 220, k = (hero ? 0.62 : 1) * bold;
  const f = fitOutline(pts, W, H, hero ? 30 : 26), d = outlinePath(pts, f, closed);
  const A = pts[0], Z = pts[pts.length - 1], B = pts[Math.min(pts.length - 1, Math.ceil(pts.length / 40))];
  const x = f1(f.X(A.x)), y = f1(f.Y(A.z)), ang = f1(Math.atan2(f.Y(B.z) - y, f.X(B.x) - x) * 57.3);
  let o = ln(d, '#050C10', 12 * k, op(0.5) + ` transform="translate(2 ${f1(6 * k)})"`) + ln(d, '#0C1B21', 10 * k) + ln(d, '#F3EDE1', 5 * k);
  let water = '';
  for (let i = 0; i < pts.length; i++) {
    if (!wet[i]) continue;
    let j = i; while (j + 1 < pts.length && wet[j + 1]) j++;
    const run = pts.slice(i, j + 2);
    if (closed && j === pts.length - 1) run.push(pts[0]);
    if (run.length > 1) water += outlinePath(run, f, false);
    i = j;
  }
  if (water) o += ln(water, '#2E9BE0', 5 * k) + ln(water, '#BFE6FF', 1.4 * k, `stroke-dasharray="${f1(5 * k)} ${f1(6 * k)}"`);
  if (t.layout === 'sprint') { const ex = f1(f.X(Z.x)), ey = f1(f.Y(Z.z)); o += g(`translate(${ex} ${ey}) scale(${f1((hero ? 0.75 : 1) * Math.sqrt(bold) * 10) / 10})`, ci(0, 0, 7.5, '#FF6A4D', 'stroke="#0C1B21" stroke-width="3"') + ci(0, 0, 2.5, '#F3EDE1')); }
  o += g(`translate(${x} ${y}) rotate(${ang}) scale(${plate ? 1.9 : Math.round((hero ? 0.8 : 1.1) * Math.sqrt(bold) * 100) / 100})`, p('M12 0L-8 -10l4 10-4 10z', '#FFB21E', `stroke="#0C1B21" stroke-width="${plate ? 2 : 2.6}" stroke-linejoin="round"`));
  if (plate) {
    const xs = pts.map((q) => f.X(q.x)), ys = pts.map((q) => f.Y(q.z)), m = 28;
    const x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, w = Math.max(...xs) + m - x0, hh = Math.max(...ys) + m - y0;
    return `<svg class="sr-course" viewBox="${f1(x0)} ${f1(y0)} ${f1(w)} ${f1(hh)}" data-ratio="${(w / hh).toFixed(3)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${o}</svg>`;
  }
  return `<svg class="sr-course" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${o}</svg>`;
}

const car = (id: string, a: string, x: number, y: number, k: number, extra = '') => g(`translate(${x} ${y}) scale(${k})`, kartBody(id, { a, b: '#F3EDE1', t: '#8A9298' }), extra);
const streaks = (x: number, y: number, c: string) => ln(`M${x} ${y}h70M${x + 14} ${y + 14}h46M${x + 6} ${y + 28}h90`, c, 4, op(0.5));

export const MODE_COLORS: Record<string, string> = { race: '#FFB21E', gp: '#FF6A4D', timetrial: '#4FB3E8', freeroam: '#3FBF8A', knockout: '#B07CFF' };

export function modeScene(mode: string): string {
  const r = seeded(hashId(mode));
  const c = MODE_COLORS[mode] ?? '#0FA3A0', fade = uid();
  const road = (col: string) => rc(-20, 175, 440, 100, col) + ln('M-20 176h440', c, 2, op(0.6)) + ln('M10 214h40M90 214h40M170 214h40M250 214h40M330 214h40', '#F3EDE1', 3, op(0.25));
  let o = '';
  switch (mode) {
    case 'race': { const s = sky(18.2); o = backdrop(s, r, 'skyline', 18.2) + road('#1E2230') + car('louvre', '#2F5BD0', 250, 128, 0.36) + car('channel-gt', '#C4303A', 170, 136, 0.42) + streaks(220, 160, '#FFE2A0') + car('quayside', '#FFB21E', 30, 118, 0.62); break; }
    case 'gp': { const s = sky(19.4); o = backdrop(s, r, 'lights', 19.4, '') + rc(-20, 0, 440, 260, '#1A1424').replace('/>', ' opacity=".45"/>') + p('M200 110L60 -20h60zM200 110L280 -20h60zM200 110L-20 60v40zM200 110l220-50v40z', '#FFD866', op(0.08))
      + g('translate(80 70) scale(.9)', cupBody('monsoon', '#3F7FD9')) + g('translate(212 70) scale(.9)', cupBody('kingfisher', '#1FA6C9')) + g('translate(128 40) scale(1.2)', cupBody('rain_tree', '#4E9A51')); break; }
    case 'timetrial': { const s = sky(9); o = backdrop(s, r, 'hill', 9) + road('#1A2833') + `<circle cx="300" cy="82" r="56" fill="#0C1B21" fill-opacity=".7" stroke="${c}" stroke-width="6"/>` + `<path d="M300 26a56 56 0 0 1 52 76" fill="none" stroke="#F3EDE1" stroke-width="6"/>` + rc(290, 12, 20, 12, c) + ln('M300 82l28-22M300 82l-14 16', '#F3EDE1', 5) + car('louvre', '#9AD8FF', 170, 136, 0.46, op(0.45)) + streaks(160, 168, c) + car('louvre', '#4FB3E8', 14, 136, 0.5); break; }
    case 'freeroam': { const s = sky(15); o = backdrop(s, r, 'river', 15) + rc(150, 96, 250, 18, '#D9E0E2', 6) + rc(150, 101, 250, 6, '#27434A') + rc(150, 109, 250, 2.5, '#D6483A') + rc(140, 114, 270, 6, '#6E7E80') + g('translate(60 140)', p('M0 0h80l-10 14H8z', '#8A5530') + p('M14 -12h50v12H14z', '#F3EDE1') + p('M8 -12h62l-6-6H14z', '#24503F')) + g('translate(250 20)', p('M20 60C8 44 0 34 0 22a20 20 0 0 1 40 0c0 12-8 22-20 38z', '#FFB21E', 'stroke="#0C1B21" stroke-width="3"') + ci(20, 22, 8, '#0C1B21')); break; }
    case 'knockout': { const s = sky(22); o = backdrop(s, r, 'estate', 22) + road('#141224') + rc(120, 70, 300, 54, c, 14) + rc(120, 112, 300, 10, dark(c, 0.4)) + [150, 200, 250, 300, 350].map((x) => rc(x, 82, 36, 20, '#FFE7B0', 3)).join('') + ci(134, 106, 5, '#fff') + rc(-20, 124, 440, 8, '#0B0A14') + car('channel-gt', '#F3EDE1', 40, 142, 0.5) + car('quayside', '#6A6F80', 240, 150, 0.42, op(0.45)) + ln('M220 150v90', '#FF6A4D', 5, 'stroke-dasharray="10 8"'); break; }
    default: { const s = sky(19); o = backdrop(s, r, 'skyline', 19) + road('#182024') + car('quayside', c, 110, 128, 0.56); }
  }
  o += `<defs>${grad(fade, [[0, c, 0.28], [0.6, '#0C1B21', 0], [1, '#0C1B21', 0.7]])}</defs>` + rc(-20, 0, 440, 260, `url(#${fade})`);
  return frame(o);
}

export function cityScene(h = 18.2, weather = '') {
  const s = sky(h, weather), r = seeded(42);
  let o = backdrop(s, r, 'skyline', h, weather), d = '';
  for (let i = 0; i < 60; i++) { const y = HZ + 6 + r() * r() * 70; d += `M${f1(r() * 420 - 20)} ${f1(y)}h${f1(8 + r() * 30)}`; }
  o += ln(d, s.glow, 1.6, op(0.25));
  const boat = (x: number, y: number, k: number) => g(`translate(${x} ${y}) scale(${k})`, ln('M-4 16h120', s.glow, 3, op(0.4)) + p('M0 0h70l-10 14H8z', mix('#9A5A30', s.near, s.lit ? 0.6 : 0.1)) + p('M12 -11h44v11H12z', s.lit ? s.glow : '#F3EDE1') + p('M6 -11h56l-6-6H12z', '#24503F'));
  return frame(o + boat(230, 164, 0.6) + boat(80, 190, 1.1));
}
