/** The one material every body shares. Each person carries the light of the spot they stand on. */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import type { MotionHook } from '../motion/hook';
import { PULL } from './batch';

/** Colours of held lights. */
export const HELD: [number, number, number][] = [[0.8, 0.88, 1.0], [1.0, 0.3, 0.5], [0.3, 0.7, 1.0], [0.5, 1.0, 0.4], [1.0, 0.6, 0.2], [0.7, 0.45, 1.0]];

export function lookUniforms() {
  const v4 = () => ({ value: new THREE.Vector4() }), v3 = () => ({ value: new THREE.Vector3() });
  return {
    /** gain, saturation, contrast, 1 / exposure */ tnLook: v4(),
    /** rim, fall, afterglow x, z */ tnShape: v4(),
    tnSky: v3(), tnGround: v3(),
  };
}

const VARY = 'varying vec4 vTn; varying vec3 vTnN; varying vec3 vTnKey; varying vec3 vTnDir; varying vec3 vTnKey2; varying vec3 vTnDir2; varying vec3 vTnHeld;\n';

const vert = (hook: MotionHook) => VARY + PULL + hook.glsl + /* glsl */ `
vec3 gP = vec3(0.0), gN = vec3(0.0, 1.0, 0.0); vec2 gUv = vec2(0.0);
const vec3 TN_HELD[${HELD.length}] = vec3[${HELD.length}](${HELD.map((c) => `vec3(${c.map((v) => v.toFixed(2)).join(',')})`).join(',')});
void tnPose() {
  int c = int(position.x + 0.5);
  gP = aPos.xyz;
  if (c >= int(aYaw.w + 0.5) * 3) return;
  int v = int(texelFetch(lapIndex, lapAt(int(aYaw.z + 0.5) + c), 0).r) * 2;
  uvec4 A = texelFetch(lapVerts, lapAt(v), 0), B = texelFetch(lapVerts, lapAt(v + 1), 0);
  vec3 p = vec3(unpackHalf2x16(A.x), unpackHalf2x16(A.y).x), n = lapS8(A.w);
  vec4 skin = vec4(unpackHalf2x16(B.x), unpackHalf2x16(B.y));
  gUv = unpackUnorm2x16(A.z);
  float ao = float(A.w >> 24) / 255.0 * mix(0.7, 1.0, smoothstep(0.0, 0.5, p.y));
  float face = aYaw.x + PI;
  hostMotion(skin, aWho.x, aPos.xyz, p, n);
  float co = cos(face), si = sin(face);
  mat3 R = mat3(co, 0.0, -si, 0.0, 1.0, 0.0, si, 0.0, co);
  gN = normalize(R * n);
  vTnKey = aKey.rgb; vTnDir = aDir.xyz; vTnKey2 = aKey2.rgb; vTnDir2 = aDir2.xyz;
  vec3 held = vec3(0.0);
  if (aKey.w > 0.0) {
    // A lit phone or glow stick lights the hand and face beside it.
    ivec2 b = pmSlot(aWho.x);
    vec3 h = pmRot(pmS(b, 8), vec3(aWho.w, aDir.w, aDir2.w)) + pmS(b, 9).xyz;
    vec3 d = h - p; float d2 = dot(d, d);
    held = TN_HELD[int(aWho.z + 0.5)] * aKey.w * (0.25 + 0.75 * max(dot(n, d * inversesqrt(d2 + 1e-4)), 0.0)) * 0.05 / (d2 + 0.03);
  }
  vTnHeld = held;
  vTn = vec4(ao, aWho.y, p.y, 0.0); vTnN = gN;
  gP = aPos.xyz + R * (p * aPos.w);
}
`;

const FRAG = VARY + /* glsl */ `
uniform vec4 tnLook, tnShape; uniform vec3 tnSky, tnGround;
const vec3 TN_W = vec3(0.2126, 0.7152, 0.0722);
`;

const SHADE = /* glsl */ `
vec3 srWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
vec3 srWorldN = normalize(vTnN);
vec3 tN = srWorldN, tV = normalize(cameraPosition - srWorld);
vec3 alb = diffuseColor.rgb;
float ay = dot(alb, TN_W);
alb = max(mix(vec3(ay), alb, tnLook.y), 0.0);
alb = 0.15 * pow(max(alb, vec3(1e-4)) / 0.15, vec3(tnLook.z));
float ao = vTn.x;
// Pale shoes and trousers would glow at night.
alb *= mix(1.0, 0.55, smoothstep(0.25, 0.6, ay) * (1.0 - smoothstep(0.1, 0.9, vTn.z)));
// Skylight from above, a little stronger toward the afterglow.
float up = tN.y * 0.5 + 0.5;
vec3 amb = mix(tnGround, tnSky, smoothstep(0.1, 1.0, up)) * (1.0 + 0.45 * dot(tN.xz, tnShape.zw)) * ao * ao;
// Lamps reach heads and shoulders; legs sink into the shade of the barrier and of neighbours.
float tall = mix(1.0 - tnShape.y, 1.0, smoothstep(0.5, 1.45, vTn.z));
float k1 = clamp((dot(tN, vTnDir) + 0.15) / 1.15, 0.0, 1.0);
float k2 = clamp((dot(tN, vTnDir2) + 0.35) / 1.35, 0.0, 1.0);
vec3 lamp = (vTnKey * k1 * k1 * (1.6 - 0.6 * k1) + vTnKey2 * k2) * tall * mix(1.0, ao, 0.6) + vTnHeld;
// Cloth catches a soft edge of light from behind.
float fr = 1.0 - clamp(dot(tN, tV), 0.0, 1.0); fr *= fr * fr;
float back1 = clamp(0.4 - 0.6 * dot(tV, vTnDir), 0.0, 1.0), back2 = clamp(0.4 - 0.6 * dot(tV, vTnDir2), 0.0, 1.0);
vec3 rim = (vTnKey * back1 * (0.3 + k1) + vTnKey2 * back2 * (0.3 + k2) + tnSky * (0.4 + 0.6 * up)) * fr * tnShape.x * tall * ao;
vec3 e = (alb * (amb + lamp) + (alb * 0.7 + 0.04) * rim) * vTn.y * tnLook.x;
e = e / (1.0 + dot(e, TN_W) * 0.35) * tnLook.w;
reflectedLight.indirectDiffuse = e * 0.35; reflectedLight.directDiffuse = e * 0.65;
#include <aomap_fragment>`;

export function crowdMaterial(map: THREE.Texture, hook: MotionHook, U: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshLambertMaterial({ map });
  m.name = 'tracknight-crowd';
  Object.assign(m.userData, { srAdopted: true, pbr: 'own' });
  extendMaterial(m, {
    id: `characters-${hook.id}`, order: 50, uniforms: { ...hook.uniforms, ...U },
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', vert(hook));
      v = inject(v, 'beginnormal_vertex', 'tnPose(); objectNormal = gN;');
      sh.vertexShader = inject(v, 'begin_vertex', 'transformed = gP; vMapUv = gUv;');
      let f = inject(sh.fragmentShader, 'common', FRAG);
      f = f.replace('#include <normal_fragment_begin>', () => THREE.ShaderChunk.normal_fragment_begin.replace(/ \*= faceDirection;/g, ';'));
      sh.fragmentShader = '#define SR_NO_DIRECT\n#define SR_NO_INDIRECT\n#define SR_NO_OUTPUT\n#define SR_NO_SURFACE\n#define SR_NO_SHADE_FILL\n#define SRD_OFF\n'
        + f.replace(/#include <lights_fragment_begin>[\s\S]*?#include <aomap_fragment>/, () => SHADE);
    },
  });
  return m;
}
