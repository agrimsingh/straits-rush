// Plaster, windows and roof of the Asian Civilisations Museum by day, after commons-25132333, commons-186398031
// and commons-64886532: pale yellow walls and warm ivory trim, white casements over grey louvres, orange clay tiles
// and a glazed Riverfront Wing that mirrors the far bank.
import { RC_HEAD, RC_PARS, RC_TAIL } from '../one-raffles-place/river-cluster-mat-shared';
import { BLOCKS, FRAME, Y } from './plan';

const f1 = (v: number) => v.toFixed(2);
const c = Math.cos(FRAME.rotationY).toFixed(5), s = Math.sin(FRAME.rotationY).toFixed(5);

export const RCM_PARS = RC_PARS + /* glsl */`
int rcKind = 0;   // 1 plaster or joinery, 2 window, 3 roof, 4 other, 5 authored colour
vec3 rcTex = vec3(1.0);
float rcOpen = 1.0;
float rcShade = 1.0;
float rcKey = 0.0;
vec2 rcDir(vec2 w) { return vec2(w.x * ${c} - w.y * ${s}, w.x * ${s} + w.y * ${c}); }
// Key for the museum in its own frame, turned toward the river so river fronts read light.
vec2 rcKeyDir() {
  return normalize(vec2(0.55, 0.83));
}
vec3 rcCream() { return vec3(1.2, 1.0, 0.42); }
vec3 rcIvory() { return vec3(1.1, 1.0, 0.68); }
// Distance from a point just off a wall to the nearest neighbouring range.
float rcCorner(vec2 p, vec2 n) {
  vec2 q = p + n * 1.6, e;
  float d = 99.0;
  ${BLOCKS.map((b) => `e = max(max(vec2(${f1(b.x0)}, ${f1(b.z0)}) - q, q - vec2(${f1(b.x1)}, ${f1(b.z1)})), 0.0); d = min(d, length(e));`).join('\n  ')}
  return d;
}
// Where the camera lifts the frame, its curve is also flatter and less saturated.
vec3 rcFit(vec3 c, float g) {
  float e = 1.0 - 0.3 * log(g);
  float l = max(rcL(c), 1e-4);
  return max(mix(vec3(l), c, 1.0 + (e - 1.0) * 0.6), vec3(0.0)) * (0.3 * pow(l / 0.3, e) * pow(g, 0.85) / l);
}
// Glazing of one window, relative to the wall around it.
vec3 rcPane(float seed, vec2 f) {
  float r = lmH(vec2(seed, 8.0)), r2 = lmH(vec2(seed, 2.0));
  vec3 gl = vec3(0.88, 1.0, 1.1) * 0.08 * (0.75 + 0.5 * r2) * mix(0.75, 1.35, f.y);
  // blinds drawn in some galleries
  float bl = step(0.65, r) * smoothstep(0.35, 0.45, f.y + (r2 - 0.5) * 0.4);
  gl = mix(gl, vec3(1.02, 1.0, 0.94) * 0.08 * 2.2, bl * 0.5);
  return gl * mix(0.55, 1.0, smoothstep(0.0, 0.3, 1.0 - f.y));
}
// Painted louvres below the glazing.
vec3 rcLouv(float y, float w) {
  float sl = rcCov(y / 0.12, 0.0, 0.4, w / 0.12);
  return vec3(1.03, 1.0, 0.92) * 0.45 * (1.16 - 0.4 * sl);
}
// The far bank mirrored in the Riverfront Wing. h 0..1 up the glazing.
vec3 rcMirror(float x, float h, float id) {
  float r = lmH(vec2(id, 4.0));
  float xx = x + (r - 0.5) * 1.5;
  float tree = 0.45 + 0.4 * (lmN(vec2(xx * 0.18, 3.0)) - 0.5) + 0.15 * (lmN(vec2(xx * 0.9, 7.0)) - 0.5);
  float sky = smoothstep(tree - 0.08, tree + 0.08, h);
  float leaf = 0.6 + 0.8 * lmN(vec2(xx * 1.3, h * 5.0));
  vec3 m = mix(vec3(0.35, 0.45, 0.32) * leaf, vec3(1.3, 1.5, 1.7), sky);
  // towers across the river break the sky
  float tw = step(0.55, lmH(vec2(floor(xx / 7.0), 9.0)));
  m = mix(m, vec3(0.7, 0.75, 0.82), tw * sky * 0.8);
  return m * (0.8 + 0.4 * r) * mix(1.0, 0.45, smoothstep(0.75, 1.0, h));
}
`;

export const RCM_CODE = /* glsl */`
rcK = rcDay();
if (rcK > 0.0) {
  vec3 base = vLmColor.rgb;
  float bl = rcL(base);
  vec2 nl = normalize(rcDir(N.xz) + 1e-5), kd = rcKeyDir();
  rcKey = dot(nl, kd) * wallK;
  rcOpen = mix(1.0, clamp(lmBakeSky, 0.2, 1.0), lmBakeOn) * clamp(vLmColor.a, 0.3, 1.0);
  bool probe = false;
  if (role == 0) {
    int skin = int(lmU0.y + 0.5);
    float lift = lmU1.x;
    if (lift > 0.8) {
      // joinery sits back in its reveal
      rcKind = 1; probe = true;
      rcTex = skin == 2 ? rcLouv(vLmUv.y, fw.y) : mix(vec3(1.0), rcIvory(), 0.5) * 0.95;
      rcOpen = 0.9;
    } else if (skin == 3 || (skin == 0 && lmU0.w < 0.01 && base.r > base.g * 1.8)) {
      rcKind = 3; probe = true;
      float t = clamp(rcL(diffuseColor.rgb) / max(bl, 0.02), 0.6, 1.4);
      vec2 q = vLmUv;
      float course = rcCov(q.y / 0.5, 0.0, 0.3, fw.y / 0.5);
      float roll = rcCov(q.x / 0.6, 0.0, 0.35, fw.x / 0.6);
      float patchy = lmN(q * vec2(0.25, 0.4));
      t *= (1.0 + (0.3 - course) * 0.5) * (1.0 + (0.35 - roll) * 0.35) * (0.85 + 0.3 * patchy) * mix(0.8, 1.05, smoothstep(0.0, 2.5, q.y));
      rcTex = mix(vec3(1.0, 0.3, 0.08), vec3(1.0, 0.22, 0.02), 0.65) * t * (skin == 3 ? 1.0 : 0.85);
    } else if (t0.y < 0.1 && bl > 0.5 && (skin <= 1 || skin == 7)) {
      rcKind = 1; probe = true;
      float cream = smoothstep(1.3, 2.0, base.r / max(base.b, 0.01));
      vec3 hue = mix(rcIvory() * 1.08, rcCream() * 0.8, cream);
      float tex = mix(1.0, clamp(rcL(diffuseColor.rgb) / max(bl, 0.02), 0.5, 1.2), 0.5);
      float y = P.y, sh = 1.0;
      if (skin == 1) tex *= 0.95 * (1.0 - 0.45 * rcCov((y - ${f1(Y.plinth)}) / 0.45, 0.0, 0.16, px / 0.45));
      if (wallK > 0.5) {
        // shade under cornices, string courses and architraves
        float d = y < ${f1(Y.band + 0.25)} ? ${f1(Y.band + 0.1)} - y : y < ${f1(Y.soffit)} ? ${f1(Y.soffit)} - y : y > ${f1(Y.eave)} && y < ${f1(Y.upSoffit)} ? ${f1(Y.upSoffit)} - y : 9.0;
        sh *= 1.0 - 0.45 * (1.0 - smoothstep(0.1, 1.3, max(d, 0.0)));
        sh *= 1.0 - 0.25 * exp(-max(y, 0.0) / 0.8);
        if (cream > 0.5) {
          float dc = y < ${f1(Y.cap + 0.1)} ? ${f1(Y.cap)} - y : ${f1(Y.upCap)} - y;
          sh *= 1.0 - 0.6 * 0.45 * (1.0 - smoothstep(0.0, 0.5, max(dc, 0.0)));
        }
        if (vLmInfo.y > 0.0 && cream > 0.5) {
          // relief of pilasters and window surrounds
          float pitch = P.x > 68.0 && abs(P.z + 1.75) < 10.0 ? 6.17 : y > ${f1(Y.eave)} ? 4.7 : 4.3;
          float lean = clamp(dot(kd, vec2(nl.y, -nl.x)) * 1.8, -1.0, 1.0);
          float m = (fract(vLmInfo.z) - 0.5) * pitch;
          float dp = max(pitch * 0.5 - abs(m) - 0.42, 0.0);
          sh *= 1.0 - 0.4 * (m * lean < 0.0 ? 1.0 : 0.35) * (1.0 - smoothstep(0.0, 0.55, dp));
          float col = 1.0 - smoothstep(1.0, 1.25, abs(m + lean * 0.15));
          float below = y < ${f1(Y.win0)} ? ${f1(Y.win0 - 0.12)} - y : y < ${f1(Y.top0)} ? ${f1(Y.top0 - 0.16)} - y : y > ${f1(Y.eave)} && y < ${f1(Y.up0)} ? ${f1(Y.up0 - 0.15)} - y : 9.0;
          sh *= 1.0 - 0.8 * 0.4 * col * (1.0 - smoothstep(0.0, 0.4, max(below, 0.0)));
          float wy = y > ${f1(Y.eave)} ? max(${f1(Y.up0)} - y, y - ${f1(Y.up1 + 0.25)}) : y < ${f1(Y.win1 + 1.1)} ? max(${f1(Y.win0)} - y, y - ${f1(Y.win1 + 0.7)}) : max(${f1(Y.top0)} - y, y - ${f1(Y.top1 + 0.2)});
          float wd = length(max(vec2(abs(m + lean * 0.2) - 1.0, wy), 0.0));
          sh *= 1.0 - 0.5 * 0.4 * (1.0 - smoothstep(0.0, 0.4, wd));
        }
        // inside corners between ranges
        if (y < ${f1(Y.eave)}) sh *= 1.0 - 0.3 * exp(-rcCorner(P.xz, nl) / 3.0);
      }
      if (N.y < -0.3) sh *= 0.65;
      if (lift > 0.45) sh *= 0.45; else if (lift > 0.3) sh *= 0.65;
      rcTex = hue * tex; rcShade = sh;
    } else if (skin == 5) { rcKind = 4; rcTex = vec3(1.3); }
    else if (skin == 11) { rcKind = 4; rcTex = vec3(1.2); }
    else if (skin == 0 && abs(lmU0.w - 0.5) < 0.01 && bl < 0.2) { rcKind = 4; rcTex = vec3(1.3); }
    else rcK = 0.0;
  } else if (role == 1) {
    rcKind = 2; probe = true;
    vec2 size = lmU0.yz, q = vLmUv;
    float seed = floor(vLmInfo.z * 97.0) + 0.5;
    float solid = 0.0, rev = 0.0, louv = 0.0, lh = 0.0;
    if (lmU1.z > 0.0) {
      vec2 qq = q + clamp(rd.xy / rd.z, vec2(-2.0), vec2(2.0)) * 0.2;
      rev = 1.0 - acBox(qq, vec2(0.0), size, px);
      q = clamp(qq, vec2(0.0), size);
      lh = size.y * lmU1.w;
      louv = acIn(q.y, -1.0, lh, fw.y) * step(0.01, lh);
      vec2 pc = vec2(size.x / max(lmU1.x * 0.5, 1.0), (size.y - lh) / max(floor((size.y - lh) / 0.7 + 0.5), 1.0));
      vec2 g = vec2(q.x, q.y - lh) / pc;
      float bar = 0.04;
      solid = max(acCov(g.x, -bar / pc.x, bar / pc.x, fw.x / pc.x), (1.0 - louv) * acCov(g.y, -bar * 0.6 / pc.y, bar * 0.6 / pc.y, fw.y / pc.y));
      solid = max(solid, 1.0 - acBox(q, vec2(bar * 1.6), size - bar * 1.6, px));
    } else if (lmU1.y > 1.5) {
      // thicken the modelled glazing bars so casements read from the river
      vec2 pc = size / vec2(max(lmU1.x, 1.0), max(floor(lmU1.y * 0.75 + 0.5), 1.0));
      vec2 g = q / pc;
      float bar = 0.04 * 0.8;
      solid = max(acCov(g.x, -bar / pc.x, bar / pc.x, fw.x / pc.x), acCov(g.y, -bar * 0.8 / pc.y, bar * 0.8 / pc.y, fw.y / pc.y));
      solid = max(solid, 1.0 - acBox(q, vec2(0.12), size - 0.12, px));
    }
    vec3 gl = rcPane(seed, clamp(vec2(q.x / size.x, (q.y - lh) / max(size.y - lh, 0.1)), 0.0, 1.0));
    gl = mix(gl, rcLouv(q.y, fw.y), louv);
    rcTex = mix(mix(gl, mix(vec3(1.0), rcIvory(), 0.5) * 0.95, solid), rcIvory() * 0.45, rev);
    rcOpen = 0.9;
  } else if (role == 2) {
    // daylight into the restaurant behind the wing glazing
    if (lmU1.x < 0.5 && P.z > 6.9 && P.z < 26.1 && P.x > -28.0 && P.x < 4.7) { rcKind = 4; rcTex = vec3(1.1, 1.0, 0.88) * 1.3; }
    else rcK = 0.0;
  } else if (role == 4) {
    rcKind = 5;
    float h = clamp(vLmUv.y / lmU0.z, 0.0, 1.0), id = floor(vLmUv.x / lmU0.y);
    vec3 lamp;
    vec3 room = acRoom(vLmUv, vec2(6.0, lmU0.z), rd, 3.0, 0.0, 1.0, lamp);
    float seam = max(rcCov(vLmUv.x / lmU0.y, -0.03, 0.03, fw.x / lmU0.y), rcIn(vLmUv.y, 3.25, 3.35, fw.y));
    vec3 o = (room * 0.06 + lamp * 0.1) * 1.3 + rcMirror(vLmUv.x, h, id) * 0.025;
    rcTex = mix(o, vec3(0.025), seam);
  } else if (role == 5) {
    rcKind = 1; probe = true;
    float cream = smoothstep(1.3, 2.0, diffuseColor.r / max(diffuseColor.b, 0.01));
    rcTex = mix(rcIvory() * 1.08, rcCream() * 0.8, cream) * clamp(rcL(diffuseColor.rgb) / 0.6, 0.3, 1.1);
  } else rcK = 0.0;
  if (probe) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5), rcK);
    metalnessFactor *= 1.0 - rcK;
    roughnessFactor = mix(roughnessFactor, 0.85, rcK);
    totalEmissiveRadiance *= 1.0 - rcK;
    lmScanMask *= 1.0 - rcK;
    lmOcc = mix(lmOcc, 1.0, rcK);
    acLift *= 1.0 - rcK;
  }
}
`;

export const RCM_LIT = RC_HEAD + /* glsl */`
float cmp = rcComp();
if (rcKind <= 3) {
  float E = rcL(rcShow(reflectedLight.indirectDiffuse + reflectedLight.directDiffuse));
  float piv = 0.3;
  float S = piv * pow(clamp(E, 0.02, 0.95) / piv, 0.35) * mix(1.0, rcOpen, 0.7);
  if (rcKind == 3) {
    float k = dot(normalize(rcDir(lmWorldN.xz) + 1e-5), rcKeyDir());
    rcC = rcFit(rcTex * 0.58 * (1.0 + 0.3 * k) * mix(1.0, S / piv, 0.4), cmp);
  } else {
    float form = 1.0 + 0.48 * (rcKey - 0.5);
    // shade on warm plaster picks up bounce from the walls around it
    vec3 warm = mix(vec3(1.0), vec3(1.08, 0.98, 0.85), clamp((1.0 - rcShade * form) * 2.0, 0.0, 1.0) * 0.6);
    rcC = S * form * rcShade * 2.15 * rcTex * warm;
    // roll off sunlit plaster before it clips
    float pk = max(rcC.r, max(rcC.g, rcC.b)), kn = 0.75;
    if (pk > kn) rcC *= (kn + (pk - kn) / (1.0 + (pk - kn) / 0.25)) / pk;
    rcC = rcFit(rcC, cmp);
  }
} else if (rcKind == 5) rcC = rcFit(rcTex, cmp);
else rcC = rcD * rcTex;
` + RC_TAIL;

/** Clear glass over the ground-floor rooms and the Riverfront Wing. */
export const RCM_GLASS = /* glsl */`
{
  float k = rcDay();
  if (k > 0.0 && lmU0.z < 0.5) {
    if (t6.w < 0.5) diffuseColor.a = mix(diffuseColor.a, 0.7, k);
    else {
      vec3 P = acLocal(vLmWorld);
      float h = clamp((P.y - ${f1(Y.terrace)}) / ${f1(Y.canopy - Y.terrace)}, 0.0, 1.0);
      diffuseColor.a = mix(diffuseColor.a, 0.6, k);
      totalEmissiveRadiance += rcInv(rcMirror(P.x, h, floor(P.x / 1.6)) * 0.025 * rcComp()) / 0.6 * k;
    }
  }
}
`;
