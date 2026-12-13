/* ============================================================
 * NodeFM Station — QDN Audio Search
 *
 * Core matches a query only as one unbroken phrase, so "Rasov just"
 * finds nothing although both words belong to the same song. Each word is
 * searched by itself; the results are joined and ranked here.
 * ============================================================ */

import { searchQdnResources, type QdnResourceInfo } from '../../../qortium/qdn';
import { qdnAudioDetails } from './qdnAudioDetails';

/** Apps whose songs can be recognised by their identifiers. */
export const AUDIO_SEARCH_SOURCES = [
  { id: 'all', label: 'All of QDN', identifier: undefined },
  { id: 'qmusic', label: 'Q-Music', identifier: 'qmusic_' },
  { id: 'earbump', label: 'EarBump', identifier: 'earbump_' },
  { id: 'enjoymusic', label: 'EnjoyMusic', identifier: 'enjoymusic_' },
] as const;

export type AudioSearchSourceId = (typeof AUDIO_SEARCH_SOURCES)[number]['id'];

const MAX_WORDS = 5;
const RESULTS_PER_WORD = 200;
/** A deleted resource leaves a tiny placeholder behind; no real song is this small. */
const MIN_AUDIO_BYTES = 1_000;

/** Lower case, without accents, and with separators as spaces. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The words to search for; the longest ones when there are many. */
export function searchWords(query: string): string[] {
  const words = [...new Set(query.trim().split(/[\s\-_,;/&()]+/))].filter(Boolean);
  const useful = words.filter((word) => word.length > 1);
  return (useful.length > 0 ? useful : words)
    .sort((left, right) => right.length - left.length)
    .slice(0, MAX_WORDS);
}

export type AudioSearchResult = {
  resources: QdnResourceInfo[];
  /** Some word had more matches than were requested, so results may be missing. */
  truncated: boolean;
};

export async function searchQdnAudio(
  query: string,
  sourceId: AudioSearchSourceId = 'all',
): Promise<AudioSearchResult> {
  const words = searchWords(query);
  if (words.length === 0) return { resources: [], truncated: false };
  const identifier = AUDIO_SEARCH_SOURCES.find((source) => source.id === sourceId)?.identifier;

  const responses = await Promise.all(
    words.map((word) =>
      searchQdnResources({
        service: 'AUDIO',
        query: word,
        identifier,
        limit: RESULTS_PER_WORD,
        includeMetadata: true,
        reverse: true,
      }),
    ),
  );

  const found = new Map<string, { resource: QdnResourceInfo; matches: number }>();
  for (const response of responses) {
    for (const resource of response) {
      if (resource.size !== undefined && resource.size < MIN_AUDIO_BYTES) continue;
      const key = JSON.stringify([resource.name, resource.identifier ?? '']);
      const entry = found.get(key);
      if (entry) entry.matches += 1;
      else found.set(key, { resource, matches: 1 });
    }
  }

  const phrase = normalize(query);
  const terms = words.map(normalize).filter(Boolean);
  const ranked = [...found.values()].map(({ resource, matches }) => {
    const details = qdnAudioDetails(resource);
    // Without metadata the publisher's name is not a title.
    const title = normalize(resource.metadata?.title ? details.title : '');
    const artist = normalize(details.artist);
    const everything = normalize(
      [title, artist, resource.name, resource.identifier, resource.metadata?.description]
        .filter(Boolean)
        .join(' '),
    );
    // The word limit can hide a match that another word's answer still shows.
    const wordCount = Math.max(matches, terms.filter((term) => everything.includes(term)).length);
    const named = terms.filter((term) => title.includes(term) || artist.includes(term)).length;
    const exact = title === phrase || artist === phrase ? 1 : 0;
    const asPhrase = `${artist} ${title} ${artist}`.includes(phrase) ? 1 : 0;
    return { resource, score: wordCount * 100 + exact * 40 + asPhrase * 20 + named * 5 };
  });

  return {
    // A stable sort keeps the newest first among equal matches.
    resources: ranked
      .sort((left, right) => right.score - left.score)
      .map(({ resource }) => resource),
    truncated: responses.some((response) => response.length >= RESULTS_PER_WORD),
  };
}
