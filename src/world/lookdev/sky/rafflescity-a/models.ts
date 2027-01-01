import type { Building } from '../../../buildings/core/types';
import { city } from './city';
import type { Kit } from './kit';
import type { Look } from './look';

export interface Model { id: string; replaces: string[]; range: number; build(k: Kit, L: Look, b: Building[]): void }

export const MODELS: Model[] = [
  { id: 'sky-raffles-city', replaces: ['w39487263'], range: 3200, build: city },
];
