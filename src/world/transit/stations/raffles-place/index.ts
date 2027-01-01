import type { PartBuilders } from '../types';
import { dressing, dressingExterior } from './dress';
import { buildExterior } from './exterior';
import { buildInterior } from './interior';

export const builders: PartBuilders = { 'raffles-place': { interior: buildInterior, exterior: buildExterior, dress: dressing, dressExterior: dressingExterior } };
