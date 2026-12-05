export interface MediaSearchResult {
  externalId: string;
  mediaType: 'movie' | 'tv';
  title: string;
  creator: string;
  releaseYear: number | null;
  posterUrl: string | null;
  genres: string[];
  runtimeOrSeasons: string;
}

const TMDB_GENRES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}

function parseYear(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

function formatMinutes(ms?: number | null): string {
  if (!ms || ms <= 0) return '';
  const mins = Math.round(ms / 60000);
  if (mins <= 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

async function searchTMDB(
  query: string,
  type: 'all' | 'movie' | 'tv',
  apiKey: string
): Promise<MediaSearchResult[]> {
  const endpoint =
    type === 'movie'
      ? 'https://api.themoviedb.org/3/search/movie'
      : type === 'tv'
        ? 'https://api.themoviedb.org/3/search/tv'
        : 'https://api.themoviedb.org/3/search/multi';

  const url = new URL(endpoint);
  url.searchParams.set('query', query);
  url.searchParams.set('include_adult', 'false');
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('page', '1');

  const isBearer = apiKey.length > 40 || apiKey.startsWith('eyJ');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (isBearer) {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    url.searchParams.set('api_key', apiKey);
  }

  const res = await fetch(url.toString(), { headers });
  if (!res.ok) {
    throw new Error(`TMDB search failed (${res.status})`);
  }
  const data = (await res.json()) as {
    results?: Array<Record<string, unknown>>;
  };

  const results: MediaSearchResult[] = [];
  for (const item of data.results || []) {
    const mediaType: 'movie' | 'tv' | null =
      type === 'movie'
        ? 'movie'
        : type === 'tv'
          ? 'tv'
          : item.media_type === 'movie'
            ? 'movie'
            : item.media_type === 'tv'
              ? 'tv'
              : null;

    if (!mediaType) continue;

    const title = String(
      mediaType === 'movie' ? item.title || item.original_title || '' : item.name || item.original_name || ''
    ).trim();
    if (!title) continue;

    const posterPath = typeof item.poster_path === 'string' ? item.poster_path : null;
    const genreIds = Array.isArray(item.genre_ids) ? (item.genre_ids as number[]) : [];
    const genres = genreIds
      .map((id) => TMDB_GENRES[id])
      .filter((g): g is string => Boolean(g))
      .slice(0, 3);

    results.push({
      externalId: `tmdb:${mediaType}:${String(item.id)}`,
      mediaType,
      title,
      creator: '',
      releaseYear: parseYear(
        mediaType === 'movie' ? (item.release_date as string | undefined) : (item.first_air_date as string | undefined)
      ),
      posterUrl: posterPath ? `https://image.tmdb.org/t/p/w500${posterPath}` : null,
      genres,
      runtimeOrSeasons: '',
    });

    if (results.length >= 14) break;
  }

  return results;
}

async function searchITunesMovies(query: string): Promise<MediaSearchResult[]> {
  try {
    const url = `https://itunes.apple.com/search?media=movie&entity=movie&limit=10&term=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<Record<string, unknown>>;
    };

    const items: MediaSearchResult[] = [];
    for (const row of data.results || []) {
      const title = String(row.trackName || '').trim();
      if (!title) continue;

      const rawArt = typeof row.artworkUrl100 === 'string' ? row.artworkUrl100 : null;
      const posterUrl = rawArt
        ? rawArt.replace(/100x100bb(\.[a-z]+)$/i, '600x900bb$1').replace(/^http:\/\//i, 'https://')
        : null;

      const primaryGenre = typeof row.primaryGenreName === 'string' ? row.primaryGenreName.trim() : '';

      items.push({
        externalId: `itunes:movie:${String(row.trackId ?? title)}`,
        mediaType: 'movie',
        title,
        creator: typeof row.artistName === 'string' ? row.artistName.trim() : '',
        releaseYear: parseYear(row.releaseDate as string | undefined),
        posterUrl,
        genres: primaryGenre ? [primaryGenre] : [],
        runtimeOrSeasons: formatMinutes(typeof row.trackTimeMillis === 'number' ? row.trackTimeMillis : null),
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function searchTVMazeShows(query: string): Promise<MediaSearchResult[]> {
  try {
    const url = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      show?: Record<string, unknown>;
    }>;

    const items: MediaSearchResult[] = [];
    for (const entry of data.slice(0, 10)) {
      const show = entry.show;
      if (!show) continue;
      const title = String(show.name || '').trim();
      if (!title) continue;

      const imageObj = show.image as { original?: string; medium?: string } | null | undefined;
      const rawPoster = imageObj?.original || imageObj?.medium || null;
      const posterUrl = rawPoster ? rawPoster.replace(/^http:\/\//i, 'https://') : null;

      const networkObj = show.network as { name?: string } | null | undefined;
      const webChannelObj = show.webChannel as { name?: string } | null | undefined;
      const creator = String(networkObj?.name || webChannelObj?.name || '').trim();

      const genres = Array.isArray(show.genres)
        ? (show.genres as unknown[]).filter((g): g is string => typeof g === 'string').slice(0, 3)
        : [];

      const avgRuntime = typeof show.averageRuntime === 'number' ? show.averageRuntime : null;
      const status = typeof show.status === 'string' ? show.status : '';
      const runtimeOrSeasons = avgRuntime
        ? `${avgRuntime}m / ep${status === 'Running' ? ' · Ongoing' : ''}`
        : status === 'Running'
          ? 'Ongoing Series'
          : '';

      items.push({
        externalId: `tvmaze:tv:${String(show.id ?? title)}`,
        mediaType: 'tv',
        title,
        creator,
        releaseYear: parseYear(show.premiered as string | undefined),
        posterUrl,
        genres,
        runtimeOrSeasons,
      });
    }
    return items;
  } catch {
    return [];
  }
}

export async function GET(req: Request): Promise<Response> {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    const rawType = (searchParams.get('type') || 'all').toLowerCase();
    const type: 'all' | 'movie' | 'tv' =
      rawType === 'movie' || rawType === 'tv' ? rawType : 'all';

    if (q.length < 2) {
      return jsonResponse({ results: [], source: 'empty' });
    }

    const env = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env;
    const tmdbKey = env?.TMDB_API_KEY?.trim();
    if (tmdbKey) {
      try {
        const results = await searchTMDB(q, type, tmdbKey);
        return jsonResponse({ results, source: 'tmdb' });
      } catch (err) {
        console.warn('TMDB search failed, falling back to iTunes/TVMaze:', err);
      }
    }

    const [movies, shows] = await Promise.all([
      type === 'all' || type === 'movie' ? searchITunesMovies(q) : Promise.resolve([]),
      type === 'all' || type === 'tv' ? searchTVMazeShows(q) : Promise.resolve([]),
    ]);

    const merged: MediaSearchResult[] = [];
    const maxLen = Math.max(movies.length, shows.length);
    for (let i = 0; i < maxLen; i++) {
      if (movies[i]) merged.push(movies[i]);
      if (shows[i]) merged.push(shows[i]);
    }

    return jsonResponse({ results: merged.slice(0, 14), source: 'fallback' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Media search failed';
    return jsonResponse({ error: message, results: [] }, 500);
  }
}
