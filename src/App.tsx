import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Plus,
  Search,
  Star,
  LayoutGrid,
  List,
  Layers,
  Cloud,
  CloudOff,
  Film,
  X,
} from 'lucide-react';
import type { MediaEntry, MediaType, ViewMode, WatchStatus } from './types/media';
import { SAMPLE_MEDIA_ENTRIES } from './data/sampleMedia';
import {
  getCachedMediaEntries,
  replaceCachedMediaEntries,
  putCachedMediaEntry,
  deleteCachedMediaEntry,
} from './lib/db';
import {
  isCloudConfigured,
  getCloudSession,
  onCloudAuthChange,
  fetchCloudMediaEntries,
  upsertCloudMediaEntry,
  upsertCloudMediaEntries,
  deleteCloudMediaEntry,
} from './lib/supabase';
import { PosterCard } from './components/PosterCard';
import { CompactIndex } from './components/CompactIndex';
import { CinemaStackView } from './components/CinemaStackView';
import { CinemaStatsView, parseRuntimeMinutes } from './components/CinemaStatsView';
import { MediaDetailModal } from './components/MediaDetailModal';
import { MediaFormModal } from './components/MediaFormModal';
import { AccountModal } from './components/AccountModal';
import './styles/cinema.scss';

export interface CinemaAppProps {
  embedded?: boolean;
}

type StatusFilter = 'all' | WatchStatus | 'stats';
type TypeFilter = 'all' | MediaType;
type SortOption = 'release_desc' | 'rating_desc' | 'runtime_asc';

const STATUS_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'want', label: 'Want to Watch' },
  { id: 'watching', label: 'Watching' },
  { id: 'watched', label: 'Watched' },
  { id: 'stats', label: 'Stats' },
];

const TYPE_FILTERS: Array<{ id: TypeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV' },
  { id: 'stage', label: 'Stage' },
];

export const App: React.FC<CinemaAppProps> = ({ embedded = false }) => {
  const [entries, setEntries] = useState<MediaEntry[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isUsingSamples, setIsUsingSamples] = useState(false);

  // Filters & view state
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('release_desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  // Modals
  const [viewingEntry, setViewingEntry] = useState<MediaEntry | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MediaEntry | null>(null);
  const [isAccountOpen, setIsAccountOpen] = useState(false);

  const syncFromCloud = useCallback(async (authenticated: boolean) => {
    if (authenticated) {
      setIsUsingSamples(false);
      const cached = await getCachedMediaEntries();
      if (cached.length > 0) {
        setEntries(cached);
      }
      const remote = await fetchCloudMediaEntries();
      if (remote !== null) {
        setEntries(remote);
        await replaceCachedMediaEntries(remote);
      }
    } else {
      setEntries(SAMPLE_MEDIA_ENTRIES);
      setIsUsingSamples(true);
    }
    setInitialized(true);
  }, []);

  const lastAuthUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const session = isCloudConfigured() ? await getCloudSession() : null;
      if (!active) return;
      const userId = session?.user?.id ?? null;
      lastAuthUserIdRef.current = userId;
      setUserEmail(session?.user?.email ?? null);
      await syncFromCloud(Boolean(userId));
    }

    bootstrap();

    const unsubscribe = onCloudAuthChange((session) => {
      if (!active) return;
      const userId = session?.user?.id ?? null;
      if (lastAuthUserIdRef.current === userId) return;
      lastAuthUserIdRef.current = userId;
      setUserEmail(session?.user?.email ?? null);
      syncFromCloud(Boolean(userId));
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [syncFromCloud]);

  function handleSaveEntry(entryToSave: MediaEntry) {
    setEntries((prev) => {
      const exists = prev.some((item) => item.id === entryToSave.id);
      return exists
        ? prev.map((item) => (item.id === entryToSave.id ? entryToSave : item))
        : [entryToSave, ...prev];
    });

    if (viewingEntry && viewingEntry.id === entryToSave.id) {
      setViewingEntry(entryToSave);
    }

    setIsFormOpen(false);
    setEditingEntry(null);

    if (userEmail) {
      putCachedMediaEntry(entryToSave);
      upsertCloudMediaEntry(entryToSave);
    }
  }

  function handleInlineUpdate(updated: MediaEntry) {
    setEntries((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setViewingEntry(updated);
    if (userEmail) {
      putCachedMediaEntry(updated);
      upsertCloudMediaEntry(updated);
    }
  }

  function handleDeleteEntry(id: string) {
    setEntries((prev) => prev.filter((item) => item.id !== id));
    setViewingEntry(null);
    if (userEmail) {
      deleteCachedMediaEntry(id);
      deleteCloudMediaEntry(id);
    }
  }

  function handleToggleFavorite(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    let updatedTarget: MediaEntry | null = null;
    setEntries((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          updatedTarget = {
            ...item,
            favorite: !item.favorite,
            updatedAt: new Date().toISOString(),
          };
          return updatedTarget;
        }
        return item;
      })
    );
    if (viewingEntry && viewingEntry.id === id) {
      setViewingEntry((prev) => (prev ? { ...prev, favorite: !prev.favorite } : null));
    }
    if (updatedTarget && userEmail) {
      putCachedMediaEntry(updatedTarget);
      upsertCloudMediaEntry(updatedTarget);
    }
  }

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: entries.length,
      want: 0,
      watching: 0,
      watched: 0,
      stats: 0,
    };
    for (const item of entries) {
      counts[item.status] += 1;
    }
    return counts;
  }, [entries]);

  const stackAllowed = statusFilter === 'want' || statusFilter === 'watching';
  const effectiveViewMode: ViewMode =
    viewMode === 'stack' && !stackAllowed ? 'grid' : viewMode;

  function handleReorderWant(orderedIds: string[]) {
    const rankMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => rankMap.set(id, idx));
    const now = new Date().toISOString();
    const changed: MediaEntry[] = [];

    setEntries((prev) => {
      const next = prev.map((item) => {
        const nextRank = rankMap.get(item.id);
        if (nextRank === undefined) return item;
        if (item.wantOrder === nextRank) return item;
        const updated: MediaEntry = { ...item, wantOrder: nextRank, updatedAt: now };
        changed.push(updated);
        return updated;
      });
      if (userEmail && changed.length > 0) {
        void replaceCachedMediaEntries(next);
        void upsertCloudMediaEntries(changed);
      }
      return next;
    });
  }

  const stackWatchingEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((item) => {
        if (item.status !== 'watching') return false;
        if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
        if (favoritesOnly && !item.favorite) return false;
        if (q) {
          const haystack = [
            item.title,
            item.creator,
            item.venue || '',
            (item.castMembers || []).join(' '),
            item.releaseYear ? String(item.releaseYear) : '',
            item.genres.join(' '),
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.releaseYear ?? -Infinity) - (a.releaseYear ?? -Infinity));
  }, [entries, typeFilter, favoritesOnly, searchQuery]);

  const stackWantEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((item) => {
        if (item.status !== 'want') return false;
        if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
        if (favoritesOnly && !item.favorite) return false;
        if (q) {
          const haystack = [
            item.title,
            item.creator,
            item.venue || '',
            (item.castMembers || []).join(' '),
            item.releaseYear ? String(item.releaseYear) : '',
            item.genres.join(' '),
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const oa = a.wantOrder ?? Number.MAX_SAFE_INTEGER;
        const ob = b.wantOrder ?? Number.MAX_SAFE_INTEGER;
        if (oa !== ob) return oa - ob;
        const yearA = a.releaseYear ?? -Infinity;
        const yearB = b.releaseYear ?? -Infinity;
        if (yearA !== yearB) return yearB - yearA;
        return a.title.localeCompare(b.title);
      });
  }, [entries, typeFilter, favoritesOnly, searchQuery]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((item) => {
        if (statusFilter !== 'all' && statusFilter !== 'stats' && item.status !== statusFilter) {
          return false;
        }
        if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
        if (favoritesOnly && !item.favorite) return false;
        if (q) {
          const haystack = [
            item.title,
            item.creator,
            item.venue || '',
            (item.castMembers || []).join(' '),
            item.releaseYear ? String(item.releaseYear) : '',
            item.genres.join(' '),
            item.recommendedBy,
            item.notes,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (statusFilter === 'all' && sortBy === 'release_desc') {
          const rankA = a.status === 'watching' ? 0 : 1;
          const rankB = b.status === 'watching' ? 0 : 1;
          if (rankA !== rankB) return rankA - rankB;
        }

        if (sortBy === 'rating_desc') {
          const rA = a.rating ?? -1;
          const rB = b.rating ?? -1;
          if (rA !== rB) return rB - rA;
        } else if (sortBy === 'runtime_asc') {
          const mA = parseRuntimeMinutes(a.runtimeOrSeasons) ?? Number.MAX_SAFE_INTEGER;
          const mB = parseRuntimeMinutes(b.runtimeOrSeasons) ?? Number.MAX_SAFE_INTEGER;
          if (mA !== mB) return mA - mB;
        }

        const yearA = a.releaseYear ?? -Infinity;
        const yearB = b.releaseYear ?? -Infinity;
        if (yearA !== yearB) return yearB - yearA;
        return a.title.localeCompare(b.title);
      });
  }, [entries, statusFilter, typeFilter, favoritesOnly, searchQuery, sortBy]);

  function openAddModal() {
    setEditingEntry(null);
    setIsFormOpen(true);
  }

  function openEditModal(entry: MediaEntry) {
    setViewingEntry(null);
    setEditingEntry(entry);
    setIsFormOpen(true);
  }

  return (
    <div className={`cinema-app ${embedded ? 'cinema-app--embedded' : ''}`}>
      {/* Top Bar */}
      <header className="cin-topbar">
        <div className="cin-topbar__inner">
          <div className="cin-topbar__row cin-topbar__row--primary">
            <div className="cin-brand">
              <span className="cin-brand__dot" aria-hidden="true" />
              <span className="cin-brand__name">ARCHIVAL</span>
              <span className="cin-brand__sep" aria-hidden="true">//</span>
              <span className="cin-brand__sub">CINEMA</span>
            </div>

            <div className="cin-topbar__actions">
              {!embedded && (
                <button
                  type="button"
                  className={`cin-sync-btn ${userEmail ? 'is-connected' : ''}`}
                  onClick={() => setIsAccountOpen(true)}
                  title={userEmail ? `Synced as ${userEmail}` : 'Sign in to sync'}
                >
                  {userEmail ? <Cloud size={14} /> : <CloudOff size={14} />}
                  <span className="cin-sync-btn__label">
                    {userEmail ? 'Synced' : 'Sign In'}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="cin-btn cin-btn--primary"
                onClick={openAddModal}
              >
                <Plus size={14} /> Log Title
              </button>
            </div>
          </div>

          <div className="cin-topbar__row cin-topbar__row--controls">
            {/* Status Tabs */}
            <nav className="cin-status-tabs" aria-label="Filter by watch status">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`cin-tab ${statusFilter === tab.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setStatusFilter(tab.id);
                    if (tab.id === 'want') {
                      setViewMode('stack');
                    } else if (tab.id !== 'watching' && viewMode === 'stack') {
                      setViewMode('grid');
                    }
                  }}
                >
                  <span>{tab.label}</span>
                  {tab.id !== 'stats' && (
                    <span className="cin-tab__count">{statusCounts[tab.id]}</span>
                  )}
                </button>
              ))}
            </nav>

            {/* Right-hand filter & view controls */}
            {statusFilter !== 'stats' && (
              <div className="cin-controls">
                <div className="cin-type-filter" role="group" aria-label="Filter by media type">
                  {TYPE_FILTERS.map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      className={`cin-type-filter__btn ${typeFilter === tf.id ? 'is-active' : ''}`}
                      onClick={() => setTypeFilter(tf.id)}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className={`cin-toggle-btn ${favoritesOnly ? 'is-active' : ''}`}
                  onClick={() => setFavoritesOnly((f) => !f)}
                  aria-pressed={favoritesOnly}
                  title="Favorites only"
                >
                  <Star size={13} fill={favoritesOnly ? 'currentColor' : 'none'} />
                </button>

                {effectiveViewMode !== 'stack' && (
                  <select
                    className="cin-sort-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label="Sort titles"
                  >
                    <option value="release_desc">Sort: Release Year</option>
                    <option value="rating_desc">Sort: Rating</option>
                    <option value="runtime_asc">Sort: Runtime (Shortest)</option>
                  </select>
                )}

                <div className="cin-search">
                  <Search size={13} className="cin-search__icon" />
                  <input
                    type="text"
                    className="cin-search__input"
                    placeholder="Filter titles, cast, venues..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    aria-label="Filter archive"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="cin-search__clear"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <div className="cin-view-toggle" role="group" aria-label="View mode">
                  <button
                    type="button"
                    className={`cin-toggle-btn ${effectiveViewMode === 'grid' ? 'is-active' : ''}`}
                    onClick={() => setViewMode('grid')}
                    title="Poster Grid"
                    aria-label="Poster Grid"
                  >
                    <LayoutGrid size={14} />
                  </button>
                  <button
                    type="button"
                    className={`cin-toggle-btn ${effectiveViewMode === 'index' ? 'is-active' : ''}`}
                    onClick={() => setViewMode('index')}
                    title="Compact Index"
                    aria-label="Compact Index"
                  >
                    <List size={14} />
                  </button>
                  {stackAllowed && (
                    <button
                      type="button"
                      className={`cin-toggle-btn ${effectiveViewMode === 'stack' ? 'is-active' : ''}`}
                      onClick={() => setViewMode('stack')}
                      title="Watch Stack"
                      aria-label="Watch Stack"
                    >
                      <Layers size={14} />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="cin-main">
        {isUsingSamples && !embedded && (
          <div className="cin-sample-banner">
            <span>
              Viewing curated starter archive. Sign in to save and sync your personal film & TV log.
            </span>
            <button
              type="button"
              className="cin-sample-banner__btn"
              onClick={() => setIsAccountOpen(true)}
            >
              Sign In
            </button>
          </div>
        )}

        {!initialized ? (
          <div className="cin-empty">
            <span className="cin-overline">LOADING ARCHIVE...</span>
          </div>
        ) : statusFilter === 'stats' ? (
          <CinemaStatsView entries={entries} onSelect={setViewingEntry} />
        ) : effectiveViewMode === 'stack' ? (
          stackWatchingEntries.length === 0 && stackWantEntries.length === 0 ? (
            <div className="cin-empty">
              <Film size={24} className="cin-empty__icon" />
              <p className="cin-empty__title">No titles in your watch stack</p>
              <p className="cin-empty__sub">
                Try clearing your search or switching media type filters.
              </p>
            </div>
          ) : (
            <CinemaStackView
              watchingEntries={stackWatchingEntries}
              entries={stackWantEntries}
              onReorder={handleReorderWant}
              onSelect={setViewingEntry}
            />
          )
        ) : filteredEntries.length === 0 ? (
          <div className="cin-empty">
            <Film size={24} className="cin-empty__icon" />
            <p className="cin-empty__title">
              {entries.length === 0
                ? 'Your cinema archive is empty'
                : 'No titles match the current filters'}
            </p>
            <p className="cin-empty__sub">
              {entries.length === 0
                ? 'Log your first film or series with live search auto-fill.'
                : 'Try clearing your search or switching status tabs.'}
            </p>
            {entries.length === 0 ? (
              <button
                type="button"
                className="cin-btn cin-btn--primary"
                onClick={openAddModal}
              >
                <Plus size={14} /> Log Title
              </button>
            ) : (
              <button
                type="button"
                className="cin-btn cin-btn--secondary"
                onClick={() => {
                  setStatusFilter('all');
                  setTypeFilter('all');
                  setFavoritesOnly(false);
                  setSearchQuery('');
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : effectiveViewMode === 'grid' ? (
          <section className="cin-grid" aria-label="Poster grid">
            {filteredEntries.map((entry) => (
              <PosterCard
                key={entry.id}
                entry={entry}
                onSelect={setViewingEntry}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </section>
        ) : (
          <section aria-label="Compact index">
            <CompactIndex
              entries={filteredEntries}
              onSelect={setViewingEntry}
              onToggleFavorite={handleToggleFavorite}
            />
          </section>
        )}
      </main>

      {/* Modals */}
      {viewingEntry && (
        <MediaDetailModal
          entry={viewingEntry}
          onClose={() => setViewingEntry(null)}
          onUpdate={handleInlineUpdate}
          onEdit={openEditModal}
          onDelete={handleDeleteEntry}
        />
      )}

      {isFormOpen && (
        <MediaFormModal
          initialEntry={editingEntry}
          onClose={() => {
            setIsFormOpen(false);
            setEditingEntry(null);
          }}
          onSave={handleSaveEntry}
        />
      )}

      {isAccountOpen && (
        <AccountModal
          userEmail={userEmail}
          onClose={() => setIsAccountOpen(false)}
          onAuthSuccess={() => syncFromCloud(true)}
        />
      )}
    </div>
  );
};

export default App;
