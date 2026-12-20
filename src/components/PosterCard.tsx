import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { MEDIA_TYPE_SHORT, STATUS_SHORT, type MediaEntry } from '../types/media';
import { StarRating } from './StarRating';

interface PosterCardProps {
  entry: MediaEntry;
  onSelect: (entry: MediaEntry) => void;
  onToggleFavorite: (id: string, e: React.MouseEvent) => void;
}

export const PosterCard: React.FC<PosterCardProps> = ({
  entry,
  onSelect,
  onToggleFavorite,
}) => {
  const [imgError, setImgError] = useState(false);
  const showPoster = Boolean(entry.posterUrl && !imgError);

  return (
    <article
      className="cin-card"
      onClick={() => onSelect(entry)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(entry);
        }
      }}
    >
      <div className="cin-card__frame">
        {showPoster ? (
          <img
            src={entry.posterUrl!}
            alt={`${entry.title} poster`}
            className="cin-card__img"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="cin-card__placeholder">
            <div className="cin-card__placeholder-top">
              <span className="cin-card__placeholder-dot" />
              <span className="cin-card__placeholder-year">
                {entry.releaseYear ?? '—'}
              </span>
            </div>
            <div className="cin-card__placeholder-body">
              <span className="cin-card__placeholder-title">{entry.title}</span>
              {entry.creator && (
                <span className="cin-card__placeholder-creator">{entry.creator}</span>
              )}
            </div>
          </div>
        )}

        <div className="cin-card__top-bar">
          <span className="cin-tag cin-tag--type">
            {MEDIA_TYPE_SHORT[entry.mediaType]}
          </span>
          <button
            type="button"
            className={`cin-card__fav ${entry.favorite ? 'is-active' : ''}`}
            onClick={(e) => onToggleFavorite(entry.id, e)}
            aria-label={entry.favorite ? 'Remove from favorites' : 'Add to favorites'}
            title={entry.favorite ? 'Favorited' : 'Mark as favorite'}
          >
            <Star size={13} fill={entry.favorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className="cin-card__bottom-bar">
          <span className={`cin-status-badge cin-status-badge--${entry.status}`}>
            {STATUS_SHORT[entry.status]}
          </span>
          {entry.mediaType === 'tv' && entry.progress && entry.status === 'watching' && (
            <span className="cin-progress-badge">{entry.progress}</span>
          )}
        </div>
      </div>

      <div className="cin-card__meta">
        <h3 className="cin-card__title" title={entry.title}>
          {entry.title}
        </h3>
        <div className="cin-card__sub">
          {(entry.mediaType === 'stage' ? entry.venue || entry.creator : entry.creator) && (
            <span className="cin-card__creator">
              {entry.mediaType === 'stage' ? entry.venue || entry.creator : entry.creator}
            </span>
          )}
          {entry.releaseYear && (
            <span className="cin-card__year">{entry.releaseYear}</span>
          )}
        </div>
        <div className="cin-card__rating-row">
          {entry.rating !== null ? (
            <StarRating value={entry.rating} size="sm" showNumeric />
          ) : (
            <span className="cin-card__unrated">
              {entry.status === 'want' ? 'In queue' : 'Unrated'}
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
