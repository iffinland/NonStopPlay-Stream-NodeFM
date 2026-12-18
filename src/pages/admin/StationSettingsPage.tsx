import { Spinner } from '../../components/Spinner';
/* ============================================================
 * NodeFM Station — Station Settings Page (Admin)
 *
 * Creates/edits the canonical Station config and selects the
 * default-rotation playlist version plus station epoch.
 * ============================================================ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageShell } from '../../components/PageShell';
import { LoadingState } from '../../components/LoadingState';
import { ErrorState } from '../../components/ErrorState';
import { QdnTransactionFlow } from '../../components/QdnTransactionFlow';
import {
  createQdnTransactionState,
  markQdnTransactionChunkActive,
  type QdnTransactionState,
} from '../../components/qdnTransactionFlow';
import { useStation } from '../../features/station';
import { BlockedSendersPanel } from '../../features/station/components/BlockedSendersPanel';
import { usePlaylists } from '../../hooks/usePlaylists';
import { NoticeAdminPanel } from '../../features/notices/components';
import type {
  ChristmasLightsMode,
  ShowEffect,
  StationJingles,
  StationMusicScope,
} from '../../types/domain';
import { SHOW_EFFECT_LABELS, SHOW_EFFECT_OPTIONS } from '../../features/effects/stageEffects';
import {
  MAX_JINGLES,
  MAX_SONGS_BETWEEN_JINGLES,
} from '../../features/station/services/stationService';

const DEFAULT_SONGS_BETWEEN_JINGLES = 4;

function toLocalDateTimeInputValue(utcIso: string): string {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) return '';

  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export default function StationSettingsPage() {
  const { station, loaded, loading, error, saveStation, refresh } = useStation();
  const {
    playlists,
    loaded: playlistsLoaded,
    loading: playlistsLoading,
    error: playlistsError,
    getVersions,
    refresh: refreshPlaylists,
  } = usePlaylists();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [timezone, setTimezone] = useState('Europe/Helsinki');
  const [playlistId, setPlaylistId] = useState('');
  const [versionId, setVersionId] = useState('');
  const [epochLocalInput, setEpochLocalInput] = useState('');
  const [messagingEnabled, setMessagingEnabled] = useState(false);
  const [tipsEnabled, setTipsEnabled] = useState(false);
  const [musicScope, setMusicScope] = useState<StationMusicScope | ''>('');
  const [jinglePlaylistId, setJinglePlaylistId] = useState('');
  const [songsBetweenJingles, setSongsBetweenJingles] = useState(
    String(DEFAULT_SONGS_BETWEEN_JINGLES),
  );
  const [christmasLights, setChristmasLights] = useState<ChristmasLightsMode>('off');
  const [defaultEffect, setDefaultEffect] = useState<ShowEffect | ''>('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [transaction, setTransaction] = useState<QdnTransactionState | null>(null);
  const [initialized, setInitialized] = useState(false);

  const versions = useMemo(
    () => (playlistId ? getVersions(playlistId) : []),
    [getVersions, playlistId],
  );

  useEffect(() => {
    if (initialized || !playlistsLoaded || !loaded) return;

    const preferredPlaylist =
      station?.defaultRotationPlaylistId &&
      playlists.some((playlist) => playlist.playlistId === station.defaultRotationPlaylistId)
        ? station.defaultRotationPlaylistId
        : (playlists.find((playlist) => playlist.latestVersionId)?.playlistId ?? '');

    const preferredVersions = preferredPlaylist ? getVersions(preferredPlaylist) : [];
    const preferredVersion =
      station?.defaultRotationPlaylistVersionId &&
      preferredVersions.some(
        (version) => version.versionId === station.defaultRotationPlaylistVersionId,
      )
        ? station.defaultRotationPlaylistVersionId
        : (preferredVersions[preferredVersions.length - 1]?.versionId ?? '');

    setName(station?.name ?? '');
    setDescription(station?.description ?? '');
    setTimezone(station?.timezone ?? 'Europe/Helsinki');
    setPlaylistId(preferredPlaylist);
    setVersionId(preferredVersion);
    setEpochLocalInput(
      station
        ? toLocalDateTimeInputValue(station.stationEpochUtc)
        : toLocalDateTimeInputValue(new Date().toISOString()),
    );
    setMessagingEnabled(station?.messagingEnabled ?? false);
    setTipsEnabled(station?.tipsEnabled ?? false);
    setMusicScope(station?.musicScope ?? '');
    setJinglePlaylistId(station?.jingles?.playlistId ?? '');
    setSongsBetweenJingles(String(station?.jingles?.everyTracks ?? DEFAULT_SONGS_BETWEEN_JINGLES));
    setChristmasLights(station?.effects?.christmasLights ?? 'off');
    setDefaultEffect(station?.effects?.defaultEffect ?? '');
    setInitialized(true);
  }, [getVersions, initialized, loaded, playlists, playlistsLoaded, station]);

  const handleSave = useCallback(async () => {
    if (!name.trim() || !timezone.trim() || !playlistId || !versionId || !epochLocalInput) {
      setSaveError('Station name, timezone, default playlist, version, and epoch are required.');
      return;
    }

    const epochDate = new Date(epochLocalInput);
    if (Number.isNaN(epochDate.getTime())) {
      setSaveError('Station epoch is not a valid date/time.');
      return;
    }

    let jingles: StationJingles | undefined;
    if (jinglePlaylistId) {
      const everyTracks = Number(songsBetweenJingles);
      if (
        !Number.isInteger(everyTracks) ||
        everyTracks < 1 ||
        everyTracks > MAX_SONGS_BETWEEN_JINGLES
      ) {
        setSaveError(
          `The number of songs between jingles must be 1 to ${MAX_SONGS_BETWEEN_JINGLES}.`,
        );
        return;
      }
      if (jinglePlaylistId === playlistId) {
        setSaveError('Use a separate playlist for the jingles.');
        return;
      }
      const latestId = playlists.find(
        (playlist) => playlist.playlistId === jinglePlaylistId,
      )?.latestVersionId;
      const latest = getVersions(jinglePlaylistId).find(
        (version) => version.versionId === latestId,
      );
      // Keep the jingles in use when their playlist cannot be read now.
      const tracks =
        latest?.tracks.map(({ trackId, durationMs }) => ({ trackId, durationMs })) ??
        (station?.jingles?.playlistId === jinglePlaylistId ? station.jingles.tracks : []);
      if (tracks.length === 0 || tracks.length > MAX_JINGLES) {
        setSaveError(
          `The jingle playlist needs a published version with 1 to ${MAX_JINGLES} tracks.`,
        );
        return;
      }
      jingles = { playlistId: jinglePlaylistId, everyTracks, tracks };
    }

    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    setTransaction(
      createQdnTransactionState(
        [
          {
            id: 'station',
            label: station ? 'Save station configuration' : 'Publish station configuration',
          },
        ],
        { retryable: true },
      ),
    );
    setTransaction((current) =>
      current ? markQdnTransactionChunkActive(current, 'station') : current,
    );

    try {
      await saveStation({
        name: name.trim(),
        description: description.trim() || undefined,
        timezone: timezone.trim(),
        defaultRotationPlaylistId: playlistId,
        defaultRotationPlaylistVersionId: versionId,
        stationEpochUtc: epochDate.toISOString(),
        messagingEnabled,
        tipsEnabled,
        musicScope: musicScope || undefined,
        jingles,
        effects: { christmasLights, ...(defaultEffect ? { defaultEffect } : {}) },
      });
      setSaveSuccess(true);
      setTransaction((current) =>
        current
          ? {
              ...current,
              chunks: current.chunks.map((item) => ({ ...item, status: 'succeeded' as const })),
              phase: 'success' as const,
              successMessage: 'Station configuration saved.',
              retryable: false,
            }
          : current,
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save station configuration.');
      setTransaction((current) =>
        current
          ? {
              ...current,
              chunks: current.chunks.map((item) =>
                item.status === 'active' ? { ...item, status: 'failed' as const } : item,
              ),
              phase: 'failed' as const,
              error: err instanceof Error ? err.message : 'Failed to save station configuration.',
              retryable: true,
            }
          : current,
      );
    } finally {
      setSaving(false);
    }
  }, [
    name,
    description,
    timezone,
    playlistId,
    versionId,
    epochLocalInput,
    messagingEnabled,
    tipsEnabled,
    musicScope,
    jinglePlaylistId,
    songsBetweenJingles,
    christmasLights,
    defaultEffect,
    playlists,
    getVersions,
    saveStation,
    station,
  ]);

  if (loading || playlistsLoading) {
    return (
      <PageShell title="Station Settings">
        <LoadingState message="Loading station settings…" />
      </PageShell>
    );
  }

  if (error && !loaded) {
    return (
      <PageShell title="Station Settings">
        <ErrorState
          message="Failed to load station configuration."
          detail={error}
          onRetry={refresh}
        />
      </PageShell>
    );
  }

  if (playlistsError && !playlistsLoaded) {
    return (
      <PageShell title="Station Settings">
        <ErrorState
          message="Failed to load playlists."
          detail={playlistsError}
          onRetry={refreshPlaylists}
        />
      </PageShell>
    );
  }

  return (
    <PageShell title="Station Settings">
      <div className="admin-station-settings">
        <div className="admin-station-settings__form">
          <label className="form-field">
            Station name
            <input type="text" value={name} onChange={(event) => setName(event.target.value)} />
          </label>

          <label className="form-field">
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
            />
          </label>

          <label className="form-field">
            Timezone
            <input
              type="text"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
            />
          </label>

          <label className="form-field">
            Default rotation playlist
            <select
              value={playlistId}
              onChange={(event) => {
                setPlaylistId(event.target.value);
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
            Default rotation playlist version
            <select
              value={versionId}
              onChange={(event) => setVersionId(event.target.value)}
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

          <label className="form-field">
            Jingle playlist
            <select
              value={jinglePlaylistId}
              onChange={(event) => setJinglePlaylistId(event.target.value)}
            >
              <option value="">No jingles</option>
              {jinglePlaylistId &&
                !playlists.some((playlist) => playlist.playlistId === jinglePlaylistId) && (
                  <option value={jinglePlaylistId}>Current jingles (playlist not found)</option>
                )}
              {playlists.map((playlist) => (
                <option key={playlist.playlistId} value={playlist.playlistId}>
                  {playlist.title}
                </option>
              ))}
            </select>
          </label>
          {jinglePlaylistId && (
            <label className="form-field">
              Songs between jingles
              <input
                type="number"
                min={1}
                max={MAX_SONGS_BETWEEN_JINGLES}
                value={songsBetweenJingles}
                onChange={(event) => setSongsBetweenJingles(event.target.value)}
              />
            </label>
          )}
          <p className="form-field__hint">
            Put short station tracks in their own private playlist. They play between the songs of
            the default rotation and of shuffled programs, not in Request Shows or in programs
            played as listed. After changing that playlist, save the station again.
          </p>

          <h3 className="station-settings__section">Light effects</h3>
          <label className="form-field">
            Christmas lights
            <select
              value={christmasLights}
              onChange={(event) => setChristmasLights(event.target.value as ChristmasLightsMode)}
            >
              <option value="off">Off</option>
              <option value="on">On</option>
              <option value="season">Automatically from 1 December to 6 January</option>
            </select>
          </label>
          <label className="form-field">
            Default show effect
            <select
              value={defaultEffect}
              onChange={(event) => setDefaultEffect(event.target.value as ShowEffect | '')}
            >
              <option value="">None</option>
              {SHOW_EFFECT_OPTIONS.map((effect) => (
                <option key={effect} value={effect}>
                  {SHOW_EFFECT_LABELS[effect]}
                </option>
              ))}
            </select>
          </label>
          <p className="form-field__hint">
            Slow lights around the top box of the radio page. A scheduled program can choose its own
            effect, which replaces the default while it is on air. Listeners can turn the effects
            off with the Effects button in the header.
          </p>

          <label className="form-field">
            AutoDJ timeline start
            <input
              type="datetime-local"
              value={epochLocalInput}
              onChange={(event) => setEpochLocalInput(event.target.value)}
            />
          </label>
          <p className="form-field__hint">
            Base reference time used to calculate deterministic AutoDJ playback. Normally set once
            and left unchanged.
          </p>
          <p className="form-field__hint form-field__hint--accent">
            Station time: {timezone.trim() || 'not set'}
          </p>

          <label className="form-check">
            <input
              type="checkbox"
              checked={messagingEnabled}
              onChange={(event) => setMessagingEnabled(event.target.checked)}
            />
            Enable station messaging
          </label>

          <label className="form-check">
            <input
              type="checkbox"
              checked={tipsEnabled}
              onChange={(event) => setTipsEnabled(event.target.checked)}
            />
            Enable tips/donations
          </label>

          <label className="form-field">
            Music scope
            <select
              value={musicScope}
              onChange={(event) => setMusicScope(event.target.value as StationMusicScope | '')}
            >
              <option value="">Not set</option>
              <option value="INTERNATIONAL">International</option>
              <option value="REGIONAL">Regional</option>
              <option value="MIXED">Mixed</option>
            </select>
          </label>

          {saveError && <p className="form-error">{saveError}</p>}
          {saveSuccess && <p className="form-success">Station configuration saved.</p>}

          <div className="form-actions">
            <button
              className="button button--primary"
              type="button"
              onClick={handleSave}
              disabled={saving || !name.trim() || !playlistId || !versionId || !epochLocalInput}
            >
              {saving ? (
                <>
                  <Spinner /> Saving
                </>
              ) : station ? (
                'Save Station'
              ) : (
                'Create Station'
              )}
            </button>
          </div>
        </div>
        <div className="admin-station-settings__aside">
          <NoticeAdminPanel />
          <BlockedSendersPanel />
        </div>
      </div>
      {transaction ? (
        <QdnTransactionFlow
          title="Station Configuration"
          state={transaction}
          onClose={() => setTransaction(null)}
        />
      ) : null}
    </PageShell>
  );
}
