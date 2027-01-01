import type { WorldData } from '../../../sim/world';
import { landmarkIndex } from './api';

const data: WorldData = { id: 'landmarks', order: -50, load(w) { w.services.set('landmarks', landmarkIndex); } };
export default data;
