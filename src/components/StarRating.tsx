import React, { useState } from 'react';

interface StarRatingProps {
  value: number | null;
  onChange?: (next: number | null) => void;
  size?: 'sm' | 'md' | 'lg';
  showNumeric?: boolean;
}

const STAR_PATH =
  'M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.51L12 17.16l-5.84 3.07 1.11-6.51-4.72-4.6 6.53-.95L12 2.25z';

export const StarRating: React.FC<StarRatingProps> = ({
  value,
  onChange,
  size = 'md',
  showNumeric = false,
}) => {
  const [hoverValue, setHoverValue] = useState<number | null>(null);
  const interactive = typeof onChange === 'function';
  const displayValue = hoverValue ?? value ?? 0;

  const px = size === 'sm' ? 12 : size === 'lg' ? 20 : 15;

  function handleSelect(next: number) {
    if (!onChange) return;
    if (value === next) {
      onChange(null);
    } else {
      onChange(next);
    }
  }

  return (
    <div
      className={`cin-stars cin-stars--${size} ${interactive ? 'cin-stars--interactive' : ''}`}
      onMouseLeave={() => interactive && setHoverValue(null)}
      aria-label={value ? `Rated ${value} out of 5` : 'Unrated'}
    >
      <div className="cin-stars__row">
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const fillState =
            displayValue >= starIndex
              ? 'full'
              : displayValue >= starIndex - 0.5
                ? 'half'
                : 'empty';

          const clipId = `cin-half-${size}-${starIndex}-${interactive ? 'i' : 'r'}`;

          return (
            <span key={starIndex} className="cin-star" style={{ width: px, height: px }}>
              <svg
                viewBox="0 0 24 24"
                width={px}
                height={px}
                className="cin-star__svg"
                aria-hidden="true"
              >
                {fillState === 'half' && (
                  <defs>
                    <clipPath id={clipId}>
                      <rect x="0" y="0" width="12" height="24" />
                    </clipPath>
                  </defs>
                )}
                <path
                  d={STAR_PATH}
                  fill={fillState === 'full' ? '#0047ab' : 'none'}
                  stroke={fillState === 'empty' ? '#c8c8c8' : '#0047ab'}
                  strokeWidth="1.6"
                  strokeLinejoin="miter"
                />
                {fillState === 'half' && (
                  <path
                    d={STAR_PATH}
                    fill="#0047ab"
                    clipPath={`url(#${clipId})`}
                  />
                )}
              </svg>

              {interactive && (
                <>
                  <button
                    type="button"
                    className="cin-star__hit cin-star__hit--left"
                    title={`${starIndex - 0.5} stars`}
                    aria-label={`Rate ${starIndex - 0.5} stars`}
                    onMouseEnter={() => setHoverValue(starIndex - 0.5)}
                    onClick={() => handleSelect(starIndex - 0.5)}
                  />
                  <button
                    type="button"
                    className="cin-star__hit cin-star__hit--right"
                    title={`${starIndex} stars`}
                    aria-label={`Rate ${starIndex} stars`}
                    onMouseEnter={() => setHoverValue(starIndex)}
                    onClick={() => handleSelect(starIndex)}
                  />
                </>
              )}
            </span>
          );
        })}
      </div>

      {showNumeric && (
        <span className="cin-stars__value">
          {displayValue > 0 ? displayValue.toFixed(1) : '—'}
        </span>
      )}

      {interactive && value !== null && (
        <button
          type="button"
          className="cin-stars__clear"
          onClick={() => onChange?.(null)}
          title="Clear rating"
        >
          Clear
        </button>
      )}
    </div>
  );
};
