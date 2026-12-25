import {
  ArrowRight,
  Award,
  CheckCircle2,
  FastForward,
  Flame,
  Heart,
  Lightbulb,
  PanelRightClose,
  RotateCcw,
} from 'lucide-react';
import {
  buildIdeaClue,
  type PuzzleRunState,
} from '../lib/puzzleEngine.ts';
import type { PuzzleProgressStore } from '../lib/puzzleStorage.ts';
import { Button } from './Button.tsx';

interface PuzzlePanelProps {
  run: PuzzleRunState;
  progress: PuzzleProgressStore;
  hasNextPuzzle: boolean;
  onHint: () => void;
  onSkipReplay: () => void;
  onReplaySetup: () => void;
  onNextPuzzle: () => void;
  onHide?: () => void;
}

export function PuzzlePanel({
  run,
  progress,
  hasNextPuzzle,
  onHint,
  onSkipReplay,
  onReplaySetup,
  onNextPuzzle,
  onHide,
}: PuzzlePanelProps) {
  const puzzle = run.puzzle;
  const expectedMove = puzzle ? puzzle.moves[run.plyIndex] : undefined;
  const ideaClue =
    puzzle && expectedMove && run.hintTier >= 1
      ? buildIdeaClue(expectedMove, puzzle.headerHint)
      : null;

  const isSurvival = run.mode === 'survival';
  const canHint = run.status === 'PLAYER_TURN' && run.hintTier < 3;
  const nextHintLabel =
    run.hintTier === 0
      ? 'Idea Clue'
      : run.hintTier === 1
        ? 'Highlight Piece'
        : run.hintTier === 2
          ? 'Show Arrow'
          : 'All Hints Shown';

  const playerTurnChar = puzzle?.playerColor === 'white' ? 'w' : 'b';
  const remainingUserMoves = puzzle
    ? puzzle.moves
        .slice(run.plyIndex)
        .filter((m) => m.turn === playerTurnChar).length
    : 0;
  const solvedUserMoves = puzzle
    ? Math.max(0, puzzle.userMovesCount - remainingUserMoves)
    : 0;

  return (
    <aside
      aria-label="Puzzle Status and Clues"
      className="bg-white border border-neutral-200 rounded-[12px] shadow-sm p-4 flex flex-col gap-4 h-full"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-3">
        <h2 className="ds-text-heading text-neutral-900">Trap Coach</h2>
        {onHide && (
          <button
            type="button"
            onClick={onHide}
            aria-label="Hide trap coach"
            title="Hide trap coach"
            className="p-1 text-neutral-500 hover:text-neutral-900 rounded-[6px] hover:bg-neutral-100 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-primary-700"
          >
            <PanelRightClose className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Compact Run HUD */}
      <div className="grid grid-cols-3 gap-2 bg-neutral-50 border border-neutral-200 rounded-[10px] p-3">
        <div className="space-y-0.5">
          <div className="ds-text-meta text-neutral-500">
            {isSurvival ? 'Hearts' : 'Mode'}
          </div>
          {isSurvival ? (
            <div
              aria-label={`${run.hearts} of ${run.maxHearts} hearts remaining`}
              className="flex items-center gap-1"
            >
              {Array.from({ length: run.maxHearts }).map((_, idx) => (
                <Heart
                  key={idx}
                  className={`w-4 h-4 ${
                    idx < run.hearts
                      ? 'text-error fill-error'
                      : 'text-neutral-300'
                  }`}
                  aria-hidden="true"
                />
              ))}
              <span className="ds-text-meta font-mono-tabular font-semibold text-neutral-800 ml-0.5">
                {run.hearts}/{run.maxHearts}
              </span>
            </div>
          ) : (
            <div className="ds-text-body-bold text-neutral-900">Free</div>
          )}
        </div>

        <div className="space-y-0.5">
          <div className="ds-text-meta text-neutral-500 flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-accent-500" aria-hidden="true" />
            Streak
          </div>
          <div className="ds-text-heading font-mono-tabular text-neutral-900">
            {run.streak}
            <span className="ds-text-meta text-neutral-500 font-normal ml-1">
              best {Math.max(progress.bestStreak, run.bestRunStreak)}
            </span>
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="ds-text-meta text-neutral-500 flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-primary-700" aria-hidden="true" />
            XP
          </div>
          <div className="ds-text-heading font-mono-tabular text-neutral-900">
            {progress.totalXp}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {!puzzle && (
        <p className="ds-text-body text-neutral-500">
          Select a trap from the Puzzle Packs list or start a shuffled Survival run.
        </p>
      )}

      {puzzle && (
        <>
          {/* Puzzle Metadata */}
          <div className="space-y-1">
            <h3 className="font-display ds-text-heading text-neutral-900 leading-snug">
              {puzzle.title}
            </h3>
            <p className="ds-text-meta text-neutral-500 font-mono-tabular">
              {[
                puzzle.eco,
                puzzle.opening,
                puzzle.playerColor === 'white' ? 'White to play' : 'Black to play',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          {/* Lead-in Replay State */}
          {run.status === 'REPLAYING' && (
            <div className="bg-neutral-50 border border-neutral-200 rounded-[10px] p-3.5 space-y-3 animate-coach-in">
              <div className="space-y-1">
                <p className="ds-text-body-bold text-neutral-900">
                  Setting up the trap...
                </p>
                <p className="ds-text-meta text-neutral-600 font-mono-tabular">
                  Move {run.plyIndex} of {puzzle.puzzleStartPly} lead-in
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={onSkipReplay}
                aria-label="Skip replay to puzzle turn"
                className="w-full"
              >
                <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Skip to Your Turn</span>
              </Button>
            </div>
          )}

          {/* Active Solving State */}
          {(run.status === 'PLAYER_TURN' || run.status === 'OPPONENT_REPLY') && (
            <div className="space-y-3 flex-1">
              <div className="bg-primary-50 border border-primary-100 rounded-[10px] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="ds-text-label text-primary-900">
                    {run.status === 'OPPONENT_REPLY'
                      ? 'Opponent responding...'
                      : 'Your Mission'}
                  </span>
                  <span className="ds-text-meta font-mono-tabular text-primary-700">
                    {solvedUserMoves}/{puzzle.userMovesCount}
                  </span>
                </div>
                <p className="ds-text-body text-neutral-800">
                  {puzzle.promptLabel}
                </p>
              </div>

              {/* Latest Move Commentary */}
              {run.lastPlayedComment && (
                <div className="bg-neutral-50 border border-neutral-200 rounded-[10px] p-3 space-y-1 animate-coach-in">
                  <div className="ds-text-meta font-semibold text-neutral-500">
                    Latest Move Note
                  </div>
                  <p className="ds-text-body text-neutral-700 leading-relaxed">
                    {run.lastPlayedComment}
                  </p>
                </div>
              )}

              {/* Progressive 3-Tier Hint Ladder */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="ds-text-label text-neutral-700">
                    Hints ({run.hintTier}/3)
                  </span>
                  {run.hintsUsedOnPuzzle > 0 && (
                    <span className="ds-text-meta font-mono-tabular text-neutral-500">
                      −{run.hintsUsedOnPuzzle * 20} XP
                    </span>
                  )}
                </div>

                {ideaClue && (
                  <div className="bg-accent-100/70 border border-accent-500/30 rounded-[10px] p-3 space-y-1 animate-coach-in">
                    <div className="ds-text-meta font-semibold text-neutral-900">
                      1. Idea Clue
                    </div>
                    <p className="ds-text-body text-neutral-800 leading-relaxed">
                      {ideaClue}
                    </p>
                  </div>
                )}

                {run.hintTier >= 2 && (
                  <p className="ds-text-meta text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-[8px] px-3 py-2 animate-coach-in">
                    2. The key piece is highlighted on the board.
                  </p>
                )}

                {run.hintTier >= 3 && (
                  <p className="ds-text-meta text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-[8px] px-3 py-2 animate-coach-in">
                    3. Follow the amber arrow on the board to complete the move.
                  </p>
                )}

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onHint}
                  disabled={!canHint}
                  aria-label={nextHintLabel}
                  className="w-full"
                >
                  <Lightbulb
                    className="w-4 h-4 text-accent-500"
                    aria-hidden="true"
                  />
                  <span>
                    {canHint ? `${nextHintLabel} (−20 XP)` : nextHintLabel}
                  </span>
                </Button>
              </div>
            </div>
          )}

          {/* Solved State + Why It Works */}
          {run.status === 'SOLVED' && (
            <div className="space-y-3 flex-1 animate-coach-in">
              <div className="bg-primary-50 border border-primary-100 rounded-[10px] p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className="w-5 h-5 text-success shrink-0"
                    aria-hidden="true"
                  />
                  <span className="ds-text-heading text-neutral-900">
                    Trap Solved!
                  </span>
                </div>

                {run.lastReward && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 ds-text-meta font-mono-tabular text-neutral-700">
                    <span className="font-semibold text-success">
                      +{run.lastReward.totalXp} XP
                    </span>
                    <span aria-hidden="true" className="text-neutral-300">
                      ·
                    </span>
                    <span>+{run.lastReward.scoreDelta} pts</span>
                    {run.lastReward.streakBonus > 0 && (
                      <>
                        <span aria-hidden="true" className="text-neutral-300">
                          ·
                        </span>
                        <span>+{run.lastReward.streakBonus} streak</span>
                      </>
                    )}
                    {run.lastReward.hintPenalty > 0 && (
                      <>
                        <span aria-hidden="true" className="text-neutral-300">
                          ·
                        </span>
                        <span>−{run.lastReward.hintPenalty} hints</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {puzzle.lessonNote && (
                <div className="bg-neutral-50 border border-neutral-200 rounded-[10px] p-3.5 space-y-1">
                  <div className="ds-text-label text-neutral-900">
                    Why It Works
                  </div>
                  <p className="ds-text-body text-neutral-700 leading-relaxed">
                    {puzzle.lessonNote}
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onNextPuzzle}
                  aria-label="Next puzzle"
                  className="w-full"
                >
                  <span>
                    {hasNextPuzzle ? 'Next Trap' : 'Play Again'}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onReplaySetup}
                  aria-label="Replay trap from start"
                  className="w-full"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Replay Trap</span>
                </Button>
              </div>
            </div>
          )}

          {/* Survival Run Summary Note */}
          {run.mode === 'survival' && run.status !== 'SOLVED' && (
            <div className="mt-auto pt-3 border-t border-neutral-200 flex items-center justify-between ds-text-meta font-mono-tabular text-neutral-500">
              <span>Run Score: {run.sessionScore}</span>
              <span>Solved: {run.solvedCount}</span>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
