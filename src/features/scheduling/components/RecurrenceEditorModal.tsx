import { PlaybackOrderField } from './PlaybackOrderField';
import { ProgramEffectField } from './ProgramEffectField';
import type { ProgramEffect } from '../../../types/domain';
import { ProgramPeriodDialog } from './ProgramPeriodDialog';
import { Spinner } from '../../../components/Spinner';
/* ============================================================
 * NodeFM Station — Recurrence Editor Modal
 *
 * Authors Daily/Weekly admin intent, compiles it into concrete
 * UTC ScheduleEvents, and materializes Request Show occurrences
 * for dynamic-program sources.
 * ============================================================ */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../../../components/Modal';
import { UtcTimeInput } from '../../../components/UtcTimeInput';
import { useStation, useStationIdentity } from '../../station';
import { usePlaylists } from '../../../hooks/usePlaylists';
import { useLibrary } from '../../../hooks/useLibrary';
import { useLikes } from '../../likes/useLikes';
import { useRequestShow } from '../../dynamic-programs/request-show/useRequestShow';
import { saveRecurringProgramAction } from '../services/scheduleStore';
import { compileScheduleRecurrence, recurrencePeriodEnd } from '../services/recurrenceCompiler';
import { createScheduleRecurrence } from '../services/scheduleService';
import { formatZonedDateInput } from '../services/timezone';
import { getNowUtcMs } from '../../radio/timeline';
import type { ScheduleEventSource, ScheduleRecurrence, Track } from '../../../types/domain';
import { getRequestShowTracks } from '../../dynamic-programs/request-show/eligibleTracks';

const DAY_OPTIONS = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
] as const;

export type RecurrenceEditorModalProps = {
  mode: 'create' | 'edit';
  recurrence?: ScheduleRecurrence;
  onClose: () => void;
};

function rankFromAggregates(
  tracks: readonly Track[],
  aggregates: Record<string, { count: number }>,
) {
  return tracks
    .filter((track) => (aggregates[track.trackId]?.count ?? 0) > 0)
    .map((track) => ({
      trackId: track.trackId,
      likeCount: aggregates[track.trackId]?.count ?? 0,
      likerAddresses: [] as string[],
    }))
    .sort((left, right) => {
      if (right.likeCount !== left.likeCount) {
        return right.likeCount - left.likeCount;
      }

      return left.trackId.localeCompare(right.trackId);
    });
}

export function RecurrenceEditorModal({ mode, recurrence, onClose }: RecurrenceEditorModalProps) {
  const { station } = useStation();
  const { publisherName, ownerAddress } = useStationIdentity();
  const { playlists, getVersions } = usePlaylists();
  const { tracks: libraryTracks, loaded: libraryLoaded, loading: libraryLoading } = useLibrary();
  const { definitions, loaded: requestShowLoaded, loading: requestShowLoading } = useRequestShow();
  const timeZone = station?.timezone ?? '';

  const [title, setTitle] = useState('');
  const [effect, setEffect] = useState<ProgramEffect | ''>('');
  const [frequency, setFrequency] = useState<'daily' | 'weekly'>('daily');
  const [startTime, setStartTime] = useState('20:00');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [activeFrom, setActiveFrom] = useState('');
  const [activeUntil, setActiveUntil] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [sourceType, setSourceType] = useState<'playlist' | 'dynamic-program'>('playlist');
  const [playlistId, setPlaylistId] = useState('');
  const [versionId, setVersionId] = useState('');
  const [listedOrder, setListedOrder] = useState(false);
  const [programDefinitionId, setProgramDefinitionId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [writeStarted, setWriteStarted] = useState(false);
  const writeStartedRef = useRef(false);

  const eligibleTracks = useMemo(
    () => getRequestShowTracks(libraryTracks, station),
    [libraryTracks, station],
  );
  const trackIds = useMemo(() => eligibleTracks.map((track) => track.trackId), [eligibleTracks]);
  const {
    aggregates,
    ready: likesReady,
    loading: likesLoading,
    incomplete: likesIncomplete,
  } = useLikes(trackIds);

  useEffect(() => {
    if (!timeZone) {
      return;
    }

    if (recurrence) {
      setTitle(recurrence.title);
      setEffect(recurrence.effect ?? '');
      setFrequency(recurrence.frequency);
      setStartTime(recurrence.localStartTime);
      setDurationMinutes(Math.round(recurrence.durationMs / 60_000));
      setActiveFrom(recurrence.activeFromLocalDate);
      setActiveUntil(recurrence.activeUntilLocalDate ?? '');
      setDaysOfWeek(recurrence.daysOfWeek ?? []);
      setSourceType(recurrence.source.type);

      if (recurrence.source.type === 'playlist') {
        setPlaylistId(recurrence.source.playlistId);
        setVersionId(recurrence.source.playlistVersionId);
        setListedOrder(recurrence.source.playbackOrder === 'listed');
        setProgramDefinitionId('');
      } else {
        setPlaylistId('');
        setVersionId('');
        setProgramDefinitionId(recurrence.source.programDefinitionId);
      }
      return;
    }

    setActiveFrom(formatZonedDateInput(Date.now(), timeZone));
    setDaysOfWeek([]);
    setSourceType('playlist');
    setPlaylistId('');
    setVersionId('');
    setProgramDefinitionId('');
  }, [recurrence, timeZone]);

  const versions = useMemo(
    () => (playlistId ? getVersions(playlistId) : []),
    [getVersions, playlistId],
  );

  const toggleDay = (day: number) => {
    setDaysOfWeek((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day],
    );
  };

  const source: ScheduleEventSource =
    sourceType === 'playlist'
      ? {
          type: 'playlist',
          playlistId,
          playlistVersionId: versionId,
          ...(listedOrder ? { playbackOrder: 'listed' as const } : {}),
        }
      : { type: 'dynamic-program', programDefinitionId };

  const requestShowPlan = () => {
    const definition = definitions.find(
      (candidate) => candidate.programDefinitionId === programDefinitionId,
    );

    if (!definition) {
      throw new Error('Selected Request Show definition is no longer available.');
    }

    if (!publisherName) {
      throw new Error('A registered Qortal name is required to materialize Request Show.');
    }

    if (!libraryLoaded) {
      throw new Error('Station library is not ready. Wait for library loading to finish.');
    }

    if (!requestShowLoaded) {
      throw new Error('Request Show configuration is not ready.');
    }

    if (!likesReady) {
      throw new Error('Like records are not ready. Wait for Like loading to finish.');
    }

    return {
      definition,
      tracks: eligibleTracks,
      ranking: rankFromAggregates(eligibleTracks, aggregates),
    };
  };

  const selectedUntil = useMemo(() => {
    if (activeUntil) return activeUntil;
    try {
      return recurrencePeriodEnd(activeFrom);
    } catch {
      return '';
    }
  }, [activeFrom, activeUntil]);
  const preview = useMemo(() => {
    if (!timeZone || !activeFrom || !selectedUntil) return null;
    try {
      return compileScheduleRecurrence(
        createScheduleRecurrence({
          ownerAddress: ownerAddress ?? 'preview',
          title: title.trim() || 'Program',
          timezone: timeZone,
          frequency,
          localStartTime: startTime,
          durationMs: Math.round(durationMinutes * 60000),
          daysOfWeek: frequency === 'weekly' ? daysOfWeek : undefined,
          activeFromLocalDate: activeFrom,
          activeUntilLocalDate: selectedUntil,
          source: { type: 'playlist', playlistId: 'preview', playlistVersionId: 'preview' },
        }),
        getNowUtcMs(),
      );
    } catch (err) {
      return {
        ok: false as const,
        errors: [err instanceof Error ? err.message : 'Invalid period.'],
      };
    }
  }, [
    timeZone,
    activeFrom,
    selectedUntil,
    ownerAddress,
    title,
    frequency,
    startTime,
    durationMinutes,
    daysOfWeek,
  ]);

  const handleSave = async (confirmedEnd?: string) => {
    if (writeStartedRef.current) return;

    if (!timeZone) {
      setError('Station timezone is not configured.');
      return;
    }

    if (!title.trim()) {
      setError('Program title is required.');
      return;
    }

    if (frequency === 'weekly' && daysOfWeek.length === 0) {
      setError('Select at least one weekday for weekly recurrence.');
      return;
    }

    if (sourceType === 'playlist' && (!playlistId || !versionId)) {
      setError('Select a playlist and an immutable published version.');
      return;
    }

    if (sourceType === 'dynamic-program' && !programDefinitionId) {
      setError('Select a Request Show definition.');
      return;
    }

    if (!publisherName || !ownerAddress || !preview?.ok || !preview.events.length) {
      setError(
        preview && !preview.ok ? preview.errors.join(' ') : 'Choose a period with future programs.',
      );
      return;
    }
    if (!confirmedEnd) {
      setError(null);
      setReviewing(true);
      return;
    }
    try {
      const plan = sourceType === 'dynamic-program' ? requestShowPlan() : undefined;
      const input = {
        ownerAddress,
        title: title.trim(),
        source,
        timezone: timeZone,
        frequency,
        localStartTime: startTime,
        durationMs: Math.round(durationMinutes * 60_000),
        daysOfWeek: frequency === 'weekly' ? daysOfWeek : undefined,
        activeFromLocalDate: activeFrom,
        activeUntilLocalDate: confirmedEnd,
        // Always present, so choosing "Station default" removes an earlier effect.
        effect: effect || undefined,
      };

      writeStartedRef.current = true;
      setWriteStarted(true);
      setSaving(true);
      setError(null);

      await saveRecurringProgramAction(
        input,
        publisherName,
        getNowUtcMs(),
        mode === 'edit' ? recurrence?.recurrenceId : undefined,
        plan,
      );

      onClose();
    } catch (saveError) {
      setReviewing(false);
      setError(saveError instanceof Error ? saveError.message : 'Failed to save recurrence.');
    } finally {
      setSaving(false);
    }
  };

  if (reviewing)
    return (
      <ProgramPeriodDialog
        input={{
          ownerAddress: ownerAddress ?? '',
          title: title.trim(),
          source,
          timezone: timeZone,
          frequency,
          localStartTime: startTime,
          durationMs: Math.round(durationMinutes * 60000),
          daysOfWeek: frequency === 'weekly' ? daysOfWeek : undefined,
          activeFromLocalDate: activeFrom,
        }}
        endDate={activeUntil || undefined}
        busy={saving}
        onBack={() => setReviewing(false)}
        onConfirm={(until) => void handleSave(until)}
      />
    );

  return (
    <Modal
      title={mode === 'create' ? 'New Recurring Program' : 'Edit Recurring Program'}
      busy={saving}
      onClose={saving ? () => undefined : onClose}
      wide
    >
      <div className="recurrence-editor">
        <label className="form-field">
          Program title
          <input
            type="text"
            value={title}
            onChange={(changeEvent) => setTitle(changeEvent.target.value)}
            placeholder="Request Show"
          />
        </label>

        <label className="form-field">
          Source type
          <select
            value={sourceType}
            onChange={(changeEvent) =>
              setSourceType(changeEvent.target.value as 'playlist' | 'dynamic-program')
            }
          >
            <option value="playlist">Immutable playlist</option>
            <option value="dynamic-program">Request Show</option>
          </select>
        </label>

        <label className="form-field">
          Frequency
          <select
            value={frequency}
            onChange={(changeEvent) => setFrequency(changeEvent.target.value as 'daily' | 'weekly')}
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </label>

        {frequency === 'weekly' && (
          <div className="form-field">
            Weekdays
            <div className="recurrence-editor__days">
              {DAY_OPTIONS.map((day) => (
                <button
                  className={`recurrence-editor__day${daysOfWeek.includes(day.value) ? ' recurrence-editor__day--active' : ''}`}
                  type="button"
                  key={day.value}
                  onClick={() => toggleDay(day.value)}
                >
                  {day.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="schedule-editor__time-row">
          <label className="form-field">
            Start time ({timeZone || 'station timezone'})
            <UtcTimeInput
              ariaLabel={`Start time (${timeZone || 'station timezone'})`}
              value={startTime}
              onChange={setStartTime}
              suffix={timeZone || 'station timezone'}
            />
          </label>
          <label className="form-field">
            Duration (minutes)
            <input
              type="number"
              min={1}
              step={1}
              value={durationMinutes}
              onChange={(changeEvent) => setDurationMinutes(Number(changeEvent.target.value))}
            />
          </label>
        </div>

        <div className="schedule-editor__time-row">
          <label className="form-field">
            Start date
            <input
              type="date"
              value={activeFrom}
              onChange={(changeEvent) => setActiveFrom(changeEvent.target.value)}
            />
          </label>
          <label className="form-field">
            End date (optional)
            <input
              type="date"
              value={activeUntil}
              min={activeFrom}
              onChange={(event) => setActiveUntil(event.target.value)}
            />
          </label>
        </div>

        {sourceType === 'playlist' ? (
          <>
            <label className="form-field">
              Playlist
              <select
                value={playlistId}
                onChange={(changeEvent) => {
                  setPlaylistId(changeEvent.target.value);
                  setVersionId('');
                }}
              >
                <option value="">Select a playlist</option>
                {playlists.map((playlist) => (
                  <option key={playlist.playlistId} value={playlist.playlistId}>
                    {playlist.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              Immutable playlist version
              <select
                value={versionId}
                onChange={(changeEvent) => setVersionId(changeEvent.target.value)}
                disabled={!playlistId}
              >
                <option value="">Select a published version</option>
                {versions.map((version) => (
                  <option key={version.versionId} value={version.versionId}>
                    v{version.versionNumber} — {version.tracks.length} tracks
                  </option>
                ))}
              </select>
            </label>
            <PlaybackOrderField listed={listedOrder} onChange={setListedOrder} />
          </>
        ) : (
          <label className="form-field">
            Request Show definition
            <select
              value={programDefinitionId}
              onChange={(changeEvent) => setProgramDefinitionId(changeEvent.target.value)}
            >
              <option value="">Select a Request Show definition</option>
              {definitions.map((definition) => (
                <option key={definition.programDefinitionId} value={definition.programDefinitionId}>
                  {definition.title}
                </option>
              ))}
            </select>
          </label>
        )}

        <ProgramEffectField value={effect} onChange={setEffect} />

        <p className="recurrence-editor__hint">
          {preview?.ok
            ? `${preview.events.length} programs · ${activeFrom} – ${selectedUntil}.`
            : 'Choose a valid publication period (up to 12 months).'}{' '}
          The complete program is submitted in one Hub batch approval. It stops at the end of this
          period; extension is manual.
        </p>

        {error && <p className="form-error">{error}</p>}
        {error && writeStarted && (
          <p>Check the saved schedule before starting another publication.</p>
        )}

        <div className="form-actions">
          <button
            className="button button--secondary"
            type="button"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={() => void handleSave()}
            disabled={
              saving ||
              writeStarted ||
              !timeZone ||
              !title.trim() ||
              !preview?.ok ||
              (preview.ok && !preview.events.length) ||
              (sourceType === 'playlist' && (!playlistId || !versionId)) ||
              (sourceType === 'dynamic-program' &&
                (!programDefinitionId || !libraryLoaded || !requestShowLoaded || !likesReady))
            }
          >
            {saving ? (
              <>
                <Spinner /> Compiling
              </>
            ) : mode === 'create' ? (
              'Create Recurrence'
            ) : (
              'Save Recurrence'
            )}
          </button>
        </div>
        {sourceType === 'dynamic-program' &&
        (libraryLoading || requestShowLoading || likesLoading || likesIncomplete) ? (
          <p className="recurrence-editor__hint">
            Waiting for station library and Like records before generating lineups…
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
