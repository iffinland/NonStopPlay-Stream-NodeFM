import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { QdnResourceInfo, QdnSearchParams } from '../qortium/qdn';

vi.mock('../qortium/qdn', () => ({ searchQdnResources: vi.fn() }));

import { searchQdnResources } from '../qortium/qdn';
import { searchQdnAudio, searchWords } from '../features/library/services/qdnAudioSearch';
import { isLargeAudio } from '../features/library/services/largeAudio';

const search = vi.mocked(searchQdnResources);

function song(identifier: string, title?: string, author?: string, size = 4_000_000) {
  return {
    service: 'AUDIO',
    name: 'Publisher',
    identifier,
    size,
    metadata: title ? { title, description: `title=${title};author=${author ?? ''}` } : undefined,
  } as QdnResourceInfo;
}

/** Like Core: the query is one phrase, searched in every text field. */
function coreWith(songs: QdnResourceInfo[]) {
  search.mockImplementation(async (params: QdnSearchParams) =>
    songs.filter(
      (item) =>
        JSON.stringify(item).toLowerCase().includes(params.query!.toLowerCase()) &&
        (!params.identifier || item.identifier!.includes(params.identifier)),
    ),
  );
}
const ids = async (...args: Parameters<typeof searchQdnAudio>) =>
  (await searchQdnAudio(...args)).resources.map((item) => item.identifier);

beforeEach(() => {
  search.mockReset();
});

describe('QDN audio search', () => {
  it('finds a song by words that do not stand next to each other', async () => {
    coreWith([
      song('qmusic_song_just_to_be_in_x1', 'Just to be in', 'Alex Rasov'),
      song('earbump_song_alex_x2', 'Alex', 'Someone'),
    ]);
    expect((await ids('Rasov just'))[0]).toBe('qmusic_song_just_to_be_in_x1');
    expect(search.mock.calls.map(([params]) => params.query)).toEqual(['Rasov', 'just']);
  });

  it('ranks songs with every word first and matches songs without metadata', async () => {
    coreWith([
      song('earbump_song_love_x1', 'Love Song', 'Era'),
      song('earbump_song_horror_movie_x2'),
      song('earbump_song_movie_x3', 'Movie', 'Other'),
    ]);
    expect(await ids('horror movie')).toEqual([
      'earbump_song_horror_movie_x2',
      'earbump_song_movie_x3',
    ]);
  });

  it('puts the exact title before songs that only contain it', async () => {
    coreWith([song('a_1', 'Timeless Dreams', 'A'), song('a_2', 'Timeless', 'B')]);
    expect(await ids('timeless')).toEqual(['a_2', 'a_1']);
  });

  it('limits the search to one app and hides deleted songs', async () => {
    coreWith([
      song('qmusic_song_love_1', 'Love', 'A'),
      song('earbump_song_love_2', 'Love', 'A'),
      song('earbump_song_love_3', 'Love', 'A', 32),
    ]);
    expect(await ids('love', 'earbump')).toEqual(['earbump_song_love_2']);
  });

  it('says when a word has more matches than were read', async () => {
    coreWith(Array.from({ length: 200 }, (_, index) => song(`s_${index}`, `Love ${index}`)));
    expect((await searchQdnAudio('love')).truncated).toBe(true);
  });

  it('keeps single letters only when there is nothing else', () => {
    expect(searchWords('  A state of trance ')).toEqual(['trance', 'state', 'of']);
    expect(searchWords('A')).toEqual(['A']);
    expect(searchWords(' - ')).toEqual([]);
  });

  it('warns about files that take long to reach a new node', () => {
    expect(isLargeAudio(219_000_000)).toBe(true);
    expect(isLargeAudio(14_700_000)).toBe(false);
    expect(isLargeAudio(undefined)).toBe(false);
  });
});
