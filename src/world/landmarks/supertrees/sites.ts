// Generated from OpenStreetMap (© OpenStreetMap contributors, ODbL). Local metres; origin at world [1217, 4, 117].

export type Cluster = 'grove' | 'golden' | 'silver';
export type TreeClass = 25 | 30 | 37 | 42 | 50;
export interface TreeSite { id: string; x: number; z: number; h: TreeClass; cluster: Cluster; ids: readonly string[] }

export const ORIGIN = [1217, 4, 117] as const;

export const SITES: readonly TreeSite[] = [
  { id: 'observatory', x: -0.2, z: 0, h: 50, cluster: 'grove', ids: ['w572839878', 'w572839879', 'w572839880', 'w572839876', 'w572839877', 'w572839881'] },
  { id: 'grove-north', x: 25.4, z: -42.4, h: 42, cluster: 'grove', ids: ['w572839875', 'w572839874', 'w572839873', 'w572839872', 'w172288950', 'w572839871'] },
  { id: 'grove-south', x: -22.7, z: 39.5, h: 42, cluster: 'grove', ids: ['w572839867', 'w572839868', 'w572839869', 'w572839866', 'w572839870'] },
  { id: 'grove-northwest', x: -38.5, z: -39.2, h: 37, cluster: 'grove', ids: ['w681695801', 'w681695800', 'w681695799', 'w681695802', 'w172288953'] },
  { id: 'grove-north-inner', x: -10.5, z: -54.2, h: 30, cluster: 'grove', ids: ['w681695797', 'w681695796', 'w681695795', 'w681695798', 'w172288955'] },
  { id: 'grove-west', x: -52.2, z: -6.3, h: 30, cluster: 'grove', ids: ['w681695808', 'w681695806', 'w681695804', 'w681695810', 'w172288958'] },
  { id: 'grove-southeast', x: 21.5, z: 31.5, h: 30, cluster: 'grove', ids: ['w681693634', 'w681693637', 'w681693636', 'w681693635', 'w172288952'] },
  { id: 'grove-northeast', x: 51.8, z: -61.2, h: 25, cluster: 'grove', ids: ['w681695781', 'w681695780', 'w681695779', 'w681695782', 'w172288956'] },
  { id: 'grove-east-north', x: 60.4, z: -27.6, h: 25, cluster: 'grove', ids: ['w681695789', 'w681695788', 'w681695787', 'w681695790', 'w172288959'] },
  { id: 'grove-east', x: 43.2, z: -6.5, h: 25, cluster: 'grove', ids: ['w681695793', 'w681695792', 'w681695791', 'w681695794', 'w172288948'] },
  { id: 'grove-east-south', x: 53.3, z: 21.1, h: 25, cluster: 'grove', ids: ['w681695785', 'w681695784', 'w681695783', 'w681695786', 'w172288975'] },
  { id: 'grove-south-tip', x: -30.6, z: 70.5, h: 25, cluster: 'grove', ids: ['w681695777', 'w681695776', 'w681695775', 'w681695778', 'w172288947'] },
  { id: 'golden-south', x: 207.6, z: -33, h: 37, cluster: 'golden', ids: ['w172288957'] },
  { id: 'golden-west', x: 192, z: -63.8, h: 25, cluster: 'golden', ids: ['w172288951'] },
  { id: 'golden-east', x: 222.1, z: -58.7, h: 25, cluster: 'golden', ids: ['w172288960'] },
  { id: 'silver-south', x: -39.8, z: -248.6, h: 30, cluster: 'silver', ids: ['w591619302'] },
  { id: 'silver-north', x: -44, z: -271.3, h: 25, cluster: 'silver', ids: ['w591619300'] },
  { id: 'silver-west', x: -67.2, z: -267.2, h: 30, cluster: 'silver', ids: ['w591619301'] },
];

/** Main span of the skyway centreline, north-east end to south end. */
export const SKYWAY: readonly (readonly [number, number])[] = [
  [14.6, -46.3], [5.8, -48.7], [2.3, -49], [-1, -48.7], [-4.2, -48], [-7.9, -47],
  [-11.9, -45.5], [-15.4, -43.7], [-18.2, -41.9], [-22.5, -38.2], [-24.4, -36.2], [-25.5, -34.8],
  [-26.7, -33.2], [-28.6, -30.8], [-31, -27.2], [-32.8, -24.6], [-35, -20.2], [-36.5, -17.2],
  [-37.7, -14.2], [-38.8, -10.9], [-39.6, -8], [-40.3, -4.7], [-40.8, 1.3], [-40.5, 7.8],
  [-39.6, 13.6], [-38.4, 18.1], [-36.5, 22.4], [-34.8, 25.8], [-32.9, 28.8], [-30.8, 31.6],
];

export const SKYWAY_IDS = ['w687915906', 'w687915906:0', 'w687915906:1', 'w687915906:2', 'w687915906:3', 'w687915906:4'];
