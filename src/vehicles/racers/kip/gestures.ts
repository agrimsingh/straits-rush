/** Kip's emotes. KipMotion adds neck stretch, chest swell and wider elbows on the same timing. */
import { GESTURES } from '../../rig';
import { BEAT, CREST, EFFORT, ELBOWOUT, JAW, PROTRACT, SPREAD, SQUINT, clamp01, ramp, win } from '../../rig/pose';

const S = Math.sin;
const CROW_LEN = 4.2, PUFF_LEN = 3;

/** Envelope of the held crow. */
export const crowAt = (t: number) => win(t % CROW_LEN, 0.75, 1.05, 3.2, 3.8);
/** Envelope of the puffed chest. */
export const puffAt = (t: number) => win(t % PUFF_LEN, 0.25, 0.55, 2.3, 2.9);
/** Envelope of the startled squawk. */
export const squawkAt = (t: number) => win(t, 0, 0.08, 0.6, 1.1);

export const KIP_GESTURES = { select: 'kipPuff', win: 'kipCrow', hit: 'kipSquawk', cheer: 'shout' };

GESTURES.kipCrow = { len: 0, fn(g, c) {
  // Gather, beat the wings twice, then stretch up and hold the crow.
  const t = c.t % CROW_LEN, a = win(t, 0, 0.2, 0.25, 0.45), out = win(t, 0.15, 0.45, 3.3, 4.0), e = crowAt(t);
  const beat = win(t, 0.3, 0.4, 1.0, 1.15), f = S((t - 0.3) * 17) * beat, tr = S(t * 22) * e;
  g.body(0.25 * a - 0.2 * e, 0.06 * c.dir * e).head(0.25 * a - 0.75 * e, -0.12 * e, 0.02 * tr).shrug(0.3 * e + 0.5 * f).hips(0, 0.025 * e, 0);
  for (let s = -1; s <= 1; s += 2) {
    const lift = 0.13 * f + 0.012 * S(t * 3 + s) * e;
    // Hands continue the line of the forearm, palms down.
    g.arm(s, out, 0.6, 0.86 + lift - (s < 0 ? 0.03 : 0), 0.04).hand(1, 0.6 + lift * 2.2, -0.3, 0, 0.2, -1).pole(0, -1, 0.5).fingers(out);
  }
  g.set(SPREAD, out);
  g.joy(0.8 + 0.2 * e, 0.5 + 0.5 * tr);
  g.p[JAW] = e * (0.94 + 0.06 * tr); g.p[CREST] = 1; g.p[SQUINT] = 0.2 * e;
} };

GESTURES.kipPuff = { len: 0, fn(g, c) {
  const t = c.t % PUFF_LEN, a = win(t, 0, 0.18, 0.22, 0.38), e = puffAt(t);
  const cluck = win(t, 0.8, 0.9, 1.4, 1.5);
  g.body(0.15 * a - 0.3 * e, 0.12 * S(t * 2.5) * e).head(0.15 * a - 0.4 * e + 0.07 * S(t * 14) * cluck, -0.3).shrug(0.5 * e).set(PROTRACT, -1.4 * e).set(ELBOWOUT, 1.8 * e).hips(0, 0.02 * e, -0.01 * e);
  g.set(CREST, 1.3 * e).set(EFFORT, e);
  g.joy(e, cluck);
  g.p[JAW] = 0;
} };

GESTURES.kipSquawk = { len: 0, fn(g, c) {
  // The head snaps back; the hands jump only a little off the wheel.
  const t = c.t, k = squawkAt(t), sh = S(t * 30) * k;
  g.body(-0.25 * k + 0.1 * win(t, 0.9, 1.1, 1.2, 1.5)).head(-0.6 * k, 0.3 * c.dir * k, 0.1 * c.dir * k).shrug(k).set(ELBOWOUT, 1.2 * k);
  g.hips(0, 0.02 * k * (1 - ramp(t, 0.2, 0.5)), 0);
  for (let s = -1; s <= 1; s += 2) {
    const w = clamp01(k) * (s === c.dir ? 1 : 0.7);
    g.arm(s, w, 0.27, 0.7 + 0.015 * sh * s, -0.15).hand(0.3, 0.35, -1, -0.2, 1, 0.3).pole(0.8, -0.8, 0.1).fingers(w);
  }
  g.alarm(k); g.p[JAW] = k; g.p[SQUINT] = 0.1 * k; g.p[BEAT] = k;
} };
