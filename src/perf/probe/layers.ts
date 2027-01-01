/** Maps source paths and names to budget subsystem ids. */

const PATHS: [RegExp, string][] = [
  [/src\/perf\//, 'engine'],
  [/src\/render\/fx\//, 'fx'],
  [/src\/render\//, 'render'],
  [/src\/sim\/(kart)/, 'handling'],
  [/src\/sim\/track\//, 'tracks'],
  [/src\/sim\/(ai|items|race|gameplay|modes)/, 'gameplay'],
  [/src\/sim\//, 'engine'],
  [/src\/world\/(data|geo)\//, 'geo'],
  [/src\/(generated|geo)\//, 'geo'],
  [/src\/world\/(trackside|tracks?)\//, 'tracks'],
  [/src\/world\/(interiors|explore)/, 'interiors'],
  [/src\/explore/, 'interiors'],
  [/src\/characters\//, 'crowds'],
  [/src\/world\/(buildings|roads|vegetation|traffic|crowds|transit|landmarks|engine)\//, '$1'],
  [/src\/world\/(ground|street|streetscape)/, 'roads'],
  [/src\/tracks\//, 'tracks'],
  [/src\/(camera|input|handling)\//, 'handling'],
  [/src\/(gameplay|modes|items)\//, 'gameplay'],
  [/src\/(core|app|debug)\//, 'engine'],
  [/src\/(vehicles|audio|ui)\//, '$1'],
  [/^tools\/(eval|perf)\//, 'tools'],
  [/^tools\/geo\//, 'geo'],
];

export const SUBSYSTEMS = ['render', 'buildings', 'landmarks', 'roads', 'vegetation', 'traffic', 'crowds', 'transit', 'interiors', 'tracks', 'vehicles', 'fx', 'handling', 'gameplay', 'engine', 'geo', 'audio', 'ui', 'lookdev'];

const NAMES: [RegExp, string][] = [
  [/explore|interior|venue/, 'interiors'],
  [/track|course|racing|barrier|greybox|setpiece/, 'tracks'],
  [/landmark/, 'landmarks'],
  [/building|facade|storefront|skyline/, 'buildings'],
  [/veg|tree|foliage|grass|palm|plant/, 'vegetation'],
  [/traffic/, 'traffic'],
  [/crowd|pedestrian|people|spectator|character/, 'crowds'],
  [/transit|mrt|train|station/, 'transit'],
  [/road|ground|terrain|street|bridge/, 'roads'],
  [/\bfx|vfx|particle|spark|skid/, 'fx'],
  [/kart|vehicle|racer|entit|item|pickup/, 'vehicles'],
  [/sky|water|weather|light|post|material|render|shadow|rain/, 'render'],
  [/camera|input/, 'handling'],
  [/audio|sound|music/, 'audio'],
  [/\bui\b|hud|menu|map/, 'ui'],
  [/geo/, 'geo'],
];

export function layerFromName(name: string | undefined | null): string | undefined {
  if (!name) return undefined;
  const n = name.toLowerCase();
  if (SUBSYSTEMS.includes(n)) return n;
  return NAMES.find(([re]) => re.test(n))?.[1];
}

export function layerFromPath(path: string): string | undefined {
  for (const [re, id] of PATHS) { const m = path.match(re); if (m) return id === '$1' ? m[1] : id; }
  const top = path.match(/^(?:tools|src(?:\/world)?)\/([^/]+)/)?.[1];
  return layerFromName(top);
}

/** Folder under /__cursor/assets/. */
export const layerFromAsset = (folder: string) => layerFromName(folder) ?? 'other';
