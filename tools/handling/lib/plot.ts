// Dependency-free SVG dashboard.
import { fmt, fmtValue, isScored, summarise, type SeriesFile } from './report';
import type { Metric, Pt, Series } from './suite';
import { WALL_FLOOR } from './traversal-fixtures';

const C = {
  bg: '#f4f5f7', panel: '#ffffff', ink: '#1c2330', mute: '#6b7484', grid: '#e6e9ee', axis: '#9aa2b1',
  target: '#2f9e62', band: '#2f9e62', fail: '#d6403a', miss: '#c98a06',
  s: ['#2563eb', '#e8710a', '#a13fc9', '#0e9aa7', '#d6407a', '#5b6b2f'],
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n1 = (v: number) => (Math.round(v * 10) / 10).toString();

function text(x: number, y: number, s: string, o: { size?: number; fill?: string; anchor?: string; bold?: boolean; rot?: number } = {}): string {
  return `<text x="${n1(x)}" y="${n1(y)}" font-size="${o.size ?? 13}" fill="${o.fill ?? C.ink}" text-anchor="${o.anchor ?? 'start'}"${o.bold ? ' font-weight="bold"' : ''}${o.rot ? ` transform="rotate(${o.rot} ${n1(x)} ${n1(y)})"` : ''}>${esc(s)}</text>`;
}
const line = (x0: number, y0: number, x1: number, y1: number, stroke: string, w = 1, dash = '') =>
  `<line x1="${n1(x0)}" y1="${n1(y0)}" x2="${n1(x1)}" y2="${n1(y1)}" stroke="${stroke}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, op = 1, rx = 0) =>
  `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(Math.max(0, w))}" height="${n1(Math.max(0, h))}" fill="${fill}" fill-opacity="${op}" rx="${rx}"/>`;
const poly = (pts: Pt[], stroke: string, w = 2.2, dash = '', op = 1) =>
  pts.length ? `<polyline fill="none" stroke="${stroke}" stroke-width="${w}" stroke-opacity="${op}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''} points="${pts.map(([x, y]) => `${n1(x)},${n1(y)}`).join(' ')}"/>` : '';
const area = (pts: Pt[], fill: string, op = 0.18) =>
  `<polygon fill="${fill}" fill-opacity="${op}" points="${pts.map(([x, y]) => `${n1(x)},${n1(y)}`).join(' ')}"/>`;
const dot = (x: number, y: number, fill: string, r = 4.5) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r}" fill="${fill}"/>`;

function niceTicks(lo: number, hi: number, n = 6): number[] {
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

type Domain = [number, number];
let clipId = 0;

class Chart {
  out: string[] = [];
  x0: number; y0: number; w: number; h: number;
  private id = `c${clipId++}`;
  constructor(box: [number, number, number, number], readonly xd: Domain, readonly yd: Domain, xl: string, yl: string) {
    this.x0 = box[0] + 58; this.y0 = box[1] + 58; this.w = box[2] - 78; this.h = box[3] - 108;
    this.out.push(`<clipPath id="${this.id}"><rect x="${this.x0}" y="${this.y0}" width="${this.w}" height="${this.h}"/></clipPath>`);
    for (const t of niceTicks(...xd)) this.out.push(line(this.X(t), this.y0, this.X(t), this.y0 + this.h, C.grid), text(this.X(t), this.y0 + this.h + 18, fmt(t), { fill: C.mute, anchor: 'middle', size: 12 }));
    for (const t of niceTicks(...yd, 4)) this.out.push(line(this.x0, this.Y(t), this.x0 + this.w, this.Y(t), C.grid), text(this.x0 - 8, this.Y(t) + 4, fmt(t), { fill: C.mute, anchor: 'end', size: 12 }));
    this.out.push(line(this.x0, this.y0 + this.h, this.x0 + this.w, this.y0 + this.h, C.axis), line(this.x0, this.y0, this.x0, this.y0 + this.h, C.axis));
    this.out.push(text(this.x0 + this.w / 2, this.y0 + this.h + 38, xl, { fill: C.mute, anchor: 'middle' }));
    this.out.push(text(box[0] + 16, this.y0 + this.h / 2, yl, { fill: C.mute, anchor: 'middle', rot: -90 }));
  }
  X = (v: number) => this.x0 + ((v - this.xd[0]) / (this.xd[1] - this.xd[0])) * this.w;
  Y = (v: number) => this.y0 + this.h - ((v - this.yd[0]) / (this.yd[1] - this.yd[0])) * this.h;
  P = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [this.X(x), this.Y(y)]);
  add(...s: string[]) { this.out.push(`<g clip-path="url(#${this.id})">${s.join('')}</g>`); }
  band(pts: Pt[], tol: number) {
    this.add(area(this.P([...pts.map(([x, y]): Pt => [x, y + tol]), ...pts.map(([x, y]): Pt => [x, y - tol]).reverse()]), C.band, 0.16),
      poly(this.P(pts), C.target, 1.2, '3 3', 0.9));
  }
  hband(v: number, tol: number, a = this.xd[0], b = this.xd[1]) {
    this.add(rect(this.X(a), this.Y(v + tol), this.X(b) - this.X(a), this.Y(v - tol) - this.Y(v + tol), C.band, 0.16), line(this.X(a), this.Y(v), this.X(b), this.Y(v), C.target, 1.2, '3 3'));
  }
  vband(v: number, tol: number, a = this.yd[0], b = this.yd[1]) {
    this.add(rect(this.X(v - tol), this.Y(b), this.X(v + tol) - this.X(v - tol), this.Y(a) - this.Y(b), C.band, 0.18), line(this.X(v), this.Y(a), this.X(v), this.Y(b), C.target, 1.2, '3 3'));
  }
  hseg(v: number, x: number, tol: number) {
    this.add(rect(this.X(x - tol), this.Y(v) - 6, this.X(x + tol) - this.X(x - tol), 12, C.band, 0.35, 2));
  }
  render() { return this.out.join(''); }
}

function legend(x: number, y: number, items: [string, string][]): string {
  let cx = x;
  return items.map(([label, col]) => {
    const s = rect(cx, y - 9, 14, 9, col, 1, 2) + text(cx + 19, y, label, { size: 12, fill: C.ink });
    cx += 34 + label.length * 6.6;
    return s;
  }).join('');
}

export function dashboard(run: SeriesFile, cmp?: SeriesFile): { svg: string; width: number; height: number } {
  clipId = 0;
  const W = 1600;
  const M = 16;
  const M1 = new Map(run.metrics.map((m) => [m.key, m]));
  const S: Series = run.series;
  const get = (s: Series | undefined, k: string): Pt[] => s?.[k] ?? [];
  const tgt = (k: string): number | null => { const v = M1.get(k)?.target; return typeof v === 'number' ? v : null; };
  const lst = (k: string): number[] => { const v = M1.get(k)?.target; return Array.isArray(v) ? (v as number[]) : []; };
  const tol = (k: string) => M1.get(k)?.tol ?? 0;
  const meas = (k: string) => { const m = M1.get(k); return m ? fmtValue(m.measured, m, true) : '–'; };
  const body: string[] = [];

  const both = (c: Chart, k: string, col: string, tf = (p: Pt[]) => p) => {
    if (cmp) c.add(poly(c.P(tf(get(cmp.series, k))), col, 1.8, '7 5', 0.75));
    c.add(poly(c.P(tf(get(S, k))), col, 2.6));
  };
  const extent = (keys: string[], i: 0 | 1, f: (a: number, b: number) => number, init: number) =>
    keys.flatMap((k) => [...get(S, k), ...get(cmp?.series, k)]).reduce((a, p) => f(a, p[i]), init);

  const c0 = summarise(run.metrics);
  body.push(text(M + 4, 40, `Handling evaluation · ${run.label}`, { size: 26, bold: true }));
  body.push(text(M + 4, 66, `${c0.pass} within tolerance   ·   ${c0.fail} out of tolerance   ·   ${c0.missing} not measurable   ·   ${c0.pending} awaiting Stage B`, { size: 15, fill: C.mute }));
  body.push(legend(W - 560, 40, [['measured', C.s[0]], ['target ± tolerance', C.target], ['out of tolerance', C.fail]]));
  if (cmp) body.push(poly([[W - 560, 61], [W - 530, 61]], C.s[0], 2, '7 5'), text(W - 522, 66, `dashed: ${cmp.label}`, { size: 13 }));

  const PW = (W - 4 * M) / 3;
  const PH = 390;
  const top0 = 84;
  const panel = (col: number, row: number, title: string, note: string, span = 1): [number, number, number, number] => {
    const b: [number, number, number, number] = [M + col * (PW + M), top0 + row * (PH + M), PW * span + M * (span - 1), PH];
    body.push(rect(...b, C.panel, 1, 8), text(b[0] + 16, b[1] + 26, title, { size: 17, bold: true }), text(b[0] + b[2] - 16, b[1] + 26, note, { size: 12, fill: C.mute, anchor: 'end' }));
    return b;
  };
  const leg = (b: number[], items: [string, string][]) => body.push(legend(b[0] + 16, b[1] + 47, items));
  const inner = (b: [number, number, number, number]): [number, number, number, number] => [b[0], b[1] + 6, b[2], b[3] - 6];

  { // acceleration
    const b = panel(0, 0, 'Acceleration', `t50 ${meas('accel.t50')} s · t90 ${meas('accel.t90')} s`);
    leg(b, [['measured', C.s[0]], ['target curve', C.target]]);
    const cv = (M1.get('accel.curve')?.target ?? []) as Pt[];
    const c = new Chart(inner(b), [0, Math.max(6, cv.at(-1)?.[0] ?? 0)], [0, 1.05], 'time from standstill (s)', 'fraction of top speed');
    if (cv.length) c.band(cv, tol('accel.curve'));
    both(c, 'accel', C.s[0]);
    for (const [k, f] of [['accel.t50', 0.5], ['accel.t90', 0.9]] as const) {
      const v = M1.get(k)?.measured;
      if (typeof v === 'number') c.add(dot(c.X(v), c.Y(f), C.s[0]));
    }
    body.push(c.render());
  }
  { // boost
    const b = panel(1, 0, 'Boost profiles', `${meas('boost.duration')} s`);
    const keys: [string, string, string][] = [['boost.tier1', 'tier 1', C.s[0]], ['boost.tier2', 'tier 2', C.s[1]], ['boost.tier3', 'tier 3', C.s[2]], ['boost.item', 'item', C.s[3]]];
    if (get(S, 'boost.pad').length) keys.push(['boost.pad', 'pad', C.s[4]]);
    leg(b, keys.map(([, l, col]) => [l, col]));
    const ks = keys.map((k) => k[0]);
    const c = new Chart(inner(b), [0, Math.max(4, extent(ks, 0, Math.max, 0))], [Math.min(0.95, extent(ks, 1, Math.min, 1)), extent(ks, 1, Math.max, 1.3) + 0.03], 'time since boost start (s)', 'fraction of top speed');
    const mult = lst('boost.multiplier');
    lst('boost.duration').forEach((d, i) => {
      const m = mult[i] ?? mult[0];
      if (m === undefined) return;
      c.hband(m, tol('boost.multiplier'), 0, d);
      c.add(line(c.X(d), c.Y(m - 0.03), c.X(d), c.Y(m + 0.05), keys[i]?.[2] ?? C.target, 2, '2 3'));
    });
    [...keys].reverse().forEach(([k, , col]) => both(c, k, col));
    body.push(c.render());
  }
  { // arcs
    const b = panel(2, 0, 'Turn arcs from above', '4 s, from a settled turn');
    const keys: [string, string, string, string][] = [['arc.grip', 'grip', C.s[5], 'turn.gripRadius'], ['arc.outer', 'wide', C.s[3], 'drift.outerRadius'],
      ['arc.neutral', 'neutral', C.s[1], 'drift.neutralRadius'], ['arc.soft', 'soft', C.s[4], 'drift.softRadius'], ['arc.inner', 'tight', C.s[2], 'drift.innerRadius']];
    leg(b, keys.map(([, l, col]) => [l, col]));
    const ks = keys.map((k) => k[0]);
    const left = Math.max(50, extent(ks, 0, Math.max, 0)) + 4;
    const fwd = Math.max(60, extent(ks, 1, Math.max, 0)) + 4;
    const back = Math.min(-4, extent(ks, 1, Math.min, 0) - 3);
    const ib = inner(b);
    const aspect = (ib[2] - 78) / (ib[3] - 108);
    let w = left + 8;
    let h = fwd - back;
    if (w / h < aspect) w = h * aspect; else h = w / aspect;
    const xc = 4 - left / 2;
    const c = new Chart(ib, [xc - w / 2, xc + w / 2], [back, back + h], 'x (m); karts start at the origin heading up', 'forward (m)');
    const speed = (M1.get('speed.top')?.measured as number) || 28;
    for (const [, , , rk] of keys) {
      const r = tgt(rk);
      if (r) c.add(poly(c.P(Array.from({ length: 60 }, (_, i): Pt => { const a = ((4 * speed) / r) * (i / 59); return [-r * (1 - Math.cos(a)), r * Math.sin(a)]; })), C.target, 1.4, '3 4', 0.8));
    }
    for (const [k, , col] of keys) both(c, k, col, (p) => p.map(([l, f]): Pt => [-l, f]));
    body.push(c.render());
  }
  { // charge
    const b = panel(0, 1, 'Drift charge', `slow scale ${meas('boost.slowChargeScale')}`);
    leg(b, [['fast (into turn)', C.s[1]], ['slow (neutral)', C.s[0]]]);
    const ks = ['charge.fast', 'charge.slow'];
    const th = lst('boost.chargeTime');
    const c = new Chart(inner(b), [-1.2, extent(ks, 0, Math.max, 7) + 0.4], [0, Math.max(3, ...th, 0) + 0.3], 'time since drift start (s)', 'charge');
    for (const k of ['boost.chargeTime', 'boost.slowChargeTime']) lst(k).forEach((t, i) => th[i] !== undefined && c.hseg(th[i], t, tol(k)));
    th.forEach((v, i) => c.add(line(c.x0, c.Y(v), c.x0 + c.w, c.Y(v), C.axis, 1, '2 4'), text(c.x0 + 6, c.Y(v) - 6, `tier ${i + 1}`, { size: 12, fill: C.mute })));
    both(c, 'charge.fast', C.s[1]);
    both(c, 'charge.slow', C.s[0]);
    for (const [k, col] of [['chargeMarks.fast', C.s[1]], ['chargeMarks.slow', C.s[0]]])
      for (const [t, l] of get(S, k)) c.add(dot(c.X(t), c.Y(th[l - 1] ?? l), col));
    body.push(c.render());
  }
  { // launch
    const b = panel(1, 1, 'Launch window', `best ${meas('start.bestPressBeforeGo')} s · stall ${meas('start.stallDuration')} s`);
    leg(b, [['boost length', C.s[0]], ['stall', C.fail]]);
    const maxT = tgt('start.maxBoostDuration') ?? 1;
    const c = new Chart(inner(b), [-3, 0], [-0.5, Math.ceil((Math.max(maxT + tol('start.maxBoostDuration'), extent(['launch'], 1, Math.max, 0)) + 0.05) * 2) / 2], 'throttle press relative to GO (s)', 'boost duration (s)');
    const best = tgt('start.bestPressBeforeGo');
    const st = tgt('start.stallBeforeGo');
    const late = tgt('start.latestBoostBeforeGo');
    if (best !== null) {
      const bx = tol('start.bestPressBeforeGo');
      const by = tol('start.maxBoostDuration');
      c.add(rect(c.X(-best - bx), c.Y(maxT + by), c.X(bx) - c.X(-bx), c.Y(-by) - c.Y(by), C.band, 0.2), dot(c.X(-best), c.Y(maxT), C.target, 3.5));
    }
    for (const [v, k, l] of [[st, 'start.stallBeforeGo', 'stall'], [late, 'start.latestBoostBeforeGo', 'latest']] as const) {
      if (v === null) continue;
      c.vband(-v, tol(k));
      c.add(text(c.X(-v) + 5, c.Y(-0.3), l, { size: 12, fill: C.target }));
    }
    const lp = get(S, 'launch').map(([x, y]): Pt => [-x, y]);
    const stalled = lp.filter((p) => p[1] < 0);
    if (stalled.length) c.add(rect(c.x0, c.Y(0), c.X(Math.max(...stalled.map((p) => p[0]))) - c.x0, c.Y(-0.4) - c.Y(0), C.fail, 0.55));
    both(c, 'launch', C.s[0], (p) => p.filter((q) => q[1] >= 0).map(([x, y]): Pt => [-x, y]));
    body.push(c.render());
  }
  { // off-road
    const b = panel(2, 1, 'Off-road', meas('offroad.speed'));
    const keys: [string, string, string][] = [['offroad.dirt', 'dirt', C.s[1]], ['offroad.grass', 'grass', C.s[5]], ['offroad.sand', 'sand', C.s[4]], ['offroad.boost', 'grass + item', C.s[3]]];
    leg(b, keys.map(([, l, col]) => [l, col]));
    const c = new Chart(inner(b), [0, 3.5], [0.1, extent(['offroad.boost'], 1, Math.max, 1.1) + 0.05], 'time on surface (s)', 'fraction of top speed');
    lst('offroad.speed').forEach((v, i) => {
      if (!keys[i]) return;
      const [x, d] = [1.3 + i * 0.7, tol('offroad.speed')];
      c.hband(v, d, x, x + 0.6);
      c.add(line(c.X(x), c.Y(v), c.X(x + 0.6), c.Y(v), keys[i][2], 1.6, '4 4'));
    });
    for (const [k, , col] of keys) both(c, k, col);
    body.push(c.render());
  }
  { // walls
    const b = panel(0, 2, 'Wall impact', `loss ${meas('collision.wallGlancingLoss')} → ${meas('collision.wallHeadOnLoss')}`);
    leg(b, [['speed lost on impact', C.s[0]], ['targets', C.target]]);
    const c = new Chart(inner(b), [0, 92], [0, 1], 'angle between travel and wall (deg)', 'fraction of speed lost');
    const g = tgt('collision.wallGlancingLoss');
    const h = tgt('collision.wallHeadOnLoss');
    if (g !== null) c.hband(g, tol('collision.wallGlancingLoss'), 0, 25);
    if (h !== null) c.hband(h, tol('collision.wallHeadOnLoss'), tgt('collision.headOnAngle') ?? 82, 92);
    both(c, 'wallLoss', C.s[0]);
    body.push(c.render());
  }
  { // deviation overview
    const b = panel(1, 2, 'Deviation from target', 'each dot is one metric: (measured − target) / tolerance; shaded band passes', 2);
    const ms = run.metrics.filter(isScored);
    const x0 = b[0] + 130;
    const x1 = b[0] + b[2] - 30;
    const groups = [...new Set(ms.map((m) => m.suite))];
    const R = 2.5;
    const X = (v: number) => x0 + ((Math.max(-R, Math.min(R, v)) + R) / (2 * R)) * (x1 - x0);
    const y0 = b[1] + 50;
    const gh = (PH - 100) / Math.max(1, groups.length);
    body.push(rect(X(-1), y0 - 6, X(1) - X(-1), gh * groups.length + 4, C.band, 0.14), line(X(0), y0 - 6, X(0), y0 + gh * groups.length - 2, C.target, 1.2));
    for (const t of [-2, -1, 0, 1, 2]) body.push(text(X(t), b[1] + PH - 30, `${t > 0 ? '+' : ''}${t}×`, { anchor: 'middle', size: 12, fill: C.mute }));
    const dev = (m: Metric) => (m.error! < 0 ? -1 : 1) * Math.max(1e-9, m.score!);
    groups.forEach((g, i) => {
      const y = y0 + gh * (i + 0.5);
      body.push(text(x0 - 14, y + 5, g, { anchor: 'end', size: 14 }), line(x0, y, x1, y, C.grid));
      if (cmp) for (const m of cmp.metrics) if (m.suite === g && m.score !== null) body.push(`<circle cx="${n1(X(dev(m)))}" cy="${n1(y + 9)}" r="4" fill="none" stroke="${C.mute}" stroke-width="1.5"/>`);
      let nf = 0;
      const failures = ms.filter((m) => m.suite === g && m.status === 'fail').length;
      for (const m of ms) {
        if (m.suite !== g || m.score === null) continue;
        const col = m.status === 'fail' ? C.fail : m.confidence === 'low' ? '#8fb0ec' : C.s[0];
        body.push(`<circle cx="${n1(X(dev(m)))}" cy="${n1(y)}" r="6" fill="${col}" fill-opacity="0.85" stroke="#fff"/>`);
        if (m.status !== 'fail') continue;
        const i2 = nf++;
        const dense = groups.length > 9;
        const name = dense ? m.key.slice(m.key.indexOf('.') + 1) : m.key;
        if (i2 === 0 || (!dense && i2 < 2)) {
          const right = dense ? m.error! > 0 && dev(m) < 1.6 : m.error! < 0;
          const dy = dense ? 4 : i2 ? 14 : -9;
          body.push(text(X(dev(m)) + (right ? 10 : -10), y + dy, name + (dense && failures > 1 ? ` +${failures - 1}` : ''), { size: 12, fill: C.fail, anchor: right ? 'start' : 'end' }));
        }
      }
    });
    body.push(legend(x0, b[1] + PH - 10, [['high / medium confidence', C.s[0]], ['low confidence', '#8fb0ec'], ['out of tolerance', C.fail]]));
  }

  // traversal row, only when those suites ran
  let used = 3;
  const dots = (c: Chart, k: string, col: string) => get(S, k).forEach(([x, y]) => c.add(dot(c.X(x), c.Y(y), col)));
  if (['glide.neutral', 'moveCharge.jump', 'moveCharge.rail', 'moveCharge.wall'].some((k) => S[k])) {
    used = 4;
    let col = 0;
    if (S['glide.neutral']) {
      const b = panel(col++, 3, 'Glide from a 25 m drop', `ratio ${meas('glide.ratio')} · ${meas('glide.speed')}× speed`);
      const keys: [string, string, string][] = [['glide.climb', 'climb', C.s[3]], ['glide.neutral', 'neutral', C.s[0]], ['glide.dive', 'dive', C.s[1]]];
      leg(b, keys.map(([, l, c]) => [l, c]));
      const ks = keys.map((k) => k[0]);
      const c = new Chart(inner(b), [0, extent(ks, 0, Math.max, 100) + 5], [0, extent(ks, 1, Math.max, 25) + 2], 'distance past the lip (m)', 'height (m)');
      const ratio = tgt('glide.ratio');
      if (ratio) {
        const d = tol('glide.ratio');
        c.add(area(c.P([[0, 25], [25 * (ratio - d), 0], [25 * (ratio + d), 0]]), C.band, 0.14), poly(c.P([[0, 25], [25 * ratio, 0]]), C.target, 1.2, '3 3'));
      }
      for (const [k, , cc] of keys) both(c, k, cc);
      body.push(c.render());
    }
    {
      const b = panel(col++, 3, 'Traversal charge tiers', 'dots mark each tier');
      const keys: [string, string, string, string][] = [['moveCharge.jump', 'charge jump', C.s[1], 'chargeJump.chargeTime'], ['moveCharge.rail', 'rail', C.s[0], 'rail.chargeTime'], ['moveCharge.wall', 'wall ride', C.s[2], 'wall.chargeTime']];
      leg(b, keys.filter((k) => S[k[0]]).map(([, l, c]) => [l, c]));
      const ks = keys.map((k) => k[0]);
      const c = new Chart(inner(b), [0, extent(ks, 0, Math.max, 3.5) + 0.5], [0, 3.3], 'time (s)', 'tier');
      for (const [k, , cc, tk] of keys) {
        if (!S[k]) continue;
        lst(tk).forEach((t, i) => c.hseg(i + 1, t, tol(tk)));
        both(c, k, cc);
        dots(c, k, cc);
      }
      body.push(c.render());
    }
    if (S['jump.tier1'] || S['wallRide.side']) {
      const b = panel(col++, 3, 'Jumps and wall ride, side view', `wall ride ${meas('wall.maxDuration')} s`);
      const keys: [string, string, string][] = [['jump.tier1', 'jump tier 1', C.s[1]], ['jump.tier3', 'jump tier 3', C.s[4]], ['wallRide.side', 'wall ride', C.s[2]]];
      leg(b, keys.filter((k) => S[k[0]]).map(([, l, c]) => [l, c]));
      // The wall fixture's floor sits 3 m below its approach.
      const tf = (k: string) => (p: Pt[]): Pt[] => (k === 'wallRide.side' ? p.map(([x, y]) => [x, y + -WALL_FLOOR]) : p);
      const wpts = tf('wallRide.side')([...get(S, 'wallRide.side'), ...get(cmp?.series, 'wallRide.side')]);
      const c = new Chart(inner(b), [0, Math.max(40, ...wpts.map((p) => p[0]))], [0, Math.max(4, extent(['jump.tier1', 'jump.tier3'], 1, Math.max, 0), ...wpts.map((p) => p[1])) + 0.5], 'distance (m)', 'height above floor (m)');
      const h = tgt('chargeJump.height');
      if (h !== null && S['jump.tier1']) c.hband(h, tol('chargeJump.height'), 0, get(S, 'jump.tier1').at(-1)![0]);
      for (const [k, , cc] of keys) both(c, k, cc, tf(k));
      body.push(c.render());
    }
  }

  // metrics table
  const ms = run.metrics.filter(isScored);
  const cols = 2;
  const rows = Math.ceil(ms.length / cols);
  const RH = 20;
  const ty = top0 + used * (PH + M);
  const th = rows * RH + 84;
  body.push(rect(M, ty, W - 2 * M, th, C.panel, 1, 8), text(M + 16, ty + 28, 'Metrics', { size: 17, bold: true }),
    text(M + 100, ty + 28, 'bold names are high confidence, italic grey names are low confidence' + (ms.some((m) => m.override) ? ', * is an intentional override' : ''), { size: 12, fill: C.mute }));
  const cw = (W - 2 * M - 20) / cols;
  const other = new Map(cmp?.metrics.map((m) => [m.key, m]));
  ms.forEach((m, i) => {
    const x = M + 20 + Math.floor(i / rows) * cw;
    const y = ty + 76 + (i % rows) * RH;
    if (i % rows === 0) {
      body.push(text(x + 14, ty + 54, 'metric', { size: 12, fill: C.mute }), text(x + 420, ty + 54, 'measured', { size: 12, fill: C.mute, anchor: 'end' }),
        text(x + 590, ty + 54, cmp ? 'compare' : 'target', { size: 12, fill: C.mute, anchor: 'end' }), text(x + 610, ty + 54, '±tol', { size: 12, fill: C.mute }),
        text(x + 660, ty + 54, 'unit', { size: 12, fill: C.mute }));
    }
    const col = m.status === 'pass' ? C.target : m.status === 'fail' ? C.fail : C.miss;
    if (m.status !== 'pass') body.push(rect(x - 6, y - 14, cw - 8, RH, col, 0.12, 3));
    else if (i % 2) body.push(rect(x - 6, y - 14, cw - 8, RH, C.bg, 0.8, 3));
    const o = other.get(m.key);
    const nameStyle = m.confidence === 'high' ? 'font-weight="bold"' : m.confidence === 'low' ? 'font-style="italic"' : '';
    body.push(dot(x + 3, y - 4, col, 4),
      `<text x="${n1(x + 14)}" y="${n1(y)}" font-size="13" fill="${m.confidence === 'low' ? '#596273' : C.ink}" ${nameStyle}>${esc(m.key + (m.override ? ' *' : ''))}</text>`,
      text(x + 420, y, m.status === 'missing' ? 'missing' : fmtValue(m.measured, m, true), { size: 13, anchor: 'end', fill: m.status === 'pass' ? C.ink : col, bold: m.status !== 'pass' }),
      text(x + 590, y, cmp ? (o ? fmtValue(o.measured, o, true) : '–') : fmtValue(m.target, m), { size: 12, anchor: 'end', fill: C.mute }),
      text(x + 610, y, fmt(m.tol), { size: 12, fill: C.mute }), text(x + 660, y, m.unit, { size: 12, fill: C.mute }));
  });

  const H = ty + th + M;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Helvetica, Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif">${rect(0, 0, W, H, C.bg)}${body.join('\n')}</svg>\n`;
  return { svg, width: W, height: H };
}
