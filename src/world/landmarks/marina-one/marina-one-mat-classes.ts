// Which retuned finish each Marina One surface takes.
import type { MeshBuilder, Surface } from '../_kit/kit';
import { loadMat } from './marina-one-mat';
import { C, installTags, setClasses } from './marina-one-mat-tags';
import { M } from './mats';

const table: [number, Surface[]][] = [
  [C.office, [M.shaded, M.bridgeGlass]],
  [C.plain, [M.plainGlass]],
  [C.inner, [M.innerGlass]],
  [C.core, [M.coreGlass]],
  [C.recess, [M.lobbyGlass]],
  [C.ground, [M.groundGlass, M.deckGlass]],
  [C.homeRecess, [M.homeLobby]],
  [C.homeGround, [M.homeGround]],
  [C.home, [M.homeFront, M.homePainted]],
  [C.homeInner, [M.homeInner, M.homeInnerFar]],
  [C.column, [M.column]],
  [C.homeColumn, [M.homeColumn]],
  [C.blade, [M.blade]],
  [C.shade, [M.shade]],
  [C.under, [M.shadeUnder]],
  [C.trim, [M.spandrel, M.mullion, M.darkM]],
  [C.dark, [M.darkClad, M.cladTile]],
  [C.mast, [M.mastClad]],
  [C.stair, [M.bronzeClad]],
  [C.flute, [M.flute]],
  [C.frame, [M.frame]],
  [C.frameDark, [M.frameDark]],
  [C.slab, [M.paleSlab]],
  [C.ribbon, [M.ribbon, M.rib]],
  [C.canopy, [M.canopy]],
  [C.steel, [M.steel, M.crownM]],
  [C.soffit, [M.soffit, M.soffitHi]],
  [C.plinth, [M.plinth]],
  [C.beam, [M.beam]],
  [C.louvre, [M.plant, M.screen, M.homeScreen]],
  [C.pale, [M.paleClad]],
  [C.wall, [M.inWall]],
  [C.feature, [M.inFeature]],
  [C.shop, M.inWalls],
  [C.floor, [M.inFloor, M.inWoodFloor, M.inCarpet]],
  [C.ceil, [M.inCeil, M.inSlat]],
  [C.stuff, [M.inStone, M.inWood, M.inDark, M.inTop, M.inLeaf, ...M.inSeat]],
  [C.light, [M.inLamp, M.inCove, M.inScreen]],
  [C.clear, [M.clear]],
  [C.clearUp, [M.clearUp]],
  [C.rail, [M.railGlass]],
];
setClasses(new Map(table.flatMap(([c, l]) => l.map((s) => [s, c] as [Surface, number]))));

/** Load the atlas and route this build's surfaces through the retuned finishes. */
export async function useMat(b: MeshBuilder) {
  await loadMat();
  installTags(b);
}
