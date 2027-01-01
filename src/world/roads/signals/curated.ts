import type { Leg } from './legend';

/** Real legends read from street imagery. (x, z) is near the sign; bearing is the driver's compass heading. */
export interface Curated { x: number; z: number; bearing: number; r?: number; road?: string; overhead?: boolean; head?: string; src: string; legs: Leg[]; /** lanes per leg, where the graph splits them differently */ lanes?: number[] }

export const CURATED: Curated[] = [
  { x: 822, z: -76, bearing: 204, src: 'mapillary-184705740056306', legs: [
    { arrow: 'L', names: ['Sheares Link'] }, { arrow: 'U', names: ['Bayfront Link', 'Marina Blvd', 'Sheares Ave', 'Central Blvd'] }] },
  { x: 769, z: 115, bearing: 117, head: 'SHEARES AVE', src: 'kartaview-1881471113', legs: [
    { arrow: 'L', names: ['Rochor Rd', '[ECP (Changi)]', '[KPE (TPE)]'] }] },
  { x: 600, z: 243, bearing: 234, src: 'mapillary-1700444438133439', legs: [
    { arrow: 'L', names: ['Marina Blvd', 'Sheares Ave', 'Marina Gardens Dr', '[MCE]', 'Marina Coastal Dr'] }, { arrow: 'U', names: ['Central Blvd', 'Raffles Quay', 'Shenton Way'] }] },
  { x: 318, z: -848, bearing: 310, src: 'kartaview-1881366121', legs: [{ arrow: 'R', names: ['Raffles Blvd', 'Temasek Blvd', 'Beach Rd'] }] },
  { x: 226, z: -922, bearing: 303, src: 'mapillary-808259820072790', legs: [{ arrow: 'R', names: ['Nicoll Highway', '[KPE (PIE / TPE)]', 'Mountbatten Rd'] }] },
  { x: 1080, z: -912, bearing: 94, src: 'kartaview-1881449241', legs: [
    { arrow: 'R', names: ['Raffles Ave', 'Stamford Rd'] }, { arrow: 'L', names: ['Republic Blvd', '[ECP]', 'Nicoll Highway'] }] },
  { x: 985, z: 1055, bearing: 303, overhead: true, r: 30, lanes: [3, 2], src: 'kartaview-1887869225', legs: [
    { arrow: 'U', tone: 'blue', names: ['Bayfront Ave', 'Shenton Way'] }, { arrow: 'UR', tone: 'blue', names: ['Sheares Ave', 'Rochor Rd', '[ECP]'] }] },
  { x: -873, z: -542, bearing: 307, overhead: true, r: 30, lanes: [2, 1], src: 'mapillary-873274843260894', legs: [
    { arrow: 'U', names: ['Clemenceau Avenue'] }, { arrow: 'U', names: ['[CTE (AYE)]'] }] },
  { x: 169, z: -699, bearing: 191, r: 15, src: 'mapillary-1673553144515931', legs: [
    { arrow: 'R', names: ["St Andrew's Rd"] }, { arrow: 'U', names: ['Collyer Quay', 'Shenton Way'] }] },
];
