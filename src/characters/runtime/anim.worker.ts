import { bakeAnim } from '../../world/crowds/people/clips';

const bank = bakeAnim();
(self as unknown as Worker).postMessage(bank, [bank.quats.buffer, bank.trans.buffer] as ArrayBuffer[]);
