export function writePack(files: { name: string; data: Buffer }[], o?: object): Buffer;
export function readPack(b: Buffer): { names: string[]; get(n: string): Buffer };
export function packDir(dir: string, out: string, o?: object): { written: { file: string; bytes: number; entries: number }[] };
