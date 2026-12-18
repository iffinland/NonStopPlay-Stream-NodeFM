/* ============================================================
 * NodeFM Station — Stage effects
 *
 * Which light effects the radio page's top box shows now. The
 * station sets Christmas lights and a default effect; a program
 * on air may choose its own effect. Every listener derives the
 * same answer from the published schedule, like ON AIR.
 *
 * Each listener can switch the effects off on their own device.
 * ============================================================ */

import { useSyncExternalStore } from 'react';
import type { ProgramEffect, ScheduleEvent, ShowEffect, StationEffects } from '../../types/domain';

export const SHOW_EFFECT_LABELS: Record<ShowEffect, string> = {
  spotlights: 'Spotlights',
  lasers: 'Laser beams',
  neon: 'Neon border',
};

export const SHOW_EFFECT_OPTIONS = Object.keys(SHOW_EFFECT_LABELS) as ShowEffect[];

export type ActiveStageEffects = {
  christmasLights: boolean;
  show: ShowEffect | null;
};

/** 1 December to 6 January, by the listener's own calendar. */
export function isChristmasSeason(local: Date): boolean {
  const month = local.getMonth() + 1;
  const day = local.getDate();
  return (month === 12 && day >= 1) || (month === 1 && day <= 6);
}

function knownShowEffect(value: ProgramEffect | undefined): ShowEffect | null | undefined {
  if (value === 'none') return null;
  return value && value in SHOW_EFFECT_LABELS ? value : undefined;
}

/** The program on air now, if any. */
export function programOnAir<T extends Pick<ScheduleEvent, 'startUtc' | 'endUtc'>>(
  events: readonly T[],
  nowUtcMs: number,
): T | undefined {
  return events.find(
    (event) => Date.parse(event.startUtc) <= nowUtcMs && nowUtcMs < Date.parse(event.endUtc),
  );
}

export function resolveStageEffects(
  effects: StationEffects | undefined,
  program: Pick<ScheduleEvent, 'effect'> | undefined,
  now: Date,
): ActiveStageEffects {
  const lights = effects?.christmasLights ?? 'off';
  const fromProgram = knownShowEffect(program?.effect);
  return {
    christmasLights: lights === 'on' || (lights === 'season' && isChristmasSeason(now)),
    show: fromProgram !== undefined ? fromProgram : (effects?.defaultEffect ?? null),
  };
}

// ── The listener's own on/off switch ────────────────────────────────

const STORAGE_KEY = 'nodefm-stage-effects';
let enabled: boolean | null = null;
const listeners = new Set<() => void>();

function readEnabled(): boolean {
  if (enabled !== null) return enabled;
  try {
    enabled = globalThis.localStorage?.getItem(STORAGE_KEY) !== 'off';
  } catch {
    enabled = true;
  }
  return enabled;
}

export function setStageEffectsEnabled(next: boolean): void {
  enabled = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, next ? 'on' : 'off');
  } catch {
    // Private browsing: the choice lasts for this visit.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useStageEffectsEnabled(): boolean {
  return useSyncExternalStore(subscribe, readEnabled, readEnabled);
}

/** For tests. */
export function resetStageEffectsPreference(): void {
  enabled = null;
}
