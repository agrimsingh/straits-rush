/** Flat pose buffers shared by the animator and the gesture library. */

// Body channels. Angles in radians. fwd > 0 leans forward, yaw > 0 turns left, roll > 0 leans left.
export const HX = 0, HY = 1, HZ = 2;
export const TFWD = 3, TYAW = 4, TROLL = 5;
export const HFWD = 6, HYAW = 7, HROLL = 8;
export const SHRUGL = 9, SHRUGR = 10, PROTRACT = 11, ELBOWOUT = 12;
export const JAW = 13, SQUINT = 14, BROW = 15, EARBACK = 16, SPREAD = 17, CLAW = 18, RETRACT = 19, CREST = 20;
export const JOY = 21, FEAR = 22, SAD = 23, EFFORT = 24, EXCITE = 25, BEAT = 26, CRUSH = 27;
export const NB = 28;

// Arm channels. Positions are wrist positions in bind kart space.
export const AW = 0;                                   // 0 on wheel, 1 free
export const AX = 1, AY = 2, AZ = 3;
export const FX = 4, FY = 5, FZ = 6;                   // finger direction
export const UX = 7, UY = 8, UZ = 9;                   // thumb direction
export const PX = 10, PY = 11, PZ = 12;                // elbow pole
export const AHEAD = 13;                               // 1 = follow the head instead of the chest
export const OPEN = 14, POINT = 15, THUMB = 16;
export const NA = 17;
export const ARML = NB, ARMR = NB + NA;
export const NPOSE = NB + 2 * NA;

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (x: number) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const ramp = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
export const win = (t: number, a: number, b: number, c: number, d: number) => ramp(t, a, b) * (1 - ramp(t, c, d));
export const easeOut = (x: number) => { x = 1 - clamp01(x); return 1 - x * x * x; };
/** Rise with a little overshoot, 0 -> 1. */
export const back = (x: number) => { x = clamp01(x) - 1; return 1 + x * x * (2.4 * x + 1.4); };
/** Alternating pump 0..1: fast out, slower back. */
export const pulse = (ph: number) => { const f = ph - Math.floor(ph); return f < 0.35 ? easeOut(f / 0.35) : 1 - smooth((f - 0.35) / 0.65); };
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function clearPose(p: Float64Array) {
  p.fill(0);
  for (let o = ARML; o <= ARMR; o += NA) {
    const k = o === ARML ? -1 : 1;
    p[o + AX] = 0.192 * k; p[o + AY] = 0.582; p[o + AZ] = -0.19;
    p[o + FY] = 0.45; p[o + FZ] = -0.9; p[o + UY] = 0.9; p[o + UZ] = 0.45;
    p[o + PX] = 0.6 * k; p[o + PY] = -1; p[o + PZ] = 0.1;
  }
}

/** out = lerp(a, b, k). Safe when out aliases a or b. */
export function blendPose(out: Float64Array, a: Float64Array, b: Float64Array, k: number) {
  for (let i = 0; i < NB; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  for (let o = ARML; o <= ARMR; o += NA) {
    const wa = a[o + AW], wb = b[o + AW];
    // A hand that is fully on the wheel has no meaningful target; keep the other one.
    const m = wa < 1e-4 ? 1 : wb < 1e-4 ? 0 : k;
    out[o + AW] = wa + (wb - wa) * k;
    out[o + OPEN] = a[o + OPEN] + (b[o + OPEN] - a[o + OPEN]) * k;
    out[o + POINT] = a[o + POINT] + (b[o + POINT] - a[o + POINT]) * k;
    out[o + THUMB] = a[o + THUMB] + (b[o + THUMB] - a[o + THUMB]) * k;
    for (let i = AX; i <= AHEAD; i++) out[o + i] = a[o + i] + (b[o + i] - a[o + i]) * m;
  }
}
