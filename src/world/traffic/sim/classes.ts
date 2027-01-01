/**
 * Vehicle classes shared by simulation and visuals. Dimensions in metres.
 * Heights include roof fittings. Shares follow LTA central-area counts, with taxis slightly favoured. The simulation picks a class; visuals derive model and livery from the view seed.
 */
import type { TrafficKind } from '../api';

export interface VehicleClass {
  id: string;
  kind: TrafficKind;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  /** Simulation dynamics: max accel and comfortable decel (m/s2), desired speed factor, time headway. */
  accel: number;
  decel: number;
  pace: number;
  headway: number;
  /** Relative spawn weight among ambient (non-bus) traffic. */
  share: number;
}

export const CLASSES: readonly VehicleClass[] = [
  { id: 'sedan', kind: 'car', length: 4.63, width: 1.78, height: 1.44, wheelbase: 2.7, accel: 2.0, decel: 2.6, pace: 1.0, headway: 1.3, share: 32 },
  { id: 'suv', kind: 'car', length: 4.46, width: 1.83, height: 1.62, wheelbase: 2.65, accel: 2.0, decel: 2.6, pace: 1.0, headway: 1.35, share: 26 },
  { id: 'mpv', kind: 'car', length: 4.62, width: 1.75, height: 1.62, wheelbase: 2.75, accel: 1.8, decel: 2.5, pace: 0.97, headway: 1.4, share: 12 },
  { id: 'taxi', kind: 'taxi', length: 4.54, width: 1.76, height: 1.62, wheelbase: 2.7, accel: 2.0, decel: 2.6, pace: 1.0, headway: 1.3, share: 14 },
  { id: 'van', kind: 'van', length: 4.84, width: 1.88, height: 2.1, wheelbase: 2.6, accel: 1.5, decel: 2.4, pace: 0.93, headway: 1.5, share: 8 },
  { id: 'rider', kind: 'rider', length: 1.95, width: 0.72, height: 1.6, wheelbase: 1.28, accel: 2.4, decel: 2.8, pace: 1.02, headway: 1.2, share: 8 },
  { id: 'ebike', kind: 'rider', length: 1.75, width: 0.65, height: 1.7, wheelbase: 1.1, accel: 1.2, decel: 2.5, pace: 0.55, headway: 1.3, share: 0 },
  { id: 'police', kind: 'police', length: 4.7, width: 1.83, height: 1.55, wheelbase: 2.7, accel: 2.2, decel: 2.6, pace: 1.0, headway: 1.4, share: 0.5 },
  { id: 'ambulance', kind: 'ambulance', length: 5.4, width: 1.95, height: 2.6, wheelbase: 3.1, accel: 1.5, decel: 2.4, pace: 1.0, headway: 1.5, share: 0.3 },
  // Buses come from the route scheduler only.
  { id: 'bus-dd', kind: 'bus', length: 12.0, width: 2.55, height: 4.3, wheelbase: 6.0, accel: 1.1, decel: 1.8, pace: 0.88, headway: 1.7, share: 0 },
  { id: 'bus-sd', kind: 'bus', length: 12.0, width: 2.5, height: 3.2, wheelbase: 5.9, accel: 1.2, decel: 1.9, pace: 0.9, headway: 1.7, share: 0 },
];
