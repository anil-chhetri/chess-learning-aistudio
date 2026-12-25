import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Check,
  Compass,
  Copy,
  MoreHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { calculateAccuracy } from '../lib/drill.ts';
import { Button } from './Button.tsx';
import type { SessionMode } from './TurnBanner.tsx';

interface BoardToolbarProps {
  sessionMode: SessionMode;
  muted: boolean;
  fen: string;
  drillIndex: number;
  totalMoves: number;
  correctMoves: number;
  mistakes: number;
  showProgress: boolean;
  onChangeSessionMode: (mode: SessionMode) => void;
  onFlipBoard: () => void;
  onToggleMute: () => void;
}

export function BoardToolbar({
  sessionMode,
  muted,
  fen,
  drillIndex,
  totalMoves,
  correctMoves,
  mistakes,
  showProgress,
  onChangeSessionMode,
  onFlipBoard,
  onToggleMute,
}: BoardToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedFen, setCopiedFen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleCopyFen = async () => {
    try {
      await navigator.clipboard.writeText(fen);
      setCopiedFen(true);
      window.setTimeout(() => setCopiedFen(false), 1600);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const accuracy = calculateAccuracy(correctMoves, mistakes);
  const progressPct =
    totalMoves > 0
      ? Math.min(100, Math.round((drillIndex / totalMoves) * 100))
      : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div
            role="group"
            aria-label="Session mode"
            className="inline-flex rounded-[10px] border border-neutral-300 bg-neutral-100 p-0.5 shrink-0"
          >
            <button
              type="button"
              aria-pressed={sessionMode === 'test'}
              onClick={() => onChangeSessionMode('test')}
              title="Test: Unassisted drill (on-demand Hint)"
              className={`inline-flex items-center gap-1.5 h-[28px] px-2.5 ds-text-label rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
                sessionMode === 'test'
                  ? 'bg-primary-700 text-white shadow-xs'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Test
            </button>
            <button
              type="button"
              aria-pressed={sessionMode === 'practice'}
              onClick={() => onChangeSessionMode('practice')}
              title="Practice: See hints & arrows"
              className={`inline-flex items-center gap-1.5 h-[28px] px-2.5 ds-text-label rounded-[8px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
                sessionMode === 'practice'
                  ? 'bg-primary-700 text-white shadow-xs'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              Practice
            </button>
          </div>

          {showProgress && (
            <div
              aria-label="Drill progress"
              className="hidden sm:flex items-center gap-2 ds-text-meta font-mono-tabular text-neutral-600 whitespace-nowrap truncate"
            >
              <span className="font-semibold text-neutral-900">
                {drillIndex}/{totalMoves}
              </span>
              <span aria-hidden="true" className="text-neutral-300">
                ·
              </span>
              <span>{accuracy}% acc</span>
              {mistakes > 0 && (
                <>
                  <span aria-hidden="true" className="text-neutral-300">
                    ·
                  </span>
                  <span className="text-error font-semibold">
                    {mistakes} err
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
            onClick={onFlipBoard}
            aria-label="Flip board"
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

          {/* Overflow ... Menu containing Position FEN + Copy */}
          <div className="relative" ref={menuRef}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="More board options"
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </Button>

            {menuOpen && (
              <div
                role="dialog"
                aria-label="Board utilities and FEN"
                className="absolute right-0 mt-2 w-72 sm:w-80 bg-white border border-neutral-200 rounded-[12px] shadow-md p-4 z-40 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="ds-text-label text-neutral-700">
                    Position FEN
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleCopyFen}
                    aria-label="Copy FEN"
                  >
                    {copiedFen ? (
                      <>
                        <Check
                          className="w-3.5 h-3.5 text-success"
                          aria-hidden="true"
                        />
                        <span className="text-info">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy FEN</span>
                      </>
                    )}
                  </Button>
                </div>
                <p className="ds-text-meta font-mono-tabular text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-[8px] px-3 py-2 break-all select-all">
                  {fen}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Slim Hairline Progress Track */}
      {showProgress && (
        <div
          role="progressbar"
          aria-valuenow={drillIndex}
          aria-valuemin={0}
          aria-valuemax={totalMoves}
          aria-label={`Progress ${progressPct}%`}
          className="w-full h-[3px] bg-neutral-200 rounded-full overflow-hidden"
        >
          <div
            className="h-full bg-primary-500 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </div>
  );
}
