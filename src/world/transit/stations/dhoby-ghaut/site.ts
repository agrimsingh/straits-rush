/**
 * Dhoby Ghaut (NS24/NE6/CC1) siting. Pure data, loaded eagerly for masks and colliders.
 * NSL frame: -z runs west toward Somerset, +x north toward Orchard Road.
 * NEL frame: -z runs north-east toward Little India, +x east-south-east.
 * CCL frame: parallel to the NSL, under Orchard Road.
 */
import { Frame, type Rect } from '../../walk';
import type { Mass, Site, SurfaceExit } from '../site';

export const ID = 'dhoby-ghaut', NEL_KEY = 'dhoby-ghaut-nel', CCL_KEY = 'dhoby-ghaut-ccl';
export const NSL = { x: -773.76, z: -1741.88, h: 1.2544 };
export const NEL = { x: -844.03, z: -1883.2, h: -0.5038 };
/** Centre of the CCL platform in the NSL frame. */
export const CCL_AT: [number, number] = [26, -16];
const nsl0 = new Frame(NSL.x, 0, NSL.z, NSL.h), nel0 = new Frame(NEL.x, 0, NEL.z, NEL.h);
const [ccx, ccz] = nsl0.xz(...CCL_AT);
export const CCL = { x: ccx, z: ccz, h: NSL.h };

export const B2 = -9, B3 = -15, B4 = -22, B5 = -28;
export const SLOPE = 0.6;
/** Height of the transfer linkway. */
export const LINK_H = 3.6;

export const frameOf = (p: { x: number; z: number; h: number }, ground: number) => new Frame(p.x, ground, p.z, p.h);
const conv = (a: Frame, b: Frame, x: number, z: number): [number, number] => { const l = b.toLocal(a.w(x, 0, z)); return [l.x, l.z]; };
export const nelToNsl = (x: number, z: number) => conv(nel0, nsl0, x, z);
export const nslToNel = (x: number, z: number) => conv(nsl0, nel0, x, z);

/** Where the B2 linkway passes between the NSL and NEL parts. */
export const JOIN_NEL = { x: 86, z0: 60, z1: 72 };
export const JOIN_NSL = { z: -32, x0: 26, x1: 38 };
/** Opening on B2 between the NSL linkway and the CCL access, in the NSL frame. */
export const JOIN_CCL = { z: -18, x0: 28, x1: 38 };

// ---------- street entrances ----------
/** Raised lobby floor of the entrance pavilions. */
export const PLINTH = 0.6;
/** Length of the open mouth beyond the top of the slope. */
export const LIP = 5;
export interface Entrance {
  id: string; /** z of the outer end */ z0: number; /** direction of descent */ dir: 1 | -1;
  /** apron height above datum */ apron: number; replace: string;
  top: number; bottom: number; back: number;
}
export const EX = -0.5, EW = 3.3; // shaft centre and half width
export const S_TOP = 16.5, S_END = 33, S_DOOR: [number, number] = [7, 13.5];
export const BODY: [number, number] = [-5.5, 4.5], HEAD: [number, number] = [-10.5, 10], HEAD_D = 5.5;
export const ROOF = 4.3;
const entrance = (id: string, z0: number, dir: 1 | -1, apron: number, replace: string): Entrance => {
  const top = z0 + dir * S_TOP, bottom = top + dir * (PLINTH - B2) / SLOPE;
  return { id, z0, dir, apron, replace, top, bottom, back: bottom + dir * 5 };
};
export const XA = entrance('A', 98.5, -1, 0.2, 'w231917883');
export const XB = entrance('B', -80, 1, 0.06, 'w231917880');
export const ENTRANCES = [XA, XB];
/** z at distance s inward from the outer end. */
export const ez = (e: Entrance, s: number) => e.z0 + e.dir * s;
export const er = (e: Entrance, x0: number, s0: number, x1: number, s1: number): Rect => {
  const a = ez(e, s0), b = ez(e, s1); return [x0, Math.min(a, b), x1, Math.max(a, b)];
};
export const mouthOf = (e: Entrance) => er(e, EX - EW, S_TOP - 1.5, EX + EW, S_TOP + LIP);
/** Steps up to the plinth on both long sides. */
export const STEP_RUN = 1.6;

function masses(e: Entrance): Mass[] {
  const m = (x0: number, s0: number, x1: number, s1: number, h: number): Mass => [...er(e, x0, s0, x1, s1), h];
  return [
    m(HEAD[0], 0, HEAD[1], HEAD_D, 5), m(BODY[0], HEAD_D, BODY[1], S_DOOR[0], 5), m(BODY[0], S_DOOR[1], BODY[1], S_END, 5),
    m(BODY[0], S_DOOR[0], BODY[1], S_DOOR[1], 1.5),
  ];
}
export const MASSES: Mass[] = ENTRANCES.flatMap(masses);

export const dhobyGhautSite: Site = {
  id: ID, name: 'Dhoby Ghaut',
  parts: [
    {
      station: ID, key: ID, ...NSL, masses: MASSES,
      exits: (f): SurfaceExit[] => ENTRANCES.map((e) => ({
        station: ID, id: e.id, frame: f, shell: er(e, HEAD[0] - 1, -1, HEAD[1] + 1, S_END + 1), mouth: mouthOf(e),
        arrive: [BODY[1] + STEP_RUN + 2.2, ez(e, (S_DOOR[0] + S_DOOR[1]) / 2)], arriveH: -Math.PI / 2, replace: e.replace,
        clear: [{ r: er(e, BODY[1], 0, 18, S_END), of: ['vegetation', 'props'] }],
      })),
    },
    { station: ID, key: NEL_KEY, ...NEL, masses: [], exits: () => [] },
    { station: ID, key: CCL_KEY, ...CCL, masses: [], exits: () => [] },
  ],
};

/** Track centres either side of each island. */
export const TX_NSL = 8.6, TX_NEL = 8.4, TX_CCL = 7.4;
