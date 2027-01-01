/** The playable edge on maps: shaded out-of-bounds, a striped boundary and closed-off crossings. */
import type { Rect2 } from '../../core/geo';
import { clampInside, inBounds, waypointInside, type SnapRoads } from '../../sim/race/edge/contain';
import type { EdgeService, EdgeShape } from '../../sim/race/edge/types';
import type { Palette } from './palette';
import type { Xf } from './render';

type Host = { race?: { sim?: { services?: Record<string, any>; config?: { options?: Record<string, any> } }; track?: { def?: { layout?: string } } } | null; ctx?: { world?: { bounds?: Rect2; services?: { get(k: string): any } } } };

/** The playable area of free roam: the running session's, else the world's. */
export function playArea(ui: Host): Rect2 | null {
  const r = ui.race, e = edgeOf(r);
  if (e?.shape?.mode === 'roam') return e.shape.bounds;
  if (r?.track?.def?.layout === 'open' && (r.sim?.config?.options?.edge === false || r.sim?.config?.options?.gameplay === false)) return null;
  return ui.ctx?.world?.bounds ?? null;
}

/** Keep a waypoint or destination inside the city edge. Waypoints belong to free roam, also between sessions. */
export function insideEdge<T extends { x: number; z: number; y?: number }>(ui: Host, w: T): T {
  return w ? waypointInside(playArea(ui), w, ui.ctx?.world?.services?.get('roads') as SnapRoads | undefined) : w;
}

export const withinArea = inBounds;

/** Destinations already inside stay put; others move well inside. */
export function arriveInside<T extends { x: number; z: number; y?: number }>(b: Rect2 | null, to: T): T {
  return inBounds(b, to, 5) ? to : clampInside(b, to);
}

/** Clamp every point of a flat [x, z, ...] line. Returns the same line when nothing moved. */
export function lineInside<L extends ArrayLike<number>>(b: Rect2 | null, l: L): L | Float32Array {
  if (!b) return l;
  for (let i = 0; i < l.length; i += 2) {
    if (l[i] >= b.minX && l[i] <= b.maxX && l[i + 1] >= b.minZ && l[i + 1] <= b.maxZ) continue;
    const o = Float32Array.from(l);
    for (let j = i; j < o.length; j += 2) { o[j] = Math.min(b.maxX, Math.max(b.minX, o[j])); o[j + 1] = Math.min(b.maxZ, Math.max(b.minZ, o[j + 1])); }
    return o;
  }
  return l;
}

export const edgeOf = (r: { sim?: { services?: Record<string, any> } } | null | undefined): EdgeService | undefined => r?.sim?.services?.edge;

const hatches = new Map<string, CanvasPattern | null>();
function hatch(g: CanvasRenderingContext2D, color: string) {
  let p = hatches.get(color);
  if (p !== undefined) return p;
  const c = document.createElement('canvas'); c.width = c.height = 14;
  const x = c.getContext('2d')!;
  x.strokeStyle = color; x.globalAlpha = 0.14; x.lineWidth = 2; x.beginPath();
  for (const o of [-14, 0, 14]) { x.moveTo(o, 14); x.lineTo(o + 14, 0); }
  x.stroke();
  hatches.set(color, (p = g.createPattern(c, 'repeat')));
  return p;
}

export const edgeColor = (pal: Palette) => (pal.safe ? '#E69F00' : pal.coral);

/** Flat copies of crossing spans, cached per shape. */
const crossings = new WeakMap<EdgeShape, number[][]>();
function crossingsOf(s: EdgeShape) {
  let l = crossings.get(s);
  if (!l) crossings.set(s, (l = s.spans.filter((q) => q.crossing).map((q) => [q.points[0].x, q.points[0].z, q.points[q.points.length - 1].x, q.points[q.points.length - 1].z])));
  return l;
}

export function drawEdge(g: CanvasRenderingContext2D, X: Xf, s: EdgeShape | null | undefined, pal: Palette, o: { mini?: boolean; alert?: number; avoid?: ({ x: number; z: number } | null | undefined)[] } = {}) {
  if (!s?.rings.length) return;
  const f = X.f, u = f.u, b = s.bounds, roam = s.mode === 'roam';
  if (roam && b && X.box.x0 > b.minX && X.box.x1 < b.maxX && X.box.z0 > b.minZ && X.box.z1 < b.maxZ) return;
  const c = edgeColor(pal), w = (roam ? (o.mini ? 5 : 4) : o.mini ? 3.5 : 2.6) * Math.max(0.8, u);
  const trace = () => { for (const r of s.rings) { X.path(g, r); g.closePath(); } };
  const outside = () => { g.beginPath(); g.rect(-50, -50, f.w + 100, f.h + 100); trace(); };
  g.save(); g.lineJoin = 'round';
  outside();
  g.fillStyle = `rgba(${pal.fadeSolid},${pal.contrast ? 0.8 : roam ? 0.68 : 0.6})`; g.fill('evenodd');
  const pat = hatch(g, c);
  if (pat) { g.fillStyle = pat; g.fill('evenodd'); }
  // A soft band just outside the line.
  g.save(); outside(); g.clip('evenodd');
  g.beginPath(); trace(); g.strokeStyle = c; g.globalAlpha = 0.22 + 0.25 * (o.alert ?? 0); g.lineWidth = w * (roam ? 7 : 3); g.stroke();
  g.restore();
  if (!roam) { g.beginPath(); trace(); g.fillStyle = 'rgba(243,237,225,0.38)'; g.fill('evenodd'); }
  g.beginPath(); trace();
  g.strokeStyle = pal.ink; g.lineWidth = w + 3.5 * u; g.stroke();
  g.strokeStyle = c; g.lineWidth = w; g.stroke();
  if (roam || f.scale > 0.6) { g.setLineDash([w * 2.2, w * 2.2]); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = w * 0.55; g.stroke(); g.setLineDash([]); }
  // Closed crossings: a heavier bar across the road.
  if (f.scale > (roam ? 0.35 : 1)) {
    g.beginPath();
    for (const [ax, az, bx, bz] of crossingsOf(s)) {
      let x0 = X.X(ax, az), y0 = X.Y(ax, az), x1 = X.X(bx, bz), y1 = X.Y(bx, bz);
      if (!X.on(x0, y0, 20)) continue;
      const L = Math.hypot(x1 - x0, y1 - y0) || 1, grow = Math.max(0, 14 * u - L) / 2 / L, dx = (x1 - x0) * grow, dy = (y1 - y0) * grow;
      x0 -= dx; y0 -= dy; x1 += dx; y1 += dy;
      g.moveTo(x0, y0); g.lineTo(x1, y1);
    }
    g.strokeStyle = pal.ink; g.lineWidth = w * 2.2 + 3; g.stroke();
    g.strokeStyle = c; g.lineWidth = w * 2.2; g.stroke();
    g.setLineDash([w, w]); g.strokeStyle = '#fff'; g.lineWidth = w * 1.5; g.stroke(); g.setLineDash([]);
  }
  if (roam && b && !o.mini) {
    // Name the boundary on each visible side.
    const size = Math.max(12, 15 * u), gap = size * 1.3;
    g.font = `800 ${size}px ${pal.display}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const half = g.measureText('EDGE OF THE CITY').width / 2 + 12;
    for (const [fixed, dx, dz] of [[b.minZ, 0, -1], [b.maxZ, 0, 1], [b.minX, -1, 0], [b.maxX, 1, 0]]) {
      // Slide along the side to a spot that is on screen and clear of the player and waypoint.
      const lo = dx ? b.minZ : b.minX, hi = dx ? b.maxZ : b.maxX, mid = dx ? f.z : f.x;
      let best = -Infinity, px = 0, py = 0;
      for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const v = Math.min(hi - half / f.scale, Math.max(lo + half / f.scale, mid + (step * half * 0.8) / f.scale));
        const x = dx ? fixed : v, z = dx ? v : fixed, qx = X.X(x, z) + dx * gap, qy = X.Y(x, z) + dz * gap;
        if (qx < (dx ? 10 : half) || qx > f.w - (dx ? 10 : half) || qy < (dx ? half : 60 * u) || qy > f.h - (dx ? half : 60 * u)) continue;
        let clear = half * 1.6;
        for (const a of o.avoid ?? []) if (a) clear = Math.min(clear, Math.hypot(X.X(a.x, a.z) - qx, X.Y(a.x, a.z) - qy));
        const score = clear - Math.abs(step);
        if (score > best) { best = score; px = qx; py = qy; }
      }
      if (best === -Infinity) continue;
      g.save(); g.translate(px, py); if (dx) g.rotate((dx * Math.PI) / 2);
      g.lineWidth = 4; g.strokeStyle = pal.halo; g.strokeText('EDGE OF THE CITY', 0, 0); g.fillStyle = c; g.fillText('EDGE OF THE CITY', 0, 0);
      g.restore();
    }
  }
  g.restore();
}
