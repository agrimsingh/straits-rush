// Surfaces of the rebuilt IOI shell.
import { EAST_SHELL, LV, OFFICE, STOREY, WEST_SHELL } from './ioi-rebuild-plan';
import { coffer, column, core, crown, frontage, lamp, notch, plain, podiumOffice, podiumSkin, shop, towerGlass, trim, under, wingSkin } from './ioi-rebuild-shader';

const HALF = 2.5 * STOREY - 0.4;

export const M = {
  west: towerGlass(WEST_SHELL.fh, 5, 0),
  westShade: towerGlass(WEST_SHELL.fh, 5, 2),
  east: towerGlass(EAST_SHELL.fh, 7, 1),
  eastShade: towerGlass(EAST_SHELL.fh, 7, 2),
  farWest: towerGlass(WEST_SHELL.fh, 5, 2, 0.17),
  farEast: towerGlass(EAST_SHELL.fh, 7, 2, 0.32),
  westNotch: notch(WEST_SHELL.fh),
  eastNotch: notch(EAST_SHELL.fh),
  westCrown: crown(WEST_SHELL.top - WEST_SHELL.crown),
  eastCrown: crown(EAST_SHELL.top - EAST_SHELL.crown),

  skin: podiumSkin(LV.foot, LV.vent),
  skinRaised: podiumSkin(LV.raised, LV.vent),
  skinHigh: podiumSkin(LV.foot, LV.ventHigh),
  farSkin: podiumSkin(LV.foot, LV.vent),
  office: podiumOffice(OFFICE),
  farOffice: podiumOffice(OFFICE, 0.35),

  wingLed: wingSkin({}),
  wingAtrium: wingSkin({ lobby: 2 * STOREY }),
  wingBroad: wingSkin({ top: HALF, blade: 0.36 }),
  wingTaper: wingSkin({ taper: 1, lobby: 2 * STOREY, led: 0.8 }),
  wingPlain: wingSkin({ top: HALF, blade: 0.3, led: 0.8 }),
  farWing: wingSkin({ top: HALF, blade: -0.3 }),

  shop: shop(3.6, 1, 9),
  shopTall: shop(5, 1, 13),
  front: frontage(LV.foot),
  frontTall: frontage(LV.raised),
  frontWing: frontage(LV.wing),
  dining: shop(4.2, 1.1, 17),

  coffer: coffer(1),
  under: under(0x77746f, 0.1),
  column: column(0xb4b4b0, LV.deck, 44),
  pier: column(0xa8a6a2, 0, LV.wing, 1),
  jamb: column(0xa8a6a2, 0, LV.wing),
  core: core(),
  shade: trim(0xc8ccce, 0.1),
  lip: trim(0xb4b8ba, 0.05),
  dark: trim(0x3a3e42),
  beacon: lamp(0xff2a18, 2.0),

  paving: plain({ color: 0x8c8a85, roughness: 0.68, variation: 0.25, grime: 0.35, scan: 'paving', scanScale: 3 }),
  dash: plain({ color: 0xc8c6c0, roughness: 0.6, variation: 0.05, grime: 0.1 }),
  deck: plain({ color: 0x9a9892, pattern: 'tiles', cell: [1.2, 0.6], roughness: 0.75, variation: 0.18, grime: 0.25, scan: 'granite', scanStrength: 0.6 }),
  track: plain({ color: 0x3f5e4c, roughness: 0.85, variation: 0.15, grime: 0.2 }),
  kerb: plain({ color: 0x8c8a85, pattern: 'concrete', cell: [2.4, 1], roughness: 0.85, variation: 0.2, grime: 0.4, scan: 'concrete' }),
  leaf: plain({ color: 0x4e6e24, pattern: 'foliage', cell: [0.3, 0.3], relief: 1, variation: 0.5 }),
  gold: plain({ color: 0x8e942e, pattern: 'foliage', cell: [0.25, 0.25], relief: 1, variation: 0.4 }),
  lawn: plain({ color: 0x55702e, pattern: 'foliage', cell: [0.2, 0.2], relief: 0.6, variation: 0.4 }),
  roof: plain({ color: 0x6e7072, roughness: 0.85, variation: 0.3, grime: 0.4, scan: 'membrane' }),
  plant: plain({ color: 0x5a646a, color2: 0x3a4248, pattern: 'louvres', cell: [3, 0.4], fill: [0.6, 1] }),
  timber: plain({ color: 0x7a5a40, pattern: 'planks', cell: [2.4, 0.15], roughness: 0.65, scan: 'timber' }),
  canopy: plain({ color: 0x5c6266, pattern: 'panels', cell: [3, 1.5], relief: 0.8, roughness: 0.5, metalness: 0.35, variation: 0.18, grime: 0.35 }),
};
