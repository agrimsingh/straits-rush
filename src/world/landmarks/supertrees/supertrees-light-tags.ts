// A seed for each lattice member, carried above its light weight in the glow channel and read by supertrees-light.ts.
// Positions and indices are untouched. The shader restores the original weight.

/** Offset for one lattice member: whether it is a brace, and a 6-bit seed. The weight added to it stays below 3. */
export function limbTag(brace: boolean, p: readonly number[]): number {
  const h = Math.abs(Math.sin(p[0] * 12.9898 + p[1] * 78.233 + p[2] * 37.719) * 43758.5453) % 1;
  return 8 + 4 * ((brace ? 64 : 0) + Math.floor(h * 64));
}
