import React, { useMemo, useState } from 'react';
import type { MediaEntry } from '../types/media';

interface CinemaStatsViewProps {
  entries: MediaEntry[];
  onSelect: (entry: MediaEntry) => void;
}

interface TooltipState {
  entry: MediaEntry;
  x: number;
  y: number;
}

export function parseRuntimeMinutes(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.includes('season') || trimmed.includes('ep')) return null;
  const m = /(\d+)/.exec(trimmed);
  if (!m) return null;
  const mins = Number(m[1]);
  if (mins < 30 || mins > 360) return null;
  return mins;
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

function hashOffset(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((Math.abs(h) % 1000) / 1000) - 0.5;
}

export const CinemaStatsView: React.FC<CinemaStatsViewProps> = ({ entries, onSelect }) => {
  const [highlightFiveStar, setHighlightFiveStar] = useState(true);
  const [showWantEras, setShowWantEras] = useState(true);
  const [showWantDirectors, setShowWantDirectors] = useState(true);
  const [showWantScatter, setShowWantScatter] = useState(true);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const watchedMovies = useMemo(
    () => entries.filter((e) => e.mediaType === 'movie' && e.status === 'watched'),
    [entries]
  );
  const wantMovies = useMemo(
    () =>
      entries.filter(
        (e) => e.mediaType === 'movie' && (e.status === 'want' || e.status === 'watching')
      ),
    [entries]
  );

  /* ---------------- 1. Film Eras by Decade ---------------- */
  const erasData = useMemo(() => {
    const allYears = [...watchedMovies, ...wantMovies]
      .map((e) => e.releaseYear)
      .filter((y): y is number => typeof y === 'number' && y >= 1900);

    const minDecade = allYears.length ? Math.floor(Math.min(...allYears) / 10) * 10 : 1920;
    const maxDecade = allYears.length ? Math.floor(Math.max(...allYears) / 10) * 10 : 2020;

    const decades: Array<{
      decade: number;
      label: string;
      watched: MediaEntry[];
      want: MediaEntry[];
    }> = [];

    for (let d = minDecade; d <= maxDecade; d += 10) {
      const w = watchedMovies
        .filter((e) => e.releaseYear && Math.floor(e.releaseYear / 10) * 10 === d)
        .sort((a, b) => {
          const fa = (a.rating ?? 0) >= 5 || a.favorite ? 1 : 0;
          const fb = (b.rating ?? 0) >= 5 || b.favorite ? 1 : 0;
          if (fa !== fb) return fb - fa;
          return (a.releaseYear ?? 0) - (b.releaseYear ?? 0);
        });
      const q = wantMovies
        .filter((e) => e.releaseYear && Math.floor(e.releaseYear / 10) * 10 === d)
        .sort((a, b) => (a.releaseYear ?? 0) - (b.releaseYear ?? 0));
      decades.push({
        decade: d,
        label: `${String(d).slice(2)}s`,
        watched: w,
        want: q,
      });
    }

    const maxCount = Math.max(
      1,
      ...decades.map((d) => d.watched.length + (showWantEras ? d.want.length : 0))
    );

    return { decades, maxCount };
  }, [watchedMovies, wantMovies, showWantEras]);

  /* ---------------- 2. Director Deep-Dives (3+ Watched Films) ---------------- */
  const directorTimelines = useMemo(() => {
    const watchedByDir = new Map<string, MediaEntry[]>();
    for (const m of watchedMovies) {
      const key = m.creator.trim();
      if (!key) continue;
      const list = watchedByDir.get(key) ?? [];
      list.push(m);
      watchedByDir.set(key, list);
    }

    const wantByDir = new Map<string, MediaEntry[]>();
    for (const m of wantMovies) {
      const key = m.creator.trim();
      if (!key) continue;
      const list = wantByDir.get(key) ?? [];
      list.push(m);
      wantByDir.set(key, list);
    }

    const rows = Array.from(watchedByDir.entries())
      .filter(([, list]) => list.length >= 3)
      .map(([director, list]) => {
        const watched = [...list]
          .filter((m) => m.releaseYear)
          .sort((a, b) => (a.releaseYear ?? 0) - (b.releaseYear ?? 0));
        const want = (wantByDir.get(director) ?? [])
          .filter((m) => m.releaseYear)
          .sort((a, b) => (a.releaseYear ?? 0) - (b.releaseYear ?? 0));
        const allForSpan = showWantDirectors ? [...watched, ...want] : watched;
        const years = allForSpan.map((m) => m.releaseYear!);
        const fiveStars = watched.filter((m) => (m.rating ?? 0) >= 5 || m.favorite).length;
        return {
          director,
          watched,
          want,
          count: watched.length,
          fiveStars,
          minYr: years.length ? Math.min(...years) : 1960,
          maxYr: years.length ? Math.max(...years) : 2024,
        };
      })
      .sort(
        (a, b) =>
          b.count - a.count ||
          b.fiveStars - a.fiveStars ||
          a.director.localeCompare(b.director)
      );

    const allRowYears = rows.flatMap((r) =>
      [...r.watched, ...(showWantDirectors ? r.want : [])]
        .map((m) => m.releaseYear)
        .filter((y): y is number => typeof y === 'number')
    );
    const minYr = allRowYears.length ? Math.floor(Math.min(...allRowYears) / 10) * 10 : 1930;
    const maxYr = allRowYears.length ? Math.ceil((Math.max(...allRowYears) + 2) / 10) * 10 : 2030;

    return { rows, minYr, maxYr };
  }, [watchedMovies, wantMovies, showWantDirectors]);

  /* ---------------- 3. Runtime vs. Rating (Beeswarm) ---------------- */
  const runtimeByRating = useMemo(() => {
    const buckets: Array<{
      key: string;
      label: string;
      minR: number;
      maxR: number;
      items: Array<{ entry: MediaEntry; mins: number }>;
    }> = [
      { key: '5', label: '5 ★', minR: 4.5, maxR: 5.5, items: [] },
      { key: '4', label: '4 ★', minR: 3.75, maxR: 4.49, items: [] },
      { key: '3', label: '≤ 3.5 ★', minR: 0.5, maxR: 3.74, items: [] },
    ];

    let maxMins = 180;
    for (const m of watchedMovies) {
      const mins = parseRuntimeMinutes(m.runtimeOrSeasons);
      if (!mins || !m.rating) continue;
      if (mins > maxMins) maxMins = mins;
      const bucket = buckets.find((bk) => m.rating! >= bk.minR && m.rating! <= bk.maxR);
      if (bucket) bucket.items.push({ entry: m, mins });
    }

    const axisMin = 60;
    const axisMax = Math.ceil(Math.min(240, maxMins) / 30) * 30;

    return {
      axisMin,
      axisMax,
      buckets: buckets
        .filter((bk) => bk.items.length > 0)
        .map((bk) => ({
          ...bk,
          med: median(bk.items.map((x) => x.mins)),
        })),
    };
  }, [watchedMovies]);

  /* ---------------- 4. Release Year vs. Runtime (Scatter) ---------------- */
  const scatterData = useMemo(() => {
    const watchedPts = watchedMovies
      .map((entry) => {
        const mins = parseRuntimeMinutes(entry.runtimeOrSeasons);
        if (!entry.releaseYear || !mins) return null;
        return { entry, yr: entry.releaseYear, mins };
      })
      .filter((p): p is { entry: MediaEntry; yr: number; mins: number } => p !== null);

    const wantPts = wantMovies
      .map((entry) => {
        const mins = parseRuntimeMinutes(entry.runtimeOrSeasons);
        if (!entry.releaseYear || !mins) return null;
        return { entry, yr: entry.releaseYear, mins };
      })
      .filter((p): p is { entry: MediaEntry; yr: number; mins: number } => p !== null);

    const allPts = showWantScatter ? [...watchedPts, ...wantPts] : watchedPts;
    const minYr = allPts.length ? Math.floor(Math.min(...allPts.map((p) => p.yr)) / 10) * 10 : 1920;
    const maxYr = allPts.length
      ? Math.ceil((Math.max(2026, ...allPts.map((p) => p.yr)) + 2) / 10) * 10
      : 2030;
    const minMins = 60;
    const maxMins = allPts.length
      ? Math.ceil(Math.min(240, Math.max(180, ...allPts.map((p) => p.mins))) / 20) * 20
      : 220;

    return { watchedPts, wantPts, minYr, maxYr, minMins, maxMins };
  }, [watchedMovies, wantMovies, showWantScatter]);

  function showTip(entry: MediaEntry, e: React.MouseEvent) {
    setTooltip({ entry, x: e.clientX, y: e.clientY });
  }

  function moveTip(entry: MediaEntry, e: React.MouseEvent) {
    setTooltip({ entry, x: e.clientX, y: e.clientY });
  }

  function hideTip() {
    setTooltip(null);
  }

  // Decade Dot-Stack SVG geometry
  const eraW = 640;
  const eraH = 380;
  const eraPadL = 22;
  const eraPadR = 16;
  const eraPadT = 26;
  const eraPadB = 34;
  const eraPlotW = eraW - eraPadL - eraPadR;
  const eraPlotH = eraH - eraPadT - eraPadB;
  const eraColW = eraPlotW / Math.max(1, erasData.decades.length);

  // Use 2-column dot stacks per decade so even 50+ film decades stay crisp and readable
  const dotsPerRow = 3;
  const maxStackRows = Math.max(
    1,
    ...erasData.decades.map((d) =>
      Math.ceil((d.watched.length + (showWantEras ? d.want.length : 0)) / dotsPerRow)
    )
  );
  const dotStepY = Math.min(13, (eraPlotH - 12) / Math.max(1, maxStackRows));
  const dotR = Math.min(4.4, Math.max(3.1, dotStepY * 0.36));
  const dotStepX = dotR * 2.55;

  // Director timeline ticks
  const dirTicks: number[] = [];
  for (let y = directorTimelines.minYr; y <= directorTimelines.maxYr; y += 20) {
    dirTicks.push(y);
  }

  // Runtime beeswarm ticks
  const rtTicks: number[] = [];
  for (let m = runtimeByRating.axisMin; m <= runtimeByRating.axisMax; m += 30) {
    rtTicks.push(m);
  }

  // Scatter SVG geometry
  const scW = 640;
  const scH = 360;
  const scPadL = 44;
  const scPadR = 18;
  const scPadT = 16;
  const scPadB = 30;
  const scPlotW = scW - scPadL - scPadR;
  const scPlotH = scH - scPadT - scPadB;

  const scX = (yr: number) =>
    scPadL +
    ((yr - scatterData.minYr) / Math.max(1, scatterData.maxYr - scatterData.minYr)) * scPlotW;
  const scY = (mins: number) =>
    scPadT +
    scPlotH -
    ((Math.min(scatterData.maxMins, Math.max(scatterData.minMins, mins)) - scatterData.minMins) /
      Math.max(1, scatterData.maxMins - scatterData.minMins)) *
      scPlotH;

  const scXTicks: number[] = [];
  for (let y = scatterData.minYr; y <= scatterData.maxYr; y += 20) {
    scXTicks.push(y);
  }
  const scYTicks: number[] = [];
  for (let m = scatterData.minMins; m <= scatterData.maxMins; m += 30) {
    scYTicks.push(m);
  }

  return (
    <div className="cin-stats">
      {/* 1. Film Eras by Decade */}
      <section className="cin-stat-card" aria-label="Film Eras by Decade">
        <div className="cin-stat-header">
          <h2 className="cin-stat-title">Film Eras by Decade</h2>
          <div className="cin-stat-toggles">
            <button
              type="button"
              className={`cin-stat-pill${highlightFiveStar ? ' is-active' : ''}`}
              onClick={() => setHighlightFiveStar((v) => !v)}
              aria-pressed={highlightFiveStar}
            >
              Highlight 5★
            </button>
            {wantMovies.length > 0 && (
              <button
                type="button"
                className={`cin-stat-pill${showWantEras ? ' is-active' : ''}`}
                onClick={() => setShowWantEras((v) => !v)}
                aria-pressed={showWantEras}
              >
                Show Want to Watch
              </button>
            )}
          </div>
        </div>

        <div className="cin-chart-wrap">
          <svg
            viewBox={`0 0 ${eraW} ${eraH}`}
            className="cin-chart-svg"
            role="img"
            aria-label="Dot stack of films by release decade"
          >
            {/* Baseline */}
            <line
              x1={eraPadL}
              y1={eraPadT + eraPlotH}
              x2={eraW - eraPadR}
              y2={eraPadT + eraPlotH}
              className="cin-grid-line"
            />

            {erasData.decades.map((d, colIdx) => {
              const colCenterX = eraPadL + colIdx * eraColW + eraColW / 2;
              const combined: Array<{ entry: MediaEntry; isWant: boolean }> = [
                ...d.watched.map((entry) => ({ entry, isWant: false })),
                ...(showWantEras ? d.want.map((entry) => ({ entry, isWant: true })) : []),
              ];
              const rowsCount = Math.ceil(combined.length / dotsPerRow);
              const topY = eraPadT + eraPlotH - rowsCount * dotStepY - 10;

              return (
                <g key={d.decade}>
                  {combined.length > 0 && (
                    <text
                      x={colCenterX}
                      y={Math.max(14, topY)}
                      textAnchor="middle"
                      className="cin-axis-label"
                    >
                      {combined.length}
                    </text>
                  )}

                  {combined.map(({ entry, isWant }, idx) => {
                    const row = Math.floor(idx / dotsPerRow);
                    const col = idx % dotsPerRow;
                    const rowLen = Math.min(dotsPerRow, combined.length - row * dotsPerRow);
                    const cx = colCenterX + (col - (rowLen - 1) / 2) * dotStepX;
                    const cy = eraPadT + eraPlotH - (row + 0.5) * dotStepY;
                    const isFive = (entry.rating ?? 0) >= 5 || entry.favorite;
                    const cls = isWant
                      ? 'cin-svg-dot cin-svg-dot--want'
                      : highlightFiveStar
                      ? isFive
                        ? 'cin-svg-dot cin-svg-dot--accent'
                        : 'cin-svg-dot cin-svg-dot--muted'
                      : 'cin-svg-dot cin-svg-dot--accent';

                    return (
                      <circle
                        key={entry.id}
                        cx={cx}
                        cy={cy}
                        r={dotR}
                        className={cls}
                        onMouseEnter={(e) => showTip(entry, e)}
                        onMouseMove={(e) => moveTip(entry, e)}
                        onMouseLeave={hideTip}
                        onClick={() => onSelect(entry)}
                      />
                    );
                  })}

                  <text
                    x={colCenterX}
                    y={eraH - 10}
                    textAnchor="middle"
                    className="cin-axis-label"
                  >
                    {d.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="cin-stat-legend">
          {highlightFiveStar && (
            <>
              <span className="cin-legend-item">
                <span className="cin-legend-dot cin-legend-dot--accent" /> 5★ / Favorite
              </span>
              <span className="cin-legend-item">
                <span className="cin-legend-dot cin-legend-dot--muted" /> Other Watched
              </span>
            </>
          )}
          {showWantEras && (
            <span className="cin-legend-item">
              <span className="cin-legend-dot cin-legend-dot--want" /> Want to Watch
            </span>
          )}
        </div>
      </section>

      {/* 2. Director Deep-Dives (3+ Watched Films) */}
      {directorTimelines.rows.length > 0 && (
        <section className="cin-stat-card" aria-label="Director Deep-Dives">
          <div className="cin-stat-header">
            <h2 className="cin-stat-title">Directors You&apos;ve Watched 3+ Times</h2>
            <div className="cin-stat-toggles">
              <button
                type="button"
                className={`cin-stat-pill${showWantDirectors ? ' is-active' : ''}`}
                onClick={() => setShowWantDirectors((v) => !v)}
                aria-pressed={showWantDirectors}
              >
                Show Want to Watch
              </button>
              <span className="cin-stack-count">
                {directorTimelines.rows.length} DIRECTORS
              </span>
            </div>
          </div>

          <div className="cin-dir-timelines">
            <div className="cin-dir-axis-row">
              <span className="cin-dir-name-col" />
              <div className="cin-dir-track-axis">
                {dirTicks.map((yr) => {
                  const pct =
                    ((yr - directorTimelines.minYr) /
                      Math.max(1, directorTimelines.maxYr - directorTimelines.minYr)) *
                    100;
                  return (
                    <span
                      key={yr}
                      className="cin-dir-axis-tick"
                      style={{ left: `${pct}%` }}
                    >
                      {yr}
                    </span>
                  );
                })}
              </div>
              <span className="cin-dir-count-col" />
            </div>

            {directorTimelines.rows.map((row) => {
              const spanRange = Math.max(1, directorTimelines.maxYr - directorTimelines.minYr);
              const leftPct = ((row.minYr - directorTimelines.minYr) / spanRange) * 100;
              const rightPct = ((row.maxYr - directorTimelines.minYr) / spanRange) * 100;

              return (
                <div key={row.director} className="cin-dir-row">
                  <span className="cin-dir-name-col">{row.director}</span>
                  <div className="cin-dir-track">
                    <span className="cin-dir-rail" aria-hidden="true" />
                    {rightPct > leftPct + 0.3 && (
                      <span
                        className="cin-dir-span"
                        style={{ left: `${leftPct}%`, width: `${rightPct - leftPct}%` }}
                        aria-hidden="true"
                      />
                    )}
                    {row.watched.map((entry) => {
                      const pct = ((entry.releaseYear! - directorTimelines.minYr) / spanRange) * 100;
                      const isFive = (entry.rating ?? 0) >= 5 || entry.favorite;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className={`cin-dir-dot${isFive ? ' cin-dir-dot--accent' : ''}`}
                          style={{ left: `${pct}%` }}
                          aria-label={`${entry.title} (${entry.releaseYear})`}
                          onMouseEnter={(e) => showTip(entry, e)}
                          onMouseMove={(e) => moveTip(entry, e)}
                          onMouseLeave={hideTip}
                          onClick={() => onSelect(entry)}
                        />
                      );
                    })}
                    {showWantDirectors &&
                      row.want.map((entry) => {
                        const pct =
                          ((entry.releaseYear! - directorTimelines.minYr) / spanRange) * 100;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            className="cin-dir-dot cin-dir-dot--want"
                            style={{ left: `${pct}%` }}
                            aria-label={`${entry.title} (${entry.releaseYear}, Want to Watch)`}
                            onMouseEnter={(e) => showTip(entry, e)}
                            onMouseMove={(e) => moveTip(entry, e)}
                            onMouseLeave={hideTip}
                            onClick={() => onSelect(entry)}
                          />
                        );
                      })}
                  </div>
                  <span className="cin-dir-count-col">{row.count}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Runtime vs. Rating (Beeswarm) */}
      {runtimeByRating.buckets.length > 0 && (
        <section className="cin-stat-card" aria-label="Runtime vs. Rating">
          <div className="cin-stat-header">
            <h2 className="cin-stat-title">Runtime vs. Rating</h2>
          </div>

          <div className="cin-runtime-chart">
            {runtimeByRating.buckets.map((bucket) => {
              const span = Math.max(1, runtimeByRating.axisMax - runtimeByRating.axisMin);
              const medPct = bucket.med
                ? Math.min(100, Math.max(0, ((bucket.med - runtimeByRating.axisMin) / span) * 100))
                : null;
              return (
                <div key={bucket.key} className="cin-runtime-row">
                  <div className="cin-runtime-label-col">
                    <span className="cin-runtime-rating">{bucket.label}</span>
                    {bucket.med && (
                      <span className="cin-runtime-med">MED {bucket.med}M</span>
                    )}
                  </div>

                  <div className="cin-runtime-track">
                    <span className="cin-runtime-midline" aria-hidden="true" />
                    {medPct !== null && (
                      <span
                        className="cin-runtime-median-tick"
                        style={{ left: `${medPct}%` }}
                        title={`Median: ${bucket.med} min`}
                        aria-hidden="true"
                      />
                    )}
                    {bucket.items.map(({ entry, mins }) => {
                      const pct = Math.min(
                        99,
                        Math.max(1, ((mins - runtimeByRating.axisMin) / span) * 100)
                      );
                      const jitterY = hashOffset(entry.id) * 26;
                      const isFive = bucket.key === '5';
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          className={`cin-runtime-dot${isFive ? ' cin-runtime-dot--accent' : ''}`}
                          style={{
                            left: `${pct}%`,
                            top: `calc(50% + ${jitterY.toFixed(1)}px)`,
                          }}
                          aria-label={`${entry.title} (${mins} min)`}
                          onMouseEnter={(e) => showTip(entry, e)}
                          onMouseMove={(e) => moveTip(entry, e)}
                          onMouseLeave={hideTip}
                          onClick={() => onSelect(entry)}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div className="cin-runtime-axis-row">
              <span className="cin-runtime-label-col" />
              <div className="cin-runtime-axis">
                {rtTicks.map((m) => {
                  const pct =
                    ((m - runtimeByRating.axisMin) /
                      Math.max(1, runtimeByRating.axisMax - runtimeByRating.axisMin)) *
                    100;
                  return (
                    <span
                      key={m}
                      className="cin-runtime-axis-tick"
                      style={{ left: `${pct}%` }}
                    >
                      {m}m
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Release Year vs. Runtime (Scatter) */}
      <section className="cin-stat-card" aria-label="Release Year vs. Runtime">
        <div className="cin-stat-header">
          <h2 className="cin-stat-title">Release Year vs. Runtime</h2>
          <div className="cin-stat-toggles">
            {wantMovies.length > 0 && (
              <button
                type="button"
                className={`cin-stat-pill${showWantScatter ? ' is-active' : ''}`}
                onClick={() => setShowWantScatter((v) => !v)}
                aria-pressed={showWantScatter}
              >
                Show Want to Watch
              </button>
            )}
          </div>
        </div>

        <div className="cin-chart-wrap">
          <svg
            viewBox={`0 0 ${scW} ${scH}`}
            className="cin-chart-svg"
            role="img"
            aria-label="Scatter plot of film release year against runtime in minutes"
          >
            {scYTicks.map((mins) => {
              const y = scY(mins);
              return (
                <g key={mins}>
                  <line x1={scPadL} y1={y} x2={scPadL + scPlotW} y2={y} className="cin-grid-line" />
                  <text x={scPadL - 10} y={y + 3} textAnchor="end" className="cin-axis-label">
                    {mins}m
                  </text>
                </g>
              );
            })}

            {scXTicks.map((yr) => {
              const x = scX(yr);
              return (
                <g key={yr}>
                  <line
                    x1={x}
                    y1={scPadT}
                    x2={x}
                    y2={scPadT + scPlotH}
                    className="cin-grid-line cin-grid-line--v"
                  />
                  <text x={x} y={scH - 8} textAnchor="middle" className="cin-axis-label">
                    {yr}
                  </text>
                </g>
              );
            })}

            {scatterData.watchedPts.map(({ entry, yr, mins }) => {
              const isFive = (entry.rating ?? 0) >= 5 || entry.favorite;
              const cls = highlightFiveStar
                ? isFive
                  ? 'cin-svg-dot cin-svg-dot--accent'
                  : 'cin-svg-dot cin-svg-dot--muted'
                : 'cin-svg-dot cin-svg-dot--accent';
              return (
                <circle
                  key={entry.id}
                  cx={scX(yr)}
                  cy={scY(mins)}
                  r={4.2}
                  className={cls}
                  onMouseEnter={(e) => showTip(entry, e)}
                  onMouseMove={(e) => moveTip(entry, e)}
                  onMouseLeave={hideTip}
                  onClick={() => onSelect(entry)}
                />
              );
            })}

            {showWantScatter &&
              scatterData.wantPts.map(({ entry, yr, mins }) => (
                <circle
                  key={entry.id}
                  cx={scX(yr)}
                  cy={scY(mins)}
                  r={4.2}
                  className="cin-svg-dot cin-svg-dot--want"
                  onMouseEnter={(e) => showTip(entry, e)}
                  onMouseMove={(e) => moveTip(entry, e)}
                  onMouseLeave={hideTip}
                  onClick={() => onSelect(entry)}
                />
              ))}
          </svg>
        </div>

        <div className="cin-stat-legend">
          <span className="cin-legend-item">
            <span className="cin-legend-dot cin-legend-dot--accent" /> 5★ / Favorite
          </span>
          <span className="cin-legend-item">
            <span className="cin-legend-dot cin-legend-dot--muted" /> Other Watched
          </span>
          {showWantScatter && (
            <span className="cin-legend-item">
              <span className="cin-legend-dot cin-legend-dot--want" /> Want to Watch
            </span>
          )}
        </div>
      </section>

      {/* Floating Editorial Poster Tooltip */}
      {tooltip && (
        <div
          className="cin-stat-tooltip"
          style={{
            left: `${Math.min(window.innerWidth - 260, Math.max(16, tooltip.x + 16))}px`,
            top: `${Math.max(16, tooltip.y - 24)}px`,
          }}
          role="tooltip"
        >
          <div className="cin-stat-tooltip-poster">
            {tooltip.entry.posterUrl ? (
              <img src={tooltip.entry.posterUrl} alt={tooltip.entry.title} />
            ) : (
              <span className="cin-stat-tooltip-fallback">{tooltip.entry.title.slice(0, 1)}</span>
            )}
          </div>
          <div className="cin-stat-tooltip-body">
            <div className="cin-stat-tooltip-title">{tooltip.entry.title}</div>
            {tooltip.entry.creator && (
              <div className="cin-stat-tooltip-creator">{tooltip.entry.creator}</div>
            )}
            <div className="cin-stat-tooltip-meta">
              {tooltip.entry.releaseYear ? <span>{tooltip.entry.releaseYear}</span> : null}
              {tooltip.entry.runtimeOrSeasons ? (
                <span>{tooltip.entry.runtimeOrSeasons}</span>
              ) : null}
              {tooltip.entry.rating ? <span>★ {tooltip.entry.rating}</span> : null}
            </div>
            {tooltip.entry.status === 'want' ? (
              <div className="cin-stat-tooltip-status cin-stat-tooltip-status--accent">
                Want to Watch
              </div>
            ) : tooltip.entry.status === 'watching' ? (
              <div className="cin-stat-tooltip-status cin-stat-tooltip-status--accent">
                Watching
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
