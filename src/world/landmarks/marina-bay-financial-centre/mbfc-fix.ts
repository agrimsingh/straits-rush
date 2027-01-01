// A shorter path through the facade shader after dark.

/**
 * Curtain wall once the atlas has fully taken over. The atlas carries the light and only a tenth of the scene's
 * own light is left, so the procedural rooms, blinds and shades are skipped for their average surface.
 */
export const mfWall = (wall: string) => /* glsl */`
  } else if (mnOn() > 0.999) {
    ${wall}
    col = tint * (P6.x * 0.15 * 0.75 + P6.z * 0.2 * 0.25) * mix(0.72, 1.0, smoothstep(0.0, 80.0, uv.y));
    f0 = min(tint * refl, vec3(0.7)) * nightK;
    rough = 0.1; glassK = 0.9;
`;
