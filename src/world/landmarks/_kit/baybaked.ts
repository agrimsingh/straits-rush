// Hand-baked night light over the bay's landmarks. Injected when a kit material compiles, after its own lighting.
import { BAY_PARS, bayU } from '../../../render/post/baybaked';

export { bayU };

const PARS = /* glsl */ `${BAY_PARS}
float bbSky = 1.0;
float bbLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Display-referred linear colour to scene radiance and back.
float bbEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.6;
#else
  return 0.6;
#endif
}
vec3 bbScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 * bbEx();
}
vec3 bbShow(vec3 c) { vec3 x = pow(max(c, 0.0) / (1.08 * bbEx()), vec3(1.45)); return x / (0.3334 + 0.9927 * x); }
const vec3 BB_GOLD = vec3(1.0, 0.7, 0.42);
// Pull pale light toward lamp gold, keep saturated accents, and roll off broad bright areas.
vec3 bbWarm(vec3 c, float amt, float knee) {
  float l = bbLum(c), pk = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
  float sat = (pk - lo) / max(pk, 1e-4);
  float blue = smoothstep(0.35, 0.7, sat) * step(c.r, c.b);
  vec3 g = BB_GOLD / bbLum(BB_GOLD) * l;
  g = mix(g, vec3(l) * vec3(1.1, 0.98, 0.8), smoothstep(0.5, 1.0, l) * 0.5);
  vec3 o = mix(c, g, amt * (1.0 - blue) * (1.0 - 0.5 * smoothstep(0.6, 0.95, sat) * step(c.g * 1.8, c.r)));
  o *= mix(1.0, uBay[6].y, blue);
  float m = bbLum(o);
  return o / (1.0 + max(m - knee * 0.4, 0.0) / knee * 0.6);
}
vec2 bbArc(vec2 p) { vec2 q = p - vec2(369.7, -288.9); return vec2((0.729548 - atan(q.y, q.x)) * 538.0, length(q) - 538.0); }
// Distance along the arc to the nearest tower slab.
float bbGap(float s) { return max(min(abs(s - 41.3), min(abs(s - 147.4), abs(s - 250.7))) - 30.5, 0.0); }
// Soft indirect light around the towers: warm bounce off the podium and forecourt, dim sky from above.
vec3 bbTowerE(vec3 P, vec3 N, float ao) {
  float h = max(P.y - 4.0, 0.0);
  vec2 a = bbArc(P.xz), out_ = normalize(P.xz - vec2(369.7, -288.9));
  float west = clamp(0.5 - 0.5 * dot(N.xz, out_), 0.0, 1.0);
  float down = clamp(0.6 - 0.6 * N.y, 0.0, 1.2);
  float swell = 0.75 + 0.5 * lmN(vec2(a.x / 30.0, a.y / 30.0));
  vec3 b = BB_GOLD * (0.5 * exp(-h / 14.0) + 0.1 * exp(-h / 60.0)) * down * (0.6 + 0.6 * west) * swell * uBay[1].w;
  vec3 sky = vec3(0.55, 0.62, 1.0) * 0.03 * (0.6 + 0.4 * N.y);
  float under = 1.0 - 0.6 * smoothstep(150.0, 180.0, h);
  return (b + sky) * ao * under;
}
// One hotel window.
vec3 bbRoom(vec2 c, vec2 o, vec2 w, float share) {
  float run = floor((c.y + floor(lmH(vec2(c.x, 3.0)) * 5.0)) / 4.0);
  float grp = lmN(vec2(c.x * 0.3, c.y * 0.12) + 3.0);
  float p = clamp(uBay[1].x * share * (0.4 + 1.2 * smoothstep(0.25, 0.75, grp)) * (0.4 + 1.2 * lmH(vec2(c.x, run) + 9.3)), 0.0, 0.9);
  float sd = lmH(c + 8.8), on = step(lmH(c + 23.1), p);
  vec3 tint = mix(vec3(1.0, 0.5, 0.14), vec3(1.0, 0.68, 0.34), fract(sd * 13.0));
  tint = mix(vec3(1.0, 0.85, 0.7), tint, uBay[1].z);
  float br = 0.45 + 0.75 * fract(sd * 7.0);
  float blind = fract(sd * 3.7) < 0.3 ? mix(1.0, 0.45, smoothstep(0.55, 0.65, o.y)) : 1.0;
  vec2 e = abs(o - vec2(0.5, 0.48));
  vec2 cov = clamp((vec2(0.3, 0.32) - e) / max(w, vec2(0.02)) + 0.5, 0.0, 1.0);
  float covr = cov.x * cov.y * mix(1.0, 0.8, smoothstep(0.4, 1.2, max(w.x, w.y)));
  return tint * on * br * blind * covr * (0.75 + 0.5 * o.y) * uBay[1].y;
}
`;

const HEAD = /* glsl */ `
vec3 bbOld = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
vec3 bbD = bbShow(bbOld);
vec3 bbC = bbD;
float bbK = 0.0;
vec3 bbP = vLmWorld, bbN = lmWorldN;
float bbAO = clamp(lmAO * bbSky, 0.15, 1.0);
float bbAlb = clamp(bbLum(diffuseColor.rgb) * 1.8, 0.2, 1.2);
float bbH = max(bbP.y - 4.0, 0.0);
`;
const TAIL = /* glsl */ `
if (bbK > 0.0) {
  float keep = 1.0 - bbK;
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
  totalEmissiveRadiance = totalEmissiveRadiance * keep + bbScene(bbC) * bbK * uLmGlow;
}
`;

// Low frontages: warm the light already there and add soft spill.
const FRONT = /* glsl */ `
{
  float along = bbP.x * 0.62 - bbP.z * 0.78;
  float swell = 0.6 + 0.8 * lmN(vec2(along / 22.0, bbP.x / 60.0));
  float face = bbN.y < -0.5 ? 1.3 : bbN.y > 0.5 ? 0.45 : 0.8;
  float sp = exp(-bbH / 9.0) * face * swell * uBay[3].z;
  bbC = bbWarm(bbD * uBay[3].x, uBay[3].y, uBay[3].w) + BB_GOLD * 0.09 * sp * bbAlb * bbAO;
}
`;

const TOWER = /* glsl */ `
bbK = uBay[0].x;
if (bbK > 0.0) {
  int kind = int(t5.x + 0.5);
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-4));
  const float bay = 61.0 / 11.0;
  vec3 E = bbTowerE(bbP, bbN, bbAO);
  vec2 arc = bbArc(bbP.xz);
  if (kind <= 2) {
    float tower = floor(uv.x / 183.0 + 0.2), x = uv.x - tower * 183.0, y = uv.y, bx = x / bay, fl = y / 3.0, fy = floor(fl);
    bool core = kind == 0 && (tower < 0.5 ? (bx > 5.0 && bx < 7.0 && y < 162.0)
      : tower < 1.5 ? (bx > 5.0 && bx < 8.0 && (bx < 7.0 || y < 129.0 || mod(fy, 2.0) < 0.5) && y < 168.0)
      : (bx > 5.0 && bx < 8.0 && y < 165.0));
    vec2 g = vec2(bx * 2.0, fl), w = fw / vec2(bay * 0.5, 3.0);
    vec3 glass = vec3(0.012, 0.014, 0.022) * (0.7 + 0.6 * lmH(floor(g) + 1.3)) + E * 0.12;
    glass = glass * uBay[14].y + min(bbD, vec3(0.03)) * 0.3;
    if (core) bbC = glass * 0.8 + (y < 120.0 ? vec3(1.0, 0.6, 0.25) * 0.35 * lmBand(bx, 5.5, 0.12, fw.x / bay) * step(1.5, mod(fy + tower * 4.0, 17.0)) : vec3(0.0));
    else bbC = glass + bbRoom(floor(g) + vec2(tower * 40.0, kind == 0 ? 0.0 : 200.0), fract(g), w, kind == 0 ? 1.0 : 0.7);
  } else if (kind == 4) {
    float wid = floor((uv.x + 10.0) / 100.0), wx = uv.x - wid * 100.0;
    bool ret = wx > 40.0;
    float a = ret ? 0.5 : clamp(wx / 15.0, 0.0, 1.0);
    float y = max(uv.y, 0.0);
    // A restrained graze: strongest low down, a soft second lift under the crown, darker toward the edges.
    float fall = 0.55 + 0.9 * exp(-y / 45.0) + 0.35 * exp(-max(170.0 - y, 0.0) / 25.0);
    float across = 0.65 + 0.45 * sin(a * 3.1416);
    float tex = 0.75 + 0.5 * clamp(bbLum(bbD) * 2.0, 0.0, 1.0);
    bbC = uBay[2].rgb * uBay[2].w * fall * across * tex * (ret ? 0.45 : 1.0) * (0.9 + 0.2 * lmH(vec2(wid, 3.1))) + E * 0.6;
  } else if (kind == 3) {
    float gap = bbGap(arc.x);
    float pool = 0.45 + 0.75 * exp(-gap / 22.0);
    float under = 0.6 + 0.6 * clamp(-bbN.y, 0.0, 1.0);
    float tex = 0.8 + 0.4 * clamp(bbLum(bbD) * 3.0, 0.0, 1.0);
    bbC = uBay[2].rgb * uBay[5].w * pool * under * tex * bbAO;
  } else if (kind == 26) {
    bbC = vec3(0.01, 0.012, 0.02) + bbWarm(bbD, 0.6, 0.5) * 0.35 + E * 0.1;
  } else if (kind == 22) {
    if (bbH > 30.0) bbC = bbAlb * (E + uBay[2].rgb * uBay[2].w * (bbH > 170.0 ? 0.6 : 0.25) * bbAO);
    else ${FRONT}
  } else if (kind == 20) {
    bbC = bbWarm(bbD, 0.6, 0.6) * 0.75;
  } else if (kind == 21 && bbH > 30.0) {
    bbC = bbWarm(bbD, 0.6, 0.6) * 0.6;
  } else if (kind == 9) bbK = 0.0;
  else ${FRONT}
}
`;

const PODIUM = /* glsl */ `
bbK = uBay[0].y;
if (bbK > 0.0) {
  int kind = int(t5.x + 0.5);
  if (kind == 5 || kind == 6) {
    bbC = bbWarm(bbD, 0.5, 0.8);
    bbC *= vec3(0.9, 0.95, 1.15);
  } else if (kind == 14 || kind == 9 || kind == 13) bbC = bbD * 0.8;
  else ${FRONT}
}
`;

const MUSEUM = /* glsl */ `
bbK = uBay[0].z;
if (bbK > 0.0) {
  int k = int(t7.x + 0.5);
  vec3 P = bbP - vec3(687.0, 4.0, -339.0);
  float r = length(P.xz);
  if (k >= 11 && k <= 13) {
    float s = vLmColor.r, t = vLmColor.g, crease = vLmColor.b;
    float edge = min(s, 1.0 - s) * max(vLmInfo.y, 0.5);
    // Broad, wrapped light from a ring of fittings around the bowl, plus warm bounce from the deck.
    vec2 rad = P.xz / max(r, 0.1);
    vec3 toL = normalize(vec3(rad.x, -0.8, rad.y));
    vec3 key = normalize(vec3(rad.x - rad.y * 0.8, -0.7, rad.y + rad.x * 0.8));
    float wrap = clamp(dot(bbN, mix(toL, key, 0.7)) * 0.7 + 0.4, 0.0, 1.0);
    float fall = mix(1.0, 1.35 - 0.85 * smoothstep(0.4, 1.0, t), uBay[14].x);
    float across = mix(1.0, 0.6 + 0.6 * sin(clamp(s, 0.0, 1.0) * 3.1416), uBay[14].x);
    float ao = mix(0.45, 1.0, smoothstep(0.0, 0.45, t)) * (1.0 - 0.35 * crease * exp(-edge / 3.0));
    float ang = atan(P.x, -P.z);
    float vary = mix(1.0, 0.8 + 0.3 * sin(ang * 3.0 + 1.0), uBay[14].x);
    vec3 tint = mix(uBay[5].rgb, uBay[4].rgb, smoothstep(0.3, 0.6, t));
    float amt = uBay[4].w * fall * across * vary * mix(1.0, 0.35 + 0.95 * wrap, uBay[14].x);
    if (k == 12) amt *= 0.3;
    if (k == 13) amt *= 0.35;
    bbC = tint * amt * ao * clamp(bbAlb, 0.6, 1.1) + BB_GOLD * 0.25 * exp(-max(r - 9.0, 0.0) / 5.0) * ao;
  } else if (k == 14) {
    bbC = uBay[4].rgb * uBay[4].w * (0.3 + 0.7 * clamp(vLmInfo.y, 0.0, 1.0)) * bbAO + BB_GOLD * vLmInfo.z * 0.3;
  } else if (k == 17 || k == 24) bbK = 0.0;
  else ${FRONT}
}
`;

const SHORE = /* glsl */ `
bbK = uBay[0].w * smoothstep(-300.0, -150.0, bbP.x) * (1.0 - smoothstep(1250.0, 1400.0, bbP.x)) * smoothstep(-1000.0, -900.0, bbP.z) * (1.0 - smoothstep(450.0, 550.0, bbP.z));
bbK *= 1.0 - smoothstep(1000.0, 1080.0, bbP.x) * smoothstep(-300.0, -200.0, bbP.z);
if (bbK > 0.0) {
  ${FRONT}
  // Keep the nearest frontage as it is, so a track beside it stays readable.
  if (bbN.y < 0.6) bbC *= mix(0.6, 1.0, smoothstep(10.0, 60.0, distance(bbP, cameraPosition)));
  else bbK *= smoothstep(15.0, 60.0, distance(bbP, cameraPosition));
  bbK *= uBay[6].x;
}
`;

// The Esplanade shells carry their own baked night light (esplanade/esp-bake.ts).
const ESP_POST = /* glsl */ `
if (ebK > 0.0 || ebMul != vec3(1.0)) {
  vec3 was = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance) * ebMul;
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = mix(was, bbScene(ebC) * uLmGlow, ebK);
}
`;

export const BAY_PRE = (baked: boolean) => (baked ? '\nbbSky = mix(1.0, 0.4 + 0.6 * lmBakeSky, lmBakeOn);\n' : '');

/** GLSL for one kit material. */
export function bayLit(id: string, pass: string) {
  if (pass === 'glass') return null;
  // The resort and the museum share their own scheme.
  if (/^(mbs-facades|mbs-podium|artscience-shell)/.test(id)) return null;
  if (id === 'esp-geo') return null;
  // These towers carry their own night light.
  if (/^(the-sail-night|mbfc-|one-raffles-quay-facade)/.test(id) && new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('cbdnight') !== 'off') return null;
  const body = id === 'mbs-facades' ? TOWER : id === 'mbs-podium' ? PODIUM : id.startsWith('artscience-shell') ? MUSEUM : SHORE;
  const post = id === 'esplanade-skin' ? `\n{\n${ESP_POST}\n}\n` : '';
  return { pars: PARS, lit: `\n{\n${HEAD}${body}${TAIL}\n}\n${post}` };
}

/**
 * GLSL for a program shared by several materials. Any member may compile it, so each member's choice
 * in bayLit() is made per draw through uLmSel and every member gets the same source.
 * `rename` maps a member's own GLSL names to those of the shared program.
 */
export function sharedBayLit(ids: string[], pass: string, rename: (at: number, code: string) => string) {
  const base = bayLit('', pass);
  if (!base) return null;
  const each = ids.map((id) => bayLit(id, pass));
  if (each.every((b) => !b)) return null;
  const skip = each.flatMap((b, i) => (b ? [] : [`uLmSel != ${i}`])).join(' && ');
  let lit = skip ? `\nif (${skip}) ${base.lit.trim()}\n` : base.lit;
  each.forEach((b, i) => {
    if (b && b.lit !== base.lit && b.lit.startsWith(base.lit)) lit += `\nif (uLmSel == ${i}) {${rename(i, b.lit.slice(base.lit.length))}}\n`;
  });
  return { pars: base.pars, lit };
}
