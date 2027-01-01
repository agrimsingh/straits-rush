import { canRelease } from '../../../core/releaseCopy';
import { memSave } from '../flags';

/** Whether vehicle, traffic, transit and interior savings apply: live play only, so capture and inspection runs keep their eager loading. */
export const vehiclesSave = (): boolean => memSave('vehicles') && canRelease();
