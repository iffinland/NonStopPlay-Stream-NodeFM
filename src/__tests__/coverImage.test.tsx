// @vitest-environment jsdom

/* ============================================================
 * NodeFM Station — Cover Image Tests (P-08)
 * ============================================================ */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { CoverImage } from '../components/CoverImage';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows the fallback for a failed cover, retries it, and starts over for a new one', () => {
  const view = render(<CoverImage src="/a" className="cover" fallback={<i>none</i>} />);
  const image = () => view.container.querySelector('img');
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  for (const delay of [5_000, 15_000, 45_000]) {
    fireEvent.error(image()!);
    expect(image()).toBeNull();
    expect(view.container.textContent).toBe('none');
    wait(delay);
    expect(image()?.getAttribute('src')).toBe('/a');
  }
  fireEvent.error(image()!);
  wait(600_000);
  expect(image()).toBeNull();

  view.rerender(<CoverImage src="/b" className="cover" fallback={<i>none</i>} />);
  expect(image()?.getAttribute('src')).toBe('/b');
});

it('shows the fallback without a cover', () => {
  const view = render(<CoverImage className="cover" fallback={<i>none</i>} />);
  expect(view.container.textContent).toBe('none');
});
