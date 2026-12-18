/* ============================================================
 * NodeFM Station — Light effects around the radio page's top box
 *
 * Only slow glows and movements; nothing flashes. Decorative and
 * hidden from screen readers; never catches the pointer. With
 * "reduce motion" the lights stay on without moving.
 * ============================================================ */

import { useMemo } from 'react';
import { useStation } from '../station';
import { useLiveRadioTimelineState } from '../radio/player';
import {
  programOnAir,
  resolveStageEffects,
  setStageEffectsEnabled,
  useStageEffectsEnabled,
} from './stageEffects';

const BULBS = 22;
const BULB_COLORS = ['red', 'gold', 'green', 'blue'] as const;

function ChristmasLights() {
  const bulbs = useMemo(
    () =>
      Array.from({ length: BULBS }, (_, index) => ({
        color: BULB_COLORS[index % BULB_COLORS.length],
        // Different, slow rhythms so the string never blinks in step.
        delay: `${((index * 7) % 11) * -0.6}s`,
        duration: `${4 + ((index * 5) % 4)}s`,
      })),
    [],
  );
  const row = (edge: 'top' | 'bottom') => (
    <div className={`stage-lights stage-lights--${edge}`}>
      {bulbs.map((bulb, index) => (
        <span
          key={index}
          className={`stage-lights__bulb stage-lights__bulb--${bulb.color}`}
          style={{ animationDelay: bulb.delay, animationDuration: bulb.duration }}
        />
      ))}
    </div>
  );
  return (
    <>
      {row('top')}
      {row('bottom')}
    </>
  );
}

function useActiveStageEffects() {
  const { station } = useStation();
  const { timeline } = useLiveRadioTimelineState();
  const hour = Math.floor(timeline.nowUtcMs / 3_600_000);
  const program = programOnAir(timeline.scheduleEvents, timeline.nowUtcMs);
  const active = useMemo(
    () => resolveStageEffects(station?.effects, program, new Date(hour * 3_600_000)),
    [station?.effects, program, hour],
  );
  const effects = station?.effects;
  const stationUsesEffects =
    !!effects && (effects.christmasLights !== 'off' || !!effects.defaultEffect);
  return { active, offered: stationUsesEffects || !!active.christmasLights || !!active.show };
}

export function StageEffects() {
  const listenerWants = useStageEffectsEnabled();
  const { active } = useActiveStageEffects();

  if (!listenerWants || (!active.christmasLights && !active.show)) return null;

  return (
    <div className="stage-effects" aria-hidden="true">
      {active.show === 'spotlights' && (
        <>
          <span className="stage-effects__spot stage-effects__spot--left" />
          <span className="stage-effects__spot stage-effects__spot--right" />
        </>
      )}
      {active.show === 'lasers' && (
        <>
          <span className="stage-effects__laser stage-effects__laser--1" />
          <span className="stage-effects__laser stage-effects__laser--2" />
          <span className="stage-effects__laser stage-effects__laser--3" />
        </>
      )}
      {active.show === 'neon' && <span className="stage-effects__neon" />}
      {active.christmasLights && <ChristmasLights />}
    </div>
  );
}

/** The listener's own switch, shown while the station uses light effects. */
export function StageEffectsToggle() {
  const enabled = useStageEffectsEnabled();
  const { offered } = useActiveStageEffects();
  if (!offered) return null;

  return (
    <button
      type="button"
      className={`effects-toggle${enabled ? ' effects-toggle--on' : ''}`}
      aria-pressed={enabled}
      title={enabled ? 'Turn light effects off' : 'Turn light effects on'}
      onClick={() => setStageEffectsEnabled(!enabled)}
    >
      <span aria-hidden="true">✦</span> Effects
    </button>
  );
}
