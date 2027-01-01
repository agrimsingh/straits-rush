/**
 * Indoor camera response and light shaping. Existing stations and venues are picked up
 * automatically; content teams can declare their own spaces and fixtures here.
 */
export { addIndoorFixtures, addIndoorSpace, indoorSettings } from './registry';
export type { IndoorFixtureDesc, IndoorSpace, IndoorSpaceDesc } from './registry';
export { INDOOR_KINDS, INDOOR_PLACES, INDOOR_PROFILES, indoorKind } from './profiles';
export type { IndoorKind, IndoorLook, IndoorProfile } from './profiles';
export { indoorState } from './pipeline';
