import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpToLine, GripVertical } from 'lucide-react';
import type { MediaEntry } from '../types/media';

interface CinemaStackViewProps {
  watchingEntries?: MediaEntry[];
  entries: MediaEntry[];
  onReorder: (orderedIds: string[]) => void;
  onSelect: (entry: MediaEntry) => void;
}

interface PendingDrag {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  startScrollY: number;
  currentY: number;
  sourceIndex: number;
  targetIndex: number;
  activated: boolean;
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getCaseGeometry(entry: MediaEntry): { widthPx: number; offsetPx: number } {
  const h = hashId(entry.id);
  // Blu-ray / Criterion cases have near-uniform physical width with subtle organic stack offset
  const widthPx = 508 + (h % 36); // 508px .. 543px
  const offsetPx = ((Math.floor(h / 37) % 17) - 8); // -8px .. +8px
  return { widthPx, offsetPx };
}

function getFallbackColors(entry: MediaEntry): { bg: string; text: string; accent: string } {
  if (entry.spineStyle?.bg && entry.spineStyle?.text) {
    return {
      bg: entry.spineStyle.bg,
      text: entry.spineStyle.text,
      accent: entry.spineStyle.accent || entry.spineStyle.text,
    };
  }
  const palettes = [
    { bg: '#1b1f26', text: '#f4f0e8', accent: '#c9a96e' },
    { bg: '#f2ece1', text: '#1a1a1a', accent: '#0047ab' },
    { bg: '#263547', text: '#f4f0e8', accent: '#a8c2dc' },
    { bg: '#3e2729', text: '#f6efe4', accent: '#d8b482' },
    { bg: '#29382f', text: '#f4f0e6', accent: '#c5b88a' },
  ];
  return palettes[hashId(entry.id) % palettes.length];
}

export const CinemaStackView: React.FC<CinemaStackViewProps> = ({
  watchingEntries = [],
  entries,
  onReorder,
  onSelect,
}) => {
  const listRef = useRef<HTMLOListElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const dragRef = useRef<PendingDrag | null>(null);
  const suppressClickIdRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const announceTimerRef = useRef<number | null>(null);

  const allStackEntries = useMemo(
    () => [...watchingEntries, ...entries],
    [watchingEntries, entries]
  );

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragTranslateY, setDragTranslateY] = useState<number>(0);
  const [activeId, setActiveId] = useState<string | null>(allStackEntries[0]?.id ?? null);
  const [liveMessage, setLiveMessage] = useState<string>('');

  useEffect(() => {
    if (allStackEntries.length === 0) {
      setActiveId(null);
      return;
    }
    if (!activeId || !allStackEntries.some((item) => item.id === activeId)) {
      setActiveId(allStackEntries[0].id);
    }
  }, [allStackEntries, activeId]);

  const announce = useCallback((message: string) => {
    if (announceTimerRef.current !== null) {
      window.clearTimeout(announceTimerRef.current);
    }
    setLiveMessage('');
    announceTimerRef.current = window.setTimeout(() => {
      setLiveMessage(message);
    }, 80);
  }, []);

  const clearDropMarker = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    list.removeAttribute('data-drop');
    list.style.removeProperty('--drop-x');
    list.style.removeProperty('--drop-y');
    list.style.removeProperty('--drop-w');
  }, []);

  const updateDropMarker = useCallback(
    (sourceIndex: number, targetIndex: number) => {
      const list = listRef.current;
      if (!list) return;

      if (targetIndex === sourceIndex || targetIndex === sourceIndex + 1) {
        clearDropMarker();
        return;
      }

      const children = entries
        .map((item) => itemRefs.current.get(item.id))
        .filter((el): el is HTMLLIElement => !!el);
      if (children.length === 0) {
        clearDropMarker();
        return;
      }

      const listRect = list.getBoundingClientRect();
      let y: number;
      if (targetIndex <= 0) {
        y = children[0].getBoundingClientRect().top - 2;
      } else if (targetIndex >= children.length) {
        y = children[children.length - 1].getBoundingClientRect().bottom + 2;
      } else {
        const prevRect = children[targetIndex - 1].getBoundingClientRect();
        const nextRect = children[targetIndex].getBoundingClientRect();
        y = (prevRect.bottom + nextRect.top) / 2;
      }

      list.setAttribute('data-drop', 'true');
      list.style.setProperty('--drop-x', `${Math.round(listRect.left + 44)}px`);
      list.style.setProperty('--drop-y', `${Math.round(y)}px`);
      list.style.setProperty('--drop-w', `${Math.round(listRect.width - 88)}px`);
    },
    [entries, clearDropMarker]
  );

  const computeTargetIndex = useCallback(
    (clientY: number): number => {
      const list = listRef.current;
      if (!list) return 0;
      const listRect = list.getBoundingClientRect();
      const pointerInList = clientY - listRect.top;

      let target = entries.length;
      for (let i = 0; i < entries.length; i += 1) {
        const el = itemRefs.current.get(entries[i].id);
        if (!el) continue;
        const midpoint = el.offsetTop + el.offsetHeight / 2;
        if (pointerInList < midpoint) {
          target = i;
          break;
        }
      }
      return target;
    },
    [entries]
  );

  const captureRects = useCallback((): Map<string, DOMRect> => {
    const map = new Map<string, DOMRect>();
    for (const item of entries) {
      const el = itemRefs.current.get(item.id);
      if (el) {
        el.getAnimations().forEach((a) => a.finish());
        map.set(item.id, el.getBoundingClientRect());
      }
    }
    return map;
  }, [entries]);

  const animateFlip = useCallback((beforeRects: Map<string, DOMRect>) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    requestAnimationFrame(() => {
      beforeRects.forEach((oldRect, id) => {
        const el = itemRefs.current.get(id);
        if (!el) return;
        const newRect = el.getBoundingClientRect();
        const dx = oldRect.left - newRect.left;
        const dy = oldRect.top - newRect.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        el.animate(
          [
            { translate: `${dx}px ${dy}px` },
            { translate: '0px 0px' },
          ],
          {
            duration: 240,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }
        );
      });
    });
  }, []);

  const commitMove = useCallback(
    (fromIndex: number, toInsertIndex: number) => {
      if (fromIndex < 0 || fromIndex >= entries.length) return;
      const adjustedIndex = toInsertIndex > fromIndex ? toInsertIndex - 1 : toInsertIndex;
      if (adjustedIndex === fromIndex) return;

      const beforeRects = captureRects();
      const next = [...entries];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(adjustedIndex, 0, moved);

      onReorder(next.map((item) => item.id));
      setActiveId(moved.id);
      animateFlip(beforeRects);
      announce(`Moved ${moved.title} to position ${adjustedIndex + 1} of ${entries.length}.`);
    },
    [entries, captureRects, onReorder, animateFlip, announce]
  );

  const stopAutoScroll = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const endDrag = useCallback(
    (commit: boolean) => {
      const state = dragRef.current;
      if (!state) return;

      stopAutoScroll();
      clearDropMarker();
      document.documentElement.classList.remove('cin-is-dragging');

      const { id, sourceIndex, targetIndex, activated } = state;
      dragRef.current = null;
      setDraggingId(null);
      setDragTranslateY(0);

      if (activated) {
        suppressClickIdRef.current = id;
        window.setTimeout(() => {
          if (suppressClickIdRef.current === id) {
            suppressClickIdRef.current = null;
          }
        }, 120);

        if (commit) {
          commitMove(sourceIndex, targetIndex);
        } else {
          const item = entries[sourceIndex];
          if (item) announce(`Cancelled reordering ${item.title}.`);
          setActiveId(id);
        }
      }
    },
    [entries, clearDropMarker, commitMove, stopAutoScroll, announce]
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state || e.pointerId !== state.pointerId) return;

      if (!state.activated) {
        const dist = Math.hypot(e.clientX - state.startX, e.clientY - state.startY);
        if (dist < 6) return;
        state.activated = true;
        document.documentElement.classList.add('cin-is-dragging');
        setDraggingId(state.id);
        setActiveId(state.id);
      }

      state.currentY = e.clientY;
      const scrollDelta = window.scrollY - state.startScrollY;
      setDragTranslateY(e.clientY - state.startY + scrollDelta);

      const nextTarget = computeTargetIndex(e.clientY);
      state.targetIndex = nextTarget;
      updateDropMarker(state.sourceIndex, nextTarget);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state || e.pointerId !== state.pointerId) return;
      endDrag(true);
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const state = dragRef.current;
      if (!state || e.pointerId !== state.pointerId) return;
      endDrag(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current?.activated) {
        e.preventDefault();
        endDrag(false);
      }
    };

    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointercancel', handlePointerCancel);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerCancel);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [computeTargetIndex, updateDropMarker, endDrag]);

  useEffect(() => {
    if (!draggingId) return;

    let lastTime = performance.now();
    const tick = (now: number) => {
      const state = dragRef.current;
      if (!state || !state.activated) return;
      const dt = Math.min(48, now - lastTime) / 1000;
      lastTime = now;

      const edgeZone = Math.min(84, window.innerHeight * 0.16);
      let velocity = 0;
      if (state.currentY < edgeZone) {
        const ratio = Math.min(1.5, (edgeZone - state.currentY) / edgeZone);
        velocity = -420 * ratio;
      } else if (state.currentY > window.innerHeight - edgeZone) {
        const ratio = Math.min(1.5, (state.currentY - (window.innerHeight - edgeZone)) / edgeZone);
        velocity = 420 * ratio;
      }

      if (velocity !== 0) {
        const prevScroll = window.scrollY;
        window.scrollBy(0, velocity * dt);
        if (window.scrollY !== prevScroll) {
          const scrollDelta = window.scrollY - state.startScrollY;
          setDragTranslateY(state.currentY - state.startY + scrollDelta);
          const nextTarget = computeTargetIndex(state.currentY);
          state.targetIndex = nextTarget;
          updateDropMarker(state.sourceIndex, nextTarget);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return stopAutoScroll;
  }, [draggingId, computeTargetIndex, updateDropMarker, stopAutoScroll]);

  function startDrag(
    e: React.PointerEvent<HTMLElement>,
    entry: MediaEntry,
    index: number,
    immediate: boolean
  ) {
    if (e.button !== 0 || dragRef.current) return;
    if (immediate) {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unavailable
      }
      document.documentElement.classList.add('cin-is-dragging');
      setDraggingId(entry.id);
      setDragTranslateY(0);
      setActiveId(entry.id);
    }

    dragRef.current = {
      id: entry.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScrollY: window.scrollY,
      currentY: e.clientY,
      sourceIndex: index,
      targetIndex: index,
      activated: immediate,
    };
  }

  function handleStepMove(index: number, delta: -1 | 1, e: React.MouseEvent) {
    e.stopPropagation();
    const target = index + delta;
    if (target < 0 || target >= entries.length) return;
    const insertIndex = delta === 1 ? index + 2 : index - 1;
    commitMove(index, insertIndex);
  }

  function handleMoveToTop(index: number) {
    if (index <= 0) return;
    commitMove(index, 0);
  }

  function handleHandleKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    if (e.key === 'ArrowUp' && index > 0) {
      e.preventDefault();
      commitMove(index, index - 1);
    } else if (e.key === 'ArrowDown' && index < entries.length - 1) {
      e.preventDefault();
      commitMove(index, index + 2);
    }
  }

  const activeEntry = allStackEntries.find((item) => item.id === activeId) ?? allStackEntries[0] ?? null;
  const activeIsWatching = activeEntry?.status === 'watching';
  const activeWantIndex =
    activeEntry && !activeIsWatching ? entries.findIndex((item) => item.id === activeEntry.id) : -1;
  const totalCount = allStackEntries.length;

  function renderSpineNode(entry: MediaEntry, draggable: boolean, index: number) {
    const geo = getCaseGeometry(entry);
    const imageUrl = entry.spineStyle?.image_url;
    const fallback = getFallbackColors(entry);

    return (
      <div
        className="cin-spine-slot"
        style={{ '--spine-offset': `${geo.offsetPx}px` } as React.CSSProperties}
      >
        <div
          role="button"
          tabIndex={0}
          className={
            imageUrl
              ? `cin-spine cin-spine--illustrated${draggable ? ' cin-spine--draggable' : ''}`
              : `cin-spine${draggable ? ' cin-spine--draggable' : ''}`
          }
          style={
            imageUrl
              ? ({ maxWidth: `${geo.widthPx}px` } as React.CSSProperties)
              : ({
                  '--spine-bg': fallback.bg,
                  '--spine-text': fallback.text,
                  '--spine-accent': fallback.accent,
                  maxWidth: `${geo.widthPx}px`,
                } as React.CSSProperties)
          }
          onPointerDown={draggable ? (e) => startDrag(e, entry, index, false) : undefined}
          onClick={() => {
            if (suppressClickIdRef.current === entry.id) return;
            onSelect(entry);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(entry);
            }
          }}
          aria-label={`Open ${entry.title}${entry.creator ? ` directed by ${entry.creator}` : ''}`}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={`${entry.title}${entry.creator ? ` — ${entry.creator}` : ''}`}
              className="cin-spine-img"
              draggable={false}
            />
          ) : (
            <>
              <div className="cin-spine-content">
                {entry.creator && <span className="cin-spine-creator">{entry.creator}</span>}
                <span className="cin-spine-title">{entry.title}</span>
              </div>
              {entry.releaseYear && (
                <span className="cin-spine-year">{entry.releaseYear}</span>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <section className="cin-stack-layout" aria-label="Watch queue stack">
      <p className="cin-visually-hidden" role="status" aria-live="polite">
        {liveMessage}
      </p>

      {/* Left: Physical Blu-ray / Criterion Stack */}
      <div className="cin-stack-column">
        <div className="cin-stack-header">
          <div className="cin-stack-header-left">
            <span className="cin-stack-overline cin-stack-overline--accent">
              {watchingEntries.length > 0
                ? 'WATCHING & UP NEXT · TOP OF STACK'
                : 'NEXT TO WATCH · TOP OF STACK'}
            </span>
            <span className="cin-stack-hint">
              Drag any spine to reorder · click to open details
            </span>
          </div>
          <span className="cin-stack-count">
            {totalCount} {totalCount === 1 ? 'TITLE' : 'TITLES'}
          </span>
        </div>

        {/* Currently Watching pinned at top */}
        {watchingEntries.length > 0 && (
          <ul className="cin-stack-watching-list" aria-label="Currently watching">
            {watchingEntries.map((entry) => {
              const isActive = activeEntry?.id === entry.id;
              return (
                <li
                  key={entry.id}
                  className={`cin-stack-row cin-stack-row--watching${
                    isActive ? ' cin-stack-row--active' : ''
                  }`}
                  onMouseEnter={() => {
                    if (!dragRef.current?.activated) setActiveId(entry.id);
                  }}
                  onFocusCapture={() => {
                    if (!dragRef.current?.activated) setActiveId(entry.id);
                  }}
                >
                  <div className="cin-stack-rail">
                    <span className="cin-stack-now-badge" title="Currently Watching">
                      NOW
                    </span>
                  </div>

                  {renderSpineNode(entry, false, -1)}

                  <div className="cin-stack-watching-tag" aria-hidden="true">
                    <span className="cin-watching-dot" />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Reorderable Want to Watch stack */}
        <ol ref={listRef} className="cin-stack-list">
          {entries.map((entry, index) => {
            const isDragging = draggingId === entry.id;
            const isActive = activeEntry?.id === entry.id;

            return (
              <li
                key={entry.id}
                ref={(el) => {
                  if (el) itemRefs.current.set(entry.id, el);
                  else itemRefs.current.delete(entry.id);
                }}
                className={`cin-stack-row${isDragging ? ' cin-stack-row--dragging' : ''}${
                  isActive ? ' cin-stack-row--active' : ''
                }`}
                style={isDragging ? { translate: `0px ${dragTranslateY}px` } : undefined}
                onMouseEnter={() => {
                  if (!dragRef.current?.activated) setActiveId(entry.id);
                }}
                onFocusCapture={() => {
                  if (!dragRef.current?.activated) setActiveId(entry.id);
                }}
              >
                <div className="cin-stack-rail">
                  <button
                    type="button"
                    className="cin-stack-handle"
                    aria-label={`Reorder ${entry.title}, position ${index + 1} of ${entries.length}. Press Up or Down arrow to move.`}
                    onPointerDown={(e) => startDrag(e, entry, index, true)}
                    onKeyDown={(e) => handleHandleKeyDown(e, index)}
                  >
                    <GripVertical size={13} strokeWidth={1.75} />
                  </button>
                </div>

                {renderSpineNode(entry, true, index)}

                <div className="cin-stack-steppers" aria-label={`Move ${entry.title}`}>
                  <button
                    type="button"
                    className="cin-step-btn"
                    disabled={index === 0}
                    onClick={(e) => handleStepMove(index, -1, e)}
                    aria-label={`Move ${entry.title} up`}
                    title="Move up"
                  >
                    <ArrowUp size={13} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    className="cin-step-btn"
                    disabled={index === entries.length - 1}
                    onClick={(e) => handleStepMove(index, 1, e)}
                    aria-label={`Move ${entry.title} down`}
                    title="Move down"
                  >
                    <ArrowDown size={13} strokeWidth={1.75} />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="cin-stack-plinth" aria-hidden="true">
          <span className="cin-stack-plinth-line" />
          <span className="cin-stack-plinth-label">BOTTOM OF STACK</span>
        </div>
      </div>

      {/* Right: Sticky Poster Preview */}
      {activeEntry && (
        <aside className="cin-stack-preview" aria-label="Selected title preview">
          <div className="cin-stack-preview-card">
            <div className="cin-stack-preview-meta-top">
              <span className="cin-stack-overline cin-stack-overline--accent">
                {activeIsWatching
                  ? 'CURRENTLY WATCHING'
                  : activeWantIndex === 0
                  ? 'UP NEXT'
                  : 'IN QUEUE'}
              </span>
              {activeEntry.runtimeOrSeasons && (
                <span className="cin-stack-count">
                  {activeEntry.runtimeOrSeasons.toUpperCase()}
                </span>
              )}
            </div>

            <button
              type="button"
              className="cin-stack-preview-poster-btn"
              onClick={() => onSelect(activeEntry)}
              aria-label={`Open ${activeEntry.title} details`}
            >
              <div className="cin-stack-preview-frame">
                {activeEntry.posterUrl ? (
                  <img
                    src={activeEntry.posterUrl}
                    alt={activeEntry.title}
                    className="cin-stack-preview-img"
                  />
                ) : (
                  <div className="cin-stack-preview-placeholder">
                    <span>{activeEntry.title}</span>
                  </div>
                )}
              </div>
            </button>

            <div className="cin-stack-preview-info">
              <h3 className="cin-stack-preview-title">{activeEntry.title}</h3>
              {activeEntry.creator && (
                <p className="cin-stack-preview-creator">{activeEntry.creator}</p>
              )}
              <p className="cin-stack-preview-year">
                {[activeEntry.releaseYear, activeEntry.genres.slice(0, 2).join(' · ')]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>

            {!activeIsWatching && activeWantIndex > 0 && (
              <button
                type="button"
                className="cin-stack-top-btn"
                onClick={() => handleMoveToTop(activeWantIndex)}
              >
                <ArrowUpToLine size={13} strokeWidth={1.75} />
                <span>Move to Top</span>
              </button>
            )}
          </div>
        </aside>
      )}
    </section>
  );
};
