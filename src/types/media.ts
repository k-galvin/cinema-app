export type MediaType = 'movie' | 'tv' | 'stage';
export type WatchStatus = 'want' | 'watching' | 'watched';
export type ViewMode = 'grid' | 'index' | 'stack';

export const MEDIA_TYPE_SHORT: Record<MediaType, string> = {
  movie: 'FILM',
  tv: 'SERIES',
  stage: 'STAGE',
};

export interface MediaSpineStyle {
  bg: string;
  text: string;
  accent?: string;
  criterion?: boolean;
  image_url?: string;
}

export interface MediaEntry {
  id: string;
  userId?: string;
  externalId: string | null;
  mediaType: MediaType;
  title: string;
  creator: string;
  releaseYear: number | null;
  posterUrl: string | null;
  genres: string[];
  runtimeOrSeasons: string;
  venue?: string;
  castMembers?: string[];
  status: WatchStatus;
  rating: number | null;
  dateWatched: string | null;
  progress: string;
  recommendedBy: string;
  favorite: boolean;
  notes: string;
  wantOrder?: number | null;
  spineStyle?: MediaSpineStyle | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaSearchResult {
  externalId: string;
  mediaType: MediaType;
  title: string;
  creator: string;
  releaseYear: number | null;
  posterUrl: string | null;
  genres: string[];
  runtimeOrSeasons: string;
}

export const STATUS_LABELS: Record<WatchStatus, string> = {
  want: 'Want to Watch',
  watching: 'Watching',
  watched: 'Watched',
};

export const STATUS_SHORT: Record<WatchStatus, string> = {
  want: 'QUEUE',
  watching: 'WATCHING',
  watched: 'WATCHED',
};
