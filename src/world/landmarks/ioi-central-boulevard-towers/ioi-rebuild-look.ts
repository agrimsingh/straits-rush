// Look settings for the rebuilt IOI shell, read by the shader as RB[i].
export const LOOK: readonly (readonly [number, number, number, number])[] = [
  [0.8, 1.25, 0.75, 0.5], // 0 reflection gain, contrast, saturation, pane wobble
  [0.92, 0.99, 1.04, 1.0], // 1 glass tint, interior by day
  [1.15, 0.45, 0.5, 0.65], // 2 blade level, blade width (share of bay), relief cap, louvre opacity
  [0.18, 0.13, 1.2, 1.0], // 3 upper fin width, upper fin depth, upper fin level, fill
  [0.8, 1.0, 1.1, 0.04], // 4 east map offset, scale, vertical scale, vertical offset
  [1.2, 1.3, 1.7, 0.1], // 5 north map offset, scale, vertical scale, vertical offset
  [0.25, 1.0, 1.2, 0.0], // 6 office light, body after dusk, unlit spill, optional runs
  [0.95, 1.0, 1.3, 0.85], // 7 LED, lobby, soffit, warmth
  [1.0, 1.0, 1.0, 0.26], // 8 louvre light, frames after dusk, north gain, wing spandrel
  [1.0, 1.02, 0.86, 1.2], // 9 office tint, interior contrast
  [1.0, 0.0, 1.0, 0.0], // 10 shop light, debug, day calibration, more runs
  [0.13, 1.0, 1.0, 1.1], // 11 wing fin width, tower gain, pier light, led width
  [0.6, 1.0, 0.92, 1.8], // 12 upper glass gain, shop by day, flank level, face contrast
  [1.0, 1.0, 1.0, 1.0], // 13 transom, sky lift, circuit variation, soffit by day
  [0.78, 0.6, 0.4, 0.2], // 14 glass behind blades, upper contrast, upper tint, blade handover
  [0.8, 0.8, 1.0, 0.6], // 15 crisp offices, shaded shops, column shading, core light
  [0.3, 1.15, 0.18, 0.8], // 16 spandrel depth, clear panel gain, flank cap, wing gain
  [0.7, 0.55, 1.55, 0.0], // 17 night reflection, grazing faces, atrium light
  [0.0, 1.0, 1.0, 1.0], // 18 broad reflection masses, distant blade lift, louvre level, east-west face level
  [0.6, 0.6, 2.4, 3.0], // 19 body at full night, neutral body, hall light, crown light
  [0.18, 1.0, 1.1, 0.8], // 20 north atrium light, dusk body, tower light, wing light
  [0.5, 0.55, 0.6, 0.55], // 21 at full night: LED, west atrium, unlit spill, wing glass
  [0.8, 0.44, 0.2, 0.7], // 22 podium skyline offset north and east, height offset, blur
  [0.18, 0.8, 0.36, 0.92], // 23 glass range behind the blades and in the clear bays
  [0.26, 0.8, 0.22, 0.8], // 24 glass range of the office floors and the west wing
  [0.64, 0.66, 0.28, 1.3], // 25 blade width, flank tone, flank reach, stepped profile
  [0.72, 0.72, 0.9, 0.46], // 26 blade, fin, shop interior and pier tone
  [1.1, 0.94, 0.12, 0.3], // 27 east and north face gain, hall seen by day, shop reflection
  [0.46, 0.4, 0.1, 0.25], // 28 louvre tone, louvre reflection, wing skyline lift, coarse wing fins
  [0.6, 0.9, 0.0, 0.7], // 29 timber battens, frosted glass, unused, lit fascia strokes
  [0.4, 0.6, 9.8, 0.6], // 30 wing rooms: sill light, lamp row, LED start, LED dimming over lit rooms
  [1.2, 1.0, 0.8, 0.3], // 31 skyline span along and up, contrast, broad masses
  [1.05, 1.0, 0.64, 0.4], // 32 wing after dusk: shell, shell mix, office light, broad blade width
  [0.2, 0.6, 0.7, 9.8], // 33 wing fin body, soffit contrast, low pier light, west atrium height
];
