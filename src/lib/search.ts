import type { MediaSearchResult } from '../types/media';
import { getCloudSession } from './supabase';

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

async function clientSearchITunesMovies(query: string): Promise<MediaSearchResult[]> {
  try {
    const url = `https://itunes.apple.com/search?media=movie&entity=movie&limit=8&term=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
    const results: MediaSearchResult[] = [];
    for (const row of data.results || []) {
      const title = String(row.trackName || '').trim();
      if (!title) continue;
      const rawArt = typeof row.artworkUrl100 === 'string' ? row.artworkUrl100 : null;
      const posterUrl = rawArt
        ? rawArt.replace(/100x100bb(\.[a-z]+)$/i, '600x900bb$1').replace(/^http:\/\//i, 'https://')
        : null;
      const primaryGenre = typeof row.primaryGenreName === 'string' ? row.primaryGenreName.trim() : '';

      results.push({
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
    return results;
  } catch {
    return [];
  }
}

async function clientSearchTVMaze(query: string): Promise<MediaSearchResult[]> {
  try {
    const url = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{ show?: Record<string, unknown> }>;
    const results: MediaSearchResult[] = [];
    for (const entry of data.slice(0, 8)) {
      const show = entry.show;
      if (!show) continue;
      const title = String(show.name || '').trim();
      if (!title) continue;
      const img = show.image as { original?: string; medium?: string } | null | undefined;
      const rawPoster = img?.original || img?.medium || null;
      const posterUrl = rawPoster ? rawPoster.replace(/^http:\/\//i, 'https://') : null;
      const network = show.network as { name?: string } | null | undefined;
      const webChannel = show.webChannel as { name?: string } | null | undefined;
      const genres = Array.isArray(show.genres)
        ? (show.genres as unknown[]).filter((g): g is string => typeof g === 'string').slice(0, 3)
        : [];
      const avgRuntime = typeof show.averageRuntime === 'number' ? show.averageRuntime : null;

      results.push({
        externalId: `tvmaze:tv:${String(show.id ?? title)}`,
        mediaType: 'tv',
        title,
        creator: String(network?.name || webChannel?.name || '').trim(),
        releaseYear: parseYear(show.premiered as string | undefined),
        posterUrl,
        genres,
        runtimeOrSeasons: avgRuntime ? `${avgRuntime}m / ep` : '',
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function searchMediaTitles(
  query: string,
  type: 'all' | 'movie' | 'tv' = 'all',
  signal?: AbortSignal
): Promise<MediaSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // 1. Try Vercel serverless function first
  try {
    const session = await getCloudSession();
    const headers: Record<string, string> = {};
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const res = await fetch(
      `/api/media-search?q=${encodeURIComponent(trimmed)}&type=${encodeURIComponent(type)}`,
      { signal, headers }
    );
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as { results?: MediaSearchResult[] };
      if (Array.isArray(data.results)) {
        return data.results;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall through to direct browser fallback
  }

  // 2. Direct client-side fallback (local Vite dev without Vercel CLI)
  const [movies, shows] = await Promise.all([
    type === 'all' || type === 'movie' ? clientSearchITunesMovies(trimmed) : Promise.resolve([]),
    type === 'all' || type === 'tv' ? clientSearchTVMaze(trimmed) : Promise.resolve([]),
  ]);

  const merged: MediaSearchResult[] = [];
  const maxLen = Math.max(movies.length, shows.length);
  for (let i = 0; i < maxLen; i++) {
    if (movies[i]) merged.push(movies[i]);
    if (shows[i]) merged.push(shows[i]);
  }
  return merged.slice(0, 12);
}
