import { useCallback, useEffect, useRef, useState } from 'react';
import type { Square } from 'chess.js';
import {
  AlertCircle,
  Layers,
  Lightbulb,
  Repeat,
} from 'lucide-react';
import { BoardToolbar } from './components/BoardToolbar.tsx';
import { Button } from './components/Button.tsx';
import { ChessBoard } from './components/ChessBoard.tsx';
import { CoachChatPanel } from './components/CoachChatPanel.tsx';
import { CompletionModal } from './components/CompletionModal.tsx';
import { FormatSpecView } from './components/FormatSpecView.tsx';
import { MoveHistory } from './components/MoveHistory.tsx';
import { NotebookView } from './components/NotebookView.tsx';
import { OpeningList } from './components/OpeningList.tsx';
import { ParserLab } from './components/ParserLab.tsx';
import { PuzzlesView } from './components/PuzzlesView.tsx';
import { SidePeekHandle } from './components/SidePeekHandle.tsx';
import { TurnBanner, type SessionMode } from './components/TurnBanner.tsx';
import {
  applyOpponentDrillMove,
  applyUserDrillMove,
  calculateAccuracy,
  computeGuidedMove,
  computeHintSquares,
  CORRECT_FEEDBACK_MS,
  createIdleDrillState,
  DRILL_STATES,
  getNextPracticeVariation,
  getVariationKey,
  LOOP_DELAY_MS,
  OPPONENT_DELAY_MS,
  startVariationDrill,
  WRONG_FLASH_MS,
  type DrillState,
} from './lib/drill.ts';
import {
  loadOpeningsFromManifest,
  type LoadedOpeningEntry,
} from './lib/loader.ts';
import {
  getVariationStatus,
  recordVariationAttempt,
  recordVariationCompletion,
  type VariationStats,
} from './lib/mastery.ts';
import type { ParsedVariation, PlayerColor } from './lib/parser.ts';
import { loadPgnOpenings } from './lib/pgnToOpening.ts';
import { playMoveSound } from './lib/sound.ts';
import {
  loadTrainerProgress,
  saveLastSelection,
  saveMistakesByVariation,
  saveVariationStats,
} from './lib/storage.ts';

type AppTab = 'board' | 'puzzles' | 'notebook' | 'parser' | 'spec';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('board');
  const [sessionMode, setSessionMode] = useState<SessionMode>('test');
  const [loadingOpenings, setLoadingOpenings] = useState(true);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [openings, setOpenings] = useState<LoadedOpeningEntry[]>([]);
  const [selectedOpeningPath, setSelectedOpeningPath] = useState<string | null>(
    null,
  );
  const [drill, setDrill] = useState<DrillState>(() => createIdleDrillState());
  const [orientationOverride, setOrientationOverride] =
    useState<PlayerColor | null>(null);
  const [autoLoop, setAutoLoop] = useState(false);
  const [practiceAll, setPracticeAll] = useState(false);
  const [practiceAllComplete, setPracticeAllComplete] = useState(false);
  const [mistakesByVariation, setMistakesByVariation] = useState<
    Record<string, number>
  >(() => loadTrainerProgress().mistakesByVariation);
  const [variationStats, setVariationStats] = useState<
    Record<string, VariationStats>
  >(() => loadTrainerProgress().variationStats);
  const [completionDismissed, setCompletionDismissed] = useState(false);
  const [completionElapsedSec, setCompletionElapsedSec] = useState(1);
  const [muted, setMuted] = useState(false);
  const [showLibrary, setShowLibrary] = useState(true);
  const [showMoves, setShowMoves] = useState(true);
  const [showCoach, setShowCoach] = useState(true);
  const [devToolsOpen, setDevToolsOpen] = useState(false);

  const opponentTimerRef = useRef<number | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const wrongFlashTimerRef = useRef<number | null>(null);
  const correctFeedbackTimerRef = useRef<number | null>(null);
  const drillStartMsRef = useRef<number>(Date.now());
  const attemptRecordedRef = useRef<boolean>(false);
  const completionRecordedRef = useRef<boolean>(false);
  const libraryContainerRef = useRef<HTMLDivElement | null>(null);

  const clearPendingTimers = useCallback(() => {
    if (opponentTimerRef.current !== null) {
      window.clearTimeout(opponentTimerRef.current);
      opponentTimerRef.current = null;
    }
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (wrongFlashTimerRef.current !== null) {
      window.clearTimeout(wrongFlashTimerRef.current);
      wrongFlashTimerRef.current = null;
    }
    if (correctFeedbackTimerRef.current !== null) {
      window.clearTimeout(correctFeedbackTimerRef.current);
      correctFeedbackTimerRef.current = null;
    }
  }, []);

  const beginVariationDrill = useCallback(
    (
      openingPath: string,
      variation: ParsedVariation,
      initialMistakes = 0,
    ) => {
      clearPendingTimers();
      setPracticeAllComplete(false);
      setCompletionDismissed(false);
      setOrientationOverride(null);
      setSelectedOpeningPath(openingPath);
      drillStartMsRef.current = Date.now();
      attemptRecordedRef.current = false;
      completionRecordedRef.current = false;
      saveLastSelection(openingPath, variation.name);
      setDrill(startVariationDrill(openingPath, variation, initialMistakes));
    },
    [clearPendingTimers],
  );

  // Hydrate library (Markdown openings + saved PGNs) + restore localStorage progress on mount
  useEffect(() => {
    let cancelled = false;

    async function hydrateLibrary() {
      setLoadingOpenings(true);
      const [result, pgnEntries] = await Promise.all([
        loadOpeningsFromManifest(),
        loadPgnOpenings(),
      ]);
      if (cancelled) return;

      const combinedOpenings = [...result.openings, ...pgnEntries];
      setOpenings(combinedOpenings);
      setLoadErrors(result.errors);

      const saved = loadTrainerProgress();
      setMistakesByVariation(saved.mistakesByVariation);
      setVariationStats(saved.variationStats);

      const matchedEntry =
        combinedOpenings.find((o) => o.path === saved.lastOpening) ??
        combinedOpenings[0] ??
        null;

      if (matchedEntry) {
        setSelectedOpeningPath(matchedEntry.path);
        const matchedVariation =
          matchedEntry.parsed.variations.find(
            (v) => v.valid && v.name === saved.lastVariation,
          ) ??
          matchedEntry.parsed.variations.find((v) => v.valid) ??
          null;

        if (matchedVariation) {
          const varKey = getVariationKey(
            matchedEntry.path,
            matchedVariation.name,
          );
          const restoredMistakes = saved.mistakesByVariation[varKey] ?? 0;
          drillStartMsRef.current = Date.now();
          attemptRecordedRef.current = false;
          completionRecordedRef.current = false;
          saveLastSelection(matchedEntry.path, matchedVariation.name);
          setDrill(
            startVariationDrill(
              matchedEntry.path,
              matchedVariation,
              restoredMistakes,
            ),
          );
        }
      }

      setLoadingOpenings(false);
    }

    hydrateLibrary();
    return () => {
      cancelled = true;
      clearPendingTimers();
    };
  }, [clearPendingTimers]);

  const refreshPgnLibrary = useCallback(async () => {
    const pgnEntries = await loadPgnOpenings();
    setOpenings((prev) => {
      const mdOnly = prev.filter((item) => !item.path.startsWith('pgn/'));
      return [...mdOnly, ...pgnEntries];
    });
  }, []);

  // Opponent auto-play after 600ms when status === OPPONENT_TURN
  useEffect(() => {
    if (drill.status !== DRILL_STATES.OPPONENT_TURN) return;

    opponentTimerRef.current = window.setTimeout(() => {
      opponentTimerRef.current = null;
      setDrill((prev) => {
        const outcome = applyOpponentDrillMove(prev);
        if (outcome.soundType) {
          playMoveSound(outcome.soundType, muted);
        }
        return outcome.state;
      });
    }, OPPONENT_DELAY_MS);

    return () => {
      if (opponentTimerRef.current !== null) {
        window.clearTimeout(opponentTimerRef.current);
        opponentTimerRef.current = null;
      }
    };
  }, [drill.status, drill.drillIndex, drill.variation?.name, muted]);

  // Record completion & elapsed time once when VARIATION_COMPLETE is reached
  useEffect(() => {
    if (
      drill.status !== DRILL_STATES.VARIATION_COMPLETE ||
      !drill.openingPath ||
      !drill.variation ||
      completionRecordedRef.current
    ) {
      return;
    }

    completionRecordedRef.current = true;
    const elapsedSec = Math.max(
      1,
      Math.round((Date.now() - drillStartMsRef.current) / 1000),
    );
    setCompletionElapsedSec(elapsedSec);

    const varKey = getVariationKey(drill.openingPath, drill.variation.name);
    const accuracy = calculateAccuracy(drill.correctMoves, drill.mistakes);

    setVariationStats((prev) => {
      const updated = {
        ...prev,
        [varKey]: recordVariationCompletion(prev[varKey], accuracy),
      };
      saveVariationStats(updated);
      return updated;
    });
  }, [
    drill.status,
    drill.openingPath,
    drill.variation,
    drill.correctMoves,
    drill.mistakes,
  ]);

  // Auto-Loop or Practice All transition after 1500ms on VARIATION_COMPLETE
  useEffect(() => {
    if (drill.status !== DRILL_STATES.VARIATION_COMPLETE || !drill.variation) {
      return;
    }
    if (!autoLoop && !practiceAll) return;

    loopTimerRef.current = window.setTimeout(() => {
      loopTimerRef.current = null;

      if (autoLoop && drill.openingPath && drill.variation) {
        const varKey = getVariationKey(drill.openingPath, drill.variation.name);
        setMistakesByVariation((prev) => {
          const next = { ...prev, [varKey]: 0 };
          saveMistakesByVariation(next);
          return next;
        });
        beginVariationDrill(drill.openingPath, drill.variation, 0);
        return;
      }

      if (practiceAll && drill.openingPath && drill.variation) {
        const activeEntry = openings.find((o) => o.path === drill.openingPath);
        const nextVar = activeEntry
          ? getNextPracticeVariation(
              activeEntry.parsed.variations,
              drill.variation.name,
            )
          : null;

        if (nextVar) {
          const nextKey = getVariationKey(drill.openingPath, nextVar.name);
          setMistakesByVariation((prev) => {
            const next = { ...prev, [nextKey]: 0 };
            saveMistakesByVariation(next);
            return next;
          });
          beginVariationDrill(drill.openingPath, nextVar, 0);
        } else {
          setPracticeAllComplete(true);
          setPracticeAll(false);
        }
      }
    }, LOOP_DELAY_MS);

    return () => {
      if (loopTimerRef.current !== null) {
        window.clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
    };
  }, [
    drill.status,
    drill.openingPath,
    drill.variation,
    autoLoop,
    practiceAll,
    openings,
    beginVariationDrill,
  ]);

  const selectedOpeningEntry =
    openings.find((entry) => entry.path === selectedOpeningPath) ?? null;
  const selectedOpening = selectedOpeningEntry?.parsed ?? null;
  const activeVariation = drill.variation;
  const boardOrientation: PlayerColor =
    orientationOverride ??
    (activeVariation?.playerColor === 'black' ? 'black' : 'white');

  const handleMakeMove = useCallback(
    (from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n') => {
      setDrill((prev) => {
        const outcome = applyUserDrillMove(prev, from, to, promotion);
        if (outcome.result === 'ignored') return prev;

        if (outcome.soundType) {
          playMoveSound(outcome.soundType, muted);
        }

        if (
          !attemptRecordedRef.current &&
          prev.openingPath &&
          prev.variation
        ) {
          attemptRecordedRef.current = true;
          const varKey = getVariationKey(prev.openingPath, prev.variation.name);
          setVariationStats((prevStats) => {
            const nextStats = {
              ...prevStats,
              [varKey]: recordVariationAttempt(prevStats[varKey]),
            };
            saveVariationStats(nextStats);
            return nextStats;
          });
        }

        if (outcome.result === 'correct') {
          if (wrongFlashTimerRef.current !== null) {
            window.clearTimeout(wrongFlashTimerRef.current);
            wrongFlashTimerRef.current = null;
          }
          if (correctFeedbackTimerRef.current !== null) {
            window.clearTimeout(correctFeedbackTimerRef.current);
          }
          correctFeedbackTimerRef.current = window.setTimeout(() => {
            correctFeedbackTimerRef.current = null;
            setDrill((curr) =>
              curr.feedback === 'correct' ? { ...curr, feedback: null } : curr,
            );
          }, CORRECT_FEEDBACK_MS);
        }

        if (outcome.result === 'wrong' && prev.openingPath && prev.variation) {
          const varKey = getVariationKey(prev.openingPath, prev.variation.name);
          const updatedMistakes = outcome.state.mistakes;
          setMistakesByVariation((prevMap) => {
            const nextMap = { ...prevMap, [varKey]: updatedMistakes };
            saveMistakesByVariation(nextMap);
            return nextMap;
          });

          if (wrongFlashTimerRef.current !== null) {
            window.clearTimeout(wrongFlashTimerRef.current);
          }
          wrongFlashTimerRef.current = window.setTimeout(() => {
            wrongFlashTimerRef.current = null;
            setDrill((curr) =>
              curr.wrongSquare || curr.feedback === 'wrong'
                ? { ...curr, wrongSquare: null, feedback: null }
                : curr,
            );
          }, WRONG_FLASH_MS);
        }

        return outcome.state;
      });
    },
    [muted],
  );

  const handleHint = useCallback(() => {
    setDrill((prev) => {
      const hint = computeHintSquares(prev);
      if (!hint) return prev;
      return { ...prev, hintSquares: hint };
    });
  }, []);

  const handleResetDrill = useCallback(() => {
    setActiveTab('board');
    if (drill.openingPath && drill.variation) {
      const varKey = getVariationKey(drill.openingPath, drill.variation.name);
      setMistakesByVariation((prev) => {
        const next = { ...prev, [varKey]: 0 };
        saveMistakesByVariation(next);
        return next;
      });
      beginVariationDrill(drill.openingPath, drill.variation, 0);
    }
  }, [drill.openingPath, drill.variation, beginVariationDrill]);

  const handleToggleAutoLoop = useCallback(() => {
    setAutoLoop((prev) => {
      const next = !prev;
      if (next) {
        setPracticeAll(false);
        setPracticeAllComplete(false);
      }
      return next;
    });
  }, []);

  const handleTogglePracticeAll = useCallback(() => {
    setPracticeAll((prev) => {
      const next = !prev;
      if (next) {
        setAutoLoop(false);
        setPracticeAllComplete(false);
      }
      return next;
    });
  }, []);

  const handleSelectOpening = useCallback(
    (openingPath: string) => {
      setSelectedOpeningPath(openingPath);
      const entry = openings.find((item) => item.path === openingPath);
      const firstValid = entry?.parsed.variations.find((v) => v.valid) ?? null;
      if (firstValid) {
        const varKey = getVariationKey(openingPath, firstValid.name);
        const restoredMistakes = mistakesByVariation[varKey] ?? 0;
        beginVariationDrill(openingPath, firstValid, restoredMistakes);
      }
    },
    [openings, mistakesByVariation, beginVariationDrill],
  );

  const handleStartVariationDrill = useCallback(
    (openingPath: string, variation: ParsedVariation) => {
      const varKey = getVariationKey(openingPath, variation.name);
      const restoredMistakes = mistakesByVariation[varKey] ?? 0;
      beginVariationDrill(openingPath, variation, restoredMistakes);
    },
    [mistakesByVariation, beginVariationDrill],
  );

  const handleFlipBoard = useCallback(() => {
    setOrientationOverride((prev) => {
      const current =
        prev ?? (activeVariation?.playerColor === 'black' ? 'black' : 'white');
      return current === 'white' ? 'black' : 'white';
    });
  }, [activeVariation]);

  const handleToggleMute = useCallback(() => {
    setMuted((m) => !m);
  }, []);

  const handleChangeSessionMode = useCallback((mode: SessionMode) => {
    setSessionMode(mode);
    if (mode === 'test') {
      setDrill((prev) =>
        prev.hintSquares ? { ...prev, hintSquares: null } : prev,
      );
    }
  }, []);

  const activeOpeningEntry = openings.find((o) => o.path === drill.openingPath);
  const nextLineInOpening =
    activeOpeningEntry && drill.variation
      ? getNextPracticeVariation(
          activeOpeningEntry.parsed.variations,
          drill.variation.name,
        )
      : null;

  const handleNextLine = useCallback(() => {
    if (!drill.openingPath || !nextLineInOpening) return;
    const nextKey = getVariationKey(drill.openingPath, nextLineInOpening.name);
    setMistakesByVariation((prev) => {
      const next = { ...prev, [nextKey]: 0 };
      saveMistakesByVariation(next);
      return next;
    });
    beginVariationDrill(drill.openingPath, nextLineInOpening, 0);
  }, [drill.openingPath, nextLineInOpening, beginVariationDrill]);

  const handleToggleLibrary = useCallback(() => {
    setShowLibrary((prev) => !prev);
  }, []);

  const handleToggleMoves = useCallback(() => {
    setShowMoves((prev) => !prev);
  }, []);

  const handleToggleCoach = useCallback(() => {
    setShowCoach((prev) => !prev);
  }, []);

  const handleBackToLibrary = useCallback(() => {
    setCompletionDismissed(true);
    setShowLibrary(true);
    window.requestAnimationFrame(() => {
      libraryContainerRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  }, []);

  const guidedMove =
    sessionMode === 'practice' ? computeGuidedMove(drill) : null;
  const activeHintSquares =
    sessionMode === 'practice' && guidedMove
      ? { from: guidedMove.from, to: guidedMove.to }
      : drill.hintSquares;
  const activeArrowMove =
    sessionMode === 'practice' && guidedMove
      ? { from: guidedMove.from, to: guidedMove.to }
      : drill.hintSquares;
  const boardLocked = drill.status !== DRILL_STATES.USER_TURN;
  const canHint = drill.status === DRILL_STATES.USER_TURN;
  const canReset = Boolean(drill.variation);

  const activeVarKey =
    drill.openingPath && drill.variation
      ? getVariationKey(drill.openingPath, drill.variation.name)
      : null;
  const activeVarStats = activeVarKey ? variationStats[activeVarKey] : undefined;
  const showCompletionModal =
    drill.status === DRILL_STATES.VARIATION_COMPLETE &&
    !autoLoop &&
    !practiceAll &&
    !completionDismissed &&
    Boolean(drill.variation);

  const boardGridClass =
    showLibrary && showCoach
      ? 'grid-cols-1 lg:grid-cols-[264px_minmax(0,1fr)_328px] xl:grid-cols-[276px_minmax(0,1fr)_360px]'
      : showLibrary
        ? 'grid-cols-1 md:grid-cols-[264px_minmax(0,1fr)] xl:grid-cols-[276px_minmax(0,1fr)]'
        : showCoach
          ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_336px] xl:grid-cols-[minmax(0,1fr)_368px]'
          : 'grid-cols-1';

  const isFocusMode = !showLibrary && !showCoach;
  const boardStageWidthClass =
    showLibrary && showCoach
      ? 'board-stage-3col'
      : showLibrary || showCoach
        ? 'board-stage-2col'
        : 'board-stage-focus';

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 text-neutral-900 overflow-x-hidden">
      {/* Three-Zone Top Bar */}
      <header className="bg-white border-b border-neutral-200">
        <div className="max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#board"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('board');
            }}
            className="font-display ds-text-heading tracking-tight text-neutral-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-700"
          >
            Chess Opening Trainer
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 lg:gap-7"
          >
            <button
              type="button"
              onClick={() => setActiveTab('board')}
              className={`py-1 ds-text-body-bold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-700 ${
                activeTab === 'board'
                  ? 'border-primary-700 text-neutral-900'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900'
              }`}
            >
              Board
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('puzzles')}
              className={`py-1 ds-text-body-bold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-700 ${
                activeTab === 'puzzles'
                  ? 'border-primary-700 text-neutral-900'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900'
              }`}
            >
              Puzzles
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notebook')}
              className={`py-1 ds-text-body-bold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-700 ${
                activeTab === 'notebook'
                  ? 'border-primary-700 text-neutral-900'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900'
              }`}
            >
              Notebook
            </button>
          </nav>

          <div className="shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={handleResetDrill}
              disabled={!canReset}
              aria-label="Reset drill"
            >
              Reset Drill
            </Button>
          </div>
        </div>
      </header>

      {/* Mobile View Switcher */}
      <div className="md:hidden bg-white border-b border-neutral-200 px-4 py-2 flex items-center gap-5 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('board')}
          className={`py-1 ds-text-label border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'board'
              ? 'border-primary-700 text-neutral-900'
              : 'border-transparent text-neutral-500'
          }`}
        >
          Board
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('puzzles')}
          className={`py-1 ds-text-label border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'puzzles'
              ? 'border-primary-700 text-neutral-900'
              : 'border-transparent text-neutral-500'
          }`}
        >
          Puzzles
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('notebook')}
          className={`py-1 ds-text-label border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'notebook'
              ? 'border-primary-700 text-neutral-900'
              : 'border-transparent text-neutral-500'
          }`}
        >
          Notebook
        </button>
      </div>

      {/* Main Content */}
      <main
        className={`flex-1 max-w-[1680px] w-full mx-auto px-4 sm:px-6 lg:px-8 space-y-4 ${
          activeTab === 'board' && isFocusMode ? 'py-2' : 'py-4'
        }`}
      >
        {/* Content Pipeline Error Banner */}
        {loadErrors.length > 0 && (
          <div
            role="alert"
            className="bg-red-50 border border-red-300 text-error rounded-[12px] p-4 flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="ds-text-body space-y-1">
              {loadErrors.map((errMsg, idx) => (
                <p key={idx} className="font-semibold">
                  {errMsg}
                </p>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'board' && (
          <div className={`grid ${boardGridClass} gap-4 xl:gap-5 items-start`}>
            {/* Opening List with Mastery Status Badges (Left Sidebar, Hideable + Side Arrow Peek/Open) */}
            {showLibrary ? (
              <div ref={libraryContainerRef} className="min-w-0 order-2 md:order-1">
                <OpeningList
                  loading={loadingOpenings}
                  openings={openings}
                  selectedOpeningPath={selectedOpeningPath}
                  selectedVariationName={activeVariation?.name ?? null}
                  mistakesByVariation={mistakesByVariation}
                  variationStats={variationStats}
                  onSelectOpening={handleSelectOpening}
                  onStartVariationDrill={handleStartVariationDrill}
                  onHide={handleToggleLibrary}
                />
              </div>
            ) : (
              <SidePeekHandle
                side="left"
                label="Opening Library"
                onOpen={handleToggleLibrary}
              >
                <OpeningList
                  loading={loadingOpenings}
                  openings={openings}
                  selectedOpeningPath={selectedOpeningPath}
                  selectedVariationName={activeVariation?.name ?? null}
                  mistakesByVariation={mistakesByVariation}
                  variationStats={variationStats}
                  onSelectOpening={handleSelectOpening}
                  onStartVariationDrill={handleStartVariationDrill}
                />
              </SidePeekHandle>
            )}

            {/* Centered Streamlined Board Stage */}
            <section
              aria-label="Interactive Drill Chessboard"
              className={`min-w-0 order-1 ${
                showLibrary ? 'lg:order-2' : ''
              } flex flex-col items-center justify-start bg-white border border-neutral-200 rounded-[12px] shadow-sm ${
                isFocusMode ? 'p-2.5 sm:p-3' : 'p-3 sm:p-4'
              }`}
            >
              <div className={`${boardStageWidthClass} flex flex-col gap-2`}>
                {/* Combined Mode + Inline Progress + Board Utility Bar */}
                <BoardToolbar
                  sessionMode={sessionMode}
                  muted={muted}
                  fen={drill.fen}
                  drillIndex={drill.drillIndex}
                  totalMoves={activeVariation?.moves.length ?? 0}
                  correctMoves={drill.correctMoves}
                  mistakes={drill.mistakes}
                  showProgress={Boolean(
                    activeVariation && drill.status !== DRILL_STATES.IDLE,
                  )}
                  onChangeSessionMode={handleChangeSessionMode}
                  onFlipBoard={handleFlipBoard}
                  onToggleMute={handleToggleMute}
                />

                {/* Turn Banner */}
                <TurnBanner
                  drill={drill}
                  sessionMode={sessionMode}
                  guidedMove={guidedMove}
                  practiceAllComplete={practiceAllComplete}
                />

                {/* Chessboard */}
                <ChessBoard
                  fen={drill.fen}
                  orientation={boardOrientation}
                  lastMove={drill.lastMove}
                  locked={boardLocked}
                  hintSquares={activeHintSquares}
                  arrowMove={activeArrowMove}
                  wrongSquare={drill.wrongSquare}
                  onMakeMove={handleMakeMove}
                />

                {/* Horizontal Move History (Thin hover/click bar when hidden) */}
                <MoveHistory
                  history={drill.history}
                  pinned={showMoves}
                  onToggle={handleToggleMoves}
                />

                {/* 3 Coaching Controls: Hint, Auto-Loop, Practice All */}
                <div
                  role="group"
                  aria-label="Coaching controls"
                  className="grid grid-cols-3 gap-2"
                >
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleHint}
                    disabled={!canHint}
                    aria-label="Show hint"
                    title={
                      sessionMode === 'test'
                        ? 'Show hint for the current move'
                        : 'Practice: Highlight next move'
                    }
                  >
                    <Lightbulb
                      className="w-4 h-4 text-accent-500"
                      aria-hidden="true"
                    />
                    <span>Hint</span>
                  </Button>

                  <Button
                    variant={autoLoop ? 'primary' : 'secondary'}
                    size="sm"
                    aria-pressed={autoLoop}
                    aria-label="Toggle auto-loop"
                    onClick={handleToggleAutoLoop}
                  >
                    <Repeat className="w-4 h-4" aria-hidden="true" />
                    <span>Auto-Loop</span>
                  </Button>

                  <Button
                    variant={practiceAll ? 'primary' : 'secondary'}
                    size="sm"
                    aria-pressed={practiceAll}
                    aria-label="Toggle practice all variations"
                    onClick={handleTogglePracticeAll}
                  >
                    <Layers className="w-4 h-4" aria-hidden="true" />
                    <span>Practice All</span>
                  </Button>
                </div>
              </div>
            </section>

            {/* Right-Hand Progressive Coach Chat Panel (Hideable + Right Peek Handle) */}
            {showCoach ? (
              <div className="min-w-0 order-3">
                <CoachChatPanel
                  opening={selectedOpening}
                  selectedVariation={activeVariation}
                  drillIndex={drill.drillIndex}
                  isComplete={drill.status === DRILL_STATES.VARIATION_COMPLETE}
                  sessionMode={sessionMode}
                  wrongAttemptSeq={drill.wrongAttemptSeq}
                  guidedMoveSan={guidedMove?.san ?? null}
                  onHide={handleToggleCoach}
                />
              </div>
            ) : (
              <SidePeekHandle
                side="right"
                label="Coach Notes"
                onOpen={handleToggleCoach}
              >
                <CoachChatPanel
                  opening={selectedOpening}
                  selectedVariation={activeVariation}
                  drillIndex={drill.drillIndex}
                  isComplete={drill.status === DRILL_STATES.VARIATION_COMPLETE}
                  sessionMode={sessionMode}
                  wrongAttemptSeq={drill.wrongAttemptSeq}
                  guidedMoveSan={guidedMove?.san ?? null}
                />
              </SidePeekHandle>
            )}
          </div>
        )}

        {activeTab === 'puzzles' && (
          <PuzzlesView muted={muted} onToggleMute={handleToggleMute} />
        )}

        {activeTab === 'notebook' && (
          <NotebookView
            muted={muted}
            onToggleMute={handleToggleMute}
            onPgnsChanged={() => void refreshPgnLibrary()}
          />
        )}

        {activeTab === 'parser' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="ds-text-meta text-neutral-500">
                Developer Tool · Parser Lab
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('board')}
                className="ds-text-meta font-semibold text-primary-700 hover:text-primary-900 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded"
              >
                Back to study
              </button>
            </div>
            <ParserLab
              openings={openings
                .filter((entry) => !entry.path.startsWith('pgn/'))
                .map((entry) => ({
                  path: entry.path,
                  title: entry.parsed.title || entry.path,
                  rawMarkdown: entry.rawMarkdown,
                }))}
            />
          </div>
        )}

        {activeTab === 'spec' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="ds-text-meta text-neutral-500">
                Developer Tool · Format Spec
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('board')}
                className="ds-text-meta font-semibold text-primary-700 hover:text-primary-900 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded"
              >
                Back to study
              </button>
            </div>
            <FormatSpecView />
          </div>
        )}
      </main>

      {/* Quiet Footer Keeping Developer Tools Out of Primary Navigation */}
      <footer className="border-t border-neutral-200 bg-white/70">
        <div className="max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 ds-text-meta text-neutral-500">
          <span>
            Saved PGNs live in{' '}
            <span className="font-mono-tabular text-neutral-700">public/pgn/</span>{' '}
            and trap puzzles load from{' '}
            <span className="font-mono-tabular text-neutral-700">public/puzzle/</span>.
          </span>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setDevToolsOpen((prev) => !prev)}
              aria-expanded={devToolsOpen}
              className="hover:text-neutral-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded"
            >
              Developer tools
            </button>
            {devToolsOpen && (
              <>
                <span aria-hidden="true" className="text-neutral-300">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('parser')}
                  className={`whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded ${
                    activeTab === 'parser'
                      ? 'font-semibold text-primary-700'
                      : 'hover:text-neutral-900'
                  }`}
                >
                  Parser Lab
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('spec')}
                  className={`whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded ${
                    activeTab === 'spec'
                      ? 'font-semibold text-primary-700'
                      : 'hover:text-neutral-900'
                  }`}
                >
                  Format Spec
                </button>
              </>
            )}
          </div>
        </div>
      </footer>

      {/* Sprint 2.3 Line Completion Modal */}
      {drill.variation && (
        <CompletionModal
          open={showCompletionModal}
          openingTitle={activeOpeningEntry?.parsed.title ?? ''}
          variationName={drill.variation.name}
          totalMoves={drill.variation.moves.length}
          correctMoves={drill.correctMoves}
          mistakes={drill.mistakes}
          elapsedSeconds={completionElapsedSec}
          masteryStatus={getVariationStatus(activeVarStats)}
          highAccuracyCompletions={activeVarStats?.highAccuracyCompletions ?? 0}
          hasNextLine={Boolean(nextLineInOpening)}
          onPracticeAgain={handleResetDrill}
          onNextLine={handleNextLine}
          onBackToLibrary={handleBackToLibrary}
        />
      )}
    </div>
  );
}
