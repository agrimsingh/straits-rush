import type { KartController, RaceConfig } from '../sim';
import { createHandlingController } from './core/controller';

export default (cfg: RaceConfig): KartController => createHandlingController(cfg);
