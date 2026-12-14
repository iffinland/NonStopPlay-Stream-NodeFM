/* Whether a scheduled playlist keeps the order of its tracks on air. */

type PlaybackOrderFieldProps = {
  listed: boolean;
  onChange: (listed: boolean) => void;
};

export function PlaybackOrderField({ listed, onChange }: PlaybackOrderFieldProps) {
  return (
    <label className="form-field">
      Playback order
      <select
        value={listed ? 'listed' : 'shuffled'}
        onChange={(event) => onChange(event.target.value === 'listed')}
      >
        <option value="shuffled">Shuffled, different for each program</option>
        <option value="listed">As listed in the playlist</option>
      </select>
    </label>
  );
}
