// @vitest-environment jsdom

/* A Like pressed without an account waits for Hub, and never takes back an earlier Like. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../app/providers/authContext';

const toggleLike = vi.fn(async () => undefined);
let likedBy: string[] = [];
let station: { messagingEnabled: boolean; tipsEnabled: boolean } | null = null;
vi.mock('../features/likes/useLikes', async () => {
  const { useAuth } = await import('../app/providers/authContext');
  return {
    useLikes: () => {
      const { auth } = useAuth();
      return {
        isLiked: () => auth.status === 'authenticated' && likedBy.includes(auth.address),
        getLikeCount: () => likedBy.length,
        toggleLike,
        loaded: true,
        loading: false,
        error: null,
        incomplete: false,
      };
    },
  };
});

const track = { trackId: 'track-1', title: 'Song', artist: 'Artist', durationMs: 60_000 };
vi.mock('../features/radio/player', () => ({
  useLiveRadioTimelineState: () => ({
    timeline: {
      displayStation: null,
      liveState: null,
      currentTrack: track,
      upcoming: [],
      recent: [],
      scheduleEvents: [],
      nowUtcMs: 0,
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
  useStation: () => ({ station, loading: false, refresh: vi.fn() }),
}));
vi.mock('../audio', () => ({ usePlayerStateSelector: () => null }));

import RadioPage from '../pages/RadioPage';

type Auth = AuthContextValue['auth'];
let answer!: (auth: Auth) => void;
const connect = vi.fn();

/** Like AuthProvider: pressing Connect shows the loading state at once. */
function App() {
  const [auth, setAuth] = useState<Auth>({ status: 'unauthenticated' });
  answer = setAuth;
  const refresh = () => {
    connect();
    setAuth({ status: 'loading' });
  };
  return (
    <MemoryRouter>
      <AuthContext.Provider value={{ auth, ownerName: 'Listener', refresh }}>
        <RadioPage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}
const me = { status: 'authenticated', address: 'Q-me', name: 'Listener' } as const;

beforeEach(() => {
  likedBy = [];
  station = null;
  connect.mockReset();
  toggleLike.mockClear();
});
afterEach(cleanup);

describe('Like without a connected account (U-04)', () => {
  function pressLikeAndAnswer(auth: Auth) {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Like/ }));
    expect(connect).toHaveBeenCalledTimes(1);
    expect(toggleLike).not.toHaveBeenCalled();
    act(() => answer(auth));
  }

  it('publishes the Like once the account is known', () => {
    pressLikeAndAnswer(me);
    expect(toggleLike).toHaveBeenCalledTimes(1);
    expect(toggleLike).toHaveBeenCalledWith('track-1');
  });

  it('keeps a Like that this account gave earlier', () => {
    likedBy = ['Q-me'];
    pressLikeAndAnswer(me);
    expect(toggleLike).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Liked/ })).toBeTruthy();
  });

  it('publishes nothing when the listener declines', () => {
    pressLikeAndAnswer({ status: 'error', message: 'Declined' });
    expect(toggleLike).not.toHaveBeenCalled();
    expect(screen.getByText('Connect your Qortal account to Like tracks.')).toBeTruthy();
  });
});

describe('station contact buttons', () => {
  it('are shown only for what the station has enabled', () => {
    station = { messagingEnabled: false, tipsEnabled: true };
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Message Owner' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tip Station' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });
});
