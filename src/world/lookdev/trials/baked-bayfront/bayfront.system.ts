import { bakedSystem } from '../baked-core';

export default bakedSystem('baked-bayfront', () => import('./run'), ['skyline-glide']);
