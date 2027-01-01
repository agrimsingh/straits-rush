interface Img { width: number; height: number; data: Uint8Array }
export function decodePng(b: Buffer): Img;
export function encodePng(i: Img): Buffer;
export function encodeBC(i: Img, alpha: boolean): Uint8Array;
export function encodeKtx2(i: Img, o?: object): Buffer;
export function resize(i: Img, w: number, h: number, kind?: string): Img;
