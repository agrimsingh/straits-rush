export interface AudioFlags {
  /** 'live' normal, 'record' silent recording, 'off' inert. */
  mode: 'live' | 'record' | 'off';
  record: boolean;
  hud: boolean;
  toggle: boolean;
  fallback: boolean;
}

const on = (v: string | null, d = false) => (v === null ? d : !['0', 'false', 'off', 'no'].includes(v));

export function isAutomation(nav: { webdriver?: boolean; userAgent?: string } | undefined = (globalThis as any).navigator): boolean {
  if (!nav) return true;
  return !!nav.webdriver || /HeadlessChrome|PhantomJS/i.test(nav.userAgent ?? '');
}

export function audioFlags(search: string | URLSearchParams, automated = isAutomation()): AudioFlags {
  const q = typeof search === 'string' ? new URLSearchParams(search) : search;
  const record = on(q.get('audiorec'));
  const force = on(q.get('audio'));
  const silent = on(q.get('manual')) || on(q.get('capture')) || on(q.get('mute')) || on(q.get('muted')) || (q.has('audio') && !force) || (automated && !force);
  return {
    mode: silent ? (record ? 'record' : 'off') : 'live',
    record, hud: on(q.get('hud'), true), toggle: on(q.get('audiotoggle'), true), fallback: q.get('audiomode') === 'main',
  };
}
