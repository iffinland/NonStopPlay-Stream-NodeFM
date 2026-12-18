/* The light effect on the radio page while a program is on air. */

import type { ProgramEffect } from '../../../types/domain';
import { SHOW_EFFECT_LABELS, SHOW_EFFECT_OPTIONS } from '../../effects/stageEffects';

type ProgramEffectFieldProps = {
  /** `''`: the station's default effect. */
  value: ProgramEffect | '';
  onChange: (value: ProgramEffect | '') => void;
};

export function ProgramEffectField({ value, onChange }: ProgramEffectFieldProps) {
  return (
    <label className="form-field">
      Stage effect
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as ProgramEffect | '')}
      >
        <option value="">Station default</option>
        <option value="none">No effect</option>
        {SHOW_EFFECT_OPTIONS.map((effect) => (
          <option key={effect} value={effect}>
            {SHOW_EFFECT_LABELS[effect]}
          </option>
        ))}
      </select>
    </label>
  );
}
