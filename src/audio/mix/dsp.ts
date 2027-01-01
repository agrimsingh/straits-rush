/** Internal processing block in frames. Parameters are computed once per block. */
export const BLOCK = 128;

export const dbToLin = (db: number) => Math.pow(10, db / 20);
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Decoded PCM. Each channel holds `length` frames plus one guard frame. */
export interface Pcm {
  sr: number;
  length: number;
  ch: Int16Array[];
  /** First frame after any decoder lead-in. */
  lead: number;
}

/** Convert float channels to the mixer's int16 storage. */
export function toPcm(chans: ArrayLike<number>[], sr: number): Pcm {
  const length = chans[0]?.length ?? 0;
  const ch = chans.slice(0, 2).map((src) => {
    const d = new Int16Array(length + 2);
    for (let i = 0; i < length; i++) {
      const v = src[i] * 32767;
      d[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v;
    }
    return d;
  });
  return withLead(sr, length, ch);
}

export function withLead(sr: number, length: number, ch: Int16Array[]): Pcm {
  // Lead-in: near-silent frames at the start (encoder delay left in by some decoders).
  const limit = Math.min(length, Math.floor(sr * 0.08));
  let lead = 0;
  outer: for (; lead < limit; lead++) for (const c of ch) if (c[lead] > 16 || c[lead] < -16) break outer;
  if (lead >= limit) lead = 0;
  else lead = Math.max(0, lead - Math.floor(sr * 0.001));
  return { sr, length, ch, lead };
}

/** Four-line feedback delay network with an allpass diffuser. Mono in, stereo out. */
export class Reverb {
  private pre: Float32Array;
  private preI = 0;
  private preLen = 100;
  private lines: Float32Array[];
  private idx = new Int32Array(4);
  private len = new Int32Array(4);
  private fb = new Float32Array(4);
  private lp = new Float32Array(4);
  private ap: Float32Array[];
  private apI = new Int32Array(2);
  private damp = 0.4;
  wet = 0.1;
  private wetNow = 0.1;
  idle = 0;

  constructor(private sr: number) {
    this.pre = new Float32Array(Math.ceil(sr * 0.25));
    this.lines = [0, 1, 2, 3].map(() => new Float32Array(Math.ceil(sr * 0.12)));
    this.ap = [Math.floor(sr * 0.0051), Math.floor(sr * 0.0017)].map((n) => new Float32Array(n));
    this.set(0.6, 0.08, 0.02, 0.6);
    this.wetNow = this.wet;
  }

  set(decay: number, wet: number, pre: number, damp: number) {
    decay = clamp(decay || 0.6, 0.1, 8);
    this.wet = clamp(wet || 0, 0, 1);
    this.preLen = Math.max(1, Math.floor(clamp(pre || 0, 0, 0.2) * this.sr));
    this.damp = 0.1 + clamp(damp || 0, 0, 1) * 0.6;
    const size = clamp(0.55 + decay * 0.3, 0.6, 1.7);
    const base = [0.0297, 0.0371, 0.0411, 0.0537];
    for (let i = 0; i < 4; i++) {
      this.len[i] = Math.floor(base[i] * size * this.sr);
      if (this.idx[i] >= this.len[i]) this.idx[i] = 0;
      // Per pass keep 10^(-3 t / decay).
      this.fb[i] = Math.pow(10, (-3 * this.len[i]) / (this.sr * decay));
    }
  }

  process(inp: Float32Array, L: Float32Array, R: Float32Array, n: number) {
    const [a, b, c, d] = this.lines, [p0, p1] = this.ap;
    const la = this.len[0], lb = this.len[1], lc = this.len[2], ld = this.len[3];
    const fa = this.fb[0], fb = this.fb[1], fc = this.fb[2], fd = this.fb[3];
    let ia = this.idx[0], ib = this.idx[1], ic = this.idx[2], id = this.idx[3];
    let za = this.lp[0], zb = this.lp[1], zc = this.lp[2], zd = this.lp[3];
    let i0 = this.apI[0], i1 = this.apI[1], pi = this.preI;
    const pre = this.pre, pl = this.preLen, k = 1 - this.damp;
    let w = this.wetNow;
    const wn = w + (this.wet - w) * 0.02, dw = (wn - w) / n;
    // Long tails build up energy; normalise by loop gain.
    const g = 0.9 * Math.sqrt(Math.max(0.05, 1 - fb * fb)) + 0.25;
    for (let i = 0; i < n; i++) {
      let x = pre[pi] + 1e-18;
      pre[pi] = inp[i];
      if (++pi >= pl) pi = 0;
      let t = p0[i0]; let y = t - 0.5 * x; p0[i0] = x + 0.5 * y; x = y; if (++i0 >= p0.length) i0 = 0;
      t = p1[i1]; y = t - 0.5 * x; p1[i1] = x + 0.5 * y; x = y; if (++i1 >= p1.length) i1 = 0;
      const oa = a[ia], ob = b[ib], oc = c[ic], od = d[id];
      za += k * (oa - za); zb += k * (ob - zb); zc += k * (oc - zc); zd += k * (od - zd);
      const s = 0.5 * (za + zb + zc + zd);
      a[ia] = (za - s) * fa + x;
      b[ib] = (zb - s) * fb + x;
      c[ic] = (zc - s) * fc - x;
      d[id] = (zd - s) * fd + x;
      if (++ia >= la) ia = 0; if (++ib >= lb) ib = 0; if (++ic >= lc) ic = 0; if (++id >= ld) id = 0;
      w += dw;
      const gw = w * g * 2.8;
      L[i] += (oa + oc * 0.6 - ob * 0.3) * gw;
      R[i] += (ob + od * 0.6 - oa * 0.3) * gw;
    }
    this.idx[0] = ia; this.idx[1] = ib; this.idx[2] = ic; this.idx[3] = id;
    this.lp[0] = za; this.lp[1] = zb; this.lp[2] = zc; this.lp[3] = zd;
    this.apI[0] = i0; this.apI[1] = i1; this.preI = pi; this.wetNow = wn;
  }
}

/** Stereo-linked look-ahead peak limiter. Delays the signal by `look` frames. */
export class Limiter {
  readonly look: number;
  private dl: Float32Array;
  private dr: Float32Array;
  private need: Float32Array;
  private i = 0;
  private g = 1;
  private hold = 1;
  private holdLeft = 0;
  private att: number;
  private rel: number;
  reduction = 0;
  constructor(sr: number, readonly ceiling = 0.89) {
    this.look = Math.max(16, Math.round(sr * 0.003));
    this.dl = new Float32Array(this.look);
    this.dr = new Float32Array(this.look);
    this.need = new Float32Array(this.look).fill(1);
    this.att = 1 - Math.exp(-5 / this.look);
    this.rel = 1 - Math.exp(-1 / (sr * 0.15));
  }
  process(L: Float32Array, R: Float32Array, n: number) {
    const c = this.ceiling, N = this.look;
    let i = this.i, g = this.g, hold = this.hold, left = this.holdLeft, minG = 1;
    for (let j = 0; j < n; j++) {
      let l = L[j], r = R[j];
      if (!(l === l && r === r)) l = r = 0;
      const al = l < 0 ? -l : l, ar = r < 0 ? -r : r;
      const pk = al > ar ? al : ar;
      const want = pk > c ? c / pk : 1;
      this.need[i] = want;
      if (want <= hold) { hold = want; left = N; }
      else if (--left <= 0) {
        hold = 1; left = 1;
        for (let q = 1; q <= N; q++) {
          const v = this.need[(i + q) % N];
          if (v < hold) { hold = v; left = q; }
        }
      }
      g += (hold - g) * (hold < g ? this.att : this.rel);
      if (g < minG) minG = g;
      const ol = this.dl[i] * g, or = this.dr[i] * g;
      this.dl[i] = l; this.dr[i] = r;
      if (++i >= N) i = 0;
      L[j] = ol > c ? c : ol < -c ? -c : ol;
      R[j] = or > c ? c : or < -c ? -c : or;
    }
    this.i = i; this.g = g; this.hold = hold; this.holdLeft = left; this.reduction = 1 - minG;
  }
}
