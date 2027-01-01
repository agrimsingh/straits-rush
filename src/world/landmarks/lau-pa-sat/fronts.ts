// Shape of each stall front. Pure data, shared by the geometry and the people queueing in front.
export type FrontKind = 'mansard' | 'soffit' | 'bay' | 'pylon' | 'marquee' | 'canopy';
export type CounterKind = 'straight' | 'stepped' | 'chamfered' | 'bowed' | 'open';

export interface Front {
  kind: FrontKind;
  counter: CounterKind;
  /** Underside of the fascia and its nominal top. */
  open: number; top: number;
  /** How far the fascia stands out from the stall line. */
  out: number;
  /** How far the display end and the serving end of the counter stand out. */
  pushA: number; pushB: number;
  /** Width taken at the serving end by a pylon or a way through. */
  cut: number;
}

const KINDS: FrontKind[] = ['mansard', 'bay', 'soffit', 'pylon', 'mansard', 'mansard', 'bay'];
const SHAPE: Record<FrontKind, Omit<Front, 'kind'>> = {
  mansard: { counter: 'straight', open: 2.4, top: 4.2, out: 0.1, pushA: 0, pushB: 0, cut: 0 },
  bay: { counter: 'chamfered', open: 2.4, top: 4.2, out: 0.3, pushA: 0.15, pushB: 0.15, cut: 0 },
  soffit: { counter: 'bowed', open: 2.5, top: 4.2, out: 0.35, pushA: 0.12, pushB: 0.12, cut: 0 },
  pylon: { counter: 'stepped', open: 2.4, top: 4.3, out: 0.05, pushA: 0.15, pushB: 0, cut: 0 },
  marquee: { counter: 'open', open: 2.45, top: 3.5, out: 0.3, pushA: 0.15, pushB: 0.15, cut: 0.7 },
  canopy: { counter: 'stepped', open: 2.55, top: 3.9, out: 0, pushA: 0.4, pushB: 0, cut: 0 },
};

export function frontOf(id: number, out: boolean): Front {
  // stalls facing the street keep their awnings over the classic front
  const kind = out ? 'mansard' : KINDS[id % KINDS.length];
  return { kind, ...SHAPE[kind] };
}
