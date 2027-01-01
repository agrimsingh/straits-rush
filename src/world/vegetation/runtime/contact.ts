/** Soft occlusion on the ground under plants, drawn as one batch of multiplied decals. */
import { AddEquation, CustomBlending, DoubleSide, OneFactor, ShaderMaterial, SrcColorFactor, ZeroFactor } from 'three';
import { VEG_GLSL, vegUniforms } from '../core/env';
import { SPECIES, isSpecies, type PlantKind } from '../core/catalog';
import type { PreparedModel } from './merge';

/** Footprint in model space: centre x, z and half extents x, z; strength; squareness. */
export interface Contact { cx: number; cz: number; hx: number; hz: number; k: number; box: number }

export function contactFor(m: PreparedModel, kind: PlantKind): Contact | null {
  // Potted plants stand above the ground, where a decal would hang in the air around the pot.
  if (isSpecies(m.species) && SPECIES[m.species].family === 'potted') return null;
  const cx = (m.min[0] + m.max[0]) / 2, cz = (m.min[2] + m.max[2]) / 2, hx = (m.max[0] - m.min[0]) / 2, hz = (m.max[2] - m.min[2]) / 2;
  switch (kind) {
    case 'shrub': return { cx, cz, hx: hx * 1.3, hz: hz * 1.3, k: 0.7, box: 0 };
    // Segments abut along x, so the ends overlap only a little.
    case 'segment': return { cx, cz, hx: hx * 1.12, hz: hz * 1.45, k: 0.65, box: 1 };
    case 'groundcover': return { cx, cz, hx: hx * 1.1, hz: hz * 1.1, k: 0.4, box: 0.5 };
    case 'tree': { const r = Math.min(2.6, 0.6 + m.height * 0.1); return { cx: 0, cz: 0, hx: r, hz: r, k: 0.5, box: 0 }; }
    case 'palm': { const r = Math.min(1.2, 0.4 + m.height * 0.05); return { cx: 0, cz: 0, hx: r, hz: r, k: 0.5, box: 0 }; }
    default: return null;
  }
}

export const contactRange = { value: 60 };

export function contactMaterial() {
  const m = new ShaderMaterial({
    uniforms: { ...vegUniforms, vegContact: contactRange },
    transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true, toneMapped: false,
    // Multiply colour and leave the occlusion mask in alpha alone.
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: ZeroFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: `${VEG_GLSL}
uniform float vegContact;
attribute vec4 vegI0; // centre xyz, strength
attribute vec4 vegI1; // cos, sin, half extents
attribute vec4 vegI2; // squareness; or for people 2, slope x, slope z, depth pull
varying vec4 vC;
void main() {
  vec2 o = position.xy * vegI1.zw;
  vec3 p = vegI0.xyz + vec3(o.x * vegI1.x + o.y * vegI1.y, 0.04, -o.x * vegI1.y + o.y * vegI1.x);
  if (vegI2.x > 1.5) {
    // Shade under people shares this program.
    p.y = vegI0.y + 0.014 + dot(p.xz - vegI0.xz, vegI2.yz);
    vC = vec4(position.xy, vegI0.w, 2.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    if (vegI2.w > 0.0) {
      vec3 e = cameraPosition - p; float d = length(e);
      vec4 n = projectionMatrix * viewMatrix * vec4(p + e / d * min(min(0.05 / max(e.y / d, 0.05), 0.6), d * 0.3) * vegI2.w, 1.0);
      gl_Position.z = n.z / n.w * gl_Position.w;
    }
    return;
  }
  float fade = 1.0 - smoothstep(vegContact * 0.6, vegContact, distance(vegI0.xyz, vegCam));
  vC = vec4(position.xy, vegI0.w * fade * mix(1.0, 0.6, vegNight), vegI2.x);
  // Test depth as if the ground were a few centimetres higher, so uneven ground doesn't swallow the decal.
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float len = max(length(mv.xyz), 0.5);
  float pull = min(0.06 * len / max(vegCam.y - p.y, 0.3), min(0.5, len * 0.3));
  vec4 pulled = projectionMatrix * vec4(mv.xyz * (1.0 - pull / len), 1.0);
  gl_Position.z = pulled.z / pulled.w * gl_Position.w;
}`,
    fragmentShader: `varying vec4 vC;
void main() {
  if (vC.w > 1.5) {
    float k = clamp(1.0 - length(vC.xy), 0.0, 1.0);
    gl_FragColor = vec4(vec3(1.0 - min(1.0, k * k * (3.0 - 2.0 * k) * vC.z)), 1.0);
    return;
  }
  vec2 a = abs(vC.xy);
  float round_ = 1.0 - smoothstep(0.25, 1.0, length(a));
  float strip = (1.0 - smoothstep(0.5, 1.0, a.y)) * (1.0 - smoothstep(0.78, 1.0, a.x));
  float s = mix(round_, strip, vC.w) * vC.z;
  gl_FragColor = vec4(vec3(1.0) - s * vec3(1.0, 0.98, 0.94), 1.0);
}`,
  });
  m.name = 'veg-contact';
  m.userData.srAdopted = true;
  return m;
}
