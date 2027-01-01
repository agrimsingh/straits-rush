/** Shared effects library. Entry point: useFx(world). */
export { FxKit, useFx, releaseFx, Emitter, FxLight, type FxContext, type BurstOpts } from './kit';
export { ParticleBatch, type ParticleInit } from './particles';
export { RibbonBatch, RibbonStyle, Trail, type TrailOpts, type StrokeOpts, type RibbonStyleId } from './ribbons';
export { Shape, type ShapeId } from './shaders';
export { fxColor, emissiveGain, emissiveCover, fxMaterial, makeFxUniforms, addLocalGlow, type LocalGlow, updateFxUniforms, FX_LIGHT_GLSL, type FxUniforms } from './light';
export { atlasTexture, noiseTexture, softDotTexture, vapourTexture, pixelTexture, makeNoise, makeFbm, mulberry } from './textures';
