/** Fixed demo drive that exercises the vehicle and race cues. */
import { chaseListener, kframe, type AEvent, type AFrame, type EFrame, type KFrame } from '../../../src/audio/drive/frame';
import { Recorder, type Timeline } from '../../../src/audio/drive/timeline';

type Step = [number, Partial<KFrame>?, ...AEvent[]];

export function scriptedDrive(track = 'greybox', music = true): Timeline {
  const e = (n: string, x: Partial<AEvent> = {}): AEvent => ({ e: n, k: 0, ...x });
  const DT = 1 / 30, DUR = 40;
  const steps: Step[] = [
    [0.5, {}, e('count', { v: 3 })], [1.5, {}, e('count', { v: 2 })], [2.2, { th: 1 }], [2.5, {}, e('count', { v: 1 })],
    [3.5, { grid: 0 }, e('go'), e('launch', { v: 1 }), e('boost', { s: 'start', v: 1.2 })],
    [5.5, {}, e('coin', { v: 1, l: 1 })], [5.8, {}, e('coin', { v: 2, l: 1 })], [6.1, {}, e('coin', { v: 3, l: 1 })],
    [7.5, { hop: 1, st: 0.8 }, e('hop')], [7.8, { hop: 0, dr: 0 }, e('drift')],
    [8.6, { dr: 1 }, e('tier', { l: 1 })], [9.4, { dr: 2 }, e('tier', { l: 2 })], [10.2, { dr: 3 }, e('tier', { l: 3 })],
    [10.8, { dr: -1, st: 0, bo: 2 }, e('driftEnd', { l: 3 }), e('boost', { s: 'drift', l: 3, v: 2 })],
    [13.2, {}, e('i.pickup', { v: 2 })], [13.3, { roll: 1 }], [14.5, { roll: 0 }, e('i.granted', { s: 'homing_kite' })],
    [15, {}, e('i.used', { s: 'homing_kite' })],
    [16.2, { surf: 'grass' }], [16.6, { surf: 'asphalt' }, { e: 'i.hit', k: 1, s: 'homing_kite', t: 'heavy' }],
    [17, {}, e('bump', { o: 1, v: 9 })],
    [18, { m: 'air', air: 0 }, e('takeoff')], [18.2, {}, e('trick')], [19, { m: 'ground', bo: 0.8 }, e('land', { v: 11, o: 1, t: 'asphalt' }), e('boost', { s: 'trick', v: 0.8 })],
    [20.5, { th: 0 }], [21.3, { br: 1 }], [21.8, { br: 0, th: 1 }],
    [23, { thr: ['takraw_ball', 2, 2.6] }, e('i.threat', { s: 'takraw_ball' })], [25, { spin: 1, thr: undefined }, e('i.hit', { s: 'takraw_ball', t: 'heavy' }), e('coin', { v: 0, l: -3 })], [26, { spin: 0 }],
    [27, { fx: ['showtime'], bo: 3 }, e('i.used', { s: 'showtime' }), e('boost', { s: 'item', v: 3 })], [30, { fx: [] }, e('i.effectEnd', { s: 'showtime', u: 'invincible' })],
    [31, {}, e('final')], [37.5, { fin: 1, place: 1 }, e('finish', { v: 1 })],
  ];
  const rec = new Recorder();
  rec.begin({ track, mode: 'race', seed: 1, music });
  let me = kframe(0, { grid: 1, place: 4 }), sp = 0, x = 0, z = 0, h = 0, i = 0;
  for (let n = 0; n < DUR / DT; n++) {
    const t = n * DT, ev: AEvent[] = [];
    me = { ...me };
    while (i < steps.length && steps[i][0] <= t) { const [, ch, ...es] = steps[i++]; Object.assign(me, ch); ev.push(...es); if (es.some((q) => q.e === 'launch')) me.bo = 1.2; if (es.some((q) => q.e === 'i.hit' && q.k === 0)) sp *= 0.4; }
    if (!me.grid) {
      const top = me.top * (me.bo > 0 ? 1.35 : 1) * (me.surf === 'grass' ? 0.6 : 1);
      if (me.spin) sp *= Math.exp(-3 * DT);
      else if (me.br) sp = Math.max(0, sp - 18 * DT);
      else if (me.th) sp += (top - sp) * (sp < top ? (me.bo > 0 ? 3 : 0.75) : 1.2) * DT;
      else sp = Math.max(0, sp - 5 * DT);
    }
    if (me.bo > 0) { me.bo = Math.max(0, +(me.bo - DT).toFixed(3)); if (!me.bo) ev.push(e('boostEnd')); }
    me.air = me.m === 'air' ? me.air + DT : 0;
    if (me.thr) me.thr = [me.thr[0], Math.max(0, 25 - t), me.thr[2]];
    h += me.st * 0.5 * DT;
    const fx = -Math.sin(h), fz = -Math.cos(h);
    x += fx * sp * DT; z += fz * sp * DT;
    Object.assign(me, { s: sp, h, p: [x, 0, z], v: [fx * sp, 0, fz * sp], place: t > 17 ? 1 : t > 11 ? 2 : 4 });
    // Rivals: one alongside, one falling back past the player.
    const rv = (id: number, ahead: number, side: number, kart: string, extra: number) => {
      const rx = Math.cos(h), rz = -Math.sin(h), v = Math.max(0, sp + extra);
      return kframe(id, { kart, ai: 1, grid: me.grid, th: me.grid ? 0 : 1, p: [x + fx * ahead + rx * side, 0, z + fz * ahead + rz * side], v: [fx * v, 0, fz * v], h, s: v });
    };
    const a1 = t < 3.5 ? 6 : 6 + Math.sin(t * 0.5) * 8 - (t > 17 ? (t - 17) * 5 : 0);
    const a2 = 10 + (t - 9) * 12;
    const E: EFrame[] = t >= 15 && t < 16.6 ? [{ id: 1, item: 'homing_kite', kind: 'seeker', ph: 'chase', t: 0, p: [x + fx * (t - 15) * 12, 1, z + fz * (t - 15) * 12], v: [fx * 45, 0, fz * 45], own: 0, tgt: 1 }] : [];
    const f: AFrame = { dt: DT, ph: t < 3.5 ? 'countdown' : t < 37.5 ? 'racing' : 'finished', L: [chaseListener(me)], K: [me, rv(1, a1, 4, 'breezeblock', 2), rv(2, a2, -6, 'tongkang', 12)], E, ev };
    rec.frame(f);
  }
  return rec.timeline();
}
