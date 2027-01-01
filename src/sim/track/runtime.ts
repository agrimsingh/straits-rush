import type { TrackRuntimeFactory } from '../trackTypes';
import { createRuntime } from './adapter';

const factory: TrackRuntimeFactory = (def, extra) => createRuntime(def, extra);
export default factory;
