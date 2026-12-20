import React, { useState, useEffect } from 'react';
import { X, Star, Pencil, Trash2, Calendar, Tv, Compass, MapPin, Users } from 'lucide-react';
import { MEDIA_TYPE_SHORT, STATUS_LABELS, type MediaEntry, type WatchStatus } from '../types/media';
import { StarRating } from './StarRating';

interface MediaDetailModalProps {
  entry: MediaEntry;
  onClose: () => void;
  onUpdate: (updated: MediaEntry) => void;
  onEdit: (entry: MediaEntry) => void;
  onDelete: (id: string) => void;
}

const STATUSES: WatchStatus[] = ['want', 'watching', 'watched'];

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
  entry,
  onClose,
  onUpdate,
  onEdit,
  onDelete,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [progressDraft, setProgressDraft] = useState(entry.progress);

  useEffect(() => {
    setProgressDraft(entry.progress);
    setImgError(false);
    setConfirmDelete(false);
  }, [entry.id, entry.progress, entry.posterUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function patch(partial: Partial<MediaEntry>) {
    onUpdate({
      ...entry,
      ...partial,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleStatusChange(nextStatus: WatchStatus) {
    const today = new Date().toISOString().slice(0, 10);
    patch({
      status: nextStatus,
      dateWatched:
        nextStatus === 'watched' && !entry.dateWatched ? today : entry.dateWatched,
    });
  }

  function commitProgress() {
    if (progressDraft.trim() !== entry.progress) {
      patch({ progress: progressDraft.trim() });
    }
  }

  const showPoster = Boolean(entry.posterUrl && !imgError);

  return (
    <div
      className="cin-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={entry.title}
    >
      <div className="cin-modal cin-modal--detail">
        <div className="cin-modal__header">
          <div className="cin-modal__header-left">
            <span className="cin-overline">
              {MEDIA_TYPE_SHORT[entry.mediaType]}
              {entry.releaseYear ? ` // ${entry.releaseYear}` : ''}
            </span>
          </div>
          <div className="cin-modal__header-actions">
            <button
              type="button"
              className={`cin-icon-btn ${entry.favorite ? 'is-favorite' : ''}`}
              onClick={() => patch({ favorite: !entry.favorite })}
              aria-label={entry.favorite ? 'Remove favorite' : 'Favorite'}
              title="Favorite"
            >
              <Star size={16} fill={entry.favorite ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className="cin-icon-btn"
              onClick={() => onEdit(entry)}
              aria-label="Edit entry"
              title="Edit"
            >
              <Pencil size={15} />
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

        <div className="cin-modal__body cin-detail">
          <div className="cin-detail__top">
            <div className="cin-detail__poster">
              {showPoster ? (
                <img
                  src={entry.posterUrl!}
                  alt={`${entry.title} poster`}
                  onError={() => setImgError(true)}
                />
              ) : (
                <div className="cin-detail__poster-fallback">
                  <span className="cin-detail__poster-dot" />
                  <span className="cin-detail__poster-title">{entry.title}</span>
                  {entry.releaseYear && (
                    <span className="cin-detail__poster-year">{entry.releaseYear}</span>
                  )}
                </div>
              )}
            </div>

            <div className="cin-detail__summary">
              <h2 className="cin-detail__title">{entry.title}</h2>
              {entry.creator && (
                <p className="cin-detail__creator">
                  {entry.mediaType === 'tv'
                    ? 'Created by '
                    : entry.mediaType === 'stage'
                      ? 'By '
                      : 'Directed by '}
                  <span>{entry.creator}</span>
                </p>
              )}

              <div className="cin-detail__facts">
                {entry.releaseYear && (
                  <span className="cin-mono-pill">{entry.releaseYear}</span>
                )}
                {entry.runtimeOrSeasons && (
                  <span className="cin-mono-pill">{entry.runtimeOrSeasons}</span>
                )}
                {entry.genres.map((g) => (
                  <span key={g} className="cin-genre-pill">
                    {g}
                  </span>
                ))}
              </div>

              <div className="cin-detail__block">
                <label className="cin-field-label">STATUS</label>
                <div className="cin-segmented">
                  {STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`cin-segmented__btn ${entry.status === st ? 'is-active' : ''}`}
                      onClick={() => handleStatusChange(st)}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cin-detail__block">
                <label className="cin-field-label">RATING</label>
                <StarRating
                  value={entry.rating}
                  onChange={(next) => patch({ rating: next })}
                  size="lg"
                  showNumeric
                />
              </div>
            </div>
          </div>

          <div className="cin-detail__grid">
            {entry.venue && (
              <div className="cin-detail__cell">
                <span className="cin-field-label">
                  <MapPin size={12} /> THEATER &amp; CITY
                </span>
                <p className="cin-detail__value">{entry.venue}</p>
              </div>
            )}

            {entry.castMembers && entry.castMembers.length > 0 && (
              <div className="cin-detail__cell">
                <span className="cin-field-label">
                  <Users size={12} /> FEATURING
                </span>
                <p className="cin-detail__value">{entry.castMembers.join(' · ')}</p>
              </div>
            )}

            <div className="cin-detail__cell">
              <label className="cin-field-label" htmlFor="cin-detail-date">
                <Calendar size={12} /> {entry.mediaType === 'stage' ? 'DATE SEEN' : 'DATE WATCHED'}
              </label>
              <input
                id="cin-detail-date"
                type="date"
                className="cin-input cin-input--mono"
                value={entry.dateWatched || ''}
                onChange={(e) => patch({ dateWatched: e.target.value || null })}
              />
            </div>

            {(entry.mediaType === 'tv' || entry.progress) && (
              <div className="cin-detail__cell">
                <label className="cin-field-label" htmlFor="cin-detail-progress">
                  <Tv size={12} /> PROGRESS
                </label>
                <input
                  id="cin-detail-progress"
                  type="text"
                  className="cin-input cin-input--mono"
                  placeholder="e.g. S2 · E4"
                  value={progressDraft}
                  onChange={(e) => setProgressDraft(e.target.value)}
                  onBlur={commitProgress}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                />
              </div>
            )}

            {entry.recommendedBy && (
              <div className="cin-detail__cell cin-detail__cell--wide">
                <span className="cin-field-label">
                  <Compass size={12} /> RECOMMENDED BY / WHERE TO WATCH
                </span>
                <p className="cin-detail__value">{entry.recommendedBy}</p>
              </div>
            )}
          </div>

          <div className="cin-detail__notes-section">
            <span className="cin-field-label">PERSONAL NOTES & REVIEW</span>
            {entry.notes ? (
              <p className="cin-detail__notes">{entry.notes}</p>
            ) : (
              <p className="cin-detail__notes cin-detail__notes--empty">
                No notes recorded yet. Click Edit to add reflections.
              </p>
            )}
          </div>
        </div>

        <div className="cin-modal__footer">
          {confirmDelete ? (
            <div className="cin-confirm-delete">
              <span className="cin-confirm-delete__text">Remove this title?</span>
              <button
                type="button"
                className="cin-btn cin-btn--danger"
                onClick={() => onDelete(entry.id)}
              >
                Confirm Delete
              </button>
              <button
                type="button"
                className="cin-btn cin-btn--ghost"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="cin-btn cin-btn--ghost-danger"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} /> Delete
            </button>
          )}

          <button
            type="button"
            className="cin-btn cin-btn--primary"
            onClick={() => onEdit(entry)}
          >
            <Pencil size={14} /> Edit Entry
          </button>
        </div>
      </div>
    </div>
  );
};
