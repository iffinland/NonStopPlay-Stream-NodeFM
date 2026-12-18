// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StationNotices } from '../features/notices/components/StationNotices';
import type { StationNotice } from '../types/domain';

const state = vi.hoisted(() => ({
  notices: [] as StationNotice[],
  loading: false,
  error: null as string | null,
  incomplete: false,
}));

vi.mock('../features/notices/useNotices', () => ({
  useNotices: () => ({ ...state, refresh: vi.fn() }),
}));

const NOW = Date.parse('2026-12-15T12:00:00Z');

function notice(id: string, message: string): StationNotice {
  return {
    schemaVersion: 1,
    noticeId: id,
    title: `Title ${id}`,
    message,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
}

function setWidth(wide: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: wide,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

beforeEach(() => {
  state.notices = [];
  state.loading = false;
  state.error = null;
  state.incomplete = false;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Station Notices beside the track', () => {
  it('shows nothing when no notice is active', () => {
    setWidth(true);
    const { container } = render(<StationNotices nowUtcMs={NOW} variant="aside" />);
    expect(container.innerHTML).toBe('');
  });

  it('shows a scrollable aside on wide screens', () => {
    setWidth(true);
    state.notices = [notice('a', 'Join the team'), notice('b', 'Second notice')];
    const { container } = render(<StationNotices nowUtcMs={NOW} variant="aside" />);
    const aside = screen.getByRole('complementary', { name: 'Station Notices' });
    expect(aside.classList.contains('station-notices--aside')).toBe(true);
    expect(container.querySelector('.station-notices__scroll')?.getAttribute('tabindex')).toBe('0');
    expect(screen.getByText('Join the team')).toBeTruthy();
    expect(container.querySelector('details')).toBeNull();
  });

  it('is a closed "Station Notices" bar with a count on phones', () => {
    setWidth(false);
    state.notices = [notice('a', 'Join the team'), notice('b', 'Second notice')];
    const { container } = render(<StationNotices nowUtcMs={NOW} variant="aside" />);
    const details = container.querySelector('details.station-notices--collapsible');
    expect(details).not.toBeNull();
    expect(details?.hasAttribute('open')).toBe(false);
    expect(container.querySelector('summary')?.textContent).toBe('Station Notices2');
  });

  it('still reports a failed load instead of hiding it', () => {
    setWidth(true);
    state.error = 'node offline';
    render(<StationNotices nowUtcMs={NOW} variant="aside" />);
    expect(screen.getByText(/Notice data unavailable: node offline/)).toBeTruthy();
  });
});
