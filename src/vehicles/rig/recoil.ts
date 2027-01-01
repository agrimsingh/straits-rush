/** Driver recoil away from a hit or bump, layered over the shared animator. */
import type { Recoil } from '../core/impact';
import type { DriveState, RacerEmote } from '../core/types';
import { G } from './gestures';
import { ELBOWOUT, FEAR, HFWD, HROLL, HX, HYAW, SHRUGL, SHRUGR, TFWD, TROLL, TYAW } from './pose';

/** Hit gestures that mostly keep the hands on the wheel, so a tumble may throw them up. */
const GRIPPING = new Set(['duck', 'headShake', 'ruffle', 'wheelSlap', 'curl', 'guard', 'recoil']);
const g = new G();

/** Turn down a hit gesture's own sway while the recoil holds, so it cannot pull toward the hit. */
export function yieldToRecoil(s: DriveState, e: RacerEmote, pose: Float64Array, gesture = '') {
  const r = e === 'hit' ? s.recoil : undefined;
  if (!r) return;
  const h = r.hold;
  if (h > 0) {
    const side = 1 - 0.8 * h, fore = 1 - 0.7 * h;
    pose[TROLL] *= side; pose[TYAW] *= side; pose[HROLL] *= side; pose[HYAW] *= side; pose[HX] *= side;
    pose[TFWD] *= fore; pose[HFWD] *= fore;
  }
  const f = r.fling;
  if (f <= 0.001 || !GRIPPING.has(gesture)) return;
  g.p = pose;
  const t = r.clock;
  if (r.level >= 2) {
    // Both arms flung up and beating in the air.
    for (let k = -1; k <= 1; k += 2) {
      const ph = t * 12 + k * 1.4;
      g.open(k, f, 0.5 + 0.06 * Math.cos(ph), 1.04 + 0.1 * Math.sin(ph), 0.04 + 0.08 * Math.cos(ph + 1), 0.55);
    }
    pose[SHRUGL] = Math.max(pose[SHRUGL], 0.8 * f); pose[SHRUGR] = Math.max(pose[SHRUGR], 0.8 * f);
  } else if (gesture !== 'wheelSlap' && gesture !== 'guard' && gesture !== 'curl') {
    // In a spin the arm on the far side swings out for balance.
    const w = Math.min(1, f * 2) * 0.85;
    g.open(-r.side, w, 0.56, 0.86 + 0.04 * Math.sin(t * 14), -0.02, 0.9);
  }
  pose[FEAR] = Math.max(pose[FEAR], Math.min(1, f * 1.5));
  pose[ELBOWOUT] += 0.5 * f;
}

/** Gesture side for a new emote: away from the contact on a hit, else `fallback`. */
export function recoilDir(s: DriveState, e: RacerEmote, fallback: number): number {
  const r = s.recoil;
  return e === 'hit' && r && r.side && r.level >= 0 ? r.side : fallback;
}

export interface RecoilPose { fwd: number; yaw: number; roll: number; hfwd: number; hyaw: number; hroll: number; x: number }
const NONE: Readonly<RecoilPose> = { fwd: 0, yaw: 0, roll: 0, hfwd: 0, hyaw: 0, hroll: 0, x: 0 };
const out: RecoilPose = { ...NONE };
const cap = (v: number, m: number) => m * Math.tanh(v / m);

/** Offsets to add after the body springs. */
export function recoilPose(s: DriveState, energy: number, kind: string): Readonly<RecoilPose> {
  const r: Recoil | undefined = s.recoil;
  if (!r || (r.left === 0 && r.fwd === 0 && r.headLeft === 0 && r.headFwd === 0)) return NONE;
  const k = (0.5 + 0.5 * Math.min(1.3, energy)) * (kind === 'rigid' ? 0.6 : kind === 'wide' ? 0.75 : 1);
  out.roll = cap(r.left * 1.15 * k, 0.55);
  out.fwd = cap(r.fwd * (r.fwd < 0 ? 0.5 : 0.9) * k, r.fwd < 0 ? 0.2 : 0.45);
  out.yaw = cap(r.twist * 0.9 * k, 0.5);
  out.hroll = cap(r.headLeft * 0.95 * k, 0.6);
  out.hfwd = cap(r.headFwd * 0.8 * k, 0.55);
  out.hyaw = cap(r.twist * 1.1 * k, 0.6);
  out.x = -cap(r.left * 0.09 * k, 0.04);
  return out;
}
