import { getConsoleFunction, setConsoleFunction } from 'three';

type Level = 'log' | 'warn' | 'error';
const UNITS = 'THREE.WebGLTextures: Trying to use ';

/**
 * three.js warns on every draw of a program that binds more than 16 textures across its stages, although
 * such programs are valid when one texture is read only per vertex. Logging that dozens of times a frame
 * costs real time, so each such message is shown once. Everything else passes through unchanged.
 */
export function quietRepeats(out: Pick<Console, Level> = console) {
  const seen = new Set<string>();
  return (type: string, message: string, ...params: any[]) => {
    const level: Level = type === 'log' || type === 'error' ? type : 'warn';
    if (level === 'warn' && message.startsWith(UNITS)) {
      if (seen.has(message)) return;
      seen.add(message);
    }
    const trace = params[0];
    if (level !== 'log' && trace && trace.isStackTrace) out[level](trace.getError(message));
    else out[level](message, ...params);
  };
}

export function installQuietRepeats() {
  if (!getConsoleFunction()) setConsoleFunction(quietRepeats());
}
