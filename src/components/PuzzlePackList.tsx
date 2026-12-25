import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  PanelLeftClose,
  Search,
  Shuffle,
  X,
} from 'lucide-react';
import type { PuzzleItem, PuzzlePack } from '../lib/puzzleEngine.ts';
import type { PuzzleProgressStore } from '../lib/puzzleStorage.ts';
import { Button } from './Button.tsx';

type PuzzleFilter = 'all' | 'unsolved' | 'solved';

interface PuzzlePackListProps {
  loading: boolean;
  packs: PuzzlePack[];
  activePuzzleId: string | null;
  progress: PuzzleProgressStore;
  onSelectPuzzle: (puzzle: PuzzleItem) => void;
  onStartSurvival: (puzzles?: PuzzleItem[]) => void;
  onHide?: () => void;
}

export function PuzzlePackList({
  loading,
  packs,
  activePuzzleId,
  progress,
  onSelectPuzzle,
  onStartSurvival,
  onHide,
}: PuzzlePackListProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PuzzleFilter>('all');

  const allPuzzles = useMemo(
    () => packs.flatMap((pack) => pack.puzzles),
    [packs],
  );

  const solvedTotal = useMemo(
    () =>
      allPuzzles.filter((p) => progress.byPuzzleId[p.id]?.solved).length,
    [allPuzzles, progress.byPuzzleId],
  );

  const filteredPacks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return packs
      .map((pack) => {
        const items = pack.puzzles.filter((puzzle) => {
          const isSolved = Boolean(progress.byPuzzleId[puzzle.id]?.solved);
          if (filter === 'solved' && !isSolved) return false;
          if (filter === 'unsolved' && isSolved) return false;
          if (!q) return true;
          return (
            puzzle.title.toLowerCase().includes(q) ||
            puzzle.opening.toLowerCase().includes(q) ||
            puzzle.eco.toLowerCase().includes(q) ||
            pack.title.toLowerCase().includes(q)
          );
        });
        return { ...pack, puzzles: items };
      })
      .filter((pack) => pack.puzzles.length > 0);
  }, [packs, query, filter, progress.byPuzzleId]);

  return (
    <aside
      aria-label="Puzzle Library"
      className="bg-white border border-neutral-200 rounded-[12px] shadow-sm p-4 flex flex-col gap-3 h-full"
    >
      <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-3">
        <h2 className="ds-text-heading text-neutral-900">Puzzle Packs</h2>
        <div className="flex items-center gap-2 shrink-0">
          <span className="ds-text-meta font-mono-tabular text-neutral-500">
            {solvedTotal}/{allPuzzles.length}
          </span>
          {onHide && (
            <button
              type="button"
              onClick={onHide}
              aria-label="Hide puzzle packs"
              title="Hide puzzle packs"
              className="p-1 text-neutral-500 hover:text-neutral-900 rounded-[6px] hover:bg-neutral-100 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-primary-700"
            >
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Survival Quick Launch */}
      <Button
        variant="primary"
        size="sm"
        onClick={() => onStartSurvival()}
        disabled={allPuzzles.length === 0}
        aria-label="Shuffle survival run"
        className="w-full"
      >
        <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Shuffle Survival Run</span>
      </Button>

      {/* Search */}
      <div className="relative">
        <Search
          className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search trap or ECO..."
          aria-label="Search puzzles"
          className="w-full h-9 pl-9 pr-8 ds-text-body bg-neutral-50 border border-neutral-200 rounded-[10px] text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear puzzle search"
            className="p-1 text-neutral-400 hover:text-neutral-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div
        role="group"
        aria-label="Filter puzzles"
        className="grid grid-cols-3 gap-1 p-1 bg-neutral-100 rounded-[10px]"
      >
        {(['all', 'unsolved', 'solved'] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
            className={`h-7 px-2 ds-text-meta font-semibold rounded-[7px] capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
              filter === item
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      {/* Pack List */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-0.5 max-h-[60vh] lg:max-h-[calc(100dvh-310px)]">
        {loading && (
          <div className="space-y-2 py-2">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-14 rounded-[10px] bg-neutral-100 animate-pulse"
              />
            ))}
          </div>
        )}

        {!loading && allPuzzles.length === 0 && (
          <div className="py-6 text-center space-y-1.5">
            <p className="ds-text-body-bold text-neutral-900">
              No puzzles found
            </p>
            <p className="ds-text-meta text-neutral-500">
              Add short annotated PGN files to{' '}
              <span className="font-mono-tabular text-neutral-700">
                public/puzzle/
              </span>{' '}
              to populate this list.
            </p>
          </div>
        )}

        {!loading && allPuzzles.length > 0 && filteredPacks.length === 0 && (
          <p className="py-6 text-center ds-text-meta text-neutral-500">
            No traps match this filter.
          </p>
        )}

        {!loading &&
          filteredPacks.map((pack) => {
            const packSolved = pack.puzzles.filter(
              (p) => progress.byPuzzleId[p.id]?.solved,
            ).length;
            return (
              <div key={pack.filename} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h3 className="ds-text-label text-neutral-700 truncate">
                    {pack.title}
                  </h3>
                  <span className="ds-text-meta font-mono-tabular text-neutral-500 shrink-0">
                    {packSolved}/{pack.puzzles.length}
                  </span>
                </div>

                <ul className="space-y-1">
                  {pack.puzzles.map((puzzle) => {
                    const isActive = puzzle.id === activePuzzleId;
                    const rec = progress.byPuzzleId[puzzle.id];
                    const solved = Boolean(rec?.solved);
                    return (
                      <li key={puzzle.id}>
                        <button
                          type="button"
                          onClick={() => onSelectPuzzle(puzzle)}
                          className={`w-full text-left px-3 py-2.5 rounded-[10px] border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
                            isActive
                              ? 'bg-primary-50 border-primary-700 text-neutral-900'
                              : 'bg-white border-neutral-200 hover:bg-neutral-50 text-neutral-900'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {solved ? (
                              <CheckCircle2
                                className="w-4 h-4 text-success shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                            ) : (
                              <Circle
                                className="w-4 h-4 text-neutral-300 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="ds-text-body-bold leading-snug text-neutral-900 truncate">
                                {puzzle.title}
                              </p>
                              <p className="ds-text-meta text-neutral-500 font-mono-tabular truncate">
                                {[
                                  puzzle.eco,
                                  puzzle.playerColor === 'white'
                                    ? 'White'
                                    : 'Black',
                                  `${puzzle.userMovesCount} ${puzzle.userMovesCount === 1 ? 'move' : 'moves'}`,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
      </div>
    </aside>
  );
}
