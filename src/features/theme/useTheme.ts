import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  applyTheme,
  readThemePreference,
  storeThemePreference,
  watchSystemTheme,
  type ThemePreference,
} from './theme';

// One shared value, so the toggles in the header and the admin sidebar agree.
let current: ThemePreference | null = null;
const listeners = new Set<() => void>();

function getPreference(): ThemePreference {
  current ??= readThemePreference();
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setThemePreference(preference: ThemePreference): void {
  current = preference;
  storeThemePreference(preference);
  applyTheme(preference);
  listeners.forEach((listener) => listener());
}

export function useThemePreference(): [ThemePreference, (preference: ThemePreference) => void] {
  const preference = useSyncExternalStore(subscribe, getPreference, getPreference);

  useEffect(() => {
    applyTheme(preference);
    if (preference !== 'auto') return undefined;
    return watchSystemTheme(() => applyTheme('auto'));
  }, [preference]);

  const set = useCallback((next: ThemePreference) => setThemePreference(next), []);
  return [preference, set];
}

/** For tests: forget the cached choice. */
export function resetThemePreferenceCache(): void {
  current = null;
}
