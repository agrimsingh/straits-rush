/** Names shared by the loader and the layer. Node-safe. */
export const PACK = 'characters/indoor.pack.bin';
export type Venue = 'mall' | 'museum' | 'temple' | 'dome';

const IDS: [string, Venue][] = [['interiors:the-shoppes-', 'mall'], ['interiors:national-gallery-', 'museum'], ['interiors:buddha-tooth-', 'temple']];
/** The conservatory is drawn only with `?indoor=all`. */
const DOME: [string, Venue][] = [...IDS, ['interiors:flower-dome-', 'dome']];

/** The venue a placed crowd group belongs to. */
export function venueOf(group: string, all = false): Venue | null {
  for (const [id, v] of all ? DOME : IDS) if (group.startsWith(id)) return v;
  return null;
}
