/** Gentle warning when the player nears the edge of the map, in every mode. */
import './edge.css';
import type { RaceSession } from '../../core/world-types';
import type { EdgeService, EdgeWarning } from '../../sim/race/edge/types';
import { h, show, text, toggle } from '../core/dom';
import type { Feature, FeatureDef } from '../core/types';

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 17-8-4.5L4 20z" fill="currentColor"/></svg>';

/** Screen angle of the way back, clockwise from straight ahead. */
export function backAngle(w: Pick<EdgeWarning, 'inward'>, viewHeading: number) {
  const a = viewHeading - Math.atan2(-w.inward.x, -w.inward.z);
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export default { id: 'edge', order: 25, create(ui): Feature {
  const arrow = h('i.ew-arrow', { html: ARROW }), msg = h('b'), dist = h('span'), fill = h('i');
  const pill = h('div.ew-pill', { role: 'status' }, arrow, h('div.ew-text', null, msg, h('div.ew-bar', null, fill)), dist);
  const glow = h('div.ew-glow');
  const el = h('div.ew', null, glow, pill);
  show(el, false);
  let race: RaceSession | null = null, alpha = 0, hold = 0, level = 0, last: EdgeWarning | null = null;
  return {
    el,
    onRaceStart(r) { race = r; alpha = hold = level = 0; last = null; show(el, false); },
    onRaceEnd() { race = null; show(el, false); },
    frame(f, v) {
      if (!race) return;
      const e = race.sim.services?.edge as EdgeService | undefined;
      const w = e && !v?.wrongWay ? e.warning(race.focus) : null, dt = Math.min(f.dt || 0, 0.1);
      if (w) { last = w; hold = 0.6; } else hold -= dt;
      const on = !!w || (hold > 0 && !!last);
      alpha = dt ? Math.max(0, Math.min(1, alpha + (on ? dt * 4 : -dt * 2.5))) : on ? 1 : 0;
      show(el, alpha > 0);
      if (!alpha || !last) return;
      level = dt ? level + ((w?.level ?? 0) - level) * (1 - Math.exp(-dt * 8)) : last.level;
      const m = ui.ctx.camera.matrixWorld.elements, k = race.sim.karts[race.focus];
      const view = Math.hypot(m[8], m[10]) > 0.2 ? Math.atan2(m[8], m[10]) : k?.heading ?? 0;
      const a = backAngle(last, view);
      el.style.opacity = (alpha * (0.75 + 0.25 * level)).toFixed(2);
      arrow.style.transform = `rotate(${a.toFixed(2)}rad)`;
      fill.style.transform = `scaleX(${level.toFixed(2)})`;
      // The glow sits on the side of the screen the edge is on.
      glow.style.setProperty('--gx', `${(50 - Math.sin(a) * 55).toFixed(0)}%`);
      glow.style.setProperty('--gy', `${(50 + Math.cos(a) * 60).toFixed(0)}%`);
      glow.style.opacity = (level * (last.turning ? 0.9 : 0.55)).toFixed(2);
      toggle(el, 'is-turning', last.turning);
      toggle(el, 'is-race', e?.shape.mode === 'race');
      text(msg, last.message);
      const far = last.distance >= 10 && e?.shape.mode === 'roam';
      show(dist, far);
      if (far) text(dist, `${Math.round(last.distance / 5) * 5} m`);
    },
  };
} } satisfies FeatureDef;
