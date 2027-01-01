import { AIR_COLOR, AIR_DEPTH, FAR_SURFACE, clearHaze } from '../lighting/step/haze';
import { setGlobalFog, setSlot, slotIndex } from '../lighting/shared';
import { GLOW_G, GLOW_WIDE } from './model';
import type { SkyState } from './model';

// Sky slots in srEnv.
const S_FOG = slotIndex('sky', 0);    // rgb inscatter base, w extinction /m
const S_GLOW = slotIndex('sky', 1);   // rgb glow colour, w glow strength in near fog
const S_DIR = slotIndex('sky', 2);    // xyz glow direction, w falloff 1/m
const S_MISC = slotIndex('sky', 3);   // x fade start, y fade end, z flash, w 1 + twilight depth haze, or 1 - half the daylight clarity

const FOG_GLSL = /* glsl */ `
float srHenyey(float c, float g) {
  float g2 = g * g;
  return 0.0795775 * (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5);
}
float srFogPhase(vec3 d) {
  float c = dot(d, srEnv[${S_DIR}].xyz);
  return 0.5 * (srHenyey(c, ${GLOW_G.toFixed(3)}) + srHenyey(c, ${GLOW_WIDE.toFixed(3)}));
}
vec3 srFogSky(vec3 d) {
  return srEnv[${S_FOG}].rgb + srEnv[${S_GLOW}].rgb * srFogPhase(d);
}`;

export { FOG_GLSL };

const APPLY = /* glsl */ `
float srFogEdge(float dist, float dy) {
  vec4 M = srEnv[${S_MISC}];
  // Distant low ground closes toward fog where it compresses into the horizon line.
  float graze = 0.6 * (1.0 - smoothstep(0.0, 0.012, abs(dy))) * smoothstep(1200.0, 4500.0, dist);
  return max(smoothstep(M.x, M.y, dist), graze);
}

// With the camera indoors the room around it stays clear; the city outside keeps its haze.
float srFogOpen(float dist) {
  return mix(1.0, smoothstep(60.0, 250.0, dist), clamp(srIndoor, 0.0, 1.0));
}

float srFogAmount(float dist, vec3 worldPos, float edge) {
  vec4 F = srEnv[${S_FOG}];
  // analytic integral of exponential height fog
  float k = srEnv[${S_DIR}].w;
  float y0 = max(cameraPosition.y, 0.0);
  float x = k * (max(worldPos.y, 0.0) - y0);
  float seg = abs(x) > 1e-3 ? (1.0 - exp(-x)) / x : 1.0 - 0.5 * x;
  // Ease in over the near field so foreground blacks stay deep.
  float ramp = dist / (dist + 350.0 / (1.0 + srRain * 6.0));
  // In clear daylight the first kilometre stays crisp.
  float crisp = clamp(1.0 - srEnv[${S_MISC}].w, 0.0, 0.5) * 2.0;
  ramp = mix(ramp, ramp * (0.15 + 0.85 * smoothstep(200.0, 2600.0, dist)), crisp);
  // a thin uniform background layer keeps tall towers in the haze
  float od = F.w * dist * ramp * (exp(-k * y0) * seg + 0.35);
  ${AIR_DEPTH}
  // Twilight haze begins past the foreground and separates the skyline into layers.
  float dusk = clamp(srEnv[${S_MISC}].w - 1.0, 0.0, 1.0);
  float beyond = max(dist - 120.0, 0.0);
  od += dusk * 0.00042 * beyond * (beyond / (beyond + 250.0)) * mix(0.6, 1.15, exp(-max(worldPos.y, 0.0) / 220.0));
  return max(1.0 - exp(-od), edge);
}

/** Fraction of surface light that survives the fog between camera and worldPos. */
float srFogTransmittance(vec3 worldPos) {
  if (srEnv[${S_FOG}].w <= 0.0) return 1.0;
  vec3 v = worldPos - cameraPosition;
  float dist = length(v);
  return 1.0 - srFogOpen(dist) * srFogAmount(dist, worldPos, srFogEdge(dist, v.y / max(dist, 1e-4)));
}

vec3 srApplyFog(vec3 color, vec3 worldPos) {
  vec4 F = srEnv[${S_FOG}];
  vec4 G = srEnv[${S_GLOW}];
  if (F.w <= 0.0) return color;
  vec3 v = worldPos - cameraPosition;
  float dist = length(v);
  vec3 d = v / max(dist, 1e-4);
  float edge = srFogEdge(dist, d.y);
  float amount = srFogAmount(dist, worldPos, edge);
  // Forward scattering near the ground is weak; it builds up only toward the far edge.
  float dusk = clamp(srEnv[${S_MISC}].w - 1.0, 0.0, 1.0);
  float glow = srFogPhase(d) * mix(G.w + 0.25 * dusk, 1.0, edge * edge);
  // Between buildings after dusk the haze is dimmer than the open sky.
  float hazeGain = mix(1.0, 0.45, dusk * (1.0 - edge));
  vec3 fogCol = F.rgb * hazeGain + G.rgb * glow + vec3(0.6, 0.7, 1.0) * srEnv[${S_MISC}].z;
  ${AIR_COLOR}
  #ifdef USE_FOG
  // Direct-to-canvas fallback: three applies fog after tone mapping and encoding.
  #ifdef TONE_MAPPING
  fogCol = toneMapping(fogCol);
  #endif
  fogCol = linearToOutputTexel(vec4(fogCol, 1.0)).rgb;
  #endif
  return mix(color, fogCol, amount * srFogOpen(dist));
}`;

export const FALLOFF_HEIGHT = 650;

export function installFog(): void { setGlobalFog(FOG_GLSL, APPLY + FAR_SURFACE, 'srFogSurface'); }

export function writeFog(s: SkyState, far: number, flash: number): void {
  const f = Math.min(Math.max(far, 1500), 12000);
  setSlot(S_FOG, s.horizon[0], s.horizon[1], s.horizon[2], s.fogDensity);
  setSlot(S_GLOW, s.sunGlow[0], s.sunGlow[1], s.sunGlow[2], 0.12);
  setSlot(S_DIR, s.glowDir[0], s.glowDir[1], s.glowDir[2], 1 / FALLOFF_HEIGHT);
  setSlot(S_MISC, f * 0.55, f * 0.92, flash, 1 + s.duskHaze - 0.5 * s.crisp);
}

export function disableFog(): void { setSlot(S_FOG, 0, 0, 0, 0); setSlot(S_MISC, 0, 0, 0, 0); clearHaze(); }
