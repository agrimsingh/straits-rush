import type { RoadEdge, WalkEdge } from './types';

const STREET = /( (Street|Road|Lane|Avenue|Link|Terrace|Drive|Crescent|Walk|Hill|Quay)|^Lorong |^Jalan )/;

/** Named public side streets that the map classes as service roads. They get kerbs and rounded corners. */
export function isSideStreet(e: RoadEdge): boolean {
  if (e.kind !== 'service' || !e.name || e.restricted || e.inBuilding) return false;
  if (e.width >= 6.5) return true;
  return e.width >= 5 && e.grade === 'ground' && e.length >= 20 && STREET.test(e.name) && !/car ?park|service|drop[ -]?off|^Fullerton/i.test(e.name);
}

/** Pedestrianised streets that keep their asphalt and double yellow lines: Smith Street and Trengganu Street south of it. */
const TARMAC = new Set(['w22718208:0', 'w269909056:0', 'w269909056:1', 'w998652984:0']);
export const isTarmacWalk = (w: WalkEdge) => w.kind === 'pedestrian' && w.grade === 'ground' && TARMAC.has(w.geo);

/** Pedestrianised streets whose surface the surface layer draws in place of ground paving. */
const PAINTED = /^(Eng Hoon Street)$/;
export const isPaintedLane = (w: WalkEdge) => isTarmacWalk(w) || (w.kind === 'pedestrian' && w.grade === 'ground' && w.surface === 'asphalt' && !!w.name && PAINTED.test(w.name));
