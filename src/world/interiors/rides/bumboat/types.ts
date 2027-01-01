import type { BoatUserData, TrafficService } from '../../../traffic/api';

export type { BoatRoute, BoatSeat, BoatStop } from '../../../traffic/api';
export type { CrowdHandle, CrowdSpot, CrowdsService } from '../../../crowds/api';
export type BoatData = Partial<BoatUserData>;
export type TrafficLike = Partial<TrafficService>;
