// Which screen is showing, kept in the part of the address after # (for example #/talk/family).
// The # part never reaches the server, so the server only ever serves one page, and Safari's back swipe works.

import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'talk'; topic: string }
  | { name: 'recap'; id: number }
  | { name: 'history' }
  | { name: 'settings' };

export function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'talk' && parts[1]) return { name: 'talk', topic: parts[1] };
  if (parts[0] === 'recap' && Number(parts[1]) > 0) return { name: 'recap', id: Number(parts[1]) };
  if (parts[0] === 'history') return { name: 'history' };
  if (parts[0] === 'settings') return { name: 'settings' };
  return { name: 'home' };
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
window.addEventListener('popstate', emit);
window.addEventListener('hashchange', emit);

let cached = { hash: '', route: parse('') };
function snapshot(): Route {
  if (cached.hash !== location.hash) cached = { hash: location.hash, route: parse(location.hash) };
  return cached.route;
}

export function useRoute(): Route {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, snapshot);
}

/** How many screens deep we are inside the site, so Back never leaves it. */
const depth = (): number => (history.state as { depth?: number } | null)?.depth ?? 0;

export function go(path: string, { replace = false } = {}) {
  const url = `#${path}`;
  if (replace) history.replaceState({ depth: depth() }, '', url);
  else history.pushState({ depth: depth() + 1 }, '', url);
  window.scrollTo(0, 0);
  emit();
}

/** Back one screen, or to `fallback` if this screen was opened directly. */
export function back(fallback = '/') {
  if (depth() > 0) history.back();
  else go(fallback, { replace: true });
}
