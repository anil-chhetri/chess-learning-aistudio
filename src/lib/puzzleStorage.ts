const PUZZLE_PROGRESS_KEY = 'puzzleTrainerProgress';

export interface PuzzleRecord {
  solved: boolean;
  attempts: number;
  bestHintsUsed: number | null;
  bestScore: number;
  lastPlayedAt: number;
}

export interface PuzzleProgressStore {
  totalXp: number;
  bestStreak: number;
  bestSurvivalScore: number;
  byPuzzleId: Record<string, PuzzleRecord>;
}

export function createEmptyPuzzleProgress(): PuzzleProgressStore {
  return {
    totalXp: 0,
    bestStreak: 0,
    bestSurvivalScore: 0,
    byPuzzleId: {},
  };
}

export function loadPuzzleProgress(): PuzzleProgressStore {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyPuzzleProgress();
  }
  try {
    const raw = window.localStorage.getItem(PUZZLE_PROGRESS_KEY);
    if (!raw) return createEmptyPuzzleProgress();
    const parsed = JSON.parse(raw) as Partial<PuzzleProgressStore>;
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyPuzzleProgress();
    }

    const byPuzzleId: Record<string, PuzzleRecord> = {};
    if (parsed.byPuzzleId && typeof parsed.byPuzzleId === 'object') {
      for (const [key, val] of Object.entries(parsed.byPuzzleId)) {
        if (!val || typeof val !== 'object') continue;
        const rec = val as Partial<PuzzleRecord>;
        byPuzzleId[key] = {
          solved: Boolean(rec.solved),
          attempts:
            typeof rec.attempts === 'number' && Number.isFinite(rec.attempts)
              ? Math.max(0, Math.floor(rec.attempts))
              : 0,
          bestHintsUsed:
            typeof rec.bestHintsUsed === 'number' &&
            Number.isFinite(rec.bestHintsUsed)
              ? Math.max(0, Math.floor(rec.bestHintsUsed))
              : null,
          bestScore:
            typeof rec.bestScore === 'number' && Number.isFinite(rec.bestScore)
              ? Math.max(0, Math.floor(rec.bestScore))
              : 0,
          lastPlayedAt:
            typeof rec.lastPlayedAt === 'number' &&
            Number.isFinite(rec.lastPlayedAt)
              ? rec.lastPlayedAt
              : Date.now(),
        };
      }
    }

    return {
      totalXp:
        typeof parsed.totalXp === 'number' && Number.isFinite(parsed.totalXp)
          ? Math.max(0, Math.floor(parsed.totalXp))
          : 0,
      bestStreak:
        typeof parsed.bestStreak === 'number' && Number.isFinite(parsed.bestStreak)
          ? Math.max(0, Math.floor(parsed.bestStreak))
          : 0,
      bestSurvivalScore:
        typeof parsed.bestSurvivalScore === 'number' &&
        Number.isFinite(parsed.bestSurvivalScore)
          ? Math.max(0, Math.floor(parsed.bestSurvivalScore))
          : 0,
      byPuzzleId,
    };
  } catch {
    return createEmptyPuzzleProgress();
  }
}

export function savePuzzleProgress(store: PuzzleProgressStore): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PUZZLE_PROGRESS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function recordPuzzleSolve(
  prev: PuzzleProgressStore,
  params: {
    puzzleId: string;
    xpEarned: number;
    scoreDelta: number;
    hintsUsed: number;
    runStreak: number;
    survivalScore: number | null;
  },
): PuzzleProgressStore {
  const existing = prev.byPuzzleId[params.puzzleId];
  const nextRecord: PuzzleRecord = {
    solved: true,
    attempts: (existing?.attempts ?? 0) + 1,
    bestHintsUsed:
      existing?.bestHintsUsed === null || existing?.bestHintsUsed === undefined
        ? params.hintsUsed
        : Math.min(existing.bestHintsUsed, params.hintsUsed),
    bestScore: Math.max(existing?.bestScore ?? 0, params.scoreDelta),
    lastPlayedAt: Date.now(),
  };

  const next: PuzzleProgressStore = {
    totalXp: prev.totalXp + Math.max(0, params.xpEarned),
    bestStreak: Math.max(prev.bestStreak, params.runStreak),
    bestSurvivalScore:
      params.survivalScore !== null
        ? Math.max(prev.bestSurvivalScore, params.survivalScore)
        : prev.bestSurvivalScore,
    byPuzzleId: {
      ...prev.byPuzzleId,
      [params.puzzleId]: nextRecord,
    },
  };

  savePuzzleProgress(next);
  return next;
}

export function recordPuzzleAttempt(
  prev: PuzzleProgressStore,
  puzzleId: string,
): PuzzleProgressStore {
  const existing = prev.byPuzzleId[puzzleId];
  const next: PuzzleProgressStore = {
    ...prev,
    byPuzzleId: {
      ...prev.byPuzzleId,
      [puzzleId]: {
        solved: existing?.solved ?? false,
        attempts: (existing?.attempts ?? 0) + 1,
        bestHintsUsed: existing?.bestHintsUsed ?? null,
        bestScore: existing?.bestScore ?? 0,
        lastPlayedAt: Date.now(),
      },
    },
  };
  savePuzzleProgress(next);
  return next;
}
