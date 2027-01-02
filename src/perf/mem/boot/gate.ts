import { canRelease } from '../../../core/releaseCopy';
import { memSave } from '../flags';

/** Whether boot-time and menu savings apply: live play only, so capture and inspection runs keep their eager loading. */
export const bootSave = (): boolean => memSave('boot') && canRelease();
