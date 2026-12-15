// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { applyTheme, readThemePreference, resolveTheme, ThemeToggle } from '../features/theme';
import { resetThemePreferenceCache } from '../features/theme/useTheme';

function mockSystem(light: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('light') ? light : !light,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  resetThemePreferenceCache();
  delete document.documentElement.dataset.theme;
  mockSystem(false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('color theme', () => {
  it('resolves Auto from the system setting', () => {
    expect(resolveTheme('auto', true)).toBe('light');
    expect(resolveTheme('auto', false)).toBe('dark');
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('dark', true)).toBe('dark');
  });

  it('starts on Auto and ignores an unknown stored value', () => {
    expect(readThemePreference()).toBe('auto');
    stored.set('nodefm.theme', 'neon');
    expect(readThemePreference()).toBe('auto');
  });

  it('applies the system setting on Auto', () => {
    mockSystem(true);
    expect(applyTheme('auto')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('keeps the choice and applies it at once', () => {
    render(<ThemeToggle />);
    expect(screen.getByRole('button', { name: 'Auto' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(stored.get('nodefm.theme')).toBe('light');
    expect(screen.getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('keeps two toggles in step, like the header and the admin sidebar', () => {
    render(
      <>
        <ThemeToggle />
        <ThemeToggle className="theme-toggle--sidebar" />
      </>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Light' })[0]);
    for (const button of screen.getAllByRole('button', { name: 'Light' })) {
      expect(button.getAttribute('aria-pressed')).toBe('true');
    }
  });
});
