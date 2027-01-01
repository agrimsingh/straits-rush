export interface Finding { stage: string; severity: 'fail' | 'warn' | 'info'; rule: string; owner: string; file?: string; message: string; case?: string; commit?: string }
export function ownerOf(file: string): string;
export function repoFiles(root: string): string[];
