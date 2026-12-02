// Choices that stay on this phone (in the browser's storage for this address).

import { useSyncExternalStore } from 'react';

export type ExplainIn = 'both' | 'en' | 'vi';

type Settings = { explainIn: ExplainIn };

const KEY = 'viettime.settings.v1';
const DEFAULTS: Settings = { explainIn: 'both' };

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { ...DEFAULTS, ...saved };
  } catch {
    return DEFAULTS; // private browsing, or storage turned off: the defaults still work
  }
}

let current = load();
const listeners = new Set<() => void>();

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {}
  listeners.forEach((l) => l());
}
