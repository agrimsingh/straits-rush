import { buildGreybox } from './layout';
import { greyboxTrackDef } from './runtime/adapter';

// `stub: true` keeps this behind real tracks when the engine picks a default.
export default greyboxTrackDef(buildGreybox());
