import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Square } from 'chess.js';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  FastForward,
  Heart,
  Lightbulb,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlayerColor } from '../lib/parser.ts';
import {
  advanceHintTier,
  applyOpponentPuzzleReply,
  applyUserPuzzleMove,
  createIdlePuzzleRunState,
  loadPuzzleIntoRun,
  PUZZLE_OPPONENT_DELAY_MS,
  PUZZLE_REPLAY_STEP_MS,
  PUZZLE_WRONG_FLASH_MS,
  shufflePuzzles,
  skipReplayToTurn,
  stepReplayMove,
  type PuzzleItem,
  type PuzzleMode,
  type PuzzlePack,
  type PuzzleRunState,
} from '../lib/puzzleEngine.ts';
import { loadPuzzlePacks } from '../lib/puzzleLoader.ts';
import {
  loadPuzzleProgress,
  recordPuzzleAttempt,
  recordPuzzleSolve,
  type PuzzleProgressStore,
} from '../lib/puzzleStorage.ts';
import { playMoveSound } from '../lib/sound.ts';
import { Button } from './Button.tsx';
import { ChessBoard } from './ChessBoard.tsx';
import { MoveHistory } from './MoveHistory.tsx';
import { PuzzlePackList } from './PuzzlePackList.tsx';
import { PuzzlePanel } from './PuzzlePanel.tsx';
import { PuzzleRunSummaryModal } from './PuzzleRunSummaryModal.tsx';
import { SidePeekHandle } from './SidePeekHandle.tsx';

interface PuzzlesViewProps {
  muted: boolean;
  onToggleMute: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PuzzlesView({ muted, onToggleMute }: PuzzlesViewProps) {
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [packs, setPacks] = useState<PuzzlePack[]>([]);
  const [progress, setProgress] = useState<PuzzleProgressStore>(() =>
    loadPuzzleProgress(),
  );
  const [run, setRun] = useState<PuzzleRunState>(() =>
    createIdlePuzzleRunState('survival'),
  );
  const [orientationOverride, setOrientationOverride] =
    useState<PlayerColor | null>(null);
  const [showPacks, setShowPacks] = useState(true);
  const [showCoach, setShowCoach] = useState(true);
  const [showMoves, setShowMoves] = useState(true);

  const replayTimerRef = useRef<number | null>(null);
  const opponentTimerRef = useRef<number | null>(null);
  const wrongTimerRef = useRef<number | null>(null);
  const solveRecordedKeyRef = useRef<string | null>(null);

  const clearTimers = useCallback(() => {
    if (replayTimerRef.current !== null) {
      window.clearTimeout(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    if (opponentTimerRef.current !== null) {
      window.clearTimeout(opponentTimerRef.current);
      opponentTimerRef.current = null;
    }
    if (wrongTimerRef.current !== null) {
      window.clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = null;
    }
  }, []);

  const allPuzzles = useMemo(
    () => packs.flatMap((pack) => pack.puzzles),
    [packs],
  );

  // Hydrate puzzle packs from public/puzzle/
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      setLoading(true);
      const { packs: loadedPacks, errors } = await loadPuzzlePacks();
      if (cancelled) return;

      setPacks(loadedPacks);
      setLoadErrors(errors);

      const items = loadedPacks.flatMap((p) => p.puzzles);
      if (items.length > 0) {
        const shuffled = shufflePuzzles(items);
        solveRecordedKeyRef.current = null;
        setRun((prev) =>
          loadPuzzleIntoRun(prev, shuffled[0], {
            mode: 'survival',
            queue: shuffled,
            queueIndex: 0,
            resetRunMetrics: true,
            skipReplay: prefersReducedMotion(),
          }),
        );
      }
      setLoading(false);
    }

    hydrate();
    return () => {
      cancelled = true;
      clearTimers();
    };
  }, [clearTimers]);

  // Lead-in replay animator
  useEffect(() => {
    if (run.status !== 'REPLAYING' || !run.puzzle) return;

    replayTimerRef.current = window.setTimeout(() => {
      replayTimerRef.current = null;
      setRun((prev) => {
        const outcome = stepReplayMove(prev);
        if (outcome.soundType) {
          playMoveSound(outcome.soundType, muted);
        }
        return outcome.state;
      });
    }, PUZZLE_REPLAY_STEP_MS);

    return () => {
      if (replayTimerRef.current !== null) {
        window.clearTimeout(replayTimerRef.current);
        replayTimerRef.current = null;
      }
    };
  }, [run.status, run.plyIndex, run.puzzle?.id, muted]);

  // Opponent reply auto-play
  useEffect(() => {
    if (run.status !== 'OPPONENT_REPLY' || !run.puzzle) return;

    opponentTimerRef.current = window.setTimeout(() => {
      opponentTimerRef.current = null;
      setRun((prev) => {
        const outcome = applyOpponentPuzzleReply(prev);
        if (outcome.soundType) {
          playMoveSound(outcome.soundType, muted);
        }
        return outcome.state;
      });
    }, PUZZLE_OPPONENT_DELAY_MS);

    return () => {
      if (opponentTimerRef.current !== null) {
        window.clearTimeout(opponentTimerRef.current);
        opponentTimerRef.current = null;
      }
    };
  }, [run.status, run.plyIndex, run.puzzle?.id, muted]);

  // Persist solve XP, streak, and Survival high score once per solve
  useEffect(() => {
    if (run.status !== 'SOLVED' || !run.puzzle || !run.lastReward) return;
    const key = `${run.puzzle.id}:${run.solvedCount}:${run.sessionXp}`;
    if (solveRecordedKeyRef.current === key) return;
    solveRecordedKeyRef.current = key;

    setProgress((prev) =>
      recordPuzzleSolve(prev, {
        puzzleId: run.puzzle!.id,
        xpEarned: run.lastReward!.totalXp,
        scoreDelta: run.lastReward!.scoreDelta,
        hintsUsed: run.hintsUsedOnPuzzle,
        runStreak: run.streak,
        survivalScore: run.mode === 'survival' ? run.sessionScore : null,
      }),
    );
  }, [
    run.status,
    run.puzzle,
    run.lastReward,
    run.solvedCount,
    run.sessionXp,
    run.hintsUsedOnPuzzle,
    run.streak,
    run.mode,
    run.sessionScore,
  ]);

  const startSurvivalRun = useCallback(
    (sourceItems?: PuzzleItem[]) => {
      const pool = sourceItems && sourceItems.length > 0 ? sourceItems : allPuzzles;
      if (pool.length === 0) return;
      clearTimers();
      setOrientationOverride(null);
      solveRecordedKeyRef.current = null;
      const shuffled = shufflePuzzles(pool);
      setRun((prev) =>
        loadPuzzleIntoRun(prev, shuffled[0], {
          mode: 'survival',
          queue: shuffled,
          queueIndex: 0,
          resetRunMetrics: true,
          skipReplay: prefersReducedMotion(),
        }),
      );
    },
    [allPuzzles, clearTimers],
  );

  const handleSelectPuzzle = useCallback(
    (puzzle: PuzzleItem) => {
      clearTimers();
      setOrientationOverride(null);
      solveRecordedKeyRef.current = null;
      const queueIdx = allPuzzles.findIndex((p) => p.id === puzzle.id);
      setRun((prev) =>
        loadPuzzleIntoRun(prev, puzzle, {
          mode: 'free',
          queue: allPuzzles,
          queueIndex: queueIdx >= 0 ? queueIdx : 0,
          resetRunMetrics: prev.mode === 'survival',
          skipReplay: prefersReducedMotion(),
        }),
      );
    },
    [allPuzzles, clearTimers],
  );

  const handleChangeMode = useCallback(
    (nextMode: PuzzleMode) => {
      if (nextMode === run.mode) return;
      if (nextMode === 'survival') {
        startSurvivalRun();
      } else {
        clearTimers();
        const target = run.puzzle ?? allPuzzles[0];
        if (!target) {
          setRun(createIdlePuzzleRunState('free'));
          return;
        }
        const idx = allPuzzles.findIndex((p) => p.id === target.id);
        setRun((prev) =>
          loadPuzzleIntoRun(prev, target, {
            mode: 'free',
            queue: allPuzzles,
            queueIndex: idx >= 0 ? idx : 0,
            skipReplay: prefersReducedMotion(),
          }),
        );
      }
    },
    [run.mode, run.puzzle, allPuzzles, clearTimers, startSurvivalRun],
  );

  const handleSkipReplay = useCallback(() => {
    if (replayTimerRef.current !== null) {
      window.clearTimeout(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    setRun((prev) => skipReplayToTurn(prev));
  }, []);

  const handleReplaySetup = useCallback(() => {
    if (!run.puzzle) return;
    clearTimers();
    solveRecordedKeyRef.current = null;
    setRun((prev) =>
      loadPuzzleIntoRun(prev, prev.puzzle!, {
        skipReplay: false,
      }),
    );
  }, [run.puzzle, clearTimers]);

  const handleNextPuzzle = useCallback(() => {
    clearTimers();
    setOrientationOverride(null);
    solveRecordedKeyRef.current = null;

    if (run.queue.length === 0) {
      if (allPuzzles.length > 0) {
        startSurvivalRun();
      }
      return;
    }

    const nextIdx = run.queueIndex + 1;
    if (nextIdx < run.queue.length) {
      setRun((prev) =>
        loadPuzzleIntoRun(prev, prev.queue[nextIdx], {
          queueIndex: nextIdx,
          skipReplay: prefersReducedMotion(),
        }),
      );
      return;
    }

    // Wrap around: reshuffle in Survival, cycle in Free Play
    const nextQueue =
      run.mode === 'survival' ? shufflePuzzles(allPuzzles) : allPuzzles;
    if (nextQueue.length === 0) return;
    setRun((prev) =>
      loadPuzzleIntoRun(prev, nextQueue[0], {
        queue: nextQueue,
        queueIndex: 0,
        skipReplay: prefersReducedMotion(),
      }),
    );
  }, [run.queue, run.queueIndex, run.mode, allPuzzles, clearTimers, startSurvivalRun]);

  const handleHint = useCallback(() => {
    setRun((prev) => advanceHintTier(prev));
  }, []);

  const handleMakeMove = useCallback(
    (from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n') => {
      setRun((prev) => {
        const outcome = applyUserPuzzleMove(prev, from, to, promotion);
        if (outcome.result === 'ignored') return prev;

        if (outcome.soundType) {
          playMoveSound(outcome.soundType, muted);
        }

        if (
          (outcome.result === 'wrong' || outcome.result === 'game_over') &&
          prev.puzzle
        ) {
          setProgress((p) => recordPuzzleAttempt(p, prev.puzzle!.id));
          if (wrongTimerRef.current !== null) {
            window.clearTimeout(wrongTimerRef.current);
          }
          wrongTimerRef.current = window.setTimeout(() => {
            wrongTimerRef.current = null;
            setRun((curr) =>
              curr.wrongSquare || curr.feedback === 'wrong'
                ? { ...curr, wrongSquare: null, feedback: null }
                : curr,
            );
          }, PUZZLE_WRONG_FLASH_MS);
        }

        return outcome.state;
      });
    },
    [muted],
  );

  const handleFlipBoard = useCallback(() => {
    setOrientationOverride((prev) => {
      const current = prev ?? run.puzzle?.playerColor ?? 'white';
      return current === 'white' ? 'black' : 'white';
    });
  }, [run.puzzle?.playerColor]);

  const boardOrientation: PlayerColor =
    orientationOverride ?? run.puzzle?.playerColor ?? 'white';

  const expectedMove = run.puzzle ? run.puzzle.moves[run.plyIndex] : undefined;
  const hintSquares =
    run.status === 'PLAYER_TURN' && expectedMove && run.hintTier >= 2
      ? run.hintTier >= 3
        ? { from: expectedMove.from, to: expectedMove.to }
        : { from: expectedMove.from, to: expectedMove.from }
      : null;
  const arrowMove =
    run.status === 'PLAYER_TURN' && expectedMove && run.hintTier >= 3
      ? { from: expectedMove.from, to: expectedMove.to }
      : null;

  const boardLocked = run.status !== 'PLAYER_TURN';
  const boardGridClass =
    showPacks && showCoach
      ? 'grid-cols-1 lg:grid-cols-[264px_minmax(0,1fr)_328px] xl:grid-cols-[276px_minmax(0,1fr)_360px]'
      : showPacks
        ? 'grid-cols-1 md:grid-cols-[264px_minmax(0,1fr)] xl:grid-cols-[276px_minmax(0,1fr)]'
        : showCoach
          ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_336px] xl:grid-cols-[minmax(0,1fr)_368px]'
          : 'grid-cols-1';
  const boardStageWidthClass =
    showPacks && showCoach
      ? 'board-stage-3col'
      : showPacks || showCoach
        ? 'board-stage-2col'
        : 'board-stage-focus';

  const bannerToneClass =
    run.status === 'SOLVED'
      ? 'bg-primary-50 border-primary-100 text-primary-900 animate-banner-pulse'
      : run.feedback === 'wrong'
        ? 'bg-red-50 border-red-200 text-error animate-banner-shake'
        : run.status === 'REPLAYING'
          ? 'bg-neutral-50 border-neutral-200 text-neutral-700'
          : run.status === 'OPPONENT_REPLY'
            ? 'bg-neutral-50 border-neutral-200 text-neutral-700'
            : 'bg-primary-50 border-primary-100 text-primary-900';

  const bannerText =
    run.status === 'SOLVED'
      ? `Solved! +${run.lastReward?.totalXp ?? 0} XP earned.`
      : run.feedback === 'wrong'
        ? run.mode === 'survival'
          ? `Not quite — ${run.hearts} ${run.hearts === 1 ? 'heart' : 'hearts'} left. Try again.`
          : 'Not the trap move — try another candidate.'
        : run.status === 'REPLAYING'
          ? 'Replaying lead-in moves...'
          : run.status === 'OPPONENT_REPLY'
            ? 'Nice! Opponent is responding...'
            : run.puzzle
              ? run.puzzle.promptLabel
              : 'Pick a trap to begin.';

  return (
    <div className="space-y-4">
      {loadErrors.length > 0 && (
        <div
          role="alert"
          className="bg-red-50 border border-red-300 text-error rounded-[12px] p-4 flex items-start gap-3"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="ds-text-body space-y-1">
            {loadErrors.map((err, idx) => (
              <p key={idx} className="font-semibold">
                {err}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className={`grid ${boardGridClass} gap-4 xl:gap-5 items-start`}>
        {/* Left: Puzzle Packs */}
        {showPacks ? (
          <div className="min-w-0 order-2 md:order-1">
            <PuzzlePackList
              loading={loading}
              packs={packs}
              activePuzzleId={run.puzzle?.id ?? null}
              progress={progress}
              onSelectPuzzle={handleSelectPuzzle}
              onStartSurvival={startSurvivalRun}
              onHide={() => setShowPacks(false)}
            />
          </div>
        ) : (
          <SidePeekHandle
            side="left"
            label="Puzzle Packs"
            onOpen={() => setShowPacks(true)}
          >
            <PuzzlePackList
              loading={loading}
              packs={packs}
              activePuzzleId={run.puzzle?.id ?? null}
              progress={progress}
              onSelectPuzzle={handleSelectPuzzle}
              onStartSurvival={startSurvivalRun}
            />
          </SidePeekHandle>
        )}

        {/* Center: Interactive Puzzle Board Stage */}
        <section
          aria-label="Interactive Puzzle Chessboard"
          className={`min-w-0 order-1 ${
            showPacks ? 'lg:order-2' : ''
          } flex flex-col items-center justify-start bg-white border border-neutral-200 rounded-[12px] shadow-sm p-3 sm:p-4`}
        >
          <div className={`${boardStageWidthClass} flex flex-col gap-2`}>
            {/* Mode Switch + Utility Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  role="group"
                  aria-label="Puzzle mode"
                  className="inline-flex rounded-[10px] border border-neutral-300 bg-neutral-100 p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    aria-pressed={run.mode === 'survival'}
                    onClick={() => handleChangeMode('survival')}
                    className={`inline-flex items-center gap-1.5 h-[28px] px-2.5 ds-text-label rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
                      run.mode === 'survival'
                        ? 'bg-primary-700 text-white shadow-xs'
                        : 'text-neutral-700 hover:text-neutral-900'
                    }`}
                  >
                    <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                    Survival
                  </button>
                  <button
                    type="button"
                    aria-pressed={run.mode === 'free'}
                    onClick={() => handleChangeMode('free')}
                    className={`inline-flex items-center gap-1.5 h-[28px] px-2.5 ds-text-label rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
                      run.mode === 'free'
                        ? 'bg-primary-700 text-white shadow-xs'
                        : 'text-neutral-700 hover:text-neutral-900'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    Free Play
                  </button>
                </div>

                {run.puzzle && (
                  <div className="hidden sm:flex items-center gap-2 ds-text-meta font-mono-tabular text-neutral-600 whitespace-nowrap truncate">
                    <span>
                      {run.queueIndex + 1}/{Math.max(1, run.queue.length)}
                    </span>
                    <span aria-hidden="true" className="text-neutral-300">
                      ·
                    </span>
                    <span>
                      {run.puzzle.playerColor === 'white' ? 'White' : 'Black'}
                    </span>
                    {run.mode === 'survival' && (
                      <>
                        <span aria-hidden="true" className="text-neutral-300">
                          ·
                        </span>
                        <span className="font-semibold text-neutral-900">
                          {run.sessionScore} pts
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleFlipBoard}
                  aria-label="Flip puzzle board"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Flip</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onToggleMute}
                  aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                  aria-pressed={!muted}
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </div>

            {/* Prompt / Status Banner */}
            <div
              role="status"
              aria-live="polite"
              className={`border rounded-[10px] px-3.5 py-2 flex items-center justify-between gap-2 ds-text-body-bold ${bannerToneClass}`}
            >
              <span className="truncate">{bannerText}</span>
              {run.feedback === 'wrong' && (
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </div>

            {/* Chessboard */}
            <ChessBoard
              fen={run.fen}
              orientation={boardOrientation}
              lastMove={run.lastMove}
              locked={boardLocked}
              hintSquares={hintSquares}
              arrowMove={arrowMove}
              wrongSquare={run.wrongSquare}
              onMakeMove={handleMakeMove}
            />

            {/* Horizontal Move History */}
            <MoveHistory
              history={run.history.map((entry) => entry.san)}
              pinned={showMoves}
              onToggle={() => setShowMoves((prev) => !prev)}
            />

            {/* Action Bar */}
            <div className="grid grid-cols-3 gap-2">
              {run.status === 'REPLAYING' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleSkipReplay}
                  aria-label="Skip lead-in replay"
                >
                  <FastForward className="w-4 h-4" aria-hidden="true" />
                  <span>Skip</span>
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleHint}
                  disabled={run.status !== 'PLAYER_TURN' || run.hintTier >= 3}
                  aria-label="Show next hint tier"
                >
                  <Lightbulb
                    className="w-4 h-4 text-accent-500"
                    aria-hidden="true"
                  />
                  <span>Hint {run.hintTier > 0 ? `${run.hintTier}/3` : ''}</span>
                </Button>
              )}

              <Button
                variant="secondary"
                size="sm"
                onClick={handleReplaySetup}
                disabled={!run.puzzle}
                aria-label="Replay setup moves"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Replay Setup</span>
              </Button>

              <Button
                variant={run.status === 'SOLVED' ? 'primary' : 'secondary'}
                size="sm"
                onClick={handleNextPuzzle}
                disabled={allPuzzles.length === 0}
                aria-label="Next puzzle"
              >
                <span>Next Trap</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </section>

        {/* Right: Trap Coach & Clues */}
        {showCoach ? (
          <div className="min-w-0 order-3">
            <PuzzlePanel
              run={run}
              progress={progress}
              hasNextPuzzle={run.queueIndex + 1 < run.queue.length}
              onHint={handleHint}
              onSkipReplay={handleSkipReplay}
              onReplaySetup={handleReplaySetup}
              onNextPuzzle={handleNextPuzzle}
              onHide={() => setShowCoach(false)}
            />
          </div>
        ) : (
          <SidePeekHandle
            side="right"
            label="Trap Coach"
            onOpen={() => setShowCoach(true)}
          >
            <PuzzlePanel
              run={run}
              progress={progress}
              hasNextPuzzle={run.queueIndex + 1 < run.queue.length}
              onHint={handleHint}
              onSkipReplay={handleSkipReplay}
              onReplaySetup={handleReplaySetup}
              onNextPuzzle={handleNextPuzzle}
            />
          </SidePeekHandle>
        )}
      </div>

      {/* Survival Game Over Summary */}
      <PuzzleRunSummaryModal
        open={run.status === 'RUN_OVER'}
        score={run.sessionScore}
        bestScore={progress.bestSurvivalScore}
        solvedCount={run.solvedCount}
        bestRunStreak={run.bestRunStreak}
        xpEarned={run.sessionXp}
        onPlayAgain={() => startSurvivalRun()}
        onSwitchToFreePlay={() => handleChangeMode('free')}
      />
    </div>
  );
}
