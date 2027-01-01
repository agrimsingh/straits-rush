/**
 * Public replay and ghost API (no DOM, no three.js, no import.meta.glob).
 * Time-trial code should import `./core/ghost` directly to pull in only the ghost codec.
 * To re-simulate against registered game content pass `raceFactory` from `./factory`.
 */
export { ReplayFormatError, FORMAT_VERSION, sniff as sniffReplayData } from './core/codec';
export { hashSim } from './core/hash';
export { inputAtTick, type InputStream, type InputChange } from './core/inputs';
export { emptyPose, samplePose, timeAtProgress, type SampledPose, type PoseTrack, type PoseSource } from './core/pose';
export { ReplayRecorder, encodeReplay, decodeReplay, replayToString, replaySizes, describeReplay, type Replay, type ReplayKart, type RecordOptions } from './core/replay';
export { crossEngine, Resim, verifyReplay, type Desync, type VerifyResult, type VerifyOptions, type RaceFactory } from './core/resim';
export { ReplayTimeline, PosePlayback } from './core/playback';
export * from './core/ghost';
