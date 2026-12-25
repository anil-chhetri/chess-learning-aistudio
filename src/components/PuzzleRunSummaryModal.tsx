import { useEffect } from 'react';
import { Award, Flame, HeartCrack, RotateCcw } from 'lucide-react';
import { Button } from './Button.tsx';

interface PuzzleRunSummaryModalProps {
  open: boolean;
  score: number;
  bestScore: number;
  solvedCount: number;
  bestRunStreak: number;
  xpEarned: number;
  onPlayAgain: () => void;
  onSwitchToFreePlay: () => void;
}

export function PuzzleRunSummaryModal({
  open,
  score,
  bestScore,
  solvedCount,
  bestRunStreak,
  xpEarned,
  onPlayAgain,
  onSwitchToFreePlay,
}: PuzzleRunSummaryModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onSwitchToFreePlay();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onSwitchToFreePlay]);

  if (!open) return null;

  const isNewRecord = score > 0 && score >= bestScore;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="puzzle-run-summary-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 p-4"
    >
      <div className="bg-white border border-neutral-200 rounded-[12px] shadow-md p-6 w-full max-w-md space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <HeartCrack className="w-5 h-5 text-error shrink-0" aria-hidden="true" />
            <h2
              id="puzzle-run-summary-title"
              className="font-display ds-text-display text-neutral-900"
            >
              Survival Run Over
            </h2>
          </div>
          <p className="ds-text-body text-neutral-500">
            {isNewRecord
              ? 'New personal best! Ready for another run?'
              : 'Out of hearts — review the trap in Free Play or start a fresh run.'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 bg-neutral-50 border border-neutral-200 rounded-[12px] p-4">
          <div>
            <div className="ds-text-meta text-neutral-500">Score</div>
            <div className="ds-text-display font-mono-tabular text-neutral-900">
              {score}
            </div>
          </div>
          <div>
            <div className="ds-text-meta text-neutral-500">Solved</div>
            <div className="ds-text-display font-mono-tabular text-neutral-900">
              {solvedCount}
            </div>
          </div>
          <div>
            <div className="ds-text-meta text-neutral-500 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-accent-500" aria-hidden="true" />
              Streak
            </div>
            <div className="ds-text-display font-mono-tabular text-neutral-900">
              {bestRunStreak}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 ds-text-body text-neutral-700 bg-primary-50 border border-primary-100 rounded-[10px] px-3.5 py-2.5">
          <span className="flex items-center gap-2">
            <Award className="w-4 h-4 text-primary-700 shrink-0" aria-hidden="true" />
            XP Earned This Run
          </span>
          <span className="font-mono-tabular font-semibold text-primary-900">
            +{xpEarned} XP
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <Button
            variant="primary"
            size="md"
            onClick={onPlayAgain}
            className="flex-1"
            aria-label="Play Again"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Play Again</span>
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={onSwitchToFreePlay}
            className="flex-1"
            aria-label="Switch to Free Play"
          >
            <span>Switch to Free Play</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
