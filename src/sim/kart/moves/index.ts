// Stage B move modules. Move modules may import only `import type` from '../session'.
import type { KartMove } from '../kart';
import type { FieldMove } from '../session';
import { assistFieldMoves, assistMoves } from './assist';
import { raceFieldMoves, raceMoves } from './race';
import { traversalFieldMoves, traversalMoves } from './traversal';

export const registeredMoves: KartMove[] = [...assistMoves, ...raceMoves, ...traversalMoves];
export const registeredFieldMoves: FieldMove[] = [...assistFieldMoves, ...raceFieldMoves, ...traversalFieldMoves];
