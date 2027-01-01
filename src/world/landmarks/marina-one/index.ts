import { landmark } from '../_kit/register';
import { loadMat } from './marina-one-mat';
import meta from './meta';

const mod = landmark(meta);
const build = mod.build.bind(mod);
// The facade materials are created on the main thread, so their atlas has to be loaded there too.
mod.build = async (ctx) => { await loadMat(); return build(ctx); };

export default mod;
