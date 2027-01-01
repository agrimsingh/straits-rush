/** Shared kart kit. See the module comments; `defineKart` is the usual entry. */
export * from './geo';
export * from './roles';
export { Builder, applyAO, bakeAO, type AoOpts, type PartOpts } from './builder';
export * from './parts';
export { fasteners, lidFasteners, onDeck, type Finish, type Lid, type OnSurface } from './detail';
export { CORNERS, type WheelStyle, type WheelStyleName } from './wheels';
export { KART_BUDGET, assembleKart, checkFit, clearKartCache, defineKart, generateParts, HERO_DETAIL, heroStats, kartStats, packParts, type KartRig, type KartSpec } from './assemble';
