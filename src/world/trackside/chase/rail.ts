// Grind rails on the circuit: galvanised steel with painted marker bands and small inset lamps.
// The traversal colour stays as a cue, carried by paint and short lamps with no glowing tube.
import { E, mat } from '../geo';
import { splice } from './surface';

const RAIL = /* glsl */ `} else if (pid == 8) {
  // uv.x runs around the tube (0 and 0.5 on the sides), uv.y along it in metres.
  // Markers grow with distance so the rail can be found early.
  float reachF = smoothstep(12.0, 80.0, dist);
  vec3 cue = mix(uTrav, vec3(dot(uTrav, vec3(0.333))) * 1.2, 0.4);
  float side = abs(fract(uv.x * 2.0 + 0.5) - 0.5);
  float cellY = (fract(uv.y / 2.5) - 0.5) * 2.5;
  // A painted band every 2.5 m, edged in off-white, with a lamp set into each side.
  float bandW = mix(0.26, 0.6, reachF);
  float band = tsLine(cellY, bandW, fw);
  float trim = tsLine(abs(cellY) - bandW - 0.05, 0.05, fw) * (1.0 - reachF);
  float lamp = tsLine(side, mix(0.09, 0.3, reachF), 0.03) * tsLine(cellY, mix(0.13, 0.45, reachF), fw + 0.01);
  float sleeve = tsLine((fract(uv.y / 2.5 + 0.5) - 0.5) * 2.5, 0.04, fw);
  float run = 0.75 + 0.25 * sq(0.5 + 0.5 * sin(uv.y * 0.9 - uTime * 9.0));
  float brush = tsN(vec2(uv.x * 40.0, uv.y * 0.8));
  vec3 steelC = vec3(0.36, 0.365, 0.37) * (0.85 + 0.2 * mac.a + 0.12 * brush);
  vec3 paint = cue * 0.4 * (0.85 + 0.25 * mac.a);
  alb = mix(mix(mix(steelC, vec3(0.1), sleeve), vec3(0.6), trim), paint, band);
  met = 0.4 * (1.0 - max(band, trim)); rgh = mix(0.48 + (brush - 0.5) * 0.2, 0.55, band);
  vec3 lampC = mix(cue, vec3(1.0), 0.35);
  em = lampC * lamp * run * mix(0.7, 0.9, uNight) * (1.0 + 0.5 * reachF) + cue * band * mix(0.06, 0.12, uNight) * (1.0 + reachF) + steelC * 0.06 * reachF;
`;

export const chaseProps = (src: string) => splice(src, '} else if (pid == 8) {', '} else if (pid == 9) {', RAIL);

/** Muted traversal colour for the marker at the entry of a rail. */
export const RAIL_MARK = 0x9d8fc4;
export const railBeacon = mat(RAIL_MARK, { glow: 0.7, mode: E.boostGlow });
