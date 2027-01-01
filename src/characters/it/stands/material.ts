/** One material for the whole crowd mass: posed bodies pulled from a table, lit as a group. */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { TONE_GLSL } from './tone';

export const ROW = 2048;
/** Floats per person. */
export const IA = 24;

const VARY = 'varying float vFar; varying vec4 vMass; varying vec4 vDye; varying vec3 vMassN;\n';

const VERT = VARY + /* glsl */ `
uniform highp usampler2D stVerts, stIndex;
uniform highp sampler2D stPose;
uniform vec4 stTime;   // clock, motion gain, excitement floor, turn limit
uniform vec4 stKart;   // x y z, reach
uniform vec4 stLook;   // gain, key, occlusion, shadow
uniform vec4 stTurn;   // rest angle, follow, depth kept between members, limit
uniform vec4 stFar;    // mip bias, far contrast, far start, far grain
uniform vec4 stFar2;   // far gain, far saturation, width, motion
uniform vec4 stFit;    // registration, least and most stretch, slack
uniform vec4 stKey;    // key direction in view space of the body, ambient
attribute vec4 aPos; attribute vec4 aYaw; attribute vec4 aDye; attribute vec4 aLit; attribute vec4 aGeo; attribute vec4 aGrp;
ivec2 stAt(int i) { return ivec2(i & ${ROW - 1}, i >> 11); }
vec4 stS8(uint w) { return vec4(ivec4(int(w << 24) >> 24, int(w << 16) >> 24, int(w << 8) >> 24, int(w) >> 24)) / 127.0; }
mat2 stR(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec3 gP = vec3(0.0), gN = vec3(0.0, 1.0, 0.0); vec2 gUv = vec2(0.0);
void stBody() {
  int c = int(position.x + 0.5);
  gP = aPos.xyz; vFar = 0.0;
  if (c >= int(aGeo.y + 0.5) * 3) return;
  int v = int(texelFetch(stIndex, stAt(int(aGeo.x + 0.5) + c), 0).r) * 2;
  uvec4 A = texelFetch(stVerts, stAt(v), 0), B = texelFetch(stVerts, stAt(v + 1), 0);
  vec4 za = vec4(unpackHalf2x16(A.x), unpackHalf2x16(A.y));
  vec3 p = za.xyz; float ao = za.w;
  gUv = unpackUnorm2x16(A.z);
  vec4 nw = stS8(A.w); vec3 n = nw.xyz; float mv = nw.w;
  vec2 w = vec2(float(B.x & 255u), float((B.x >> 8) & 255u)) / 255.0;
  int id = int(aGeo.z + 0.5);
  vec4 hip = texelFetch(stPose, ivec2(0, id), 0), neck = texelFetch(stPose, ivec2(1, id), 0), pv = texelFetch(stPose, ivec2(2, id), 0);
  float seed = aYaw.y, t = stTime.x, ph = seed * 61.0, r = 0.85 + 0.4 * fract(seed * 7.31);
  float near = 1.0 - smoothstep(stKart.w * 0.3, stKart.w, length(stKart.xz - aPos.xz));
  float e = stFar2.w * clamp(max(stTime.z, near) * (0.5 + aLit.w) + 0.2 * aLit.w, 0.0, 1.3) * stTime.y;
  int mo = int(hip.w + 0.5);
  if (mo > 0 && mv > 0.0) {
    float amp = mo == 7 ? 0.22 : 0.07, sp = mo == 7 ? 6.5 : 11.0;
    mat2 R = stR(amp * sin(t * sp * r + ph) * e * mv);
    p.xy = pv.xy + R * (p.xy - pv.xy);
  }
  // head nods and tilts
  vec2 hq = p.xy - neck.xy;
  p.xy = neck.xy + stR((0.06 * sin(t * 0.7 * r + ph) + (fract(seed * 3.3) - 0.5) * 0.1) * w.y * stTime.y) * hq;
  p.y -= 0.012 * w.y * sin(t * 1.3 * r + ph * 2.0) * stTime.y;
  // trunk leans and sways
  float hot = mo == 7 ? 1.0 : mo == 6 ? 0.5 : 0.15;
  float lean = aYaw.w + 0.02 * sin(t * 0.9 * r + ph) * stTime.y + 0.045 * sin(t * 4.5 * r + ph) * e * hot;
  p.xy = hip.xy + stR(-lean * w.x) * (p.xy - hip.xy);
  p.y += (mo == 7 ? 0.03 : 0.0) * max(sin(t * 6.5 * r + ph), 0.0) * e * w.x;
  float side = sign(aYaw.z);
  p.x *= aYaw.z * stFar2.z; n.x *= side; p *= aPos.w;

  float key = clamp(dot(n, normalize(vec3(stKey.x * side, stKey.yz))) * 0.7 + 0.35, 0.0, 1.0);
  float vis = mix(1.0, smoothstep(aLit.y - 0.15, aLit.y + 0.2, p.y + (fract(seed * 5.1) - 0.5) * 0.1), stLook.w);
  float occ = mix(1.0, ao, stLook.z);
  vFar = smoothstep(stFar.z, stFar.z * 3.0, length(cameraPosition - aPos.xyz));
  // Far away the mass calms down, with some spread from person to person so it does not go flat.
  float distant = mix(1.0, stFar2.x, vFar) * mix(1.0, 0.6 + 0.8 * fract(seed * 13.7), stFar.w * vFar);
  float lit = distant * (stKey.w * occ + stLook.y * key * vis * mix(1.0, occ, 0.5)) * aLit.x * stLook.x;
  vMass = vec4(lit, aLit.z, vis, occ);
  vDye = aDye;

  // Each group rests at the angle it was photographed from and follows the viewer part of the way.
  // Its members keep the spacing they were photographed with, so the cuts between them stay closed.
  vec2 row = side * vec2(cos(aYaw.x), -sin(aYaw.x));
  vec3 mid = aPos.xyz - vec3(row.x, 0.0, row.y) * aGrp.x;
  vec2 toC = cameraPosition.xz - mid.xz;
  float rel = atan(toC.x, toC.y) - aYaw.x;
  rel = (mod(rel + PI, 2.0 * PI) - PI) * -side;
  float turn = stTurn.x + clamp((rel - stTurn.x) * stTurn.y, -stTurn.w, stTurn.w);
  float face = aYaw.x - side * turn;
  float co = cos(face), si = sin(face);
  vec2 across = side * vec2(co, -si), toward = vec2(si, co);
  float seen = max(dot(row, across), 0.12), deep = dot(row, toward);
  float pitch = aGrp.w * aPos.w, room = aGrp.z * seen, whole = aGeo.w * aPos.w;
  float fit = clamp(2.0 * room / (whole + pitch), stFit.y, stFit.z);
  // As many members as the visible span holds, counted from the near end and centred in the span.
  float shown = clamp(2.0 * room / fit - pitch * (1.0 - stFit.w), 0.0, whole);
  float mine = aGrp.y * aPos.w;
  // Members beyond that stay hidden behind their neighbours.
  float over = smoothstep(shown, shown + pitch * 0.7, mine) * stFit.x;
  if (over > 0.97) { gP = aPos.xyz; return; }
  float lat = (min(mine, shown + pitch * 0.3) - shown * 0.5) * fit;
  float along = clamp(lat / seen, -aGrp.z, aGrp.z);
  vec2 at = mid.xz + across * lat + toward * (along * deep * stTurn.z - over * 0.3);
  at = mix(aPos.xz, at, stFit.x);
  p.x *= 1.0 - 0.6 * over; p.y *= 1.0 - 0.15 * over;
  gN = vec3(n.x * co + n.z * si, n.y, -n.x * si + n.z * co); vMassN = gN;
  gP = vec3(at.x, aPos.y, at.y) + vec3(p.x * co + p.z * si, p.y, -p.x * si + p.z * co);
  // Squeeze each body's depth along the view ray so neighbours overlap in order and never cut through each other.
  vec3 ray = gP - cameraPosition; float dist = length(ray);
  float d0 = length(vec3(at.x, aPos.y + 0.7, at.y) - cameraPosition);
  gP = cameraPosition + ray * ((d0 + (dist - d0) * 0.5) / dist);
}
`;

/** `stGrade`: saturation, contrast, highlight knee, shadow tint. */
export function massMaterial(map: THREE.Texture, U: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
  m.name = 'stands-mass';
  Object.assign(m.userData, { srAdopted: true, pbr: 'own' });
  extendMaterial(m, {
    id: 'characters-it-stands-groups', order: 50, uniforms: U,
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', VERT);
      v = inject(v, 'beginnormal_vertex', 'stBody(); objectNormal = gN;');
      sh.vertexShader = inject(v, 'begin_vertex', 'transformed = gP; vMapUv = gUv;');
      let f = inject(sh.fragmentShader, 'common', VARY + 'uniform sampler2D stCloth; uniform vec4 stGrade; uniform vec3 stTint; uniform vec4 stFar; uniform vec4 stFar2;\n' + TONE_GLSL);
      f = '#define SR_NO_DIRECT\n#define SR_NO_INDIRECT\n#define SR_NO_OUTPUT\n#define SR_NO_SURFACE\n#define SR_NO_SHADE_FILL\n#define SRD_OFF\n' + f.replace(/#include <lights_fragment_begin>[\s\S]*?#include <aomap_fragment>/, () => `
vec3 srWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
vec3 srWorldN = normalize(vMassN);
vec3 c = texture2D(map, vMapUv, stFar.x).rgb;
vec3 cl = texture2D(stCloth, vMapUv, stFar.x).rgb;
if (cl.b < 0.45 - 0.1 * vFar) discard;
c = mix(c, vDye.rgb * exp2(cl.g * 4.0 - 2.5), cl.r * vDye.a);
float y = dot(c, PS_W);
c = max(mix(vec3(y), c, stGrade.x * mix(1.0, stFar2.y, vFar)), 0.0);
c *= vMass.x * stTint * vec3(1.0 + 0.08 * vMass.y, 1.0 + 0.02 * vMass.y, 1.0 - 0.14 * vMass.y);
c *= mix(vec3(0.92, 0.98, 1.06), vec3(1.0), mix(1.0, vMass.z * vMass.w, stGrade.w));
c = 0.1 * pow(max(c, vec3(1e-5)) / 0.1, vec3(stGrade.y + stFar.y * vFar));
float top = max(c.r, max(c.g, c.b)), over = max(top - stGrade.z, 0.0);
c *= (min(top, stGrade.z) + over / (1.0 + over * 3.0)) / max(top, 1e-5);
vec3 e = psUntone(c) * psToneD.y;
reflectedLight.indirectDiffuse = e * 0.35; reflectedLight.directDiffuse = e * 0.65;
#include <aomap_fragment>`);
      sh.fragmentShader = f;
    },
  });
  return m;
}
