/** Finds the shirt on each grandstand body, so a team colour covers all of it and nothing else. Node-safe. */
import { crowdSave } from '../../../perf/mem/crowds/free';
import { leanKitMap } from '../../../perf/mem/crowds/kit';
import type { Pose } from '../stands/layout';

/** Bodies in long coats, patterned tops or headscarves that run into the shirt. */
const UNSUITED = new Set(['grp10-1', 'obl05-4', 'obl08-0', 'obl15-2', 'oup03-3', 'oup05-0']);
/** Whether a body's shirt takes a team colour cleanly. */
export const wearsKit = (q: Pose, cover: number) => cover > 0.45 && !UNSUITED.has(q.id);

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);

export interface Box { x0: number; y0: number; x1: number; y1: number; /** Texels per metre and the texel of the body's origin. */ k: number; ox: number; oy: number }

function blur(src: Float32Array, w: number, h: number, n: number) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), s = w * n;
  for (let y = 0; y < h; y++) for (let x = 0; x < s; x++) {
    const i = y * s + x;
    tmp[i] = (src[x >= n ? i - n : i]! + src[i]! + src[x < s - n ? i + n : i]!) / 3;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < s; x++) {
    const i = y * s + x;
    out[i] = (tmp[y > 0 ? i - s : i]! + tmp[i]! + tmp[y < h - 1 ? i + s : i]!) / 3;
  }
  return out;
}

export interface Kit {
  /** A copy of the crowd's cloth map (mask, detail, outline) with fuller shirt masks. */
  map: Uint8Array;
  /** Per body, how much of the chest the mask covers, 0..1. */
  cover: Float32Array;
}

/** Finds the shirt of every body in the crowd's atlas. */
export function kitMap(col: ArrayLike<number>, cloth: ArrayLike<number>, W: number, poses: Pose[], boxes: Box[]): Kit {
  if (crowdSave()) return leanKitMap(col, cloth, W, poses, boxes);
  const out = new Uint8Array(cloth), cover = new Float32Array(poses.length);
  poses.forEach((q, b) => {
    const box = boxes[b]!, { x0, x1, k, ox, oy } = box, hip = q.hip[1]!, neck = q.neck[1]!;
    const hem = q.sit ? hip + 0.01 : hip - 0.12, collar = q.sit ? neck + 0.01 : neck + 0.06;
    // Only the rows around the torso matter.
    const y0 = Math.max(box.y0, Math.floor(oy - (neck + 0.34) * k)), y1 = Math.min(box.y1, Math.ceil(oy - (hem - 0.03) * k));
    const w = x1 - x0, h = y1 - y0, N = w * h;
    if (w < 8 || h < 8) return;
    const at = (i: number) => ((y0 + ((i / w) | 0)) * W + x0 + (i % w)) * 4;
    const raw = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const o = at(i); for (let c = 0; c < 3; c++) raw[i * 3 + c] = col[o + c]! / 255; }
    const C = blur(raw, w, h, 3), F = new Float32Array(N * 3), core: number[] = [], region = new Uint8Array(N), skin = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = C[i * 3]!, g = C[i * 3 + 1]!, bl = C[i * 3 + 2]!, s = r + g + bl + 0.08;
      F[i * 3] = (r / s) * 3; F[i * 3 + 1] = (bl / s) * 3; F[i * 3 + 2] = lum(r, g, bl) * 0.8;
      skin[i] = sm(0.05, 0.1, r - bl) * sm(0.025, 0.06, r - g) * sm(-0.01, 0.03, g - bl) * (1 - sm(0.5, 0.62, (r - bl) / (r + 0.05)));
      if (cloth[at(i) + 2]! < 128) continue;
      const X = (x0 + (i % w) - ox) / k, Y = (oy - y0 - ((i / w) | 0)) / k;
      if (Y > hip + 0.14 && Y < neck - 0.1 && X > -0.14 && X < 0.08) core.push(i);
      region[i] = Y > hem && Y < collar && X > -0.3 && X < 0.3 ? 1 : Y >= collar && Y < neck + 0.3 && Math.abs(X) > 0.12 ? 2 : 0;
    }
    if (core.length < 20) return;
    const dist = (i: number, r: ArrayLike<number>, o: number, wl: number) => {
      const x = F[i * 3]! - r[o]!, y = F[i * 3 + 1]! - r[o + 1]!, z = (F[i * 3 + 2]! - r[o + 2]!) * wl;
      return Math.sqrt(x * x + y * y + z * z);
    };
    // The commonest colour on the chest is the shirt's. Hands across the chest count for less.
    const step = Math.max(1, Math.floor(core.length / 40)), fine = Math.max(1, Math.floor(core.length / 250));
    let best = core[0]!, most = -1;
    for (let a = 0; a < core.length; a += step) {
      let n = 0;
      for (let c = 0; c < core.length; c += fine) if (dist(core[c]!, F, core[a]! * 3, 1) < 0.22) n += 1 - 0.6 * skin[core[c]!]!;
      if (n > most) { most = n; best = core[a]!; }
    }
    const ref = [0, 0, 0];
    let n = 0, refSkin = 0;
    for (const i of core) if (dist(i, F, best * 3, 1) < 0.22) { n++; refSkin += skin[i]!; for (let c = 0; c < 3; c++) ref[c]! += F[i * 3 + c]!; }
    if (!n) return;
    for (let c = 0; c < 3; c++) ref[c]! /= n;
    refSkin /= n;
    // A beige shirt is hard to tell from skin, so it keeps a tighter match.
    const tight = refSkin > 0.4 ? 0.7 : 1;

    const M = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (!region[i]) continue;
      const d = dist(i, ref, 0, 0.55) / tight;
      let v = 1 - sm(0.16, 0.3, d);
      if (refSkin <= 0.4) v *= 1 - 0.85 * skin[i]!;
      if (region[i] === 1) v = Math.max(v, sm(0.3, 0.7, cloth[at(i)]! / 255) * (1 - 0.8 * skin[i]!));
      M[i] = v;
    }
    // Keep only what joins the chest, so a neighbour's sleeve of the same colour stays out.
    const keep = new Uint8Array(N), stack = new Int32Array(N), near = [-1, 1, -w, w, -2, 2, -2 * w, 2 * w];
    let top = 0;
    for (const i of core) if (M[i]! > 0.5) { keep[i] = 1; stack[top++] = i; }
    while (top) {
      const i = stack[--top]!, x = i % w;
      for (let e = 0; e < 8; e++) {
        const j = i + near[e]!;
        if (j < 0 || j >= N || keep[j] || M[j]! <= 0.4 || Math.abs((j % w) - x) > 2) continue;
        keep[j] = 1; stack[top++] = j;
      }
    }
    for (let i = 0; i < N; i++) if (!keep[i]) M[i] = 0;
    const S = blur(blur(M, w, h, 1), w, h, 1), L = new Float32Array(N), lit = new Float32Array(N);
    let count = 0;
    for (let i = 0; i < N; i++) {
      const o = at(i);
      S[i] = sm(0.3, 0.6, S[i]!);
      if (S[i]! <= 0) continue;
      L[i] = lum(LIN[col[o]!]!, LIN[col[o + 1]!]!, LIN[col[o + 2]!]!);
      if (S[i]! > 0.5) lit[count++] = L[i]!;
    }
    if (count < 20) return;
    let c = 0;
    for (const i of core) c += S[i]!;
    cover[b] = c / core.length;
    const mid = lit.subarray(0, count).sort()[count >> 1]!;
    for (let y = box.y0; y < box.y1; y++) if (y < y0 || y >= y1) for (let x = x0; x < x1; x++) { const o = (y * W + x) * 4; out[o] = 0; out[o + 1] = 159; }
    for (let i = 0; i < N; i++) {
      const o = at(i), d = S[i]! > 0 ? Math.min(1.1, Math.max(-1.8, Math.log2((L[i]! + 0.03) / (mid + 0.03)))) : 0;
      out[o] = Math.round(S[i]! * 255); out[o + 1] = Math.round(((d + 2.5) / 4) * 255);
    }
  });
  return { map: out, cover };
}
