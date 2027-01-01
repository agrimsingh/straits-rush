// A slatted shelter and moon gates beside supertree-loop. They join the garden path light through
// `garden.span.ts` and build over the garden edges; `?without=it-trellis` turns them off.
import type { GameSystem } from '../../../../core/world-types';
import { SYSTEM } from './gate';

export default (): GameSystem => ({ id: SYSTEM, order: 40, inSandbox: false });
