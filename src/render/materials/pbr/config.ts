/** Where the shared scans are applied automatically. Everywhere by default; set a box to confine them. */
export interface PbrRegion {
  /** [minX, minZ, maxX, maxZ] in world metres, or null for everywhere. */
  box: [number, number, number, number] | null;
  /** Metres of fade inside the box edge. */
  fade: number;
}

export const PBR_REGION: PbrRegion = { box: null, fade: 12 };
/** The Fullerton Road test area, selected with ?pbr=stretch. */
export const PBR_STRETCH: PbrRegion = { box: [-130, -480, 180, -160], fade: 12 };

/** Hosts decorated automatically; `decals` switches the decals drawn inside them. Asphalt keeps its albedo everywhere. */
export const PBR_HOSTS = { trackside: true, roads: true, buildings: true, landmarks: true, library: true, decals: true };

export const PBR_ASSETS = 'render/pbr/';
