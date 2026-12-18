import { describe, expect, it } from 'vitest';
import {
  AUTO_SCROLL_END_WAIT_MS,
  AUTO_SCROLL_SPEED_PX_PER_S,
  AUTO_SCROLL_START_WAIT_MS,
  stepAutoScroll,
  type AutoScrollState,
} from '../hooks/useAutoScroll';

const start: AutoScrollState = { phase: 'start', position: 0, waitedMs: 0 };

describe('slow automatic scrolling of notices', () => {
  it('does nothing when the text fits', () => {
    expect(stepAutoScroll({ ...start, phase: 'scrolling', position: 5 }, 1000, 0)).toEqual(start);
  });

  it('waits at the top, scrolls slowly, waits at the end and starts again', () => {
    let state = stepAutoScroll(start, AUTO_SCROLL_START_WAIT_MS - 1, 100);
    expect(state.phase).toBe('start');
    state = stepAutoScroll(state, 1, 100);
    expect(state.phase).toBe('scrolling');

    state = stepAutoScroll(state, 1000, 100);
    expect(state.position).toBeCloseTo(AUTO_SCROLL_SPEED_PX_PER_S);

    state = stepAutoScroll(state, 60_000, 100);
    expect(state).toEqual({ phase: 'end', position: 100, waitedMs: 0 });

    state = stepAutoScroll(state, AUTO_SCROLL_END_WAIT_MS, 100);
    expect(state).toEqual(start);
  });
});
