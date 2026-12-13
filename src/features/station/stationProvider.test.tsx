// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../app/providers/authContext';
import type { AuthState } from '../../qortium/auth';
import { resolveNameWalletAddress } from '../../qortium/identity';
import { StationProvider } from './StationProvider';
import { useStation } from './stationContext';
import { usePublisherOwner } from './usePublisherOwner';
import { resetStationStore, saveStationConfig } from './services/stationStore';

const access = vi.hoisted(() => ({
  value: {
    address: null as string | null,
    canManage: false,
    owner: 'Q-owner' as string | null,
    loading: false,
    error: null as string | null,
    enabled: true,
  },
}));
vi.mock('../collaboration/useStationAccess', () => ({ useStationAccess: () => access.value }));
vi.mock('../../qortium/identity', () => ({
  resolveNameWalletAddress: vi.fn(),
  clearIdentityCaches: vi.fn(),
}));
vi.mock('./services/stationStore', async (original) => ({
  ...(await original<typeof import('./services/stationStore')>()),
  loadStationConfig: vi.fn(async () => undefined),
  saveStationConfig: vi.fn(),
}));
const resolveOwner = vi.mocked(resolveNameWalletAddress);

beforeEach(() => {
  resolveOwner.mockReset().mockResolvedValue('Q-owner');
  access.value = { ...access.value, canManage: false, error: null, loading: false };
  resetStationStore();
});
afterEach(cleanup);

describe('usePublisherOwner', () => {
  it('grants ownership only to the wallet that owns the app name', async () => {
    const { result, rerender } = renderHook(({ address }) => usePublisherOwner('App', address), {
      initialProps: { address: 'Q-owner' as string | null },
    });
    expect(result.current).toEqual({ isOwner: false, loading: true, error: null });
    await waitFor(() => expect(result.current.isOwner).toBe(true));
    rerender({ address: 'Q-guest' });
    expect(result.current.isOwner).toBe(false);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isOwner).toBe(false);
    rerender({ address: null });
    expect(result.current).toEqual({ isOwner: false, loading: false, error: null });
  });

  it('reports a failed check instead of guessing', async () => {
    resolveOwner.mockRejectedValue(new Error('Node unavailable'));
    const { result } = renderHook(() => usePublisherOwner('App', 'Q-owner'));
    await waitFor(() => expect(result.current.error).toBe('Node unavailable'));
    expect(result.current.isOwner).toBe(false);
  });

  it('ignores the late answer for an earlier account', async () => {
    let finish!: (address: string) => void;
    resolveOwner.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result, rerender } = renderHook(({ address }) => usePublisherOwner('App', address), {
      initialProps: { address: 'Q-owner' },
    });
    rerender({ address: 'Q-guest' });
    await act(async () => finish('Q-owner'));
    expect(result.current.isOwner).toBe(false);
  });
});

describe('StationProvider', () => {
  let station: ReturnType<typeof useStation>;
  const seen = vi.fn();
  function Probe() {
    station = useStation();
    seen(station);
    return <output>{`${station.isOwner}/${station.canManage}/${station.ownerLookupError}`}</output>;
  }
  const guest: AuthState = { status: 'unauthenticated' };
  const signedIn = (address: string): AuthState => ({ status: 'authenticated', address });
  const tree = (auth: AuthState) => (
    <AuthContext.Provider value={{ auth, ownerName: null, refresh: () => undefined }}>
      <StationProvider>
        <Probe />
      </StationProvider>
    </AuthContext.Provider>
  );
  const status = () => screen.getByRole('status').textContent;

  it('gives a guest nothing, the owner everything and an administrator management only', async () => {
    const view = render(tree(guest));
    expect(status()).toBe('false/false/null');
    expect(resolveOwner).not.toHaveBeenCalled();

    view.rerender(tree(signedIn('Q-owner')));
    await waitFor(() => expect(status()).toBe('true/true/null'));

    access.value = { ...access.value, canManage: true };
    view.rerender(tree(signedIn('Q-editor')));
    await waitFor(() => expect(status()).toBe('false/true/null'));
  });

  it('refuses to save without a verified administrator and a loaded station', async () => {
    const view = render(tree(guest));
    await expect(station.saveStation({} as never)).rejects.toThrow(/authenticated account/);
    view.rerender(tree(signedIn('Q-guest')));
    await waitFor(() => expect(station.ownerLookupLoading).toBe(false));
    await expect(station.saveStation({} as never)).rejects.toThrow(
      /verified station administrator/,
    );
    expect(saveStationConfig).not.toHaveBeenCalled();
  });

  it('keeps one context value while nothing changed (B-17)', () => {
    const view = render(tree(guest));
    const before = station;
    view.rerender(tree(guest));
    expect(station).toBe(before);
  });
});
