// Resurfaced asphalt with lanes and markings compiled into the shader for each run.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { pbrGlsl, pbrUniforms } from '../../../../render/materials/pbr';
import { FIELD_ADOPT } from '../../../../render/lighting/step/night-field/api';
import type { Route } from '../../stretch/dress/site';
import { beamGain } from '../../stretch/light';
import type { Across, Arrow, Divider, EdgeLine, Lanes, Marking, Paint, Road } from './index';

/** A rectangle of the surface left open for the track's own feature. */
export interface Hole { s0: number; s1: number; d0: number; d1: number }
/** Road description in unwrapped s. */
export interface RoadPlan { s0: number; s1: number; fade: [number, number]; lanes: Lanes[]; markings: Marking[]; holes: Hole[]; look: Road }

const f = (n: number) => (Number.isFinite(n) ? n : 0).toFixed(3);
const PAINT: Record<Paint, string> = { white: 'W', yellow: 'Y', red: 'Rd' };

/** `sky` gives the sky visibility under the crowns at a point. */
export function roadGeometry(R: Route, P0: RoadPlan, sky: (p: [number, number, number]) => number, lift = 0.05) {
  const P: number[] = [], A: number[] = [], B: number[] = [], I: number[] = [], n = 12;
  const rows = Math.max(1, Math.ceil((P0.s1 - P0.s0) / 2 - 0.01));
  for (let row = 0; row <= rows; row++) {
    const s = P0.s0 + ((P0.s1 - P0.s0) * row) / rows;
    const hw = R.hw(s), a = R.p(s, 0), b = R.p(s + 1, 0), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    for (let i = 0; i <= n; i++) {
      const d = -hw - 0.15 + ((2 * hw + 0.3) * i) / n, p = R.p(s, d, lift);
      P.push(p[0], p[1], p[2]); A.push(d, s - P0.s0, hw, sky(p)); B.push((b[0] - a[0]) / l, (b[2] - a[2]) / l);
      if (row && i) { const q = row * (n + 1) + i, o = q - n - 1; I.push(o - 1, q - 1, q, o - 1, q, o); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 2));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}

const PARS = /* glsl */ `
uniform sampler2D rNoise; uniform vec4 rTune, rTune2; uniform sampler2D rText;
varying vec4 vA; varying vec2 vB; varying vec3 vW;
float rH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rL(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
float rInt(float t, float p, float d) { float q = t / p, fl = floor(q); return fl * d + min((q - fl) * p, d); }
float rDash(float t, float p, float d, float fw) { return clamp((rInt(t + fw * 0.5, p, d) - rInt(t - fw * 0.5, p, d)) / fw, 0.0, 1.0); }
float rIn(float t, float a, float b, float fw) { return clamp(min(t - a, b - t) / fw + 0.5, 0.0, 1.0); }
float rSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// Lane arrow; x to the right, y ahead.
float rHead(vec2 p, vec2 tip, vec2 dir, float fw) {
  vec2 q = p - tip; float u = -dot(q, dir), v = abs(dot(q, vec2(dir.y, -dir.x)));
  return clamp(min(min(u, 1.3 - u), u * 0.3 - v) / fw + 0.5, 0.0, 1.0);
}
// turn: -1 left, 0 none, 1 right.
float rArrow(vec2 p, float straight, float turn, float fw) {
  p.x *= turn < 0.0 ? -1.0 : 1.0;
  bool both = turn != 0.0 && straight > 0.5;
  float o = turn == 0.0 ? 0.0 : both ? -0.35 : -0.15;
  float m = rL(rSeg(p, vec2(o, -2.6), vec2(o, straight > 0.5 ? 1.4 : 0.2)), 0.08, fw);
  if (straight > 0.5) m = max(m, rHead(p, vec2(o, 2.6), vec2(0.0, 1.0), fw));
  if (turn == 0.0) return m;
  // Beside a straight head the turn branch stands clear of it, so the two read apart.
  vec2 dir = normalize(vec2(both ? 0.55 : 0.45, 1.0)), tip = both ? vec2(0.8, 1.5) : vec2(0.45, 1.6);
  m = max(m, rL(rSeg(p, vec2(o, -0.4), tip - dir * 1.1), 0.08, fw));
  return max(m, rHead(p, tip, dir, fw));
}
// Share of a lane-limited or offset-limited extent.
float rAcross(float d, float a, float b, float fx) { return rIn(d, a, b, fx); }
`;

const margins = (L: Lanes): [number, number] => [L.marginL ?? L.margin ?? 1.1, L.marginR ?? L.margin ?? 1.1];

function edgeLine(k: EdgeLine, out: string) {
  const zz = 'float zz = abs(fract(s / 5.0) - 0.5) * 2.0, zo = 0.35 + 0.4 * zz, zf = fx + fy * 0.16;';
  switch (k) {
    case 'none': return '';
    case 'white': return `W = max(W, ${out} * rL(edge - 0.45, 0.06, fx));`;
    case 'yellow': return `Y = max(Y, ${out} * rL(edge - 0.45, 0.05, fx));`;
    case 'double-yellow': return `Y = max(Y, ${out} * max(rL(edge - 0.42, 0.05, fx), rL(edge - 0.62, 0.05, fx)));`;
    case 'zigzag': return `{ ${zz} Y = max(Y, ${out} * rL(edge - zo, 0.05, zf)); }`;
    case 'double-zigzag': return `{ ${zz} Y = max(Y, ${out} * max(rL(edge - zo, 0.05, zf), rL(edge - zo - 0.2, 0.05, zf))); }`;
  }
}

function divider(k: Divider, near: string) {
  switch (k) {
    case 'none': return '';
    case 'dash': return `W = max(W, street * rL(q, 0.06, fx) * mix(rDash(s, 9.0, 3.0, fy), rDash(s, 3.0, 2.0, fy), ${near}));`;
    case 'approach': return 'W = max(W, street * rL(q, 0.06, fx) * rDash(s, 3.0, 2.0, fy));';
    case 'solid': return 'W = max(W, street * rL(q, 0.06, fx));';
    case 'double': return 'W = max(W, street * rL(abs(q) - 0.1, 0.05, fx));';
    case 'bus': return 'Y = max(Y, street * rL(q, 0.15, fx)); Rd = max(Rd, street * rL(q, 0.05, fx));';
    case 'bus-dash': return '{ float k = street * rDash(s, 3.0, 2.0, fy); Y = max(Y, k * rL(q, 0.15, fx)); Rd = max(Rd, k * rL(q, 0.05, fx)); }';
  }
}

const arrowArgs = (a: Arrow) => `${a?.includes('s') ? '1.0' : '0.0'}, ${a?.includes('l') ? '-1.0' : a?.includes('r') ? '1.0' : '0.0'}`;
function arrowCall(a: Arrow, p: string) {
  const fw = 'max(fx, fy * 0.5)';
  if (a === 'lr') return `max(rArrow(${p}, 0.0, -1.0, ${fw}), rArrow(${p}, 0.0, 1.0, ${fw}))`;
  return `rArrow(${p}, ${arrowArgs(a)}, ${fw})`;
}

/** GLSL for the lanes and markings of one road. */
export function roadCode(P: RoadPlan, texts: string[]) {
  const at = (s: number) => f(s - P.s0);
  const segAt = (s: number) => P.lanes.find((L) => s >= L.s0 - 0.5 && s <= L.s1 + 0.5) ?? P.lanes.reduce<Lanes | undefined>((m, L) => (!m || Math.abs((L.s0 + L.s1) / 2 - s) < Math.abs((m.s0 + m.s1) / 2 - s) ? L : m), undefined);
  const setup = (L: Lanes) => { const [ml, mr] = margins(L); return `nl = ${f(L.lanes)}; lw = (2.0 * hw - ${f(ml + mr)}) / nl; u = (hw - ${f(ml)} - x) / lw; li = clamp(floor(u), 0.0, nl - 1.0); lc = (u - li - 0.5) * lw;`; };
  /** Lateral bounds [right, left] as GLSL. */
  const across = (m: Across, s: number, inset = 0.6): [string, string] => {
    if (m.d) return [f(Math.min(...m.d)), f(Math.max(...m.d))];
    const L = m.lanes && segAt(s);
    if (L && m.lanes) {
      const [ml, mr] = margins(L), w = `((2.0 * hw - ${f(ml + mr)}) / ${f(L.lanes)})`, e = (k: number) => `(hw - ${f(ml)} - ${f(k)} * ${w})`;
      return [e(Math.max(...m.lanes) + 1), e(Math.min(...m.lanes))];
    }
    return [`(-hw + ${f(inset)})`, `(hw - ${f(inset)})`];
  };
  const paint = (c: Paint | undefined, d: Paint, v: string) => { const o = PAINT[c ?? d]; return `${o} = max(${o}, ${v});`; };

  const first = P.lanes[0];
  let layout = first ? setup(first) : '';
  let lines = '';
  for (const L of P.lanes) {
    layout += `\nif (s > ${at(L.s0 - 1)} && s < ${at(L.s1 + 1)}) { ${setup(L)} street = rIn(s, ${at(L.s0)}, ${at(L.s1)}, fy); }`;
    const near = L.approach !== undefined ? `step(${at(L.approach)}, s)` : '0.0';
    const base = L.divider ?? 'dash';
    let div = '';
    if (L.lanes > 1) {
      const own = Object.entries(L.dividers ?? {});
      div = own.map(([i, k]) => `if (b == ${f(+i + 1)}) { ${divider(k, near)} } else `).join('') + `{ ${divider(base, near)} }`;
      div = `{ float b = clamp(floor(u + 0.5), 1.0, nl - 1.0), q = (u - b) * lw; ${div} }`;
    }
    const el = L.edgeL ?? L.edge ?? 'double-zigzag', er = L.edgeR ?? L.edge ?? 'double-zigzag';
    const edges = el === er ? edgeLine(el, 'street') : edgeLine(el, '(street * step(0.0, d))') + edgeLine(er, '(street * step(d, 0.0))');
    lines += `if (s > ${at(L.s0 - 1)} && s < ${at(L.s1 + 1)}) { ${div} ${edges} }\n`;
  }

  let marks = '', rubber = '';
  for (const m of P.markings) {
    const gate = (a: number, b: number, c: string) => { marks += `if (s > ${at(a)} && s < ${at(b)}) { ${c} }\n`; };
    switch (m.kind) {
      case 'arrows': {
        const L = segAt(m.s); if (!L) break;
        let c = setup(L);
        for (let i = 0; i < L.lanes; i++) {
          const a = Array.isArray(m.arrows) ? m.arrows[i] : m.arrows; if (!a) continue;
          const p = L.against?.includes(i) ? `vec2(-lc, ${at(m.s)} - s)` : `vec2(lc, s - ${at(m.s)})`;
          c += ` if (li == ${f(i)}) W = max(W, ${arrowCall(a, p)});`;
        }
        gate(m.s - 3.2, m.s + 3.2, c); break;
      }
      case 'stop': case 'line': {
        const [a, b] = across(m, m.s, m.kind === 'stop' ? 0 : 0), dash = m.kind === 'line' && m.dash ? ` * rDash(d, ${f(m.dash[0])}, ${f(m.dash[1])}, fx)` : '';
        gate(m.s - 1, m.s + 1, paint(m.kind === 'line' ? m.color : 'white', 'white', `rL(s - ${at(m.s)}, ${f((m.width ?? (m.kind === 'stop' ? 0.3 : 0.12)) / 2)}, fy)${dash} * rAcross(d, ${a}, ${b}, fx)`)); break;
      }
      case 'crossing': {
        const [a, b] = across(m, m.s, 0), h = (m.depth ?? 3) / 2;
        const v = m.style === 'zebra' ? `rL(s - ${at(m.s)}, ${f(h)}, fy) * rDash(d, 1.2, 0.6, fx)` : `rL(abs(s - ${at(m.s)}) - ${f(h)}, 0.1, fy) * rDash(d, 1.2, 0.6, fx)`;
        gate(m.s - h - 1, m.s + h + 1, paint('white', 'white', `${v} * rAcross(d, ${a}, ${b}, fx)`)); break;
      }
      case 'box': case 'hatch': {
        const c = (m.s0 + m.s1) / 2, [a, b] = across(m, c);
        const h1 = 'rL((fract((q.x + q.y) / 4.5) - 0.5) * 3.18, 0.06, fw)', h2 = 'rL((fract((q.x - q.y) / 4.5) - 0.5) * 3.18, 0.06, fw)';
        gate(m.s0 - 1, m.s1 + 1, `float a = ${a}, b = ${b}; vec2 q = vec2(d - (a + b) * 0.5, s - ${at(c)}), e = vec2((b - a) * 0.5, ${f((m.s1 - m.s0) / 2)}) - abs(q);
float inside = clamp(min(e.x, e.y) / fw + 0.5, 0.0, 1.0), hatch = ${m.kind === 'box' ? `max(${h1}, ${h2})` : h1};
${paint(m.color, m.kind === 'box' ? 'yellow' : 'white', 'max(hatch * inside, rL(min(e.x, e.y), 0.08, fw)) * 0.85')}`); break;
      }
      case 'stripe': {
        const dash = m.dash ? ` * rDash(s, ${f(m.dash[0])}, ${f(m.dash[1])}, fy)` : '';
        gate(m.s0 - 1, m.s1 + 1, paint(m.color, 'white', `rL(d - mix(${f(m.d)}, ${f(m.d1 ?? m.d)}, clamp((s - ${at(m.s0)}) / ${f(Math.max(0.01, m.s1 - m.s0))}, 0.0, 1.0)), ${f((m.width ?? 0.12) / 2)}, fx)${dash} * rIn(s, ${at(m.s0)}, ${at(m.s1)}, fy)`)); break;
      }
      case 'legend': {
        const L = segAt(m.s); if (!L) break;
        const h = (m.length ?? 3.2) / 2, k = texts.indexOf(m.text), sg = L.against?.includes(m.lane) ? '-' : '';
        gate(m.s - h - 1, m.s + h + 1, `${setup(L)} if (li == ${f(m.lane)}) {
vec2 t = vec2(${sg}lc / min(lw * 0.7, 2.8), ${sg}(s - ${at(m.s)}) / ${f(h * 2)}) + 0.5;
if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) ${paint(m.color, 'white', `textureLod(rText, vec2(t.x, 1.0 - (${f(k)} + 1.0 - t.y) / ${f(texts.length)}), clamp(log2(fw * 60.0), 0.0, 4.0)).r`)} }`); break;
      }
      case 'rubber':
        rubber += `{ float bend = rIn(s, ${at(m.s0)}, ${at(m.s1)}, 12.0); if (bend > 0.0) alb *= 1.0 - 0.22 * bend * exp(-pow((d - ${f(m.d ?? 0)}) / ${f(m.width ?? 2.6)}, 2.0)) * (0.4 + streak); }\n`; break;
      case 'world': {
        const l = Math.hypot(...m.dir) || 1, dash = m.dash === null ? '' : ` * rDash(al, ${f(m.dash?.[0] ?? 9)}, ${f(m.dash?.[1] ?? 3)}, fw)`;
        const from = (m.from ?? []).map((v, i) => (v ? `if (k == ${f(i)}) line *= step(${f(v)}, al);` : '')).join(' ');
        gate(m.s0, m.s1, `vec2 cd = vec2(${(m.dir[0] / l).toFixed(4)}, ${(m.dir[1] / l).toFixed(4)}), r = vW.xz - vec2(${f(m.o[0])}, ${f(m.o[1])});
float al = dot(r, cd), la = dot(r, vec2(cd.y, -cd.x)), k = clamp(floor(la / ${f(m.pitch)} + 0.5), 0.0, ${f(m.count - 1)});
float line = rL(la - k * ${f(m.pitch)}, 0.06, fw)${dash}; ${from} ${paint(m.color, 'white', 'line')}`); break;
      }
    }
  }
  const holes = P.holes.map((h) => `if (s > ${at(h.s0)} && s < ${at(h.s1)} && d > ${f(h.d0)} && d < ${f(h.d1)}) discard;`).join('\n');
  const len = P.s1 - P.s0, [f0, f1] = P.fade, wear = P.look.wear ?? 1;
  return /* glsl */ `
{
  float d = vA.x, s = vA.y, hw = vA.z;
  vec2 uv = vA.xy, dx = dFdx(uv), dy = dFdy(uv);
  float fx = max(abs(dx.x), abs(dy.x)) + 0.002, fy = max(abs(dx.y), abs(dy.y)) + 0.002, fw = max(fx, fy);
  vec4 n1 = textureGrad(rNoise, uv / 43.0, dx / 43.0, dy / 43.0), n2 = textureGrad(rNoise, uv / 6.1 + 0.3, dx / 6.1, dy / 6.1);
  // Dissolve into the track's own surface at the ends.
  float endK = min(${f0 > 0 ? `s / ${f(f0)}` : '2.0'}, ${f1 > 0 ? `(${f(len)} - s) / ${f(f1)}` : '2.0'});
  if (endK < 1.0 && endK < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 0.7 + n2.r * 0.3) discard;
  ${holes}
  float x = d, edge = hw - abs(d);
  float street = 0.0, nl = 1.0, lw = 4.0, u = (hw - x) / 4.0, li = floor(u), lc = (fract(u) - 0.5) * 4.0;
  ${layout}
  vec3 alb; float rough = 0.86, metal = 0.0, ao = 1.0; vec2 bn = vec2(0.0);
  {
    PbrSample g = pbrSample(PBR_ASPHALT_WORN, uv * 1.3, dx * 1.3, dy * 1.3);
    float grain = clamp(1.0 + (dot(g.rel, vec3(0.333)) - 1.0) * rTune2.x, 0.5, 1.6);
    float streak = textureGrad(rNoise, vec2(x * 0.45, s / 70.0), dx * vec2(0.45, 0.014), dy * vec2(0.45, 0.014)).g;
    alb = vec3(rTune.x) * vec3(0.98, 1.0, 1.02) * grain * (0.88 + 0.24 * n1.r) * (0.94 + 0.12 * streak);
    rough = 0.88 + g.dRough * 0.5; bn = g.normal * 0.35;
    float tyre = exp(-pow((abs(lc) - 0.9) / 0.4, 2.0)) * street, mid = exp(-pow(lc / 0.4, 2.0)) * street;
    alb *= 1.0 - 0.14 * tyre * (0.5 + streak) - 0.1 * mid * n1.g;
    rough -= 0.06 * tyre;
    ${rubber}
    // Paving passes, blended across their joints.
    float pass = (s + li * 31.0) / 70.0;
    alb *= 1.0 + (mix(rH(vec2(li, floor(pass))), rH(vec2(li, floor(pass) + 1.0)), smoothstep(0.9, 1.0, fract(pass))) - 0.5) * 0.06 * street * smoothstep(0.0, 0.4, lw * 0.5 - abs(lc));
    // Worn repairs with ragged, softened edges.
    vec2 pc = vec2(floor(x / 3.4), floor(s / 17.0)), pf = fract(vec2(x / 3.4, s / 17.0)) * vec2(3.4, 17.0); float ph = rH(pc + 4.1);
    if (ph > 1.0 - 0.16 * ${f(wear)}) {
      vec2 hs = vec2(0.5 + 0.6 * fract(ph * 7.0), 1.2 + 2.6 * fract(ph * 13.0)), pq = abs(pf - vec2(1.7, 5.0 + 7.0 * fract(ph * 29.0))) - hs + 0.35;
      float sd = length(max(pq, 0.0)) + min(max(pq.x, pq.y), 0.0) - 0.35 + (n2.g - 0.5) * 0.9 + (n1.a - 0.5) * 0.6;
      float soft = 0.25 + fw, pm = 1.0 - smoothstep(-soft, soft, sd);
      alb *= 1.0 - (0.07 + 0.07 * fract(ph * 3.0)) * pm; rough -= 0.03 * pm;
    }
    vec3 rnd; vec2 q = pbrScatter(uv, vec2(6.0, 9.0), vec2(2.0, 2.6), 0.35, 5.0, rnd);
    pbrApplyDecal(pbrDecal(rnd.y < 0.6 ? PBRD_CRACK : PBRD_OIL, q, dx / 2.2, dy / 2.2), 0.5 * ${f(Math.min(1.5, wear))}, alb, rough);

    float W = 0.0, Y = 0.0, Rd = 0.0;
    if (street > 0.0) {
    ${lines}
    }
    ${marks}
    ${P.look.glsl ?? ''}
    float mc = floor(s / 31.0); vec2 mq = vec2(x - (rH(vec2(mc, 1.0)) - 0.5) * min(7.0, hw), s - (mc + 0.5) * 31.0);
    float cover = step(rH(vec2(mc, 7.0)), 0.6) * clamp((0.33 - length(mq)) / fw + 0.5, 0.0, 1.0);
    float grate = rL(edge - 0.16, 0.13, fx) * rL(mod(s + (x > 0.0 ? 0.0 : 11.0), 22.0) - 11.0, 0.4, fy) * street;
    float iron = max(cover, grate);
    alb = mix(alb, vec3(0.05, 0.048, 0.045) * (0.75 + 0.5 * step(0.5, fract(s * 12.0 + x * 3.0)) * (1.0 - smoothstep(0.01, 0.04, fw))), iron);
    float chan = rIn(edge, -1.0, 0.3, fx) * street;
    alb = mix(alb, vec3(0.17, 0.168, 0.16) * grain, chan * 0.8 * (1.0 - iron));
    alb *= mix(0.7, 1.0, smoothstep(0.0, 0.9, edge + (n2.r - 0.5) * 0.4));
    float keep = (0.62 + 0.33 * smoothstep(0.25, 0.65, n2.a * 0.6 + n1.b * 0.4)) * (1.0 - iron) * (1.0 - 0.3 * tyre);
    alb = mix(alb, vec3(0.5, 0.5, 0.49), W * keep);
    alb = mix(alb, vec3(0.55, 0.36, 0.08), Y * keep);
    alb = mix(alb, vec3(0.42, 0.07, 0.05), Rd * keep);
    float paint = max(max(W, Y), Rd) * keep; rough = mix(rough, 0.65, paint); bn *= 1.0 - paint;
    ao = mix(0.75, 1.0, smoothstep(0.0, 0.6, edge));
  }
  vec2 fwd = normalize(vB), lft = vec2(fwd.y, -fwd.x), off = lft * bn.x + fwd * bn.y;
  normal = normalize((viewMatrix * vec4(normalize(vec3(off.x, 1.0, off.y)), 0.0)).xyz);
  diffuseColor.rgb = alb; roughnessFactor = clamp(rough, 0.3, 1.0); metalnessFactor = metal;
  #ifdef SR_LIT
  srAO = ao;
  srSkyVis = mix(1.0, vA.w, rTune2.y); srWetMask = 0.5; srPuddleMask = 0.0;
  srLocalIrradiance = vec3(1.0, 0.9, 0.78) * 0.25 * srNight / max(srExposure, 0.2);
  #endif
}
`;
}

function legends(texts: string[]) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128 * Math.max(1, texts.length);
  const c = cv.getContext('2d')!;
  c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#fff'; c.font = '800 120px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  texts.forEach((t, i) => c.fillText(t, 256, i * 128 + 70, 480));
  return new THREE.CanvasTexture(cv);
}

export function roadMaterial(noise: THREE.Texture, P: RoadPlan) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'baked-road'; m.userData.pbr = 'own';
  const L = P.look;
  // x albedo, y fill, z sun, w specular. The sun gain puts sunlit asphalt above the radiance at which the
  // daytime camera (`render/lighting/step/camera`) tells sun from shade.
  const tune = new THREE.Vector4(L.albedo ?? 0.08, L.fill ?? 1.2, L.sun ?? 2.4, 0.3), tune2 = new THREE.Vector4(0.6, 1, 0, 0);
  const texts = [...new Set(P.markings.flatMap((k) => (k.kind === 'legend' ? [k.text] : [])))], text = legends(texts);
  const main = roadCode(P, texts);
  let h = 0; for (let i = 0; i < main.length; i++) h = (Math.imul(h, 31) + main.charCodeAt(i)) | 0;
  extendMaterial(m, {
    id: `baked-road-${h}`,
    uniforms: { ...pbrUniforms, rNoise: { value: noise }, rText: { value: text }, rTune: { value: tune }, rTune2: { value: tune2 } },
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aA; attribute vec2 aB; varying vec4 vA; varying vec2 vB; varying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vB = aB; vW = position;');
      s.fragmentShader = beamGain(s.fragmentShader.replace('#include <common>', () => '#include <common>\n' + pbrGlsl + PARS)
        .replace('#include <lights_physical_fragment>', () => main + '\n#include <lights_physical_fragment>')
        .replace('#include <aomap_fragment>', `float rDay = 1.0;
#ifdef SR_LIT
rDay = 1.0 - srNight;
#endif
reflectedLight.indirectDiffuse *= mix(1.0, rTune.y, rDay); reflectedLight.directDiffuse *= mix(1.0, rTune.z, rDay);
reflectedLight.indirectSpecular *= rTune.w; reflectedLight.directSpecular *= rTune.w;\n#include <aomap_fragment>`), '0.4');
      s.fragmentShader = FIELD_ADOPT + s.fragmentShader;
    },
  });
  return { material: m, tune, tune2, dispose() { m.dispose(); text.dispose(); } };
}
