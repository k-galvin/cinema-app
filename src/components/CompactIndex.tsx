import React from 'react';
import { Star } from 'lucide-react';
import { STATUS_SHORT, type MediaEntry } from '../types/media';
import { StarRating } from './StarRating';

interface CompactIndexProps {
  entries: MediaEntry[];
  onSelect: (entry: MediaEntry) => void;
  onToggleFavorite: (id: string, e: React.MouseEvent) => void;
}

export const CompactIndex: React.FC<CompactIndexProps> = ({
  entries,
  onSelect,
  onToggleFavorite,
}) => {
  return (
    <div className="cin-index">
      <div className="cin-index__header" aria-hidden="true">
        <span className="cin-index__col-fav" />
        <span className="cin-index__col-title">TITLE</span>
        <span className="cin-index__col-type">TYPE</span>
        <span className="cin-index__col-year">YEAR</span>
        <span className="cin-index__col-creator">DIRECTOR / CREATOR</span>
        <span className="cin-index__col-rating">RATING</span>
        <span className="cin-index__col-date">WATCHED</span>
        <span className="cin-index__col-status">STATUS</span>
      </div>

      <div className="cin-index__body">
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="cin-index__row"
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
            <button
              type="button"
              className={`cin-index__fav ${entry.favorite ? 'is-active' : ''}`}
              onClick={(e) => onToggleFavorite(entry.id, e)}
              aria-label={entry.favorite ? 'Remove favorite' : 'Favorite'}
            >
              <Star size={13} fill={entry.favorite ? 'currentColor' : 'none'} />
            </button>

            <div className="cin-index__title-cell">
              <span className="cin-index__title">{entry.title}</span>
              {entry.mediaType === 'tv' && entry.progress && (
                <span className="cin-index__progress">{entry.progress}</span>
              )}
            </div>

            <span className="cin-index__type">
              {entry.mediaType === 'tv' ? 'SERIES' : 'FILM'}
            </span>

            <span className="cin-index__year">{entry.releaseYear ?? '—'}</span>

            <span className="cin-index__creator">{entry.creator || '—'}</span>

            <div className="cin-index__rating">
              {entry.rating !== null ? (
                <StarRating value={entry.rating} size="sm" showNumeric />
              ) : (
                <span className="cin-index__dash">—</span>
              )}
            </div>

            <span className="cin-index__date">{entry.dateWatched || '—'}</span>

            <span className={`cin-status-badge cin-status-badge--${entry.status}`}>
              {STATUS_SHORT[entry.status]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
