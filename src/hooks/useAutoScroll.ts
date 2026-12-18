/* ============================================================
 * NodeFM Station — Slow automatic scrolling
 *
 * Moves a scroll box slowly from top to bottom, waits, returns to
 * the top and starts again, so readers see there is more text. It
 * stops while the pointer is over the box, while it has focus or is
 * touched, and continues a few seconds after the reader leaves, from
 * where the reader left it. Nothing moves when the text fits or the
 * reader asked for reduced motion.
 * ============================================================ */

import { useEffect, type RefObject } from 'react';

export type AutoScrollPhase = 'start' | 'scrolling' | 'end';

export type AutoScrollState = {
  phase: AutoScrollPhase;
  /** Exact position; the browser may round scrollTop. */
  position: number;
  /** Time spent in a waiting phase. */
  waitedMs: number;
};

export const AUTO_SCROLL_SPEED_PX_PER_S = 14;
export const AUTO_SCROLL_START_WAIT_MS = 3000;
export const AUTO_SCROLL_END_WAIT_MS = 4000;
export const AUTO_SCROLL_RESUME_MS = 4000;

/** One animation step. `maxScroll` is scrollHeight − clientHeight. */
export function stepAutoScroll(
  state: AutoScrollState,
  elapsedMs: number,
  maxScroll: number,
): AutoScrollState {
  if (maxScroll <= 1) return { phase: 'start', position: 0, waitedMs: 0 };

  if (state.phase === 'start') {
    const waitedMs = state.waitedMs + elapsedMs;
    return waitedMs >= AUTO_SCROLL_START_WAIT_MS
      ? { phase: 'scrolling', position: state.position, waitedMs: 0 }
      : { ...state, waitedMs };
  }

  if (state.phase === 'scrolling') {
    const position = state.position + (AUTO_SCROLL_SPEED_PX_PER_S * elapsedMs) / 1000;
    return position >= maxScroll
      ? { phase: 'end', position: maxScroll, waitedMs: 0 }
      : { ...state, position };
  }

  const waitedMs = state.waitedMs + elapsedMs;
  return waitedMs >= AUTO_SCROLL_END_WAIT_MS
    ? { phase: 'start', position: 0, waitedMs: 0 }
    : { ...state, waitedMs };
}

export function useAutoScroll(ref: RefObject<HTMLElement | null>, enabled = true): void {
  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let state: AutoScrollState = { phase: 'start', position: element.scrollTop, waitedMs: 0 };
    let paused = false;
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const elapsed = Math.min(now - last, 250);
      last = now;
      if (!paused && !document.hidden) {
        const max = element.scrollHeight - element.clientHeight;
        const next = stepAutoScroll(state, elapsed, max);
        if (next.phase === 'start' && state.phase === 'end') {
          element.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (next.phase === 'scrolling' || next.phase === 'end') {
          element.scrollTop = next.position;
        }
        state = next;
      }
      frame = requestAnimationFrame(tick);
    };

    const pause = () => {
      paused = true;
      clearTimeout(resumeTimer);
    };
    const resumeLater = () => {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        if (element.matches(':hover') || element.contains(document.activeElement)) return;
        // Continue from where the reader left the text.
        state = { phase: 'scrolling', position: element.scrollTop, waitedMs: 0 };
        paused = false;
      }, AUTO_SCROLL_RESUME_MS);
    };

    const pauseEvents = ['pointerenter', 'focusin', 'touchstart', 'wheel'] as const;
    const resumeEvents = ['pointerleave', 'focusout', 'touchend'] as const;
    pauseEvents.forEach((name) => element.addEventListener(name, pause, { passive: true }));
    resumeEvents.forEach((name) => element.addEventListener(name, resumeLater, { passive: true }));
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(resumeTimer);
      pauseEvents.forEach((name) => element.removeEventListener(name, pause));
      resumeEvents.forEach((name) => element.removeEventListener(name, resumeLater));
    };
  }, [ref, enabled]);
}
