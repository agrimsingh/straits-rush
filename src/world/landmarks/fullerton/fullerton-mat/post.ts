// Baked materials applied over the fitted night light of each part.
import { BODY, HOTEL_PARS, ROOF } from './hotel';
import { ONE, ONE_PARS } from './one';

interface Post {
  pars: string; body: string;
  /** Edits to the fitted light, skipping work this pass overwrites. */
  trim?: [string, string][];
}

export const MAT_POST: Record<string, Post> = {
  'fullerton-body': {
    pars: HOTEL_PARS, body: BODY,
    trim: [
      ['float room = ffRoom(g, par, rid, lmU0.y, ffPx / size.y);', 'float room = FM_SKIP ? 1.0 : ffRoom(g, par, rid, lmU0.y, ffPx / size.y);'],
      ['// Profile up a column shaft.', 'if (FM_SKIP && (loggia ? p.z < -1.8 : zone != 0)) C = vec3(0.0); else {\n      // Profile up a column shaft.'],
      ['C *= upLit * vary * (zone == 0 ? 0.7 : 1.0);\n      }', 'C *= upLit * vary * (zone == 0 ? 0.7 : 1.0);\n      }\n      }'],
    ],
  },
  'fullerton-roof': {
    pars: HOTEL_PARS, body: ROOF,
    trim: [['float room = ffRoom(g, par, id, lmU0.y, ffPx / size.y);', 'float room = FM_SKIP ? 1.0 : ffRoom(g, par, id, lmU0.y, ffPx / size.y);']],
  },
  'one-fullerton-1': {
    pars: ONE_PARS, body: ONE,
    trim: [['} else if (role == 4) {', '} else if (role == 4 && FM_SKIP) {\n  } else if (role == 4) {']],
  },
};

/** True while this pass fully replaces the light computed before it. */
export const MAT_SKIP = '\n#undef FM_SKIP\n#define FM_SKIP (uFmOn > 0.5 && uBay[0].w >= 0.999)\n';

export function withPost(id: string, body: string): { pars: string; body: string } | undefined {
  const p = MAT_POST[id];
  if (!p) return undefined;
  for (const [a, b] of p.trim ?? []) body = body.replace(a, () => b);
  return { pars: MAT_SKIP + p.pars, body: body + p.body };
}
