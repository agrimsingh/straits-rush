// Draws deck structure over the kit's tarmac inside the street-patched road shader. Rows are packed by packDecks().
import { STREET_BODY, STREET_HEAD, STREET_PRE } from '../street/shader';

export const DECK_HEAD = /* glsl */ `
// Run-off colour and the stripe beside the limit line.
vec3 dkMain(float k) { return k < 0.5 ? vec3(0.09, 0.38, 0.13) : k < 1.5 ? vec3(0.05, 0.1, 0.3) : vec3(0.1, 0.115, 0.13); }
vec3 dkTrim(float k) { return k < 0.5 ? vec3(0.46, 0.46, 0.44) : k < 1.5 ? vec3(0.55, 0.34, 0.04) : vec3(0.4); }
float dkSat(float x) { return clamp(x, 0.0, 1.0); }
float dkIn(float x, float aa) { return clamp(x / aa * 0.5 + 0.5, 0.0, 1.0); }
float dkJoint(float x, float period) { return abs(fract(x / period + 0.5) - 0.5) * period; }
float dkDash(float s, float period, float len, float aa) {
  return mix(tsBand(abs(fract((s - len * 0.5) / period + 0.5) - 0.5) * period, len * 0.5, aa), len / period, clamp(aa / period * 2.5 - 0.5, 0.0, 1.0));
}
// Whether a deck replaces the kit's own joints and edge line here. Cuts clear the row's weight.
bool dkOver() { return stRow.z < -0.5 && stRow.w > 0.5; }
// The word SLOW as 5x7 bitmap rows; p in -0.5..0.5.
float dkSlow(vec2 p) {
  const float SLOW[7] = float[7](4513886.0, 4526145.0, 4526145.0, 5574734.0, 5574736.0, 7147600.0, 4515791.0);
  vec2 uv = vec2(p.x + 0.5, 0.5 - p.y);
  if (uv.x < 0.0 || uv.x >= 1.0 || uv.y < 0.0 || uv.y >= 1.0) return 0.0;
  return stBit(SLOW[int(uv.y * 7.0)], exp2(floor(uv.x * 23.0)));
}
// Arrow or SLOW legend; p.x to the right of the lane centre.
float dkLegend(vec2 p, bool slow, vec2 aa) {
  if (slow) {
    vec2 w = vec2(p.x / 2.3, p.y / 3.2);
    return (dkSlow(w + vec2(0.0, aa.y * 0.1)) + dkSlow(w - vec2(0.0, aa.y * 0.1))) * 0.5;
  }
  float x = abs(p.x);
  float shaft = max(x - 0.11, max(-2.7 - p.y, p.y - 1.2));
  return dkIn(-min(shaft, max(1.0 - p.y, (x * 1.7 + (p.y - 2.7) * 0.42) / 1.751)), aa.x + aa.y * 0.15);
}
`;

const body = (rich: boolean) => /* glsl */ `
if (stRow.z < -0.5 && stRow.w > 0.0) {
  vec4 K = stAt(4, stRn);
  int cd = int(-stRow.z), fl = int(K.w);
  int sd = d > 0.0 ? 0 : 1, drain = (cd >> 9) & 3;
  bool circuit = (cd & 3) == 2;
  float e = edgeD, M = drain == 2 ? 0.7 : 0.4, inset = sd == 0 ? stRow.x : stRow.y, w = stRow.w;
  vec2 aa = max(aa2 * 0.75, vec2(0.004));
  float g = clamp(tsGrit, -0.5, 0.6);
  // Paint fades in patches and wears where tyres run.
  float wear = w * (0.9 - 0.3 * rub) * (0.82 + 0.3 * mid);
  float paint = 0.0, lanes = K.x; vec3 pc = ST_WHITE;
  float side = (fl & (1 << sd)) != 0 ? 1.0 : 0.0, kw = (fl & (16 << sd)) != 0 ? 1.0 : 0.0;
${rich ? `  vec4 K3 = stAt(3, stRn), K5 = stAt(5, stRn);
  if ((fl & 32768) != 0) {
    float fr = clamp(s / uStreetN.y, 0.0, uStreetN.x - 2.0);
    int r0 = int(floor(fr)), r1 = r0 + 1;
    K3 = mix(stAt(3, r0), stAt(3, r1), fr - float(r0)); K5.xyz = mix(stAt(5, r0).xyz, stAt(5, r1).xyz, fr - float(r0));
  }
  kw = sd == 0 ? K3.x : K3.y; side = sd == 0 ? K3.z : K3.w; lanes = K5.z;
  float run = sd == 0 ? K5.x : K5.y, sg = sd == 0 ? 1.0 : -1.0;
  wear *= mix(1.0, dkSat((g + 0.75) * 2.2), closeF);` : ''}
  if ((int(K.z) & (2 << sd)) != 0) side = 0.0;

  if (lanes > 0.01) {
    // Lanes stretch a little where the deck widens.
    float n = float((cd >> 2) & 7), lw = 3.0 + float((cd >> 13) & 15) * 0.1, half0 = n * lw * 0.5;
    half0 = clamp(hw - M - 0.35, half0, half0 * 1.3); lw = 2.0 * half0 / max(n, 1.0);
    float x = (half0 - d) / lw;
    float k = floor(x + 0.5), lane = clamp(floor(x), 0.0, n - 1.0), lc = (x - lane - 0.5) * lw;
    if (k > 0.5 && k < n - 0.5) {
      float dl = (x - k) * lw;
      if (abs(dl) < 0.07 + aa.x && (fl & (128 << int(k))) == 0) paint = tsBand(dl, 0.07, aa.x) * dkDash(s, 9.0, 3.0, aa.y);
    }
    if (K.y < 0.0 && abs(d) < half0) paint = max(paint, dkLegend(vec2(lc, s + K.y + 1.0), (cd & 131072) != 0, aa));
    // The edge line keeps close to the drain.
    float o = max(inset + 0.35, hw - half0) - e;
    if (abs(o) < 0.25 + aa.x && (fl & (64 << sd)) == 0) {
      if ((cd & (128 << sd)) != 0) paint = max(paint, tsBand(o, 0.1, aa.x));
      else { paint = tsBand(abs(o) - 0.11, 0.06, aa.x); pc = ST_YELLOW; }
    }${rich ? `
    if (o < 0.0) { alb *= mix(vec3(1.0), vec3(1.1, 1.09, 1.06) * (1.0 + g * 0.4), lanes); rgh = mix(rgh, 0.95, lanes); }` : ''}
    paint *= lanes;
  }

  if (e < inset + 0.6 + aa.x && side > 0.001) {
    float inner = inset - kw;
    if ((fl & (4 << sd)) != 0 && e < inner + aa.x) {
      float sch = float((cd >> 5) & 3), a = dkIn(inner - e, aa.x) * w * side * (0.92 - 0.3 * rub);
      vec3 col = dkMain(sch);
${rich ? `      float bw = max(inner - M, 0.1);
      col = mix(col, col * 1.35 + 0.01, tsBand((e - M) / bw - 0.4, 0.09, aa.x / bw) * dkSat(run * 2.0 - 1.0));
      col = mix(col, dkTrim(sch), tsBand(inner - e - 0.32, 0.14, aa.x) * dkSat((run - 0.2) * 2.5));
      col *= 0.96 + 0.08 * tsH2(vec2(floor(s / 2.4), sg));` : `      if (inner > M + 1.6) col = mix(col, dkTrim(sch), tsBand(inner - e - 0.32, 0.14, aa.x));`}
      alb = mix(alb, col * (0.95 + g * 0.4 + (mid - 0.5) * 0.16), a);
      rgh = mix(rgh, 0.66, a); retro = a * 0.35;
    }
    // Low circuit kerb: alternating blocks with fine seams and scuffed paint.
    if (kw > 0.02 && e > inner - 0.2 - aa.x && e < inset + aa.x) {
      float a = dkIn(e - inner, aa.x) * dkIn(inset - e, aa.x) * side * w;
      float blk = mix(mod(floor(s / 2.0), 2.0), 0.5, dkSat((aa.y - 0.4) * 1.25));
      vec3 kc = mix(vec3(0.52, 0.51, 0.48), vec3(0.4, 0.06, 0.05), blk);
      float u = dkSat((e - inner) / kw);
      kc *= (1.0 - 0.12 * (1.0 - u)) * (1.0 - 0.35 * tsBand(dkJoint(s, 2.0), 0.01, aa.y)) * (0.95 + g * 0.3) * (1.0 - 0.35 * rub);
${rich ? `      // Fine tyre scuffs drawn along the kerb.
      float sc = tsN(vec2(e * 14.0, s * 0.9)) * tsN(vec2(e * 3.0, s * 0.35) + 7.0);
      kc *= 1.0 - 0.55 * smoothstep(0.38, 0.55, sc);
      bmp = mix(bmp, vec2(-sg * 0.5 * (1.0 - u), 0.0), a);` : `      kc *= 0.88 + 0.2 * mid;`}
      alb = mix(alb, kc, a * 0.96);
      rgh = mix(rgh, 0.6, a); retro = max(retro, a * 0.6);
      alb *= 1.0 - 0.2 * dkSat(1.0 - (inner - e) / 0.2) * step(e, inner) * side * w;
    }
    // Drain or flush kerb at the foot of the barrier.
    if (e < M + aa.x) {
      float a = dkIn(M - e, aa.x) * w * side;
      vec3 gc;
      if (drain == 0) {
        // Continuous grate: cross bars between two rails.
        float bars = dkDash(s, 0.12, 0.05, aa.y);
        gc = mix(vec3(0.012), vec3(0.09, 0.09, 0.095), max(bars, tsBand(abs(e - 0.2) - 0.17, 0.03, aa.x)));
      } else {
        gc = base * (1.45 + g * 0.6) * (1.0 - 0.35 * tsBand(dkJoint(s, 3.0), 0.015, aa.y)) * (0.8 + 0.25 * abs((e - M * 0.5) / (M * 0.5)));
        if (drain == 2) gc = mix(gc, vec3(mix(0.04, 0.42, dkDash(s, 2.0, 1.0, aa.y))) * (0.95 + g * 0.3), dkIn(0.3 - e, aa.x));
        else if (circuit) gc = mix(gc, vec3(0.02), tsBand(e - 0.2, 0.07, aa.x));
      }
      alb = mix(alb, gc, a); rgh = mix(rgh, drain == 0 ? 0.6 : 0.85, a); retro *= 1.0 - a;
${rich ? '      bmp = mix(bmp, vec2(-sg * (e / M - 0.5) * 0.8, 0.0), a);' : ''}
    }
    if (lanes < 0.99) {
      float lim = tsBand(e - inset - (circuit ? 0.1 : 0.35), 0.12 + aa.x * 0.3, aa.x) * (1.0 - lanes) * side;
      if (lim > paint) { paint = lim; pc = circuit ? ST_WHITE : uLine; }
    }
  }
  // A dashed line carries the limit across a branch mouth.
  if ((fl & (8192 << sd)) != 0 && e < 0.8 + aa.x && (int(K.z) & (2 << sd)) == 0) paint = max(paint, tsBand(e - 0.45, 0.12 + aa.x * 0.3, aa.x) * dkDash(s, 3.0, 1.5, aa.y));

  if (paint > 0.0) {${rich ? `
    if (K5.w > 0.5 && lanes > 0.01) {
      vec4 K8 = stAt(8, stRn);
      if (K8.y > 0.0) wear *= dkSat((abs(d - K8.x) - K8.y) / 0.3 + 1.0);
      if (K8.w > 0.0) wear *= dkSat((abs(d - K8.z) - K8.w) / 0.3 + 1.0);
    }` : ''}
    paint = min(paint * wear, 1.0);
    alb = mix(alb, pc * (0.95 + g * 0.3), paint); rgh = mix(rgh, 0.58, paint); retro = max(retro, paint * 0.45); bmp *= 1.0 - 0.6 * paint;
  }

  if (K.y > 0.5) {
    float js = s - K.y + 1.0, aj = abs(js);
    int jt = (cd >> 11) & 3;
    if (jt == 1) {
      // Flush finger joint with close, sharp teeth.
      float jw = w * step(M, e);
      alb = mix(alb, base * (1.2 + g * 0.5), tsBand(aj, 0.34, aa.y) * 0.7 * jw);
      float tooth = clamp((abs(fract(d / 0.12) - 0.5) - 0.25) * 1.2, -0.08, 0.08);
      float gap = mix(0.22 * tsBand(aj, 0.1, aa.y), tsBand(js - tooth, 0.014, max(aa.x, aa.y)), dkSat((0.08 - max(aa.x, aa.y)) / 0.06));
      float plate = tsBand(aj, 0.2, aa.y) * jw;
      alb = mix(alb, vec3(0.17, 0.173, 0.18) * (0.9 + 0.2 * mid) * (1.0 - 0.8 * gap), plate); rgh = mix(rgh, 0.6, plate); retro *= 1.0 - plate;
    } else if (jt == 2) {
      float seal = tsBand(aj, 0.14, aa.y) * w;
      alb = mix(alb, base * (0.7 + g * 0.4), seal * 0.8) * (1.0 - 0.45 * tsBand(aj, 0.025, aa.y) * w); retro *= 1.0 - seal;
    } else alb *= 1.0 - 0.2 * tsBand(js + (mid - 0.5) * 0.15, 0.03, aa.y + 0.01) * w;
  }
}
`;

/** High and up: eased transitions, scuffed kerbs and relief in the shading. */
export const DECK_BODY = body(true);
/** Medium: the same layout in one extra fetch. */
export const DECK_LEAN = body(false);

/** Edits to the street-patched shader: deck rows keep the kit's tarmac but not its joints or edge line. */
export const DECK_EDITS: [string, string][] = [
  ['stFull = stRow.w > 0.999;', 'stFull = stRow.w > 0.999 && stRow.z > -0.5;'],
  ['if (stRow.w > 0.0) {\n  {', 'if (stRow.w > 0.0 && stRow.z > -0.5) {\n  {'],
];

/**
 * Kit blocks that deck rows skip. Authored stretches find these by their opening line, so each is
 * wrapped and left as written.
 */
export const DECK_SKIPS = ['if ((d > 0.0 ? vExt.x : vExt.z) > 0.5) {'];
/** Kit edge dust that deck rows give up at medium, where baked grime stands in for it. */
export const DECK_SAVINGS = ['if (fam == 0 || fam == 2) {'];

/** Wrap the block that opens with `head` so deck rows skip it. Null when there is no such block. */
function skip(src: string, head: string): string | null {
  const a = src.indexOf(head);
  if (a < 0) return null;
  let depth = 0;
  for (let i = a + head.length - 1; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return `${src.slice(0, a)}if (!dkOver()) {\n${src.slice(a, i + 1)}\n}${src.slice(i + 1)}`;
  }
  return null;
}

/** Edits that apply to one of the kit's road shaders. */
export const DECK_OPTIONAL: [string, string][] = [
  ['if (id == 2) {', 'if (id == 2 && !dkOver()) {'],
  ['if (id == 2 || id == 9) {', 'if ((id == 2 || id == 9) && (id == 9 || !dkOver())) {'],
  ['pbrSample(id == 2 ?', 'pbrSample(id == 2 && !dkOver() ?'],
  ['if (wornK > 0.01 && id != 2) {', 'if (wornK > 0.01 && (id != 2 || dkOver())) {'],
  ['float gut = (1.0 - smoothstep(0.2, 0.22 + aa2.x, edgeD)) * step(-0.01, edgeD);', 'if (!dkOver()) {\n  float gut = (1.0 - smoothstep(0.2, 0.22 + aa2.x, edgeD)) * step(-0.01, edgeD);'],
  ['alb = mix(alb, vec3(0.03), grate * 0.8);', 'alb = mix(alb, vec3(0.03), grate * 0.8);\n  }'],
];

/** Add decks to a shader already patched by patchStreet(). `lean` picks the medium path. */
export function patchDecks(src: string, lean = false): string {
  if (!src.includes(STREET_PRE) || !src.includes(STREET_BODY) || !DECK_EDITS.every(([a]) => src.includes(a))) return src;
  let out = src.replace(STREET_HEAD, () => STREET_HEAD + DECK_HEAD).replace(STREET_BODY, () => STREET_BODY + (lean ? DECK_LEAN : DECK_BODY));
  for (const [a, b] of [...DECK_EDITS, ...DECK_OPTIONAL]) out = out.replace(a, () => b);
  for (const head of DECK_SKIPS) { const o = skip(out, head); if (o === null) return src; out = o; }
  if (lean) for (const head of DECK_SAVINGS) out = skip(out, head) ?? out;
  return out;
}
