import { PHONE_DEFAULTS, type PhoneSettings } from './config';

const KEY = 'slink.settings';

/** Merge stored JSON over the defaults, ignoring anything with the wrong type. */
export function parseSettings(json: string | null): PhoneSettings {
  const out: PhoneSettings = { ...PHONE_DEFAULTS, lookAheadM: [...PHONE_DEFAULTS.lookAheadM] };
  if (!json) return out;
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return out;
  }
  if (!raw || typeof raw !== 'object') return out;
  for (const k of Object.keys(PHONE_DEFAULTS) as (keyof PhoneSettings)[]) {
    const v = raw[k];
    const d = PHONE_DEFAULTS[k];
    if (Array.isArray(d)) {
      if (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number' && x > 0))
        (out as any)[k] = v;
    } else if (typeof v === typeof d && (typeof v !== 'number' || Number.isFinite(v)))
      (out as any)[k] = v;
  }
  if (out.mode !== 'demo' && out.mode !== 'live') out.mode = PHONE_DEFAULTS.mode;
  return out;
}

export function loadSettings(): PhoneSettings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return parseSettings(null);
  }
}

export function saveSettings(s: PhoneSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings last for this session only */
  }
}
