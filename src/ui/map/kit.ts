/** Lazily loaded half of the map feature. */
import type { Ui } from '../core/types';
import type { CityMapExt } from './map.feature';
import { districtAt } from './places';
import { drawMarker, markerRadius, Painter } from './render';
import { createRoam } from './roam';
import { kit } from './shared';

const memo = new WeakMap<Ui, CityMapExt & { roam: ReturnType<typeof createRoam> }>();

export function start(ui: Ui) {
  let s = memo.get(ui);
  if (s) return s;
  const K = kit(ui), M = K.model, painter = new Painter(M, K.pal);
  K.subs.add((p) => (painter.pal = p));
  void M.loaded.then(() => {
    let n = 0;
    const step = () => { if (n++ < 40 && !document.hidden && K.base.warm()) setTimeout(step, 30); };
    setTimeout(step, 200);
  });
  s = {
    ready: M.loaded.then(async (ok) => { await M.roadsReady; return ok; }),
    draw(g, v) {
      const m = g.getTransform(), dpr = Math.abs(m.a) || 1;
      const rot = v.rotation || 0;
      g.save();
      if (m.e || m.f || m.b) {
        // Destination offset inside a larger canvas: go through a scratch surface.
        const c = (scratch ??= document.createElement('canvas'));
        const w = Math.ceil(v.w * dpr), hh = Math.ceil(v.h * dpr);
        if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
        paint(c.getContext('2d')!, dpr);
        g.drawImage(c, 0, 0, v.w, v.h);
      } else { g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(0, 0, v.w * dpr, v.h * dpr); g.clip(); paint(g, dpr); }
      g.restore();
      function paint(t: CanvasRenderingContext2D, d: number) {
        K.base.draw(t, { ...v, rotation: rot }, d, 8);
        const X = painter.xf.set({ x: v.x, z: v.z, rot, scale: v.scale, w: v.w, h: v.h, ox: v.w / 2, oy: v.h / 2, dpr: d, u: 0.8 });
        for (const c of M.courseList()) painter.drawCourse(t, c, { thin: true });
        for (const mk of M.markers()) {
          if (mk.builtIn && mk.layer !== 'mrt' && mk.layer !== 'tracks' && mk.pri < 48) continue;
          const x = X.X(mk.x, mk.z), y = X.Y(mk.x, mk.z);
          if (!X.on(x, y, 12)) continue;
          if (mk.station) painter.drawStationDot(t, mk.station, x, y, 6, false); else drawMarker(t, mk, x, y, markerRadius(mk, 0.8), K.pal);
        }
      }
    },
    streetAt: (x, z) => M.city.streetAt(x, z),
    markers: () => M.publicMarkers(),
    safeSpot: (x, z) => M.city.arrival(x, z),
    districtAt: (x, z) => districtAt(x, z)?.name ?? null,
    roam: createRoam(ui, K),
  };
  memo.set(ui, s);
  return s;
}
let scratch: HTMLCanvasElement | undefined;
