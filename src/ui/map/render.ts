/** Everything drawn over the base map: routes, rail, markers and labels. */
import type { Road } from './city';
import { guideOf, lineOf, type Rival } from './cruise';
import { clampInside } from '../../sim/race/edge/contain';
import { drawEdge, withinArea } from './edge';
import { along, clamp, inBox, overlaps, type Along, type Box, type Line } from './geom';
import { glyphPath } from './icons';
import type { Course, LayerId, MapModel, Marker, PlayerPose } from './model';
import type { SimEntity } from '../../sim/types';
import type { Station, Train } from './mrt';
import type { Palette } from './palette';
import { DISTRICTS, WATERS } from './places';

export interface Frame { x: number; z: number; rot: number; scale: number; w: number; h: number; ox: number; oy: number; dpr: number; u: number }
export class Xf {
  cs = 1; sn = 0; f!: Frame; box: Box = { x0: 0, z0: 0, x1: 0, z1: 0 };
  set(f: Frame) {
    this.f = f; this.cs = Math.cos(f.rot); this.sn = Math.sin(f.rot);
    const r = Math.hypot(Math.max(f.ox, f.w - f.ox), Math.max(f.oy, f.h - f.oy)) / f.scale;
    this.box = { x0: f.x - r, z0: f.z - r, x1: f.x + r, z1: f.z + r };
    return this;
  }
  X(x: number, z: number) { const f = this.f; return f.ox + ((x - f.x) * this.cs - (z - f.z) * this.sn) * f.scale; }
  Y(x: number, z: number) { const f = this.f; return f.oy + ((x - f.x) * this.sn + (z - f.z) * this.cs) * f.scale; }
  wx(px: number, py: number) { const f = this.f, dx = (px - f.ox) / f.scale, dy = (py - f.oy) / f.scale; return f.x + dx * this.cs + dy * this.sn; }
  wz(px: number, py: number) { const f = this.f, dx = (px - f.ox) / f.scale, dy = (py - f.oy) / f.scale; return f.z - dx * this.sn + dy * this.cs; }
  screen(g: CanvasRenderingContext2D) { g.setTransform(this.f.dpr, 0, 0, this.f.dpr, 0, 0); }
  on(px: number, py: number, m = 0) { return px > -m && py > -m && px < this.f.w + m && py < this.f.h + m; }
  path(g: CanvasRenderingContext2D, l: Line, i0 = 0, i1 = l.length) {
    g.moveTo(this.X(l[i0], l[i0 + 1]), this.Y(l[i0], l[i0 + 1]));
    for (let i = i0 + 2; i < i1; i += 2) g.lineTo(this.X(l[i], l[i + 1]), this.Y(l[i], l[i + 1]));
  }
}

export const rivalColor = (pal: Palette) => (pal.safe ? '#CC79A7' : '#FF4F8B');
export const markerColor = (m: Marker, pal: Palette) => (m.rival ? rivalColor(pal) : m.course ? m.course.color : m.builtIn && m.kind === 'custom' ? pal.place : m.color && !m.station && !pal.safe ? m.color : pal.kinds[m.kind] ?? pal.mist);

/** Badge outline: each family has its own shape. */
function badge(g: CanvasRenderingContext2D, m: Marker, r: number) {
  g.beginPath();
  if (m.rival) { g.arc(0, 0, r * 1.05, 0, 7); return; }
  switch (m.kind) {
    case 'track': { const c = r * 0.5; g.moveTo(-r, -r); g.lineTo(r - c, -r); g.lineTo(r, -r + c); g.lineTo(r, r); g.lineTo(-r + c, r); g.lineTo(-r, r - c); g.closePath(); break; }
    case 'errand': case 'custom': case 'interior': { const d = r * 1.25; if (!m.builtIn) { g.moveTo(0, -d); g.lineTo(d, 0); g.lineTo(0, d); g.lineTo(-d, 0); g.closePath(); break; } g.arc(0, 0, r, 0, 7); break; }
    case 'collectible': for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.lineTo(Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12); } g.closePath(); break;
    default: g.arc(0, 0, r, 0, 7);
  }
}

export function markerRadius(m: Marker, u: number) { return (m.kind === 'track' || m.rival ? 13 : m.pri >= 50 ? 11 : 9.5) * u; }

export function drawGlyph(g: CanvasRenderingContext2D, n: string, x: number, y: number, size: number, color: string) {
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24);
  g.strokeStyle = color; g.lineWidth = 2.5; g.lineJoin = g.lineCap = 'round'; g.stroke(glyphPath(n)); g.restore();
}

export function drawMarker(g: CanvasRenderingContext2D, m: Marker, x: number, y: number, r: number, pal: Palette, o: { sel?: boolean; dim?: boolean; t?: number } = {}) {
  const c = markerColor(m, pal);
  g.save(); g.translate(x, y);
  if (o.dim) g.globalAlpha = 0.45;
  if (o.sel) {
    r *= 1.25;
    const p = o.t === undefined ? 0 : (o.t % 1.6) / 1.6;
    g.globalAlpha = 0.7 * (1 - p); g.strokeStyle = pal.beacon; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, r * (1.3 + p * 0.9), 0, 7); g.stroke(); g.globalAlpha = 1;
  }
  badge(g, m, r);
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2, r * 0.32); g.strokeStyle = o.sel ? pal.sail : pal.ink; g.stroke();
  if (m.rival) {
    // Rivals keep their mark after a win; a ring records the result.
    g.fillStyle = m.rival.resting ? pal.mist : c; g.fill();
    g.lineWidth = Math.max(2, r * 0.22); g.strokeStyle = m.done === 'gold' ? pal.beacon : m.done ? pal.gain : '#fff'; g.stroke();
    drawGlyph(g, 'duel', 0, 0, r * 1.35, pal.ink); g.restore(); return;
  }
  const gold = m.done === 'gold', hollow = (m.pri < 50 && !o.sel && m.builtIn) || (!!m.done && !gold);
  const tone = gold ? pal.beacon : m.done ? pal.place : c;
  g.fillStyle = hollow ? pal.ink : tone; g.fill();
  if (hollow) { g.lineWidth = Math.max(1.5, r * 0.2); g.strokeStyle = tone; g.stroke(); }
  drawGlyph(g, m.done ? 'check' : m.glyph, 0, 0, r * (m.done ? 1.4 : 1.3), hollow ? tone : pal.ink);
  g.restore();
}

export function drawPlayer(g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number, pal: Palette, cone = true) {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s);
  if (cone) {
    const gr = g.createRadialGradient(0, 0, 4, 0, 0, 46); gr.addColorStop(0, 'rgba(255,255,255,0.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 46, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6); g.closePath(); g.fill();
  }
  g.beginPath(); g.moveTo(0, -11); g.lineTo(8.5, 9); g.lineTo(0, 4.5); g.lineTo(-8.5, 9); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 4.5; g.strokeStyle = pal.ink; g.stroke();
  g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = pal.channel; g.stroke();
  g.restore();
}

export function drawPin(g: CanvasRenderingContext2D, x: number, y: number, s: number, pal: Palette) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-4, -8, -11, -12, -11, -20); g.arc(0, -20, 11, Math.PI, 0); g.bezierCurveTo(11, -12, 4, -8, 0, 0); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = pal.ink; g.stroke(); g.fillStyle = pal.beacon; g.fill();
  g.fillStyle = pal.ink; g.beginPath(); g.moveTo(0, -25.5); g.lineTo(5, -20); g.lineTo(0, -14.5); g.lineTo(-5, -20); g.closePath(); g.fill();
  g.restore();
}

/** Approximate area of a hinted marker. */
export function drawHint(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, pal: Palette) {
  g.save(); g.beginPath(); g.arc(x, y, Math.max(r, 12), 0, 7);
  g.globalAlpha = 0.2; g.fillStyle = c; g.fill(); g.globalAlpha = 1;
  g.lineWidth = 4; g.strokeStyle = pal.halo; g.stroke();
  g.setLineDash([6, 5]); g.lineWidth = 2.2; g.strokeStyle = c; g.stroke();
  g.restore();
}

/** A roaming rival on the minimap. */
export function drawRival(g: CanvasRenderingContext2D, r: Rival, x: number, y: number, a: number, u: number, pal: Palette) {
  const c = r.resting ? pal.mist : rivalColor(pal), k = 11 * u;
  g.save(); g.translate(x, y); g.rotate(a);
  g.beginPath(); g.moveTo(0, -k * 1.75); g.lineTo(k * 0.7, -k * 0.8); g.lineTo(-k * 0.7, -k * 0.8); g.closePath(); g.fillStyle = '#fff'; g.fill();
  g.rotate(-a);
  g.beginPath(); g.arc(0, 0, k, 0, 7); g.lineWidth = 3 * u; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = c; g.fill();
  drawGlyph(g, 'duel', 0, 0, k * 1.35, pal.ink);
  g.restore();
}

/** Suggested line of an errand. */
export function drawGuide(g: CanvasRenderingContext2D, X: Xf, l: Line, pal: Palette, color = pal.beacon, alpha = 1) {
  const u = X.f.u;
  g.save(); g.lineJoin = g.lineCap = 'round'; g.globalAlpha = alpha; g.beginPath(); X.path(g, l);
  g.strokeStyle = pal.ink; g.lineWidth = 9 * u; g.stroke();
  g.strokeStyle = color; g.lineWidth = 4.5 * u; g.stroke();
  g.lineCap = 'butt'; g.setLineDash([5 * u, 9 * u]); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2 * u; g.stroke();
  g.restore();
}

/** Gates, pickups, goals and rivals of the running errand. `edge` clamps key items to a circular rim. */
export function drawErrand(g: CanvasRenderingContext2D, X: Xf, ents: readonly SimEntity[], pal: Palette, rim = 0, guide?: Line) {
  const u = X.f.u, c = X.f.ox, hot = pal.beacon, next = pal.kinds.errand;
  const gates: SimEntity[] = [];
  g.save(); g.lineJoin = g.lineCap = 'round';
  const ring = (x: number, y: number, r: number, fill: string, edge = pal.ink) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.lineWidth = 3; g.strokeStyle = edge; g.stroke(); g.fillStyle = fill; g.fill(); };
  for (const e of ents) if (e.alive && e.type === 'errandGate') gates.push(e);
  if (guide) {
    for (const e of ents) if (e.alive && e.type === 'errandArea') { g.beginPath(); g.arc(X.X(e.pos.x, e.pos.z), X.Y(e.pos.x, e.pos.z), e.radius * X.f.scale, 0, 7); g.globalAlpha = 0.14; g.fillStyle = next; g.fill(); g.globalAlpha = 1; g.lineWidth = 3 * u; g.strokeStyle = next; g.stroke(); }
    drawGuide(g, X, guide, pal, hot, 0.9);
  }
  if (gates.length > 1 && !guide) {
    gates.sort((a, b) => a.data.index - b.data.index);
    g.beginPath(); gates.forEach((e, i) => { const x = X.X(e.pos.x, e.pos.z), y = X.Y(e.pos.x, e.pos.z); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.setLineDash([3 * u, 8 * u]); g.lineWidth = 3 * u; g.strokeStyle = 'rgba(255,255,255,.6)'; g.stroke(); g.setLineDash([]);
  }
  for (const e of ents) {
    if (!e.alive || !e.data?.modes || e.data.roaming || (guide && e.type === 'errandArea')) continue;
    let x = X.X(e.pos.x, e.pos.z), y = X.Y(e.pos.x, e.pos.z);
    const key = e.type === 'errandGoal' || e.type === 'errandTarget' || (e.type === 'errandGate' && e.data.next);
    switch (e.type) {
      case 'errandArea': g.beginPath(); g.arc(x, y, e.radius * X.f.scale, 0, 7); g.globalAlpha = 0.14; g.fillStyle = next; g.fill(); g.globalAlpha = 1; g.lineWidth = 3 * u; g.strokeStyle = next; g.stroke(); continue;
      case 'errandZone': {
        let r = Math.max(e.radius * X.f.scale, 10 * u); const foe = clamp(e.data.rival || 0, 0, 1), fc = rivalColor(pal), a0 = -Math.PI / 2;
        if (rim && foe > 0) { const d = Math.hypot(x - c, y - c), lim = rim - 8 * u; if (d > lim) { r = 10 * u; x = c + ((x - c) / d) * lim; y = c + ((y - c) / d) * lim; } }
        g.beginPath(); g.arc(x, y, r, 0, 7); g.globalAlpha = 0.25; g.fillStyle = hot; g.fill(); g.globalAlpha = 1; g.lineWidth = 2.5 * u; g.strokeStyle = hot; g.stroke();
        if (foe > 0) {
          // The rival's share fills the zone as a wedge, with a second ring outside the player's.
          g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a0, a0 + foe * Math.PI * 2); g.closePath(); g.globalAlpha = 0.7; g.fillStyle = fc; g.fill(); g.globalAlpha = 1;
          g.beginPath(); g.arc(x, y, r + 6 * u, a0, a0 + foe * Math.PI * 2); g.lineWidth = 8 * u; g.strokeStyle = pal.ink; g.stroke(); g.lineWidth = 4.5 * u; g.strokeStyle = fc; g.stroke();
        }
        if (e.data.fill > 0) { g.beginPath(); g.arc(x, y, r, a0, a0 + e.data.fill * Math.PI * 2); g.lineWidth = 5 * u; g.strokeStyle = '#fff'; g.stroke(); }
        continue;
      }
      case 'errandTarget':
        if (e.data.shadow && !e.data.done) { g.beginPath(); g.arc(x, y, e.radius * X.f.scale, 0, 7); g.globalAlpha = e.data.inside ? 0.3 : 0.14; g.fillStyle = next; g.fill(); g.globalAlpha = 1; g.lineWidth = 2 * u; g.strokeStyle = next; g.stroke(); }
        break;
      case 'errandPickup': case 'errandGate': case 'errandGoal': break;
      default: continue;
    }
    if (rim) { const d = Math.hypot(x - c, y - c); if (d > rim) { if (!key) continue; x = c + ((x - c) / d) * rim; y = c + ((y - c) / d) * rim; } }
    if (e.type === 'errandPickup') ring(x, y, 5.5 * u, hot);
    else if (e.type === 'errandGate' && !key) ring(x, y, 5 * u, e.data.last ? '#fff' : pal.mist);
    else if (e.type === 'errandGate') {
      const h = e.heading - X.f.rot, k = Math.max(e.radius * X.f.scale, 10 * u), dx = Math.cos(h) * k, dy = -Math.sin(h) * k;
      g.beginPath(); g.moveTo(x - dx, y - dy); g.lineTo(x + dx, y + dy);
      g.lineWidth = 11 * u; g.strokeStyle = pal.ink; g.stroke(); g.lineWidth = 6.5 * u; g.strokeStyle = hot; g.stroke();
    } else if (e.type === 'errandGoal') { g.beginPath(); const k = 12 * u; g.moveTo(x, y - k); g.lineTo(x + k, y); g.lineTo(x, y + k); g.lineTo(x - k, y); g.closePath(); g.lineWidth = 4; g.strokeStyle = pal.ink; g.stroke(); g.fillStyle = hot; g.fill(); g.fillStyle = pal.ink; g.fillRect(x - 3 * u, y - 3 * u, 6 * u, 6 * u); }
    else { g.save(); g.translate(x, y); g.rotate(X.f.rot - e.heading); g.scale(u * 1.2, u * 1.2); g.beginPath(); g.moveTo(0, -11); g.lineTo(9, 9); g.lineTo(0, 5); g.lineTo(-9, 9); g.closePath(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = e.data.rival ? rivalColor(pal) : next; g.fill(); g.restore(); }
  }
  g.restore();
}

/** Minimum zoom at which a marker shows on the full map. */
export function showsAt(m: Marker, scale: number, focus: boolean) {
  if (m.kind === 'track' || m.layer === 'mrt' || !m.builtIn) return true;
  const k = focus ? 0.55 : 1;
  return scale >= (m.pri >= 60 ? 0 : m.pri >= 50 ? 0.16 : m.pri >= 45 ? 0.36 : m.pri >= 40 ? 0.45 : m.pri >= 30 ? 0.62 : m.pri >= 25 ? 0.8 : 0.42) * k;
}

interface Rect { x: number; y: number; w: number; h: number }
class Packer {
  r: number[] = [];
  add(x: number, y: number, w: number, h: number) { this.r.push(x, y, x + w, y + h); }
  free(x: number, y: number, w: number, h: number) {
    const a = this.r;
    for (let i = 0; i < a.length; i += 4) if (x < a[i + 2] && x + w > a[i] && y < a[i + 3] && y + h > a[i + 1]) return false;
    return true;
  }
  take(x: number, y: number, w: number, h: number) { if (!this.free(x, y, w, h)) return false; this.add(x, y, w, h); return true; }
}

/** Binned sample points along drawn lines, used to steer labels away from them. */
class Clutter {
  private cells = new Map<number, number[]>();
  private static C = 48;
  count = 0;
  clear() { this.cells.clear(); this.count = 0; }
  line(X: Xf, l: Line, weight: number, step = 6) {
    let ax = X.X(l[0], l[1]), ay = X.Y(l[0], l[1]);
    const W = X.f.w + 20, H = X.f.h + 20;
    for (let i = 2; i < l.length; i += 2) {
      const bx = X.X(l[i], l[i + 1]), by = X.Y(l[i], l[i + 1]);
      if (Math.max(ax, bx) > -20 && Math.min(ax, bx) < W && Math.max(ay, by) > -20 && Math.min(ay, by) < H) {
        const n = Math.min(600, Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step)));
        for (let k = 0; k < n; k++) {
          const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n;
          if (x < -20 || y < -20 || x > W || y > H) continue;
          const key = Math.floor((x + 48) / Clutter.C) * 1024 + Math.floor((y + 48) / Clutter.C);
          const c = this.cells.get(key); if (c) c.push(x, y, weight); else this.cells.set(key, [x, y, weight]);
          this.count++;
        }
      }
      ax = bx; ay = by;
    }
  }
  cost(x: number, y: number, w: number, h: number) {
    if (!this.count) return 0;
    const C = Clutter.C; let sum = 0;
    for (let i = Math.floor((x + 48) / C); i <= Math.floor((x + w + 48) / C); i++) for (let j = Math.floor((y + 48) / C); j <= Math.floor((y + h + 48) / C); j++) {
      const c = this.cells.get(i * 1024 + j); if (!c) continue;
      for (let k = 0; k < c.length; k += 3) if (c[k] > x && c[k] < x + w && c[k + 1] > y && c[k + 1] < y + h) sum += c[k + 2];
    }
    return sum;
  }
}

export interface DrawOpts {
  layers: Record<LayerId, boolean>;
  focus?: LayerId | null;
  sel?: Marker | null; hover?: Marker | null;
  diagram?: boolean;
  player?: PlayerPose | null;
  t?: number;
  trains?: Train[];
  route?: Line | null;
  waypoint?: { x: number; z: number } | null;
  /** Screen areas covered by panels. */
  blocked?: Rect[];
  highlightLine?: string | null;
  errand?: readonly SimEntity[];
}

const DASH: Record<string, number[]> = { NS: [], EW: [14, 5], NE: [3, 5], CC: [18, 5, 3, 5], DT: [8, 4], TE: [2, 3] };

export class Painter {
  xf = new Xf();
  private widths = new Map<string, number>();
  private runs: { name: string; rank: number; road: Road; anchors: { x: number; z: number; a: number; span: number }[] }[] = [];
  private runsFor = -1;
  /** Markers actually drawn, for hit testing. */
  shown: { m: Marker; x: number; y: number; r: number }[] = [];
  private segs: { g: Float32Array; lane: number; line: string }[] = [];
  private segsKey = '';
  private clutter = new Clutter();
  private A: Along = { x: 0, z: 0, dx: 0, dz: 1, i: 0 };

  constructor(readonly model: MapModel, public pal: Palette) {}

  private font(g: CanvasRenderingContext2D, w: number, size: number, fam = this.pal.ui, it = false) { g.font = `${it ? 'italic ' : ''}${w} ${size.toFixed(1)}px ${fam}`; }
  private tw(g: CanvasRenderingContext2D, s: string) { const k = g.font + '|' + s; let w = this.widths.get(k); if (w === undefined) { if (this.widths.size > 4000) this.widths.clear(); this.widths.set(k, (w = g.measureText(s).width)); } return w; }
  clearText() { this.widths.clear(); }

  private label(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, halo = 3.5) {
    g.lineJoin = 'round'; g.lineWidth = halo; g.strokeStyle = this.pal.halo; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
  }

  /** Rail segments with lanes for stretches shared by two lines. */
  private segments(diagram: boolean) {
    const net = this.model.net, key = `${diagram}|${net.routes.length}`;
    if (key === this.segsKey) return this.segs;
    this.segsKey = key;
    const seen = new Map<string, { g: Float32Array; lane: number; line: string }[]>();
    for (const r of net.routes) {
      const G = diagram ? r.sg : r.g, C = diagram ? r.sc : r.c, at = diagram ? r.sat : r.at;
      for (let i = 0; i + 1 < r.stops.length; i++) {
        const a = r.stops[i], b = r.stops[i + 1], k = a < b ? `${a}-${b}` : `${b}-${a}`;
        const list = seen.get(k) ?? []; seen.set(k, list);
        if (list.some((s) => s.line === r.line)) continue;
        const pts: number[] = [];
        const p = along(G, C, at[i]); pts.push(p.x, p.z);
        for (let j = 0; j < C.length; j++) if (C[j] > at[i] + 0.5 && C[j] < at[i + 1] - 0.5) pts.push(G[j * 2], G[j * 2 + 1]);
        along(G, C, at[i + 1], p); pts.push(p.x, p.z);
        if (a > b) for (let u = 0, v = pts.length - 2; u < v; u += 2, v -= 2) { [pts[u], pts[v]] = [pts[v], pts[u]]; [pts[u + 1], pts[v + 1]] = [pts[v + 1], pts[u + 1]]; }
        list.push({ g: Float32Array.from(pts), lane: list.length, line: r.line });
      }
    }
    this.segs = [];
    for (const l of seen.values()) l.forEach((s, i) => { s.lane = i - (l.length - 1) / 2; this.segs.push(s); });
    this.segs.sort((a, b) => (a.line < b.line ? -1 : 1));
    return this.segs;
  }

  private railPath(g: CanvasRenderingContext2D, l: Line, off: number) {
    const X = this.xf;
    if (!off) { X.path(g, l); return; }
    const n = l.length;
    const dx = X.X(l[n - 2], l[n - 1]) - X.X(l[0], l[1]), dy = X.Y(l[n - 2], l[n - 1]) - X.Y(l[0], l[1]);
    const L = Math.hypot(dx, dy) || 1, nx = (-dy / L) * off, ny = (dx / L) * off;
    g.moveTo(X.X(l[0], l[1]) + nx, X.Y(l[0], l[1]) + ny);
    for (let i = 2; i < n; i += 2) g.lineTo(X.X(l[i], l[i + 1]) + nx, X.Y(l[i], l[i + 1]) + ny);
  }
  railWidth(f: Frame, diagram?: boolean) { return (diagram ? clamp(f.scale * 26, 5, 11) : clamp(3.2 + f.scale * 6.5, 3.5, 9)) * Math.max(0.85, f.u); }

  drawRail(g: CanvasRenderingContext2D, o: { diagram?: boolean; alpha?: number; highlight?: string | null }) {
    const f = this.xf.f, w = this.railWidth(f, o.diagram), net = this.model.net, segs = this.segments(!!o.diagram);
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.globalAlpha = o.alpha ?? 1;
    const by = new Map<string, typeof segs>();
    for (const s of segs) { const l = by.get(s.line); if (l) l.push(s); else by.set(s.line, [s]); }
    g.beginPath(); for (const s of segs) this.railPath(g, s.g, s.lane * (w + 1.5));
    g.strokeStyle = this.pal.halo; g.lineWidth = w + 3.5; g.stroke();
    for (const [line, l] of by) {
      g.globalAlpha = (o.alpha ?? 1) * (o.highlight && o.highlight !== line ? 0.25 : 1);
      g.beginPath(); for (const s of l) this.railPath(g, s.g, s.lane * (w + 1.5));
      g.strokeStyle = net.line(line).color; g.lineWidth = w; g.stroke();
      if (this.pal.safe && DASH[line]?.length) { g.setLineDash(DASH[line]); g.lineCap = 'butt'; g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = w * 0.3; g.stroke(); g.setLineDash([]); g.lineCap = 'round'; }
    }
    g.restore();
  }

  drawTrains(g: CanvasRenderingContext2D, trains: Train[], diagram?: boolean, highlight?: string | null) {
    const f = this.xf.f, X = this.xf, w = this.railWidth(f, diagram), L = Math.max(w * 3.2, 13 * f.u), H = Math.max(w * 1.25, 6.5 * f.u);
    for (const t of trains) {
      if (highlight && t.line !== highlight) continue;
      const wx = diagram ? t.sx : t.x, wz = diagram ? t.sz : t.z; if (!Number.isFinite(wx)) continue;
      const x = X.X(wx, wz), y = X.Y(wx, wz); if (!X.on(x, y, 30)) continue;
      const h = (diagram ? t.sheading : t.heading) - f.rot, off = 0.62 * w;
      g.save(); g.translate(x, y); g.rotate(-h); g.translate(-off, 0);
      g.beginPath(); g.moveTo(0, -L / 2 - 3); g.lineTo(H / 2, -L / 2 + 2); g.lineTo(H / 2, L / 2); g.lineTo(-H / 2, L / 2); g.lineTo(-H / 2, -L / 2 + 2); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 3.2; g.strokeStyle = this.pal.ink; g.stroke();
      g.fillStyle = '#fff'; g.fill();
      g.fillStyle = this.model.net.line(t.line).color; g.fillRect(-H / 2 + 1.4, -L / 2 + 3.5, H - 2.8, L - 5);
      g.fillStyle = '#fff'; for (let k = 1; k < 3; k++) g.fillRect(-H / 2, -L / 2 + (L * k) / 3 + 1, H, 1.3);
      g.restore();
    }
  }

  drawStationDot(g: CanvasRenderingContext2D, s: Station, x: number, y: number, w: number, sel: boolean, t?: number) {
    const u = this.xf.f.u, multi = s.lines.length > 1, r = Math.max(w * 0.85, (multi ? 7.5 : 5.5) * u) + (sel ? 3 : 0);
    if (sel) { const p = t === undefined ? 0.3 : (t % 1.6) / 1.6; g.globalAlpha = 0.9 * (1 - p); g.strokeStyle = this.pal.beacon; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r + 4 + p * 12, 0, 7); g.stroke(); g.globalAlpha = 1; }
    g.beginPath(); g.arc(x, y, r + 1.5, 0, 7); g.fillStyle = this.pal.ink; g.fill();
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.arc(x, y, r - 1.3, 0, 7); g.lineWidth = multi ? 3 : 2.6; g.strokeStyle = multi ? this.pal.ink : this.model.net.line(s.lines[0]).color; g.stroke();
    if (sel) { g.beginPath(); g.arc(x, y, r + 3, 0, 7); g.lineWidth = 3; g.strokeStyle = this.pal.beacon; g.stroke(); }
    if (s.interior) { g.beginPath(); g.arc(x, y, r * 0.35, 0, 7); g.fillStyle = this.pal.ink; g.fill(); }
  }

  pillWidth(g: CanvasRenderingContext2D, codes: string[], size: number) { this.font(g, 700, size); return codes.reduce((a, c) => a + this.tw(g, c) + size * 0.9 + 2, -2); }
  pills(g: CanvasRenderingContext2D, codes: string[], x: number, y: number, size: number) {
    this.font(g, 700, size); g.textAlign = 'center'; g.textBaseline = 'middle';
    const h = size * 1.45;
    for (const c of codes) {
      const L = this.model.net.lineOfCode(c), w = this.tw(g, c) + size * 0.9;
      g.beginPath(); if (g.roundRect) g.roundRect(x, y - h / 2, w, h, h * 0.3); else g.rect(x, y - h / 2, w, h);
      g.lineWidth = 3; g.strokeStyle = this.pal.halo; g.stroke();
      g.fillStyle = L.color; g.fill();
      g.fillStyle = L.text; g.fillText(c, x + w / 2, y + 0.5);
      x += w + 2;
    }
    g.textAlign = 'left';
  }

  drawCourse(g: CanvasRenderingContext2D, c: Course, o: { sel?: boolean; dim?: boolean; t?: number; thin?: boolean } = {}) {
    const X = this.xf, u = X.f.u;
    if (!overlaps(c.b, X.box)) return;
    const w = (o.sel ? 7 : o.thin ? 3.5 : 4.5) * u;
    g.save(); g.lineJoin = g.lineCap = 'round'; g.globalAlpha = o.dim ? 0.35 : 1;
    g.beginPath(); X.path(g, c.line);
    if (o.sel) {
      g.strokeStyle = this.pal.glow; g.lineWidth = w + 14 * u; g.stroke();
      for (const e of c.extra) if (!e.air) {
        g.beginPath(); X.path(g, e.l);
        g.strokeStyle = this.pal.halo; g.lineWidth = w * 0.45 + 3 * u; g.stroke();
        g.strokeStyle = c.color; g.lineWidth = w * 0.45; g.globalAlpha = 0.75; g.stroke(); g.globalAlpha = 1;
      }
      g.beginPath(); X.path(g, c.line);
    }
    g.strokeStyle = this.pal.halo; g.lineWidth = w + 4 * u; g.stroke();
    g.strokeStyle = c.color; g.lineWidth = w; g.stroke();
    if (o.sel) {
      for (const e of c.extra) if (e.air) {
        g.beginPath(); X.path(g, e.l); g.lineCap = 'butt'; g.setLineDash([8 * u, 6 * u]);
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = w * 0.75; g.stroke(); g.setLineDash([]); g.lineCap = 'round';
      }
      const step = (46 * u) / X.f.scale, phase = ((o.t ?? 0) * 0.8) % 1;
      g.strokeStyle = this.pal.ink; g.lineWidth = 1.8 * u;
      g.beginPath();
      for (let s = phase * step; s < c.len; s += step) {
        const a = along(c.line, c.c, s, this.A), x = X.X(a.x, a.z), y = X.Y(a.x, a.z);
        if (!X.on(x, y, 10)) continue;
        const dx = a.dx * X.cs - a.dz * X.sn, dy = a.dx * X.sn + a.dz * X.cs, k = 2.6 * u;
        g.moveTo(x - dx * k + dy * k, y - dy * k - dx * k); g.lineTo(x + dx * k, y + dy * k); g.lineTo(x - dx * k - dy * k, y - dy * k + dx * k);
      }
      g.stroke();
      // Start bar.
      const a = along(c.line, c.c, clamp(c.start, 1, c.len - 1), this.A), x = X.X(a.x, a.z), y = X.Y(a.x, a.z), dx = a.dx * X.cs - a.dz * X.sn, dy = a.dx * X.sn + a.dz * X.cs, k = 9 * u;
      g.lineCap = 'butt'; g.beginPath(); g.moveTo(x - dy * k, y + dx * k); g.lineTo(x + dy * k, y - dx * k);
      g.strokeStyle = this.pal.ink; g.lineWidth = 7 * u; g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 3.5 * u; g.stroke();
      if (!c.closed) { const e = along(c.line, c.c, c.finish ?? c.len, this.A); g.beginPath(); g.arc(X.X(e.x, e.z), X.Y(e.x, e.z), 6 * u, 0, 7); g.fillStyle = this.pal.ink; g.fill(); g.strokeStyle = c.color; g.lineWidth = 3 * u; g.stroke(); }
    }
    g.restore();
  }

  drawRoute(g: CanvasRenderingContext2D, route: Line | null | undefined, from: PlayerPose | null | undefined, to: { x: number; z: number } | null | undefined) {
    if (!to) return;
    if (route) route = this.model.keepLine(route);
    if (from) from = clampInside(this.model.area, from, 0);
    const X = this.xf, u = X.f.u;
    g.save(); g.lineJoin = g.lineCap = 'round'; g.beginPath();
    if (from) { g.moveTo(X.X(from.x, from.z), X.Y(from.x, from.z)); if (route) for (let i = 2; i < route.length; i += 2) g.lineTo(X.X(route[i], route[i + 1]), X.Y(route[i], route[i + 1])); else g.lineTo(X.X(to.x, to.z), X.Y(to.x, to.z)); }
    else if (route) X.path(g, route);
    // Dashes over a light core keep the route apart from the solid rail lines.
    g.strokeStyle = this.pal.ink; g.lineWidth = 10 * u; g.stroke();
    g.strokeStyle = this.pal.sail; g.lineWidth = 5.5 * u; g.stroke();
    g.lineCap = 'butt'; g.setLineDash(route ? [9 * u, 6 * u] : [4 * u, 8 * u]);
    g.strokeStyle = this.pal.route; g.lineWidth = 6 * u; g.stroke();
    g.restore();
  }

  private streetRuns() {
    const C = this.model.city;
    if (this.runsFor !== C.version) {
      this.runsFor = C.version;
      this.runs = C.labelRuns().map((r) => {
        const anchors: { x: number; z: number; a: number; span: number }[] = [];
        for (const span of [320, 160]) {
          const n = Math.floor(r.road.len / span);
          if (!n) continue;
          const st = r.road.len / n;
          for (let i = 0; i < n; i++) {
            const s = (i + 0.5) * st, a = along(r.road.l, r.road.c, s - span / 2), b = along(r.road.l, r.road.c, s + span / 2), m = along(r.road.l, r.road.c, s);
            const chord = Math.hypot(b.x - a.x, b.z - a.z);
            if (chord < span * 0.97) continue;
            anchors.push({ x: m.x, z: m.z, a: Math.atan2(b.z - a.z, b.x - a.x), span });
          }
          anchors.splice(0, anchors.length, ...anchors.filter((q) => C.contains(q.x, q.z, -80)));
          if (anchors.length) break;
        }
        return { ...r, anchors };
      }).filter((r) => r.anchors.length);
    }
    return this.runs;
  }

  /** Full overlay for the map screen. */
  draw(g: CanvasRenderingContext2D, f: Frame, o: DrawOpts) {
    const X = this.xf.set(f), pal = this.pal, u = f.u, net = this.model.net;
    X.screen(g);
    const all = this.model.markers(), sel = o.sel ?? null, sc = f.scale;
    this.shown = [];
    const pack = new Packer();
    for (const b of o.blocked ?? []) pack.add(b.x, b.y, b.w, b.h);

    const clutter = this.clutter; clutter.clear();
    const pos = (m: Marker): [number, number] => (o.diagram && m.station ? [m.station.sx, m.station.sz] : [m.x, m.z]);

    if (o.diagram) {
      g.fillStyle = pal.diagram; g.fillRect(0, 0, f.w, f.h);
      const st = 100 * sc;
      if (st > 14) { g.fillStyle = pal.grid; const step = st < 28 ? st * 4 : st, gx = ((X.X(0, 0) % step) + step) % step, gy = ((X.Y(0, 0) % step) + step) % step; for (let x = gx; x < f.w; x += step) for (let y = gy; y < f.h; y += step) g.fillRect(x - 1, y - 1, 2, 2); }
    } else if (o.layers.mrt) { g.globalAlpha = o.focus === 'mrt' ? 1 : 0.6; g.fillStyle = pal.fade; g.fillRect(0, 0, f.w, f.h); g.globalAlpha = 1; }
    if (o.diagram || o.layers.mrt) {
      this.drawRail(g, { diagram: o.diagram, highlight: o.highlightLine, alpha: sel?.course ? 0.5 : 1 });
      if (o.trains) this.drawTrains(g, o.trains, o.diagram, o.highlightLine);
      for (const s of this.segments(!!o.diagram)) clutter.line(X, s.g, o.diagram ? 2 : 1);
    }
    if (!o.diagram) {
      drawEdge(g, X, this.model.edge, pal, { avoid: [o.player, o.waypoint] });
      this.drawRoute(g, o.route, o.player, o.waypoint);
      if (o.layers.tracks || sel?.course) {
        const cs = this.model.courseList();
        for (const c of cs) if (c !== sel?.course && o.layers.tracks) this.drawCourse(g, c, { dim: !!sel?.course || o.focus === 'mrt' || (o.layers.mrt && o.focus !== 'tracks') });
        if (sel?.course) this.drawCourse(g, sel.course, { sel: true, t: o.t });
        const faint = !!sel?.course || o.focus === 'mrt' || (o.layers.mrt && o.focus !== 'tracks');
        for (const c of cs) if (c === sel?.course || o.layers.tracks) clutter.line(X, c.line, c === sel?.course ? 6 : faint ? 0.8 : 4);
      }
    }

    // Collect visible markers, most important first, thinning overlaps.
    const cand: { m: Marker; x: number; y: number; r: number; k: number }[] = [];
    const w = this.railWidth(f, o.diagram);
    for (const m of all) {
      const hot = m === sel || m === o.hover;
      if (o.diagram ? !m.station : !o.layers[m.layer] && !hot) continue;
      if (!hot && !showsAt(m, sc, o.focus === m.layer)) continue;
      if (!hot && o.focus === 'mrt' && !m.station) continue;
      const [wx, wz] = pos(m);
      if (!inBox(X.box, wx, wz)) continue;
      const x = X.X(wx, wz), y = X.Y(wx, wz);
      if (!X.on(x, y, 60)) continue;
      cand.push({ m, x, y, r: m.station ? Math.max(w, 8 * u) : markerRadius(m, u), k: hot ? 1000 : m.pri + (o.focus === m.layer ? 100 : 0) });
    }
    if (o.diagram) {
      const have = new Set(cand.map((c) => c.m.station));
      for (const s of net.stations) if (!have.has(s)) { const x = X.X(s.sx, s.sz), y = X.Y(s.sx, s.sz); if (X.on(x, y, 60)) cand.push({ m: this.outer(s), x, y, r: Math.max(w, 8 * u), k: 10 }); }
    }
    cand.sort((a, b) => b.k - a.k);
    for (const c of cand) {
      const fixed = c.k >= 100 || c.m.station;
      if (!fixed && !pack.free(c.x - c.r, c.y - c.r, c.r * 2, c.r * 2) && this.shown.some((s) => Math.hypot(s.x - c.x, s.y - c.y) < (s.r + c.r) * 1.05)) continue;
      pack.add(c.x - c.r, c.y - c.r, c.r * 2, c.r * 2);
      this.shown.push(c);
    }
    if (o.player && !o.diagram) pack.add(X.X(o.player.x, o.player.z) - 22 * u, X.Y(o.player.x, o.player.z) - 22 * u, 44 * u, 44 * u);
    if (o.waypoint && !o.diagram) pack.add(X.X(o.waypoint.x, o.waypoint.z) - 12 * u, X.Y(o.waypoint.x, o.waypoint.z) - 44 * u, 24 * u, 30 * u);
    const exitBoxes: { id: string; x: number; y: number; w: number }[] = [];
    if (!o.diagram && sc > 1.1) {
      this.font(g, 700, 11 * Math.max(1, u));
      for (const s of this.shown) for (const e of s.m.station?.exits ?? []) {
        if (!withinArea(this.model.area, e)) continue;
        const ex = X.X(e.x, e.z), ey = X.Y(e.x, e.z); if (!X.on(ex, ey, 10) || Math.hypot(ex - s.x, ey - s.y) < 16) continue;
        const id = e.id.length > 4 ? '' : e.id, bw = Math.max(15, this.tw(g, id) + 8);
        if (pack.take(ex - bw / 2 - 2, ey - 9, bw + 4, 18)) exitBoxes.push({ id, x: ex, y: ey, w: bw });
      }
    }

    g.textBaseline = 'middle';
    const placeLabels = (list: typeof cand) => {
      for (const { m, x, y, r } of list) {
        const hot = m === sel || m === o.hover, st = m.station;
        if (!hot && !o.diagram && !st && m.kind !== 'track' && m.pri < 50 && sc < 0.5 && o.focus !== m.layer) continue;
        if (!hot && st && !o.diagram && o.focus !== 'mrt' && sc < (st.lines.length > 2 ? 0 : st.lines.length > 1 ? 0.24 : 0.45)) continue;
        const size = (hot ? 18 : o.diagram && sc < 0.3 ? 15.5 : st || m.kind === 'track' || m.pri >= 60 ? 16.5 : 15) * u, tws = Math.max(size, 11);
        this.font(g, hot || st || m.pri >= 60 ? 700 : 600, tws);
        const fw = g.font, name = m.name;
        const tw = this.tw(g, name);
        const showPills = !!st && (o.diagram ? sc > 0.16 : sc > 0.3 || (o.focus === 'mrt' && sc > 0.2));
        const ps = Math.max(10, 12 * u), pw = showPills ? this.pillWidth(g, st!.codes, ps) : 0;
        const bw = Math.max(tw, pw), bh = tws * 1.2 + (showPills ? ps * 1.7 : 0);
        const gap = r + 7 * u + (hot ? 4 : 0);
        const spots: [number, number, number][] = [[x + gap, y - bh / 2, 0], [x - gap - bw, y - bh / 2, 1], [x - bw / 2, y + gap - 2, 0.5], [x - bw / 2, y - gap - bh + 2, 0.5]];
        spots.push([x + gap, y + gap * 0.5, 0], [x + gap, y - gap * 0.5 - bh, 0], [x - gap - bw, y + gap * 0.5, 1], [x - gap - bw, y - gap * 0.5 - bh, 1]);
        let s: [number, number, number] | undefined, best = Infinity;
        const reach = o.diagram ? 2 : st || hot || m.kind === 'track' ? 3 : 1;
        for (let ring = 0; ring < reach && best > 3; ring++) {
          const push = ring * 16 * u;
          spots.forEach((q, i) => {
            const a = q[0] + (q[2] === 0 ? push : q[2] === 1 ? -push : 0), b = q[1] + (q[2] === 0.5 ? (q[1] > y ? push : -push) : 0);
            if (!(a > 4 && a + bw < f.w - 4 && b > 4 && b + bh < f.h - 4 && pack.free(a - 3, b - 1, bw + 6, bh + 2))) return;
            const k = clutter.cost(a - 5, b - 3, bw + 10, bh + 6) + i * 0.35 + ring * 4;
            if (k < best) { best = k; s = [a, b, q[2]]; }
          });
        }
        if (s && !hot && !o.diagram && best > (st ? 40 : 30) && m.kind !== 'track') continue;
        if (!s && hot) s = spots.find(([a, b]) => a > 4 && a + bw < f.w - 4 && b > 4 && b + bh < f.h - 4) ?? spots[0];
        if (!s) continue;
        pack.add(s[0] - 4, s[1] - 2, bw + 8, bh + 4);
        const nx = clamp(x, s[0], s[0] + bw), ny = clamp(y, s[1] + 3, s[1] + bh - 3), far = Math.hypot(nx - x, ny - y);
        if (far > gap + 12 * u && s[2] !== 0.5) {
          const ex = nx + (x < nx ? -4 : 4), k0 = (r + 2) / far;
          g.beginPath(); g.moveTo(x + (nx - x) * k0, y + (ny - y) * k0); g.lineTo(ex, ny);
          g.strokeStyle = pal.halo; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = pal.mist; g.lineWidth = 1.2; g.stroke();
        }
        if (best > (o.diagram ? 14 : 6)) {
          // Unavoidable overlap: set the label on a plate.
          g.beginPath(); if (g.roundRect) g.roundRect(s[0] - 6, s[1] - 2, bw + 12, bh + 4, 4); else g.rect(s[0] - 6, s[1] - 2, bw + 12, bh + 4);
          g.fillStyle = `rgba(${pal.fadeSolid},0.72)`; g.fill();
        }
        g.font = fw; g.textAlign = 'left';
        this.label(g, name, s[0] + (bw - tw) * s[2], s[1] + tws * 0.6, hot ? pal.beacon : pal.sail, hot ? 5 : 4);
        if (showPills) this.pills(g, st!.codes, s[0] + (bw - pw) * s[2], s[1] + tws * 1.2 + ps * 0.95, ps);
      }
    };

    placeLabels(this.shown.filter((s) => s.m === sel || s.m === o.hover) as typeof cand);

    if (!o.diagram && sc < 1.1) {
      // District names.
      const size = clamp(13 + sc * 10, 13, 18) * u, quiet = o.layers.mrt;
      this.districts(g, pack, 1, Math.max(size, 11), quiet);
    }
    const hi = this.shown.filter((s) => s.m !== sel && s.m !== o.hover) as typeof cand;
    // With the whole city's errands in view, name only the nearest few.
    const crowd = !o.diagram && sc < 0.45 && hi.filter((c) => c.m.errand).length > 12;
    const from = o.player ? { x: X.X(o.player.x, o.player.z), y: X.Y(o.player.x, o.player.z) } : { x: f.ox, y: f.oy };
    const near = crowd ? new Set(hi.filter((c) => c.m.errand && !c.m.rival).sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y)).slice(0, 6)) : null;
    const named = near ? hi.filter((c) => (c.m.errand ? !!c.m.rival || near.has(c) : o.focus !== 'errands' && o.focus !== 'collectibles')) : hi;
    placeLabels(o.diagram ? hi : named.filter((c) => c.k >= 50));
    if (!o.diagram) {
      if (o.focus !== 'mrt') {
        this.waters(g, pack);
        if (sc > 0.3) this.districts(g, pack, 2, Math.max(11, 15 * u), false);
        this.districts(g, pack, 3, Math.max(11, 15 * u), true);
        const used = this.streets(g, pack, 5);
        placeLabels(named.filter((c) => c.k < 50));
        this.streets(g, pack, 40, used);
      } else this.waters(g, pack);
    }

    if (exitBoxes.length) {
      this.font(g, 700, 11 * Math.max(1, u)); g.textAlign = 'center';
      for (const { x: ex, y: ey, w: bw, id } of exitBoxes) {
        g.fillStyle = pal.ink; g.fillRect(ex - bw / 2 - 1.5, ey - 8.5, bw + 3, 17); g.fillStyle = pal.beacon; g.fillRect(ex - bw / 2, ey - 7, bw, 14);
        g.fillStyle = pal.ink; g.fillText(id, ex, ey + 0.5);
      }
    }
    if (!o.diagram) for (const { m, x, y } of this.shown) if (m.radius) drawHint(g, x, y, m.radius * sc, markerColor(m, pal), pal);
    if (!o.diagram && sel?.ref && sel.errand && !o.errand) {
      const gl = sel.rival ? lineOf(sel.rival.def.patrol) : guideOf(this.model.cruiseView?.errand?.(sel.ref), true);
      if (gl) drawGuide(g, X, this.model.keepLine(gl.l)!, pal, markerColor(sel, pal));
    }
    if (!o.diagram && o.errand) drawErrand(g, X, o.errand, pal, 0, this.model.keepLine(guideOf(this.model.cruise?.def)?.l));
    for (let i = this.shown.length - 1; i >= 0; i--) {
      const { m, x, y, r } = this.shown[i], hot = m === sel;
      if (m.station) {
        const dim = o.highlightLine && !m.station.lines.includes(o.highlightLine);
        if (dim) g.globalAlpha = 0.3;
        this.drawStationDot(g, m.station, x, y, w, hot || m === o.hover, hot ? o.t : undefined);
        g.globalAlpha = 1;
      } else drawMarker(g, m, x, y, r * (m === o.hover && !hot ? 1.15 : 1), pal, { sel: hot, t: o.t, dim: !hot && ((!!o.focus && o.focus !== m.layer) || (!!sel?.course && m.kind !== 'track') || (o.layers.mrt && !o.focus && m.pri < 60)) });
    }
    if (!o.diagram) {
      if (o.waypoint) drawPin(g, X.X(o.waypoint.x, o.waypoint.z), X.Y(o.waypoint.x, o.waypoint.z) - (this.shown.some((s) => Math.hypot(s.m.x - o.waypoint!.x, s.m.z - o.waypoint!.z) < 5) ? 10 * u : 0), u * 1.15, pal);
      if (o.player) drawPlayer(g, X.X(o.player.x, o.player.z), X.Y(o.player.x, o.player.z), f.rot - o.player.heading, Math.max(1.5, u * 1.9), pal);
    }
    g.textAlign = 'left';
  }

  private outs = new Map<Station, Marker>();
  private outer(s: Station): Marker {
    let m = this.outs.get(s);
    if (!m) this.outs.set(s, (m = { id: `mrt:${s.id}`, kind: 'mrt', layer: 'mrt', glyph: 'mrt', pri: 40, name: s.name, x: s.x, z: s.z, station: s, travel: false, builtIn: true, district: 'Outside the drive area' }));
    return m;
  }

  private districts(g: CanvasRenderingContext2D, pack: Packer, tier: number, size: number, quiet: boolean) {
    const X = this.xf;
    this.font(g, 800, size, this.pal.display, true); g.textAlign = 'center';
    (g as any).letterSpacing = `${(size * 0.12).toFixed(1)}px`;
    g.globalAlpha = quiet ? 0.55 : 1;
    for (const d of DISTRICTS) {
      if (d.tier !== tier || !inBox(X.box, d.x, d.z)) continue;
      const x = X.X(d.x, d.z), y = X.Y(d.x, d.z); if (!X.on(x, y, 0) || x < 40 || x > X.f.w - 40) continue;
      const s = d.name.toUpperCase(), w = this.tw(g, s), h = size * 1.3;
      let off: number | undefined, least = Infinity;
      for (const k of [0, -1, 1, -2, 2]) {
        const yy = y + k * (size * 1.9); if (!pack.free(x - w / 2 - 6, yy - h / 2, w + 12, h)) continue;
        const cost = this.clutter.cost(x - w / 2, yy - h / 2, w, h) + Math.abs(k) * 3;
        if (cost < least) { least = cost; off = yy; }
      }
      if (off === undefined) continue;
      pack.add(x - w / 2 - 10, off - h / 2 - 2, w + 20, h + 4);
      this.label(g, s, x, off, this.pal.district, 3);
    }
    (g as any).letterSpacing = '0px'; g.globalAlpha = 1; g.textAlign = 'left';
  }
  private waters(g: CanvasRenderingContext2D, pack: Packer) {
    const X = this.xf, f = X.f;
    g.textAlign = 'center'; (g as any).letterSpacing = '1.5px';
    const done = new Set<string>();
    for (const w of WATERS) {
      if (done.has(w.name) || (!w.big && f.scale < 0.25)) continue;
      this.font(g, 600, Math.max(11, (w.big ? 18 : 15) * f.u), this.pal.ui, true);
      const x = X.X(w.x, w.z), y = X.Y(w.x, w.z), tw = this.tw(g, w.name); if (!X.on(x, y)) continue;
      if (!this.rotated(g, pack, w.name, x, y, (w.a * Math.PI) / 180 + f.rot, tw, 16 * f.u, this.pal.waterText, true)) continue;
      done.add(w.name);
    }
    (g as any).letterSpacing = '0px'; g.textAlign = 'left';
  }
  private rotated(g: CanvasRenderingContext2D, pack: Packer, s: string, x: number, y: number, a: number, w: number, h: number, color: string, bare = false) {
    if (Math.cos(a) < 0) a += Math.PI;
    const c = Math.cos(a), sn = Math.sin(a), n = Math.max(1, Math.ceil(w / (h * 1.5))), cell = w / n;
    const bw = Math.abs(c) * cell + Math.abs(sn) * h * 0.8, bh = Math.abs(sn) * cell + Math.abs(c) * h * 0.8;
    const at = (i: number) => ((i + 0.5) * cell - w / 2);
    for (let i = 0, hit = 0; i < n; i++) {
      const a = x + c * at(i) - bw / 2, b = y + sn * at(i) - bh / 2;
      if (!pack.free(a, b, bw, bh)) return false;
      if (!bare && (hit += this.clutter.cost(a, b, bw, bh)) > 12) return false;
    }
    for (let i = 0; i < n; i++) pack.add(x + c * at(i) - bw / 2, y + sn * at(i) - bh / 2, bw, bh);
    g.save(); g.translate(x, y); g.rotate(a);
    if (bare) { g.fillStyle = color; g.fillText(s, 0, 0); } else this.label(g, s, 0, 0, color, 4);
    g.restore();
    return true;
  }
  private streets(g: CanvasRenderingContext2D, pack: Packer, most: number, used = new Map<string, [number, number][]>()) {
    const X = this.xf, f = X.f;
    if (f.scale < (most < 10 ? 0.22 : 0.28)) return used;
    const min = most < 10 ? 4 : f.scale > 1.3 ? 1 : f.scale > 0.85 ? 2 : f.scale > 0.5 ? 3 : 4;
    const size = Math.max(12.5, (f.scale > 1 ? 18.5 : 17) * f.u);
    this.font(g, 700, size); g.textAlign = 'center';
    let count = 0;
    for (const r of this.streetRuns()) {
      if (r.rank < min || count >= most) break;
      if (!overlaps(r.road.b, X.box)) continue;
      const name = r.name.replace(/ Road$/, ' Rd').replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Drive$/, ' Dr').replace(/ Boulevard$/, ' Blvd');
      const w = this.tw(g, name);
      for (const a of r.anchors) {
        if (w > a.span * f.scale * 1.5) break;
        const x = X.X(a.x, a.z), y = X.Y(a.x, a.z); if (!X.on(x, y, -w / 3)) continue;
        const l = used.get(r.name);
        if (l && (most < 10 || l.some(([px, py]) => Math.hypot(px - x, py - y) < 560))) continue;
        if (this.rotated(g, pack, name, x, y, a.a + f.rot, w + 8, size * 1.15, this.pal.street)) { if (l) l.push([x, y]); else used.set(r.name, [[x, y]]); count++; }
      }
    }
    g.textAlign = 'left';
    return used;
  }

  pick(x: number, y: number, max = 22): Marker | null {
    let best: Marker | null = null, bd = Infinity;
    for (const s of this.shown) { const d = Math.hypot(s.x - x, s.y - y); if (d < Math.max(max, s.r + 4) && d < bd) { bd = d; best = s.m; } }
    return best;
  }
}
