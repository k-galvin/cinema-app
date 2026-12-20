import React, { useState, useEffect, useRef } from 'react';
import { X, Search, Upload, Loader2, Film, Tv, Star, Check } from 'lucide-react';
import {
  STATUS_LABELS,
  type MediaEntry,
  type MediaSearchResult,
  type MediaType,
  type WatchStatus,
} from '../types/media';
import { searchMediaTitles } from '../lib/search';
import { uploadPosterImage } from '../lib/supabase';
import { StarRating } from './StarRating';

interface MediaFormModalProps {
  initialEntry?: MediaEntry | null;
  onClose: () => void;
  onSave: (entry: MediaEntry) => void;
}

const STATUSES: WatchStatus[] = ['want', 'watching', 'watched'];

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cin-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const MediaFormModal: React.FC<MediaFormModalProps> = ({
  initialEntry,
  onClose,
  onSave,
}) => {
  const isEditing = Boolean(initialEntry);
  const [entryId] = useState<string>(() => initialEntry?.id || generateId());

  // Live title search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState<'all' | 'movie' | 'tv'>('all');
  const [searchResults, setSearchResults] = useState<MediaSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);

  // Form fields
  const [externalId, setExternalId] = useState<string | null>(initialEntry?.externalId ?? null);
  const [mediaType, setMediaType] = useState<MediaType>(initialEntry?.mediaType ?? 'movie');
  const [title, setTitle] = useState(initialEntry?.title ?? '');
  const [creator, setCreator] = useState(initialEntry?.creator ?? '');
  const [releaseYear, setReleaseYear] = useState(
    initialEntry?.releaseYear ? String(initialEntry.releaseYear) : ''
  );
  const [runtimeOrSeasons, setRuntimeOrSeasons] = useState(initialEntry?.runtimeOrSeasons ?? '');
  const [venue, setVenue] = useState(initialEntry?.venue ?? '');
  const [castText, setCastText] = useState((initialEntry?.castMembers || []).join(', '));
  const [genresText, setGenresText] = useState((initialEntry?.genres || []).join(', '));
  const [posterUrl, setPosterUrl] = useState(initialEntry?.posterUrl ?? '');
  const [status, setStatus] = useState<WatchStatus>(initialEntry?.status ?? 'want');
  const [rating, setRating] = useState<number | null>(initialEntry?.rating ?? null);
  const [dateWatched, setDateWatched] = useState(initialEntry?.dateWatched ?? '');
  const [progress, setProgress] = useState(initialEntry?.progress ?? '');
  const [recommendedBy, setRecommendedBy] = useState(initialEntry?.recommendedBy ?? '');
  const [favorite, setFavorite] = useState(initialEntry?.favorite ?? false);
  const [notes, setNotes] = useState(initialEntry?.notes ?? '');

  // Upload state
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [appliedFlash, setAppliedFlash] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchDone(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchDone(false);
      try {
        const results = await searchMediaTitles(trimmed, searchType, controller.signal);
        if (!controller.signal.aborted) {
          setSearchResults(results);
          setSearchDone(true);
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setSearchResults([]);
          setSearchDone(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchType]);

  function applySearchResult(result: MediaSearchResult) {
    setExternalId(result.externalId);
    setMediaType(result.mediaType);
    setTitle(result.title);
    if (result.creator) setCreator(result.creator);
    if (result.releaseYear) setReleaseYear(String(result.releaseYear));
    if (result.posterUrl) setPosterUrl(result.posterUrl);
    if (result.genres.length > 0) setGenresText(result.genres.join(', '));
    if (result.runtimeOrSeasons) setRuntimeOrSeasons(result.runtimeOrSeasons);

    setAppliedFlash(result.title);
    setSearchQuery('');
    setSearchResults([]);
    setSearchDone(false);
    setFormError(null);
    window.setTimeout(() => setAppliedFlash(null), 2600);
  }

  async function handlePosterFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploadingPoster(true);
    try {
      const { url, error } = await uploadPosterImage(file, entryId);
      if (url) {
        setPosterUrl(url);
      } else {
        setUploadError(error || 'Failed to upload poster.');
      }
    } finally {
      setUploadingPoster(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  function handleStatusSelect(next: WatchStatus) {
    setStatus(next);
    if (next === 'watched' && !dateWatched) {
      setDateWatched(new Date().toISOString().slice(0, 10));
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Please enter a title.');
      return;
    }

    const trimmedPoster = posterUrl.trim();
    if (trimmedPoster.startsWith('data:')) {
      setFormError('Please upload the poster image or use an HTTPS URL.');
      return;
    }

    const parsedYear = releaseYear.trim() ? Number(releaseYear.trim()) : null;
    const validYear =
      parsedYear && !Number.isNaN(parsedYear) && parsedYear >= 1888 && parsedYear <= 2100
        ? parsedYear
        : null;

    const genres = genresText
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);

    const castMembers = castText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    const now = new Date().toISOString();
    const saved: MediaEntry = {
      id: entryId,
      userId: initialEntry?.userId,
      externalId,
      mediaType,
      title: cleanTitle,
      creator: creator.trim(),
      releaseYear: validYear,
      posterUrl: trimmedPoster || null,
      genres,
      runtimeOrSeasons: runtimeOrSeasons.trim(),
      venue: venue.trim(),
      castMembers,
      status,
      rating,
      dateWatched: dateWatched.trim() || null,
      progress: progress.trim(),
      recommendedBy: recommendedBy.trim(),
      favorite,
      notes: notes.trim(),
      wantOrder: initialEntry?.wantOrder ?? null,
      spineStyle: initialEntry?.spineStyle ?? null,
      createdAt: initialEntry?.createdAt || now,
      updatedAt: now,
    };

    onSave(saved);
  }

  return (
    <div
      className="cin-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit Title' : 'Log Title'}
    >
      <form className="cin-modal cin-modal--form" onSubmit={handleSubmit}>
        <div className="cin-modal__header">
          <div className="cin-modal__header-left">
            <span className="cin-overline">
              {isEditing ? 'EDIT ENTRY' : 'LOG NEW TITLE'}
            </span>
          </div>
          <div className="cin-modal__header-actions">
            <button
              type="button"
              className={`cin-icon-btn ${favorite ? 'is-favorite' : ''}`}
              onClick={() => setFavorite((f) => !f)}
              aria-label="Toggle favorite"
              title="Favorite"
            >
              <Star size={16} fill={favorite ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className="cin-icon-btn"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="cin-modal__body cin-form">
          {/* Quick Search & Auto-Fill */}
          <div className="cin-autofill">
            <div className="cin-autofill__top">
              <span className="cin-field-label">QUICK SEARCH & AUTO-FILL</span>
              <div className="cin-autofill__types">
                {(['all', 'movie', 'tv'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`cin-mini-tab ${searchType === t ? 'is-active' : ''}`}
                    onClick={() => setSearchType(t)}
                  >
                    {t === 'all' ? 'All' : t === 'movie' ? 'Movies' : 'TV'}
                  </button>
                ))}
              </div>
            </div>

            <div className="cin-autofill__input-wrap">
              <Search size={14} className="cin-autofill__icon" />
              <input
                type="text"
                className="cin-input cin-input--search"
                placeholder="Search film or series to auto-fill metadata & poster..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus={!isEditing}
              />
              {isSearching && <Loader2 size={14} className="cin-spin cin-autofill__spinner" />}
            </div>

            {appliedFlash && (
              <div className="cin-autofill__flash">
                <Check size={13} /> Auto-filled details for “{appliedFlash}”
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="cin-autofill__results">
                {searchResults.map((res) => (
                  <button
                    key={res.externalId}
                    type="button"
                    className="cin-autofill__item"
                    onClick={() => applySearchResult(res)}
                  >
                    <div className="cin-autofill__thumb">
                      {res.posterUrl ? (
                        <img src={res.posterUrl} alt="" loading="lazy" />
                      ) : (
                        <span className="cin-autofill__thumb-empty">
                          {res.mediaType === 'tv' ? <Tv size={14} /> : <Film size={14} />}
                        </span>
                      )}
                    </div>
                    <div className="cin-autofill__info">
                      <span className="cin-autofill__title">{res.title}</span>
                      <span className="cin-autofill__sub">
                        {res.mediaType === 'tv' ? 'SERIES' : 'FILM'}
                        {res.releaseYear ? ` · ${res.releaseYear}` : ''}
                        {res.creator ? ` · ${res.creator}` : ''}
                      </span>
                    </div>
                    <span className="cin-autofill__use">USE</span>
                  </button>
                ))}
              </div>
            )}

            {searchDone && searchResults.length === 0 && !isSearching && (
              <p className="cin-autofill__empty">
                No matches found — enter details manually below.
              </p>
            )}
          </div>

          {formError && <div className="cin-alert cin-alert--error">{formError}</div>}

          {/* Manual Fields */}
          <div className="cin-form__row cin-form__row--two">
            <div className="cin-field">
              <label className="cin-field-label">TYPE</label>
              <div className="cin-segmented">
                <button
                  type="button"
                  className={`cin-segmented__btn ${mediaType === 'movie' ? 'is-active' : ''}`}
                  onClick={() => setMediaType('movie')}
                >
                  Movie
                </button>
                <button
                  type="button"
                  className={`cin-segmented__btn ${mediaType === 'tv' ? 'is-active' : ''}`}
                  onClick={() => setMediaType('tv')}
                >
                  TV Series
                </button>
                <button
                  type="button"
                  className={`cin-segmented__btn ${mediaType === 'stage' ? 'is-active' : ''}`}
                  onClick={() => setMediaType('stage')}
                >
                  Stage
                </button>
              </div>
            </div>

            <div className="cin-field">
              <label className="cin-field-label">STATUS</label>
              <div className="cin-segmented">
                {STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`cin-segmented__btn ${status === st ? 'is-active' : ''}`}
                    onClick={() => handleStatusSelect(st)}
                  >
                    {STATUS_LABELS[st].replace('Want to Watch', 'Queue')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="cin-field">
            <label className="cin-field-label" htmlFor="cin-title">
              TITLE *
            </label>
            <input
              id="cin-title"
              type="text"
              className="cin-input"
              placeholder="e.g. In the Mood for Love"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="cin-form__row cin-form__row--three">
            <div className="cin-field">
              <label className="cin-field-label" htmlFor="cin-creator">
                {mediaType === 'tv'
                  ? 'CREATOR / NETWORK'
                  : mediaType === 'stage'
                    ? 'PLAYWRIGHT / CREATIVE'
                    : 'DIRECTOR'}
              </label>
              <input
                id="cin-creator"
                type="text"
                className="cin-input"
                placeholder={
                  mediaType === 'tv'
                    ? 'e.g. Dan Erickson'
                    : mediaType === 'stage'
                      ? 'e.g. Oscar Wilde'
                      : 'e.g. Wong Kar-wai'
                }
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
              />
            </div>

            <div className="cin-field">
              <label className="cin-field-label" htmlFor="cin-year">
                YEAR
              </label>
              <input
                id="cin-year"
                type="number"
                min={1888}
                max={2100}
                className="cin-input cin-input--mono"
                placeholder="2024"
                value={releaseYear}
                onChange={(e) => setReleaseYear(e.target.value)}
              />
            </div>

            <div className="cin-field">
              <label className="cin-field-label" htmlFor="cin-runtime">
                {mediaType === 'tv' ? 'SEASONS / RUNTIME' : 'RUNTIME'}
              </label>
              <input
                id="cin-runtime"
                type="text"
                className="cin-input cin-input--mono"
                placeholder={mediaType === 'tv' ? '2 Seasons' : '1h 46m'}
                value={runtimeOrSeasons}
                onChange={(e) => setRuntimeOrSeasons(e.target.value)}
              />
            </div>
          </div>

          {(mediaType === 'stage' || venue || castText) && (
            <div className="cin-form__row cin-form__row--two">
              <div className="cin-field">
                <label className="cin-field-label" htmlFor="cin-venue">
                  THEATER &amp; CITY
                </label>
                <input
                  id="cin-venue"
                  type="text"
                  className="cin-input"
                  placeholder="e.g. National Theatre, London"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                />
              </div>

              <div className="cin-field">
                <label className="cin-field-label" htmlFor="cin-cast">
                  TOP CAST (COMMA SEPARATED)
                </label>
                <input
                  id="cin-cast"
                  type="text"
                  className="cin-input"
                  placeholder="e.g. Ncuti Gatwa, Hugh Skinner, Sharon D. Clarke"
                  value={castText}
                  onChange={(e) => setCastText(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="cin-form__row cin-form__row--two">
            <div className="cin-field">
              <label className="cin-field-label" htmlFor="cin-genres">
                GENRES (COMMA SEPARATED)
              </label>
              <input
                id="cin-genres"
                type="text"
                className="cin-input"
                placeholder="Drama, Thriller, Sci-Fi"
                value={genresText}
                onChange={(e) => setGenresText(e.target.value)}
              />
            </div>

            <div className="cin-field">
              <label className="cin-field-label" htmlFor="cin-rec">
                RECOMMENDED BY / WHERE TO WATCH
              </label>
              <input
                id="cin-rec"
                type="text"
                className="cin-input"
                placeholder="e.g. Criterion Channel · Sam"
                value={recommendedBy}
                onChange={(e) => setRecommendedBy(e.target.value)}
              />
            </div>
          </div>

          <div className="cin-form__row cin-form__row--three">
            <div className="cin-field">
              <label className="cin-field-label">RATING</label>
              <StarRating value={rating} onChange={setRating} size="md" showNumeric />
            </div>

            <div className="cin-field">
              <label className="cin-field-label" htmlFor="cin-date">
                {mediaType === 'stage' ? 'DATE SEEN' : 'DATE WATCHED'}
              </label>
              <input
                id="cin-date"
                type="date"
                className="cin-input cin-input--mono"
                value={dateWatched}
                onChange={(e) => setDateWatched(e.target.value)}
              />
            </div>

            {mediaType === 'tv' && (
              <div className="cin-field">
                <label className="cin-field-label" htmlFor="cin-progress">
                  PROGRESS
                </label>
                <input
                  id="cin-progress"
                  type="text"
                  className="cin-input cin-input--mono"
                  placeholder="S2 · E4"
                  value={progress}
                  onChange={(e) => setProgress(e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Poster URL + Upload */}
          <div className="cin-field">
            <label className="cin-field-label" htmlFor="cin-poster">
              POSTER IMAGE
            </label>
            <div className="cin-poster-input">
              {posterUrl && (
                <div className="cin-poster-input__preview">
                  <img src={posterUrl} alt="Poster preview" />
                </div>
              )}
              <div className="cin-poster-input__controls">
                <input
                  id="cin-poster"
                  type="url"
                  className="cin-input cin-input--mono"
                  placeholder="https://..."
                  value={posterUrl}
                  onChange={(e) => setPosterUrl(e.target.value)}
                />
                <div className="cin-poster-input__actions">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePosterFileChange}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    className="cin-btn cin-btn--secondary"
                    disabled={uploadingPoster}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploadingPoster ? (
                      <>
                        <Loader2 size={13} className="cin-spin" /> Uploading...
                      </>
                    ) : (
                      <>
                        <Upload size={13} /> Upload Custom Poster
                      </>
                    )}
                  </button>
                  {posterUrl && (
                    <button
                      type="button"
                      className="cin-btn cin-btn--ghost"
                      onClick={() => setPosterUrl('')}
                    >
                      Clear
                    </button>
                  )}
                </div>
                {uploadError && <p className="cin-field-error">{uploadError}</p>}
              </div>
            </div>
          </div>

          <div className="cin-field">
            <label className="cin-field-label" htmlFor="cin-notes">
              PERSONAL REVIEW & NOTES
            </label>
            <textarea
              id="cin-notes"
              rows={4}
              className="cin-textarea"
              placeholder="Reflections, cinematography notes, favorite scenes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="cin-modal__footer">
          <button type="button" className="cin-btn cin-btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="cin-btn cin-btn--primary">
            {isEditing ? 'Save Changes' : 'Add to Archive'}
          </button>
        </div>
      </form>
    </div>
  );
};
