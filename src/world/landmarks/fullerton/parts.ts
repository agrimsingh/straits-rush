// Contract between the independently authored parts of the Fullerton group.
import type { Anchor, Collider, DeckSurface, Exclusion, InteriorVolume, LandmarkMeta, LandmarkPath, ShowFixture, Source } from '../_kit/meta';
import type { BuildContext, Lod, MeshBuilder, SignAtlas, SignSpec } from '../_kit/kit';

export interface PartMeta {
  replaces?: string[]; exclusion?: Exclusion[]; colliders?: Collider[]; surfaces?: DeckSurface[]; paths?: LandmarkPath[];
  anchors?: Anchor[]; interiors?: InteriorVolume[]; shelters?: NonNullable<LandmarkMeta['shelters']>[number][]; show?: ShowFixture[];
  sources?: Source[]; approximations?: string[];
}
export interface Part {
  build(b: MeshBuilder, lod: Lod, ctx: BuildContext): void | Promise<void>;
  /** Lettering drawn into the group's shared atlas. */
  signs?: SignSpec[];
  /** `at(i)` maps a local sign index to the atlas index. */
  placeSigns?(atlas: SignAtlas, at: (i: number) => number, lod: Lod): void;
}
