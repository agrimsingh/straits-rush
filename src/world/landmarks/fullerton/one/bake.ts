import { defineBake } from '../../_kit/kit';
import { oneLights } from './one';

export default defineBake({ folder: 'fullerton/one/r3', maxLight: 6, lights: oneLights, size: [3072, 1024, 0], aoRadius: 3, lightGain: 0.95, bounce: 1.15, spill: 0.55, isolated: true });
