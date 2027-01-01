/** Debug flag names accepted by ?debug= and game.setDebug(). */
export const VIEWS = [
  ['collision', 'Surface'], ['walls', 'Walls'], ['line', 'Racing line'], ['checkpoints', 'Checkpoints'],
  ['zones', 'Zones'], ['colliders', 'Colliders'], ['wireframe', 'Wireframe'], ['tiles', 'Tiles'],
] as const;
export type ViewId = (typeof VIEWS)[number][0];
export const ALL_VIEWS: ViewId[] = ['collision', 'walls', 'line', 'checkpoints', 'zones', 'colliders'];

const ALIAS: Record<string, string> = {
  perf: 'stats', panel: 'stats', overlay: 'stats', debug: 'stats', surface: 'collision', col: 'collision',
  wall: 'walls', racing: 'line', racingline: 'line', 'racing-line': 'line', lines: 'line', checkpoint: 'checkpoints', cp: 'checkpoints',
  triggers: 'zones', trigger: 'zones', zone: 'zones', karts: 'colliders', kart: 'colliders', collider: 'colliders', wire: 'wireframe', tile: 'tiles', bounds: 'tiles',
};
/** Canonical flag, or null when another module owns it. */
export function canon(flag: string): string | null {
  const f = ALIAS[flag] ?? flag;
  return f === 'stats' || f === 'fps' || f === 'all' || VIEWS.some(([v]) => v === f) ? f : null;
}
