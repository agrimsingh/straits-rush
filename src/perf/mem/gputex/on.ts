import { memSave } from '../flags';

/** Whether the texture memory savings in this folder are on. */
export const gpuTexOn = () => memSave('gputex');
