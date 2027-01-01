import type { PhonePart } from '../core/part';

// The two kept entity files only hide the engine's placeholder boxes; karts.phone.ts draws everything.
export default {
  keep: ['vehicles/items/live.entity.ts', 'vehicles/items/pickups.entity.ts'],
} satisfies PhonePart;
