export function dropLinks(dir: string): void;
export function clearBuild(dir: string): void;
export function linkPublic(pub: string, out: string): void;
export function buildLinked(root: string): Promise<void>;
