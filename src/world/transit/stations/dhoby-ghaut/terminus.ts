/**
 * Turnback working at the Circle Line terminus: a train that starts its trip here pulls in from the
 * line it will leave on, instead of appearing out of the dead end. Applies to one Route instance only.
 */
import { Route } from '../../network';

const done = new WeakSet<Route>();

export function turnback(r: Route) {
  if (done.has(r) || r.before.length) return;
  done.add(r);
  const S = r.stops[0];
  r.state = (i, t, extra) => {
    const st = Route.prototype.state.call(r, i, t, extra);
    if (st && r.trips[i].a === 0 && st.t < S.arr) st.s = 2 * S.s - st.s;
    return st;
  };
}
