// @vitest-environment jsdom

/* Upcoming Schedule: the next program shows the time left until it starts. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../app/providers/authContext';

const NOW = Date.parse('2026-12-15T10:00:00.000Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
let scheduleEvents: Array<{ eventId: string; title: string; startUtc: string; endUtc: string }> =
  [];

vi.mock('../features/likes/useLikes', () => ({
  useLikes: () => ({
    isLiked: () => false,
    getLikeCount: () => 0,
    toggleLike: vi.fn(),
    loaded: true,
    loading: false,
    error: null,
    incomplete: false,
  }),
}));
vi.mock('../features/radio/player', () => ({
  useLiveRadioTimelineState: () => ({
    timeline: {
      displayStation: { timezone: 'UTC' },
      liveState: null,
      currentTrack: null,
      upcoming: [],
      recent: [],
      scheduleEvents,
      nowUtcMs: NOW,
    },
  }),
  useLiveRadioControls: () => ({ retry: vi.fn() }),
  useStartupSettled: () => true,
}));
vi.mock('../features/radio/components/LiveRadioLoadingIndicator', () => ({
  LiveRadioLoadingIndicator: () => null,
}));
vi.mock('../features/notices/components', () => ({ StationNotices: () => null }));
vi.mock('../features/station', () => ({
  StationMusicScopeBadge: () => null,
  useStation: () => ({ station: null, loading: false, refresh: vi.fn() }),
}));
vi.mock('../audio', () => ({ usePlayerStateSelector: () => null }));

import RadioPage from '../pages/RadioPage';

function renderPage() {
  render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{ auth: { status: 'unauthenticated' }, ownerName: null, refresh: vi.fn() }}
      >
        <RadioPage />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('Upcoming Schedule countdown', () => {
  it('shows time left and the length for the next program only', () => {
    scheduleEvents = [
      { eventId: 'b', title: 'Evening Set', startUtc: at(300), endUtc: at(360) },
      { eventId: 'a', title: 'Morning Mix', startUtc: at(84), endUtc: at(84 + 343) },
    ];
    renderPage();

    const next = screen.getByText('Morning Mix').closest('li');
    expect(next?.className).toContain('radio-page__upcoming-next');
    expect(next?.textContent).toContain('Time remaining to start show: 1 H 24 min · 343 min');
    expect(next?.textContent).not.toContain('2026-12-15');

    const later = screen.getByText('Evening Set').closest('li');
    expect(later?.textContent).toContain('2026-12-15');
    expect(later?.textContent).not.toContain('Time remaining');
  });

  it('counts down to the program after one that is already on air', () => {
    scheduleEvents = [
      { eventId: 'live', title: 'On Air Now', startUtc: at(-10), endUtc: at(50) },
      { eventId: 'next', title: 'Up Next', startUtc: at(50), endUtc: at(110) },
    ];
    renderPage();

    const onAir = screen.getByText('On Air Now').closest('li');
    expect(onAir?.textContent).toBe('On Air NowON AIR');
    expect(onAir?.className).toContain('radio-page__upcoming-on-air');
    expect(screen.getByText('Up Next').closest('li')?.textContent).toContain(
      'Time remaining to start show: 50 min',
    );
  });

  it('says there is nothing scheduled when every program has ended', () => {
    scheduleEvents = [{ eventId: 'old', title: 'Old', startUtc: at(-90), endUtc: at(-30) }];
    renderPage();
    expect(screen.getByText('No scheduled programs available.')).toBeTruthy();
  });
});
