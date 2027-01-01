import type { Image } from '../lib/png';
import type { ItemSummary, TrackAcc, TrackSummary } from './aggregate';
import type { TrackInfo } from './model';
import { Canvas, hex, ramp, textWidth, type RGB } from './raster';
import { quantile, sorted, type Hotspot } from './stats';

const C = {
  bg: hex('#0f1318'), panel: hex('#161c23'), grid: hex('#1c232b'), road: hex('#343d48'), roadDark: hex('#2a313a'), edge: hex('#566272'),
  cut: hex('#3d5560'), cutEdge: hex('#4fc3d9'), fg: hex('#e8edf2'), dim: hex('#94a1b0'), accent: hex('#58b0ff'), warm: hex('#ffb454'), white: hex('#ffffff'), dark: hex('#10151b'),
};
const HEAT = ramp(['#3b1c6e', '#8c2970', '#d44842', '#f99a2c', '#fdea7a'].map(hex));
const COOL = ramp(['#10306e', '#1f6fb8', '#2fb8c4', '#9be7a0', '#f6ffc4'].map(hex));
const SPEED = ramp(['#e8453c', '#f08a2c', '#e9c846', '#74c466', '#35b5c9', '#4f86f0', '#a680ff'].map(hex));
const DENS = ramp(['#1d2c55', '#2c5fa8', '#37a6c9', '#a8e6a1', '#fff6c9'].map(hex));
const OCC = ramp(['#303945', '#4a5665', '#7a8898'].map(hex));
const SERIES = ['#58b0ff', '#ffb454', '#6cd68a', '#ff6b7a', '#c792ea', '#4fd6d0', '#f2e35c', '#ff8f4f', '#9fb4ff', '#e0e0e0', '#b5e05a', '#ff9ad5'].map(hex);

const fmt = (v: number, d = 1) => (Math.abs(v) >= 100 && d < 2 ? v.toFixed(0) : v.toFixed(d));
export const signed = (v: number, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d);

function niceStep(range: number, n: number) {
  const raw = (range || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

const W = 1400, H = 1000, TOP = 78, PANEL = 380, MW = W - PANEL, MH = H - TOP;

class MapCanvas {
  cv = new Canvas(W, H, C.bg);
  k: number; ox: number; oy: number;
  y = TOP + 20;
  constructor(readonly info: TrackInfo, title: string, sub: string) {
    const [x0, z0, x1, z1] = info.bounds;
    this.k = Math.min((MW - 40) / (x1 - x0), (MH - 40) / (z1 - z0));
    this.ox = (MW - (x1 - x0) * this.k) / 2 - x0 * this.k;
    this.oy = TOP + (MH - (z1 - z0) * this.k) / 2 - z0 * this.k;
    const cv = this.cv;
    const step = niceStep(x1 - x0, 8);
    for (let x = Math.ceil(-this.ox / this.k / step) * step; this.X(x) < MW; x += step) cv.rect(this.X(x), TOP, 1, MH, C.grid);
    for (let z = Math.ceil((TOP - this.oy) / this.k / step) * step; this.Y(z) < H; z += step) cv.rect(0, this.Y(z), MW, 1, C.grid);
    cv.rect(0, 0, W, TOP, C.panel); cv.rect(MW, TOP, PANEL, MH, C.panel);
    cv.text(20, 12, title, C.fg, { scale: 2, bold: true });
    cv.text(21, 50, sub, C.dim);
    this.base();
    this.step = step;
  }
  step: number;
  /** North (-Z) is up, east (+X) is right. */
  X = (x: number) => this.ox + x * this.k;
  Y = (z: number) => this.oy + z * this.k;
  private quads(pts: number[][], fill: (s: number) => RGB) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const q = [[this.X(a[2]), this.Y(a[3])], [this.X(b[2]), this.Y(b[3])], [this.X(b[4]), this.Y(b[5])], [this.X(a[4]), this.Y(a[5])]];
      const c = fill(a[6]);
      this.cv.poly(q, c);
      // Keep far-zoomed tracks visible.
      this.cv.line(this.X(a[0]), this.Y(a[1]), this.X(b[0]), this.Y(b[1]), c, 5);
    }
  }
  private edges(pts: number[][], c: RGB) {
    for (const o of [2, 4]) this.cv.path(pts.map((p) => [this.X(p[o]), this.Y(p[o + 1])]), c, 1.2);
  }
  base(fill?: (s: number) => RGB) {
    const [main, ...cuts] = this.info.outline;
    if (!main) return;
    this.cv.setClip(0, TOP, MW, MH);
    for (const r of cuts) { this.quads(r.pts, () => C.cut); this.edges(r.pts, C.cutEdge); }
    this.quads(main.pts, fill ?? (() => C.road));
    this.edges(main.pts, C.edge);
    this.cv.setClip();
  }
  overlay() {
    const cv = this.cv, main = this.info.outline[0]?.pts;
    if (main && main.length > 2) {
      // Section ticks.
      for (const s of this.info.sections.slice(0, 40)) {
        const p = this.near(s.s0), m = this.near(s.s1 > s.s0 ? (s.s0 + s.s1) / 2 : s.s0);
        cv.line(this.X(p[2]), this.Y(p[3]), this.X(p[4]), this.Y(p[5]), C.dim, 1.5);
        const dx = m[2] - m[4], dz = m[3] - m[5], l = Math.hypot(dx, dz) || 1;
        const label = s.name.length > 18 ? s.name.slice(0, 17) + '.' : s.name;
        const off = 26;
        cv.text(this.X(m[2]) + (dx / l) * off, this.Y(m[3]) + (dz / l) * off - 7, label, C.dim, { align: 'c', halo: C.bg });
      }
      for (const r of this.info.outline.slice(1)) {
        const m = r.pts[r.pts.length >> 1];
        cv.text(this.X(m[0]), this.Y(m[1]) + 14, r.route, C.cutEdge, { align: 'c', halo: C.bg });
      }
      // Direction chevrons.
      const every = Math.max(8, Math.floor(main.length / 7));
      for (let i = every >> 1; i < main.length - 1; i += every) {
        const a = main[i], b = main[i + 1], x = this.X(a[0]), y = this.Y(a[1]);
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
        for (const sgn of [1, -1]) cv.line(x + ux * 5, y + uy * 5, x - ux * 4 - uy * 6 * sgn, y - uy * 4 + ux * 6 * sgn, C.white, 2, 0.75);
      }
      // Chequered start.
      const p = main[0], cx = this.X(p[0]), cy = this.Y(p[1]);
      const wd = Math.hypot(p[2] - p[4], p[3] - p[5]) || 1, ux = (p[4] - p[2]) / wd, uy = (p[5] - p[3]) / wd, half = Math.max(14, (wd * this.k) / 2);
      const pt = (a: number, b: number) => [cx + ux * a - uy * b, cy + uy * a + ux * b];
      cv.poly([pt(-half, -4), pt(half, -4), pt(half, 4), pt(-half, 4)], C.white);
      const seg = (half * 2) / 8;
      for (let i = 0; i < 8; i++) {
        const a = -half + i * seg, b = i % 2 ? 0 : -4;
        cv.poly([pt(a, b), pt(a + seg, b), pt(a + seg, b + 4), pt(a, b + 4)], [0, 0, 0]);
      }
    }
    // North arrow and scale bar.
    cv.poly([[34, TOP + 16], [44, TOP + 44], [34, TOP + 38], [24, TOP + 44]], C.fg);
    cv.text(35, TOP + 48, 'N', C.fg, { align: 'c', bold: true, scale: 2 });
    const len = this.step * this.k, bx = 24, by = H - 24;
    cv.rect(bx, by, len, 3, C.fg); cv.rect(bx, by - 6, 2, 9, C.fg); cv.rect(bx + len - 2, by - 6, 2, 9, C.fg);
    cv.text(bx + len + 10, by - 8, `${this.step} m`, C.fg);
  }
  near(s: number) {
    const pts = this.info.outline[0].pts;
    let b = pts[0];
    for (const p of pts) if (Math.abs(p[6] - s) < Math.abs(b[6] - s)) b = p;
    return b;
  }
  heat(pts: number[][], color: (t: number) => RGB) {
    const G = 3, gw = Math.ceil(MW / G), gh = Math.ceil(MH / G), f = new Float32Array(gw * gh);
    const R = Math.max(5, Math.min(14, Math.round((this.k * 18) / G))), R2 = R * R;
    const seen = new Map<number, number>();
    for (const p of pts) {
      const gx = Math.round(this.X(p[0]) / G), gy = Math.round((this.Y(p[1]) - TOP) / G);
      if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) continue;
      seen.set(gy * gw + gx, (seen.get(gy * gw + gx) ?? 0) + 1);
    }
    for (const [cell, n] of seen) {
      const gx = cell % gw, gy = (cell / gw) | 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const x = gx + i, y = gy + j, d2 = i * i + j * j;
        if (d2 > R2 || x < 0 || y < 0 || x >= gw || y >= gh) continue;
        f[y * gw + x] += n * Math.exp((-4 * d2) / R2);
      }
    }
    let max = 0;
    for (const v of f) if (v > max) max = v;
    if (!max) return 0;
    const norm = (v: number) => Math.sqrt(v / max);
    for (let y = 0; y < MH; y++) {
      const fy = y / G, j = fy | 0, ty = fy - j;
      if (j + 1 >= gh) break;
      for (let x = 0; x < MW; x++) {
        const fx = x / G, i = fx | 0, tx = fx - i, o = j * gw + i;
        if (i + 1 >= gw) break;
        const a = f[o] + f[o + 1] + f[o + gw] + f[o + gw + 1];
        if (!a) continue;
        const v = norm((f[o] * (1 - tx) + f[o + 1] * tx) * (1 - ty) + (f[o + gw] * (1 - tx) + f[o + gw + 1] * tx) * ty);
        if (v > 0.06) this.cv.blend(x, TOP + y, color(v), Math.min(0.95, v * 2.6));
      }
    }
    return max;
  }
  /** Draw per-cell values of the track grid. */
  cells(value: (i: number) => number | null, color: (t: number) => RGB, alpha = 1) {
    const { bounds, cell, gw, gh } = this.info, sz = cell * this.k;
    this.cv.setClip(0, TOP, MW, MH);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const v = value(j * gw + i);
      if (v !== null) this.cv.rect(this.X(bounds[0] + i * cell), this.Y(bounds[1] + j * cell), Math.max(1.5, sz + 0.5), Math.max(1.5, sz + 0.5), color(v), alpha);
    }
    this.cv.setClip();
  }
  /** Numbered badges, nudged apart where they collide. */
  badges(list: { x: number; z: number; rank: number }[]) {
    const placed: [number, number][] = [];
    for (const h of list) {
      const x = this.X(h.x), y = this.Y(h.z);
      let bx = x + 26, by = y - 26;
      for (let t = 0; t < 24; t++) {
        const a = -Math.PI / 4 + t * (Math.PI / 4), r = 36 + Math.floor(t / 8) * 26;
        bx = Math.max(18, Math.min(MW - 18, x + Math.cos(a) * r)); by = Math.max(TOP + 18, Math.min(H - 18, y + Math.sin(a) * r));
        if (placed.every(([u, v]) => Math.hypot(u - bx, v - by) > 32) && list.every((o) => Math.hypot(this.X(o.x) - bx, this.Y(o.z) - by) > 18)) break;
      }
      placed.push([bx, by]);
      this.cv.ring(x, y, 9, C.white, 2);
      this.cv.line(x + (bx - x) * 0.25, y + (by - y) * 0.25, bx, by, C.white, 1.5);
      this.cv.disc(bx, by, 15, C.dark); this.cv.disc(bx, by, 13.5, C.white);
      this.cv.text(bx + 1, by - 14, String(h.rank), C.dark, { scale: 2, bold: true, align: 'c' });
    }
  }
  head(s: string) { this.y += 8; this.cv.text(MW + 22, this.y, s, C.fg, { bold: true, scale: 1 }); this.cv.rect(MW + 22, this.y + 20, PANEL - 44, 1, C.edge); this.y += 32; }
  row(s: string, c: RGB = C.dim, bold = false) {
    const max = Math.floor((PANEL - 40) / 7);
    for (const w of wrap(s, max)) { this.cv.text(MW + 22, this.y, w, c, { bold }); this.y += 19; }
  }
  stat(k: string, v: string) {
    this.cv.text(MW + 22, this.y, k, C.dim); this.cv.text(W - 22, this.y, v, C.fg, { align: 'r', bold: true }); this.y += 21;
  }
  bar(title: string, color: (t: number) => RGB, lo: string, hi: string, mid?: string) {
    this.head(title);
    const x = MW + 22, w = PANEL - 44;
    for (let i = 0; i < w; i++) this.cv.rect(x + i, this.y, 1, 16, color(i / (w - 1)));
    this.cv.text(x, this.y + 22, lo, C.fg); this.cv.text(x + w, this.y + 22, hi, C.fg, { align: 'r' });
    if (mid) this.cv.text(x + w / 2, this.y + 22, mid, C.fg, { align: 'c' });
    this.y += 52;
  }
  swatch(c: RGB, s: string, edge?: RGB) {
    this.cv.rect(MW + 22, this.y + 1, 22, 12, edge ?? c); this.cv.rect(MW + 24, this.y + 3, 18, 8, c);
    this.cv.text(MW + 54, this.y, s, C.dim); this.y += 21;
  }
  hotspots(list: Hotspot[]) {
    if (!list.length) return;
    this.head('HOTSPOTS');
    for (const h of list) {
      if (this.y > H - 190) break;
      this.cv.disc(MW + 34, this.y + 8, 11, C.white);
      this.cv.text(MW + 34, this.y + 1, String(h.rank), C.dark, { bold: true, align: 'c' });
      this.cv.text(MW + 54, this.y, `${h.count} (${(h.share * 100).toFixed(0)}%)  s=${h.s.toFixed(0)}  ${h.section}`.slice(0, 44), C.fg, { bold: true });
      this.cv.text(MW + 54, this.y + 18, `x=${h.x.toFixed(0)} z=${h.z.toFixed(0)}  in ${h.races} races`, C.dim);
      this.y += 44;
    }
  }
  empty(s: string) { this.cv.text(MW / 2, TOP + MH / 2 - 14, s, C.fg, { scale: 2, align: 'c', halo: C.bg }); }
  done(): Image {
    this.y = Math.max(this.y, H - 140);
    this.head('MAP');
    this.swatch(C.road, 'Main route (chevrons = direction)', C.edge);
    if (this.info.outline.length > 1) this.swatch(C.cut, 'Shortcut', C.cutEdge);
    this.swatch(C.white, 'Chequered marker = start (s=0)', C.dark);
    return this.cv.img;
  }
}

function wrap(s: string, n: number) {
  const out: string[] = [];
  let cur = '';
  for (const w of s.split(' ')) {
    if (cur && cur.length + w.length + 1 > n) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  return out;
}

export function renderMaps(acc: TrackAcc, t: TrackSummary): Record<string, Image> {
  const info = acc.info!, recs = acc.sortedResults().map((r) => r.record).filter((r) => r.end !== 'crash');
  const sub = `${t.name} (${t.id})   ${t.completed} races x ${t.karts} karts   ${t.laps} lap${t.laps === 1 ? '' : 's'}   ${t.length.toFixed(0)} m   class ${t.speedClass}   items ${t.itemsOn ? 'on' : 'off'}`;
  const out: Record<string, Image> = {};
  const heatMap = (name: string, title: string, pts: number[][], hot: Hotspot[], color: (v: number) => RGB, stats: [string, string][], note?: string) => {
    const m = new MapCanvas(info, `${title}`, sub);
    m.heat(pts, color);
    if (pts.length <= 400) for (const p of pts) m.cv.disc(m.X(p[0]), m.Y(p[1]), 1.3, C.white, 0.7);
    m.overlay(); m.badges(hot);
    if (!pts.length) m.empty(`No ${title.toLowerCase()} recorded`);
    m.bar('DENSITY', color, 'low', 'high');
    for (const [k, v] of stats) m.stat(k, v);
    if (note) { m.y += 6; m.row(note); }
    m.hotspots(hot);
    out[name] = m.done();
  };
  const I = t.incidents;
  const kind = (name: string, title: string, k: string, note?: string) => {
    const s = I[k];
    heatMap(name, title, recs.flatMap((r) => (k === 'stuck' && s.source === 'derived' ? r.stuckDerived : (r.incidents as any)[k] ?? [])), s.hotspots, HEAT,
      [['Total', String(s.count)], ['Per race', s.perRace.toFixed(2)], ['Races affected', `${(s.racesAffected * 100).toFixed(0)}%`]], note);
  };
  kind('stuck', 'Stuck karts', 'stuck', I.stuck.source === 'derived' ? 'No stuck events seen: derived from karts making no progress.' : undefined);
  kind('falls', 'Falls', 'fall', 'Marked at the last grounded position before the fall.');
  {
    heatMap('crashes', 'Crashes and wall hits', recs.flatMap((r) => [...(r.incidents.wallHit ?? []), ...(r.incidents.respawn ?? [])]), t.crashHotspots, HEAT,
      [['Wall hits', `${I.wallHit.count} (${I.wallHit.perRace.toFixed(2)}/race)`], ['Respawns', `${I.respawn.count} (${I.respawn.perRace.toFixed(2)}/race)`], ['Item/other hits (not shown)', String(I.hit.count)], ['Kart bumps (not shown)', String(I.bump.count)]]);
  }
  const O = t.overtakes;
  heatMap('overtakes', 'Overtakes', recs.flatMap((r) => (O.source === 'events' ? r.overtakes : r.overtakesDerived).map((p) => [p[1], p[2]])), O.hotspots, COOL,
    [['Total', String(O.count)], ['Per race', O.perRace.toFixed(1)], ['Per lap', O.perLap.toFixed(1)]], O.source === 'events' ? 'From overtake events.' : 'Derived from rank changes with a distance margin.');

  // Speed.
  const N = acc.gridN!, V = acc.gridV!;
  {
    const vals: number[] = [];
    const minN = Math.max(2, t.completed * 0.2);
    for (let i = 0; i < N.length; i++) if (N[i] >= Math.min(minN, 20)) vals.push(V[i] / N[i]);
    const sv = sorted(vals.length ? vals : t.profile.map((p) => p.speed).filter((v) => v > 0));
    const med = sv.length ? quantile(sv, 0.5) : 25;
    const lo = Math.min(med * 0.75, sv.length ? quantile(sv, 0.03) : 15), hi = Math.max(med * 1.25, sv.length ? quantile(sv, 0.99) : 35);
    const nv = (v: number) => (v - lo) / (hi - lo);
    const m = new MapCanvas(info, 'Speed', sub);
    const step = t.profile.length > 1 ? t.profile[1].s - t.profile[0].s : 1;
    m.base((s) => { const p = t.profile[Math.min(t.profile.length - 1, Math.max(0, Math.floor(s / step)))]; return p && p.speed > 0 ? mixRoad(SPEED(nv(p.speed))) : C.road; });
    m.cells((i) => (N[i] >= Math.min(minN, 20) ? nv(V[i] / N[i]) : null), SPEED);
    m.overlay();
    const slow = t.slowSpots;
    m.badges(slow);
    m.bar('MEAN SPEED (km/h)', SPEED, (lo * 3.6).toFixed(0), (hi * 3.6).toFixed(0), ((lo + hi) * 1.8).toFixed(0));
    m.stat('Median pace', `${(t.medianPace * 3.6).toFixed(0)} km/h`);
    m.row('Road tint: mean along the route. Pixels: where karts drove.');
    m.head('SLOW SPOTS');
    if (!slow.length) m.row('None below 75% of median pace.');
    for (const s of slow) {
      m.row(`${s.rank}. s=${s.s0.toFixed(0)}-${s.s1.toFixed(0)} ${s.section}  -${s.lostPerPass.toFixed(1)}s`, C.fg, true);
      m.row(`   ${(s.pace * 3.6).toFixed(0)} km/h (${(s.relative * 100).toFixed(0)}% of median)`); m.y += 4;
    }
    out.speed = m.done();
  }
  // Driven lines.
  {
    const m = new MapCanvas(info, 'Driven lines', sub);
    m.base(() => C.roadDark);
    let max = 1;
    for (const v of N) if (v > max) max = v;
    m.cells((i) => (N[i] ? Math.log1p(N[i]) / Math.log1p(max) : null), OCC);
    m.cv.setClip(0, TOP, MW, MH);
    const ls = [...acc.lines].sort((a, b) => a.index - b.index).flatMap((l) => l.lines);
    ls.forEach((l, i) => {
      const p: number[][] = [];
      for (let j = 0; j < l.length; j += 2) p.push([m.X(l[j]), m.Y(l[j + 1])]);
      m.cv.path(p, SERIES[(i * 7) % SERIES.length], 1, 0.55);
    });
    m.cv.setClip();
    m.overlay();
    m.bar('OCCUPANCY (log)', OCC, 'rare', 'common');
    m.row(`Shaded: time spent by every kart in all ${t.completed} races.`);
    m.y += 6; m.row(`Lines: individual paths from the first ${acc.lines.length} race(s).`, C.fg);
    out.lines = m.done();
  }
  return out;
}
const mixRoad = (c: RGB): RGB => [c[0] * 0.45 + 20, c[1] * 0.45 + 20, c[2] * 0.45 + 24];

// ---------------- charts ----------------

interface Plot { x: number; y: number; w: number; h: number; X: (v: number) => number; Y: (v: number) => number }

function plot(cv: Canvas, x: number, y: number, w: number, h: number, title: string, xr: [number, number], yr: [number, number], xl: string, yl: string, xfmt = (v: number) => String(+v.toFixed(2))): Plot {
  cv.text(x, y - 52, title, C.fg, { bold: true, scale: 2 });
  const X = (v: number) => x + ((v - xr[0]) / (xr[1] - xr[0] || 1)) * w, Y = (v: number) => y + h - ((v - yr[0]) / (yr[1] - yr[0] || 1)) * h;
  const ys = niceStep(yr[1] - yr[0], 5), xs = niceStep(xr[1] - xr[0], Math.max(3, Math.floor(w / 90)));
  for (let v = Math.ceil(yr[0] / ys - 1e-9) * ys; v <= yr[1] + 1e-9; v += ys) {
    cv.rect(x, Y(v), w, 1, C.road, 0.6);
    cv.text(x - 8, Y(v) - 7, String(+v.toFixed(2)), C.dim, { align: 'r' });
  }
  for (let v = Math.ceil(xr[0] / xs - 1e-9) * xs; v <= xr[1] + 1e-9; v += xs) { cv.rect(X(v), y + h, 1, 5, C.dim); cv.text(X(v), y + h + 10, xfmt(v), C.dim, { align: 'c' }); }
  cv.rect(x, y + h, w, 1, C.edge);
  cv.text(x + w / 2, y + h + 32, xl, C.dim, { align: 'c' });
  if (yl) cv.text(x + textWidth(title, 2) + 12, y - 42, `(${yl})`, C.dim);
  return { x, y, w, h, X, Y };
}

function sheet(title: string, sub: string, w = 1200, h = 640) {
  const cv = new Canvas(w, h, C.bg);
  cv.rect(0, 0, w, 64, C.panel);
  cv.text(20, 10, title, C.fg, { scale: 2, bold: true });
  cv.text(w - 20, 24, sub, C.dim, { align: 'r' });
  return cv;
}

function hist(cv: Canvas, x: number, y: number, w: number, h: number, title: string, bins: { from: number; to: number; count: number }[], med: number | undefined, xl: string, yl: string, color: RGB) {
  if (!bins.length) { cv.text(x, y, `${title}: no data`, C.dim, { scale: 2 }); return; }
  const max = Math.max(...bins.map((b) => b.count));
  const p = plot(cv, x, y, w, h, title, [bins[0].from, bins[bins.length - 1].to], [0, max * 1.08], xl, yl);
  for (const b of bins) if (b.count) cv.rect(p.X(b.from) + 1, p.Y(b.count), Math.max(1, p.X(b.to) - p.X(b.from) - 2), p.Y(0) - p.Y(b.count), color);
  if (med !== undefined) {
    cv.rect(p.X(med), y, 2, h, C.warm);
    cv.text(p.X(med) + 8, y + 2, `median ${med.toFixed(2)}s`, C.warm, { bold: true, halo: C.bg });
  }
}

export function renderCharts(t: TrackSummary): Record<string, Image> {
  const sub = `${t.name} - ${t.completed} races`;
  const out: Record<string, Image> = {};
  {
    const cv = sheet('Lap and race times', sub, 1400, 600);
    hist(cv, 80, 130, 580, 380, 'Lap times', t.times.lapHistogram, t.times.lap?.p50, 'seconds', 'laps', C.accent);
    hist(cv, 760, 130, 600, 380, 'Race times', t.times.raceHistogram, t.times.race?.p50, 'seconds', 'finishers', SERIES[2]);
    out['lap-times'] = cv.img;
  }
  {
    const cv = sheet('Finish spread', sub, 1400, 1000);
    const ser = t.spread.gapSeries.filter((g) => g.spread !== null);
    if (ser.length) {
      const max = Math.max(1, ...ser.map((g) => g.spreadP90!)) * 1.1;
      const p = plot(cv, 80, 130, 720, 340, 'Gap to leader over the race', [0, 1], [0, max], 'race progress', 'seconds', (v) => `${Math.round(v * 100)}%`);
      const ser2 = (key: 'spread' | 'spreadP90' | 'meanGap', c: RGB) => cv.path([[p.X(0), p.Y(0)], ...ser.map((g) => [p.X(g.progress), p.Y(g[key]!)])], c, 3);
      ser2('spreadP90', SERIES[3]); ser2('spread', C.accent); ser2('meanGap', SERIES[2]);
      [['first-to-last, median', C.accent], ['first-to-last, p90', SERIES[3]], ['mean gap of chasers', SERIES[2]]].forEach(([s, c], i) => {
        cv.rect(96, 142 + i * 20, 16, 6, c as RGB); cv.text(120, 138 + i * 20, s as string, C.fg);
      });
    } else cv.text(80, 130, 'Gap series: no data', C.dim, { scale: 2 });
    hist(cv, 900, 130, 460, 340, 'Finish gap', t.spread.gapHistogram, t.spread.gap?.p50, 'first to last (s)', 'races', C.accent);
    // Start vs finish matrix.
    const M = t.spread.startFinish, n = M.length, mx = 130, my = 600, cs = Math.min(40, 360 / Math.max(1, n));
    cv.text(80, my - 50, 'Start slot vs finish place', C.fg, { bold: true, scale: 2 });
    cv.text(mx + cs * n + 40, my, `Spearman rho = ${t.spread.startFinishCorrelation ?? 'n/a'}`, C.warm, { bold: true, scale: 2 });
    cv.text(mx + cs * n + 40, my + 40, '1 = grid decides the race, 0 = grid irrelevant', C.dim);
    let mmax = 1;
    for (const r of M) for (const v of r) mmax = Math.max(mmax, v);
    for (let i = 0; i < n; i++) {
      cv.text(mx + (i + 0.5) * cs, my - 16, String(i + 1), C.dim, { align: 'c' });
      cv.text(mx - 8, my + (i + 0.5) * cs - 7, String(i + 1), C.dim, { align: 'r' });
      for (let j = 0; j < n; j++) if (M[i][j]) cv.rect(mx + j * cs, my + i * cs, cs - 1, cs - 1, DENS(0.15 + 0.85 * (M[i][j] / mmax)));
    }
    cv.text(mx + cs * n + 40, my + 70, 'Rows: start slot. Columns: finish place.', C.dim);
    if (t.laps > 1) {
      const bl = t.overtakes.perRaceByLap, top = Math.max(1, ...bl) * 1.15;
      bl.forEach((v, i) => {
        const x = 760 + i * Math.min(120, 580 / bl.length), bw = Math.min(90, 580 / bl.length - 10), bh = (v / top) * 150;
        cv.rect(x, my + 330 - bh, bw, bh, C.cutEdge);
        cv.text(x + bw / 2, my + 312 - bh, v.toFixed(1), C.fg, { align: 'c' });
        cv.text(x + bw / 2, my + 338, `lap ${i + 1}`, C.dim, { align: 'c' });
      });
      cv.text(760, my + 140, 'Overtakes per race, by lap', C.fg, { bold: true, scale: 2 });
    }
    out.spread = cv.img;
  }
  {
    const S = t.sections;
    if (S.length && t.profile.length) {
      const cv = sheet('Along the route', sub, 1400, 660);
      const top = Math.max(5, ...t.profile.map((p) => p.speed * 3.6)) * 1.1;
      const p = plot(cv, 80, 130, 1280, 200, 'Mean speed', [0, t.length], [0, top], '', 'km/h');
      for (const s of t.slowSpots) cv.rect(p.X(s.s0), p.y, p.X(s.s1) - p.X(s.s0), p.h, SERIES[3], 0.2);
      for (const s of t.shortcuts) if (s.s0 !== null) cv.rect(p.X(s.s0), p.y + 4, Math.max(2, (s.span / t.length) * p.w), 5, C.cutEdge);
      cv.path(t.profile.filter((q) => q.speed > 0).map((q) => [p.X(q.s), p.Y(q.speed * 3.6)]), C.warm, 2);
      cv.text(1360, 88, 'red: slow spots   cyan: shortcut ranges', C.dim, { align: 'r' });
      const mx = Math.max(0.5, ...S.map((s) => s.overtakesPerRace)) * 1.2;
      const q = plot(cv, 80, 410, 1280, 180, 'Overtakes per race by section', [0, t.length], [0, mx], 's (metres)', '');
      for (const s of S) {
        const x0 = q.X(s.s0), x1 = q.X(s.s1 >= s.s0 ? Math.min(s.s1, t.length) : t.length);
        cv.rect(x0 + 1, q.Y(s.overtakesPerRace), Math.max(1, x1 - x0 - 2), q.Y(0) - q.Y(s.overtakesPerRace), SERIES[2]);
        const lab = s.name.slice(0, Math.max(1, Math.floor((x1 - x0) / 7)));
        cv.text((x0 + x1) / 2, q.Y(s.overtakesPerRace) - 18, lab, C.fg, { align: 'c' });
      }
      out.profile = cv.img;
    }
  }
  if (t.items.items.length) out.items = renderItems(t.items, t.karts, sub);
  return out;
}

function renderItems(it: ItemSummary, karts: number, sub: string): Image {
  const rows = it.items.slice(0, 30), rh = 30, top = 150, cw = Math.min(44, 520 / Math.max(1, karts)), gx = 40 + 190, bx = gx + cw * karts + 260;
  const cv = sheet(`Item balance`, sub, Math.max(1300, bx + 300), Math.max(320, top + rows.length * rh + 50));
  cv.text(40, 90, 'Share of items received at each place', C.fg, { bold: true });
  cv.text(gx + cw * karts + 20, 90, 'hits/use', C.fg, { bold: true });
  cv.text(gx + cw * karts + 110, 90, 'uses', C.fg, { bold: true });
  cv.text(bx - 80, 90, `Places gained ${it.window}s after use`, C.fg, { bold: true });
  for (let i = 0; i < karts; i++) cv.text(gx + (i + 0.5) * cw, top - 22, String(i + 1), C.dim, { align: 'c' });
  const share = (r: (typeof rows)[number], i: number) => (it.getsAtPlace[i] ? r.gotByPlace[i] / it.getsAtPlace[i] : 0);
  let ms = 0.01, mg = 0.5;
  for (const r of rows) { mg = Math.max(mg, Math.abs(r.gain ?? 0)); for (let i = 0; i < karts; i++) ms = Math.max(ms, share(r, i)); }
  const sc = 130 / mg, mid = bx + 80;
  cv.rect(mid, top - 6, 1, rows.length * rh + 6, C.edge);
  rows.forEach((r, j) => {
    const y = top + j * rh;
    cv.text(40, y + 7, r.id.slice(0, 25), C.fg);
    for (let i = 0; i < karts; i++) {
      const v = share(r, i);
      cv.rect(gx + i * cw, y, cw - 2, rh - 3, v ? DENS(0.1 + 0.9 * (v / ms)) : C.grid);
      if (v >= 0.01 && cw >= 30) cv.text(gx + (i + 0.5) * cw - 1, y + 7, (v * 100).toFixed(0), v / ms > 0.6 ? C.dark : C.fg, { align: 'c' });
    }
    cv.text(gx + cw * karts + 20, y + 7, r.hitsPerUse === null ? '-' : fmt(r.hitsPerUse, 2), C.fg);
    cv.text(gx + cw * karts + 110, y + 7, String(r.uses), C.fg);
    if (r.gain !== null) {
      const w = r.gain * sc;
      cv.rect(w < 0 ? mid + w : mid, y + 6, Math.abs(w), rh - 14, w < 0 ? SERIES[3] : SERIES[2]);
      cv.text(mid + Math.max(0, w) + 8, y + 7, signed(r.gain), C.fg);
    }
  });
  cv.text(gx, top + rows.length * rh + 14, 'Percent of all items received at that place.', C.dim);
  return cv.img;
}
