import type { KartModelDef } from '../../core/types';
import { assembleKart } from '../kit/assemble';
import { harmonise } from './livery';
import { breezeblock } from './spec';

const def: KartModelDef = { id: breezeblock.id, build: (env, o) => assembleKart(breezeblock, env, { ...o, livery: harmonise(o.livery) }) };
export default def;
