/** Body and head motion for Lumi's emotes. LumiMotion drives the arms, so these leave them on the wheel. */
import { GESTURES } from '../../rig';
import { EARBACK, PROTRACT, ramp, win } from '../../rig/pose';

const S = Math.sin;
const anti = (t: number, d: number) => S(Math.min(1, Math.max(0, t / d)) * Math.PI);

export const LUMI_GESTURES = { select: 'lumiSelect', win: 'lumiKite', cheer: 'lumiCheer', trick: 'lumiTrick', hit: 'lumiHide', lose: 'sigh' };

GESTURES.lumiSelect = { len: 0, fn(g, c) {
  const t = c.t % 4, shy = win(t, 0, 0.35, 0.85, 1.05), gather = win(t, 0.85, 1.05, 1.08, 1.2), snap = win(t, 1.08, 1.35, 2.0, 2.45);
  g.body(0.12 * shy + 0.12 * gather - 0.08 * snap).head(0, -0.12 * snap).shrug(0.4 * shy + 0.8 * gather + 0.2 * snap).set(EARBACK, 0.5 * shy).set(PROTRACT, 0.4 * shy + 0.8 * gather);
  g.joy(0.7 * snap, snap);
} };
GESTURES.lumiKite = { len: 0, fn(g, c) {
  const t = c.t, e = ramp(t, 0.1, 0.5), sw = S(t * 1.5) * e;
  g.body(0.14 * anti(t, 0.3) + 0.05 * e, 0.08 * sw, 0.1 * sw).head(0, 0.2 * sw, 0.06 * sw).shrug(0.8 * e);
  g.joy(e, 0.5 + 0.3 * S(t * 2.6));
} };
GESTURES.lumiCheer = { len: 0, fn(g, c) {
  const t = c.t, e = ramp(t, 0.08, 0.4), b = S(t * 6.5) * e;
  g.body(0.12 * anti(t, 0.25) - 0.06 * e, -0.1 * e, 0.08 * e + 0.03 * b).head(-0.08 * e, -0.25 * e).shrug(0, 0.5 * e + 0.2 * b);
  g.joy(e, 0.5 + 0.5 * b);
} };
GESTURES.lumiTrick = { len: 0.9, fn(g, c) {
  const t = c.t, e = win(t, 0.08, 0.24, 0.6, 0.88), a = anti(t, 0.16);
  g.body(0.2 * a - 0.15 * e, 0.25 * c.dir * e, 0.15 * c.dir * e).head(0.15 * a - 0.15 * e, 0.35 * c.dir * e).joy(e, e);
} };
GESTURES.lumiHide = { len: 0, fn(g, c) {
  const t = c.t, e = ramp(t, 0, 0.12) * (1 - 0.6 * ramp(t, 0.85, 1.3));
  g.body(0.15 * e, 0.12 * e, 0.05 * e).head(0.15 * e, 0.1 * e).shrug(0.6 * e, 0.8 * e).set(PROTRACT, 0.6 * e).hips(0, -0.01 * e, 0);
  g.alarm(e).set(EARBACK, -0.4 * e);
} };
