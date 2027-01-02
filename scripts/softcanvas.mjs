import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url)).replace(/\\/g, '/');
const HELPER = ROOT + 'src/perf/mem/softcanvas/soft.ts';

/** Code whose canvases only feed textures. */
const INCLUDE = /^src\/(world|tracks|characters|render|vehicles|perf\/mem\/canvas)\//;
/**
 * Atlases repainted and uploaded again during play. Sending a canvas held in main memory to WebGL costs
 * several times more than sending an accelerated one, so these stay accelerated.
 */
const LIVE = new Set([
  'src/world/roads/signals/sign-batch.ts', // road signs as tiles stream in
  'src/world/traffic/fleet/text.ts', // bus destinations
  'src/world/transit/kit/atlas.ts', // train and platform displays
  'src/world/interiors/rides/flyer/signs.ts', // ride progress
  'src/tracks/greybox/visual/signs.ts',
]);
/** Canvases shown on the page, and tools. */
const EXCLUDE = /(\.test\.ts$)|(^src\/vehicles\/(ui\.ts|preview\/))|(\.exhibit\.ts$)|(\/(dev|tools?|bench|preview|stage|tuner)\/)|(\/(densitymap|minimap|preview)\.ts$)/;

const CALL = /(?<![\w$.)\]])([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(\??)\.getContext\(\s*(['"])2d\3\s*(?:,\s*(\{[^{}]*\}))?\s*\)/g;

export const liveCanvases = () => [...LIVE];

export function wantsSoftCanvas(rel) { return rel.endsWith('.ts') && INCLUDE.test(rel) && !EXCLUDE.test(rel) && !LIVE.has(rel); }

/** `c.getContext('2d', o)` becomes `c.getContext('2d', __softCanvas(c, o))`. */
export function rewrite(code) {
  let n = 0;
  const out = code.replace(CALL, (all, recv, opt, q, o) => {
    if (o && /willReadFrequently\s*:\s*true/.test(o)) return all;
    n++;
    return `${recv}${opt}.getContext('2d', __softCanvas(${recv}${o ? ', ' + o : ''}))`;
  });
  return n ? out : null;
}

export function softCanvasPlugin() {
  return {
    name: 'softcanvas',
    apply: (_, env) => env.mode !== 'test',
    enforce: 'pre',
    transform(code, id) {
      if (!code.includes('getContext')) return;
      const file = id.split('?')[0].replace(/\\/g, '/');
      if (!file.startsWith(ROOT) || !wantsSoftCanvas(file.slice(ROOT.length))) return;
      const out = rewrite(code);
      if (out === null) return;
      return { code: `import { softCanvas as __softCanvas } from ${JSON.stringify(HELPER)};` + out, map: null };
    },
  };
}
