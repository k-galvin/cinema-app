import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { MediaEntry, MediaSpineStyle, MediaType, WatchStatus } from '../types/media';

const DEFAULT_SUPABASE_URL = 'https://oaqzbymmhusbhvscfcrp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Y8hY9if-e5PdwcmCKALzsQ_bzUpYVHp';

function getEnvValue(key: string): string | undefined {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return (import.meta.env as Record<string, string | undefined>)[key];
  }
  return undefined;
}

const supabaseUrl = getEnvValue('VITE_SUPABASE_URL') || DEFAULT_SUPABASE_URL;
const supabaseAnonKey = getEnvValue('VITE_SUPABASE_ANON_KEY') || DEFAULT_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export function isCloudConfigured(): boolean {
  return !!supabase;
}

export async function getCloudSession(): Promise<Session | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      console.warn('Auth session check failed:', error.message);
      return null;
    }
    return data.session ?? null;
  } catch (err) {
    console.warn('Error checking auth session:', err);
    return null;
  }
}

export async function signInCloud(
  email: string,
  password: string
): Promise<{ session: Session | null; error: string | null }> {
  if (!supabase) {
    return { session: null, error: 'Cloud sync is not configured.' };
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    return { session: null, error: error.message };
  }
  return { session: data.session ?? null, error: null };
}

export async function signOutCloud(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export function onCloudAuthChange(
  callback: (session: Session | null) => void
): () => void {
  if (!supabase) return () => {};
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session ?? null);
  });
  return () => subscription.unsubscribe();
}

function normalizeMediaType(value: unknown): MediaType {
  if (value === 'tv' || value === 'stage') return value;
  return 'movie';
}

function normalizeStatus(value: unknown): WatchStatus {
  if (value === 'watching' || value === 'watched') return value;
  return 'want';
}

function normalizeSpineStyle(value: unknown): MediaSpineStyle | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const img =
    typeof obj.image_url === 'string' && !obj.image_url.trim().startsWith('data:')
      ? obj.image_url.trim()
      : undefined;
  const hasColors = typeof obj.bg === 'string' && typeof obj.text === 'string';
  if (!img && !hasColors) return null;
  return {
    bg: typeof obj.bg === 'string' ? obj.bg : '#1b1f26',
    text: typeof obj.text === 'string' ? obj.text : '#f4f0e8',
    accent: typeof obj.accent === 'string' ? obj.accent : undefined,
    criterion: typeof obj.criterion === 'boolean' ? obj.criterion : undefined,
    image_url: img,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRowToMediaEntry(row: Record<string, any>): MediaEntry {
  const numericRating =
    row.rating !== null && row.rating !== undefined && !Number.isNaN(Number(row.rating))
      ? Number(row.rating)
      : null;

  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : undefined,
    externalId: row.external_id ? String(row.external_id) : null,
    mediaType: normalizeMediaType(row.media_type),
    title: String(row.title || 'Untitled'),
    creator: row.creator ? String(row.creator) : '',
    releaseYear:
      row.release_year !== null && row.release_year !== undefined && !Number.isNaN(Number(row.release_year))
        ? Number(row.release_year)
        : null,
    posterUrl:
      typeof row.poster_url === 'string' && !row.poster_url.trim().startsWith('data:')
        ? row.poster_url.trim()
        : null,
    genres: Array.isArray(row.genres)
      ? row.genres.filter((g: unknown): g is string => typeof g === 'string')
      : [],
    runtimeOrSeasons: row.runtime_or_seasons ? String(row.runtime_or_seasons) : '',
    venue: row.venue ? String(row.venue) : '',
    castMembers: Array.isArray(row.cast_members)
      ? row.cast_members.filter((c: unknown): c is string => typeof c === 'string')
      : [],
    status: normalizeStatus(row.status),
    rating: numericRating,
    dateWatched: row.date_watched ? String(row.date_watched).slice(0, 10) : null,
    progress: row.progress ? String(row.progress) : '',
    recommendedBy: row.recommended_by ? String(row.recommended_by) : '',
    favorite: !!row.favorite,
    notes: row.notes ? String(row.notes) : '',
    wantOrder:
      row.want_order !== null && row.want_order !== undefined && !Number.isNaN(Number(row.want_order))
        ? Number(row.want_order)
        : null,
    spineStyle: normalizeSpineStyle(row.spine_style),
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

const CINEMA_PUB_RE = /^https:\/\/[^/]+\/storage\/v1\/object\/public\/(media-covers)\/([^?#]+)/i;
const CINEMA_SIGN_RE = /^https:\/\/[^/]+\/storage\/v1\/object\/sign\/(media-covers)\/([^?#]+)/i;

function toCanonicalMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  const m = trimmed.match(CINEMA_SIGN_RE);
  if (m) {
    const origin = new URL(trimmed).origin;
    return `${origin}/storage/v1/object/public/${m[1]}/${m[2]}`;
  }
  return trimmed;
}

function mapMediaEntryToRow(entry: MediaEntry, userId: string) {
  const safePosterUrl = toCanonicalMediaUrl(entry.posterUrl);
  const safeSpineStyle = entry.spineStyle
    ? {
        ...entry.spineStyle,
        image_url: toCanonicalMediaUrl(entry.spineStyle.image_url) ?? undefined,
      }
    : null;

  return {
    id: entry.id,
    user_id: userId,
    external_id: entry.externalId || null,
    media_type: entry.mediaType,
    title: entry.title.trim(),
    creator: entry.creator.trim() || null,
    release_year: entry.releaseYear ?? null,
    poster_url: safePosterUrl,
    genres: entry.genres || [],
    runtime_or_seasons: entry.runtimeOrSeasons.trim() || null,
    venue: entry.venue?.trim() || '',
    cast_members: entry.castMembers || [],
    status: entry.status,
    rating: entry.rating ?? null,
    date_watched: entry.dateWatched || null,
    progress: entry.progress.trim() || null,
    recommended_by: entry.recommendedBy.trim() || null,
    favorite: !!entry.favorite,
    notes: entry.notes.trim() || null,
    want_order: entry.wantOrder ?? null,
    spine_style: safeSpineStyle,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt || new Date().toISOString(),
  };
}

export async function fetchCloudMediaEntries(): Promise<MediaEntry[] | null> {
  if (!supabase) return null;
  const session = await getCloudSession();
  if (!session?.user) return null;

  try {
    const { data, error } = await supabase
      .from('media_entries')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Cloud fetch failed:', error.message);
      return null;
    }
    const entries = (data || []).map(mapRowToMediaEntry);
    const paths = new Set<string>();
    for (const e of entries) {
      const pm = e.posterUrl?.match(CINEMA_PUB_RE);
      if (pm) paths.add(decodeURIComponent(pm[2]));
      const sm = e.spineStyle?.image_url?.match(CINEMA_PUB_RE);
      if (sm) paths.add(decodeURIComponent(sm[2]));
    }
    if (paths.size > 0) {
      const signedByPath = new Map<string, string>();
      const allPaths = Array.from(paths);
      for (let i = 0; i < allPaths.length; i += 100) {
        const { data: signed } = await supabase.storage
          .from('media-covers')
          .createSignedUrls(allPaths.slice(i, i + 100), 3600);
        if (Array.isArray(signed)) {
          signed.forEach((s) => {
            if (s.path && s.signedUrl) signedByPath.set(s.path, s.signedUrl);
          });
        }
      }
      for (const e of entries) {
        const pm = e.posterUrl?.match(CINEMA_PUB_RE);
        if (pm) {
          const s = signedByPath.get(decodeURIComponent(pm[2]));
          if (s) e.posterUrl = s;
        }
        const sm = e.spineStyle?.image_url?.match(CINEMA_PUB_RE);
        if (sm && e.spineStyle) {
          const s = signedByPath.get(decodeURIComponent(sm[2]));
          if (s) e.spineStyle = { ...e.spineStyle, image_url: s };
        }
      }
    }
    return entries;
  } catch (err) {
    console.warn('Error fetching media entries:', err);
    return null;
  }
}

export async function upsertCloudMediaEntry(entry: MediaEntry): Promise<boolean> {
  if (!supabase) return false;
  const session = await getCloudSession();
  if (!session?.user) return false;

  try {
    const row = mapMediaEntryToRow(entry, session.user.id);
    const { error } = await supabase.from('media_entries').upsert(row);
    if (error) {
      console.warn('Cloud upsert failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error upserting media entry:', err);
    return false;
  }
}

export async function upsertCloudMediaEntries(entries: MediaEntry[]): Promise<boolean> {
  if (!supabase || entries.length === 0) return true;
  const session = await getCloudSession();
  if (!session?.user) return false;

  try {
    const rows = entries.map((e) => mapMediaEntryToRow(e, session.user.id));
    const { error } = await supabase.from('media_entries').upsert(rows, { onConflict: 'id' });
    if (error) {
      console.warn('Cloud batch upsert failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error batch upserting media entries:', err);
    return false;
  }
}

export async function deleteCloudMediaEntry(id: string): Promise<boolean> {
  if (!supabase) return false;
  const session = await getCloudSession();
  if (!session?.user) return false;

  try {
    const { error } = await supabase.from('media_entries').delete().eq('id', id);
    if (error) {
      console.warn('Cloud delete failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error deleting media entry:', err);
    return false;
  }
}

/**
 * Resize and compress a custom poster image in-browser via Canvas (max 900px, JPEG 0.82)
 * before uploading to Storage bucket `media-covers` at `screen/<entryId>.jpg`.
 * Never stores base64 data: URLs in Postgres.
 */
export async function compressPosterImage(
  file: File,
  maxDimension = 900,
  quality = 0.82
): Promise<File> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    if (!blob) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'poster';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadPosterImage(
  file: File,
  entryId: string
): Promise<{ url: string | null; error?: string }> {
  if (!supabase) {
    return { url: null, error: 'Cloud storage is unavailable.' };
  }
  const session = await getCloudSession();
  if (!session?.user) {
    return {
      url: null,
      error: 'Sign in to your archive account to upload custom posters (or paste a poster URL).',
    };
  }

  try {
    const compressed = await compressPosterImage(file, 900, 0.82);
    const safeId = entryId.replace(/[^a-zA-Z0-9_-]/g, '');
    const filePath = `screen/${safeId || Date.now()}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from('media-covers')
      .upload(filePath, compressed, {
        contentType: 'image/jpeg',
        cacheControl: '3600',
        upsert: true,
      });

    if (uploadError) {
      console.warn('Poster upload failed:', uploadError.message);
      return { url: null, error: uploadError.message };
    }

    const { data: signedData } = await supabase.storage
      .from('media-covers')
      .createSignedUrl(filePath, 3600);
    if (signedData?.signedUrl) {
      return { url: signedData.signedUrl };
    }
    const { data } = supabase.storage.from('media-covers').getPublicUrl(filePath);
    // Append cache-busting query so re-uploads refresh immediately
    const bustedUrl = `${data.publicUrl}?v=${Date.now()}`;
    return { url: bustedUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to upload poster';
    return { url: null, error: msg };
  }
}
