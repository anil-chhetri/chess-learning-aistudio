import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Download,
  FlipVertical2,
  FolderPlus,
  RotateCcw,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  clearNotebookSession,
  loadNotebookGames,
  saveNotebookGames,
} from '../lib/notebookStorage.ts';
import {
  applyNotebookMove,
  countSessionStats,
  countSubtree,
  createEmptySession,
  deleteBranch,
  deriveMultiPgnTitle,
  derivePgnGameSubheading,
  getCurrentNode,
  getFenTurnAndMove,
  getLastMoveForNode,
  getMoveDisplayLabel,
  isOnMainLine,
  navigateBack,
  navigateEnd,
  navigateForward,
  navigateStart,
  parsePgnGames,
  promoteVariation,
  serializeSessionToPgn,
  serializeSessionsToPgn,
  setCurrentNode,
  updateNodeComment,
  type NotebookSession,
} from '../lib/notebookTree.ts';
import {
  deleteSavedPgn,
  formatTitleFromFilename,
  listSavedPgns,
  loadSavedPgnContent,
  triggerPgnDownload,
  type SavedPgnEntry,
} from '../lib/pgnLibrary.ts';
import { playMoveSound } from '../lib/sound.ts';
import { Button } from './Button.tsx';
import { ChessBoard } from './ChessBoard.tsx';
import { NotebookImportModal } from './NotebookImportModal.tsx';
import { NotebookMoveTree } from './NotebookMoveTree.tsx';
import { NotebookSaveModal } from './NotebookSaveModal.tsx';
import { SavedPgnPanel } from './SavedPgnPanel.tsx';

interface NotebookViewProps {
  muted: boolean;
  onToggleMute: () => void;
  onPgnsChanged?: () => void;
}

export function NotebookView({
  muted,
  onToggleMute,
  onPgnsChanged,
}: NotebookViewProps) {
  const [initialNotebook] = useState(() => loadNotebookGames());
  const [games, setGames] = useState<NotebookSession[]>(initialNotebook.games);
  const [activeGameIndex, setActiveGameIndex] = useState<number>(
    initialNotebook.activeIndex,
  );
  const safeGameIndex = Math.max(0, Math.min(games.length - 1, activeGameIndex));
  const session = games[safeGameIndex] ?? games[0];

  const setSession = useCallback(
    (updater: NotebookSession | ((prev: NotebookSession) => NotebookSession)) => {
      setGames((prevGames) => {
        const idx = Math.max(0, Math.min(prevGames.length - 1, activeGameIndex));
        const current = prevGames[idx];
        if (!current) return prevGames;
        const next = typeof updater === 'function' ? updater(current) : updater;
        if (next === current) return prevGames;
        const copy = [...prevGames];
        copy[idx] = next;
        return copy;
      });
    },
    [activeGameIndex],
  );
  const [importOpen, setImportOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [savedEntries, setSavedEntries] = useState<SavedPgnEntry[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [folderWritable, setFolderWritable] = useState(false);
  const [activeFilename, setActiveFilename] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState<string>('');
  const [confirmNewOpen, setConfirmNewOpen] = useState(false);
  const [confirmUndoOpen, setConfirmUndoOpen] = useState(false);
  const [copiedState, setCopiedState] = useState<'idle' | 'copied' | 'error'>(
    'idle',
  );
  const [notice, setNotice] = useState<string | null>(null);

  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const pgnOutputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastBranchChoiceRef = useRef<Record<string, string>>({});
  const noticeTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const showTransientNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Auto-save current session(s) in browser storage on every change
  useEffect(() => {
    saveNotebookGames(games, safeGameIndex);
  }, [games, safeGameIndex]);

  const refreshSavedPgns = useCallback(async () => {
    setLoadingSaved(true);
    const result = await listSavedPgns();
    setSavedEntries(result.entries);
    setFolderWritable(result.folderWritable);
    setLoadingSaved(false);
  }, []);

  useEffect(() => {
    void refreshSavedPgns();
  }, [refreshSavedPgns]);

  const currentNode = getCurrentNode(session);
  const lastMove = getLastMoveForNode(currentNode);
  const stats = useMemo(() => countSessionStats(session), [session]);
  const totalStats = useMemo(() => {
    if (games.length <= 1) return stats;
    return games.reduce(
      (acc, g) => {
        const s = countSessionStats(g);
        return {
          moveCount: acc.moveCount + s.moveCount,
          noteCount: acc.noteCount + s.noteCount,
          variationCount: acc.variationCount + s.variationCount,
        };
      },
      { moveCount: 0, noteCount: 0, variationCount: 0 },
    );
  }, [games, stats]);
  const allGameHeaders = useMemo(() => games.map((g) => g.headers), [games]);
  const livePgn = useMemo(
    () =>
      games.length > 1
        ? serializeSessionsToPgn(games)
        : serializeSessionToPgn(session),
    [games, session],
  );
  const onMainLine = useMemo(
    () => isOnMainLine(session.nodes, session.rootId, currentNode.id),
    [session.nodes, session.rootId, currentNode.id],
  );
  const currentMoveLabel = getMoveDisplayLabel(currentNode, session.nodes);
  const { turn, moveNumber } = getFenTurnAndMove(currentNode.fen);

  const positionStatus = useMemo(() => {
    try {
      const chess = new Chess(currentNode.fen);
      if (chess.isCheckmate()) {
        return `${turn === 'w' ? 'Black' : 'White'} wins by checkmate`;
      }
      if (chess.isStalemate()) return 'Draw by stalemate';
      if (chess.isDraw()) return 'Draw';
      if (chess.inCheck()) return `${turn === 'w' ? 'White' : 'Black'} in check`;
    } catch {
      // ignore invalid fen
    }
    return `${turn === 'w' ? 'White' : 'Black'} to move`;
  }, [currentNode.fen, turn]);

  const canGoBack = currentNode.parentId !== null;
  const canGoForward = currentNode.childrenIds.length > 0;
  const isRoot = currentNode.id === session.rootId;

  const handleGoStart = useCallback(() => {
    setConfirmUndoOpen(false);
    setSession((prev) => navigateStart(prev));
  }, []);

  const handleGoBack = useCallback(() => {
    setConfirmUndoOpen(false);
    setSession((prev) => {
      const curr = getCurrentNode(prev);
      if (curr.parentId) {
        lastBranchChoiceRef.current[curr.parentId] = curr.id;
      }
      return navigateBack(prev);
    });
  }, []);

  const handleGoForward = useCallback(() => {
    setConfirmUndoOpen(false);
    setSession((prev) => {
      const curr = getCurrentNode(prev);
      const preferred = lastBranchChoiceRef.current[curr.id];
      return navigateForward(prev, preferred);
    });
  }, []);

  const handleGoEnd = useCallback(() => {
    setConfirmUndoOpen(false);
    setSession((prev) => navigateEnd(prev));
  }, []);

  const handleMakeMove = useCallback(
    (from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n') => {
      setConfirmUndoOpen(false);
      setConfirmNewOpen(false);
      setSession((prev) => {
        const outcome = applyNotebookMove(prev, from, to, promotion);
        if (!outcome) return prev;
        playMoveSound(outcome.soundType, muted);
        if (outcome.node.parentId) {
          lastBranchChoiceRef.current[outcome.node.parentId] = outcome.node.id;
        }
        if (outcome.branched) {
          showTransientNotice(`Added variation ${outcome.node.san}`);
        } else if (outcome.reused) {
          showTransientNotice(`Moved to existing ${outcome.node.san}`);
        }
        if (prev.autoFocusNote) {
          window.requestAnimationFrame(() => {
            noteInputRef.current?.focus();
          });
        }
        return outcome.session;
      });
    },
    [muted, showTransientNotice],
  );

  // Keyboard navigation when not typing inside an input/textarea or modal
  useEffect(() => {
    if (importOpen || saveOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      if (
        tagName === 'input' ||
        tagName === 'textarea' ||
        tagName === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleGoBack();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleGoForward();
      } else if (event.key === 'Home') {
        event.preventDefault();
        handleGoStart();
      } else if (event.key === 'End') {
        event.preventDefault();
        handleGoEnd();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [importOpen, saveOpen, handleGoBack, handleGoForward, handleGoStart, handleGoEnd]);

  const handleNoteChange = useCallback(
    (value: string) => {
      setSession((prev) =>
        updateNodeComment(prev, prev.currentNodeId, value),
      );
    },
    [],
  );

  const handleToggleAutoFocus = useCallback(() => {
    setSession((prev) => ({
      ...prev,
      autoFocusNote: !prev.autoFocusNote,
    }));
  }, []);

  const handleFlipBoard = useCallback(() => {
    setSession((prev) => ({
      ...prev,
      orientation: prev.orientation === 'white' ? 'black' : 'white',
    }));
  }, []);

  const handleSelectNode = useCallback((nodeId: string) => {
    setConfirmUndoOpen(false);
    setSession((prev) => {
      const node = prev.nodes[nodeId];
      if (node?.parentId) {
        lastBranchChoiceRef.current[node.parentId] = nodeId;
      }
      return setCurrentNode(prev, nodeId);
    });
  }, []);

  const handleUndoClick = useCallback(() => {
    if (isRoot) return;
    const sub = countSubtree(session.nodes, currentNode.id);
    if (sub.moves > 1 || sub.notes > 0) {
      setConfirmUndoOpen(true);
    } else {
      setSession((prev) => deleteBranch(prev, prev.currentNodeId));
      showTransientNotice('Move undone');
    }
  }, [isRoot, session.nodes, currentNode.id, showTransientNotice]);

  const handleConfirmUndo = useCallback(() => {
    setConfirmUndoOpen(false);
    setSession((prev) => deleteBranch(prev, prev.currentNodeId));
    showTransientNotice('Move and notes removed');
  }, [showTransientNotice]);

  const handleDeleteBranch = useCallback(
    (nodeId: string) => {
      setConfirmUndoOpen(false);
      setSession((prev) => deleteBranch(prev, nodeId));
      showTransientNotice('Branch removed');
    },
    [showTransientNotice],
  );

  const handlePromoteVariation = useCallback(
    (nodeId: string) => {
      setSession((prev) => promoteVariation(prev, nodeId));
      showTransientNotice('Variation promoted to main line');
    },
    [showTransientNotice],
  );

  const handleSelectGame = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= games.length || nextIndex === safeGameIndex) {
        return;
      }
      lastBranchChoiceRef.current = {};
      setConfirmUndoOpen(false);
      setActiveGameIndex(nextIndex);
    },
    [games.length, safeGameIndex],
  );

  const handleImportPgn = useCallback(
    (rawPgn: string): { ok: true } | { ok: false; error: string } => {
      const parsed = parsePgnGames(rawPgn);
      if (!parsed.ok) return parsed;
      lastBranchChoiceRef.current = {};
      setConfirmUndoOpen(false);
      setConfirmNewOpen(false);
      setActiveFilename(null);
      setActiveTitle('');
      const orientation = session.orientation;
      const autoFocusNote = session.autoFocusNote;
      const nextGames = parsed.games.map((g) => ({
        ...g,
        orientation,
        autoFocusNote,
      }));
      setGames(nextGames);
      setActiveGameIndex(0);
      const totals = nextGames.reduce(
        (acc, g) => {
          const s = countSessionStats(g);
          return { moves: acc.moves + s.moveCount, notes: acc.notes + s.noteCount };
        },
        { moves: 0, notes: 0 },
      );
      if (nextGames.length > 1) {
        showTransientNotice(
          `Imported ${nextGames.length} games (${totals.moves} moves, ${totals.notes} notes)`,
        );
      } else {
        showTransientNotice(
          `Imported ${totals.moves} move${totals.moves === 1 ? '' : 's'} and ${totals.notes} note${totals.notes === 1 ? '' : 's'}`,
        );
      }
      return { ok: true };
    },
    [session.orientation, session.autoFocusNote, showTransientNotice],
  );

  const handleNewSessionClick = useCallback(() => {
    if (totalStats.moveCount === 0 && totalStats.noteCount === 0) {
      clearNotebookSession();
      lastBranchChoiceRef.current = {};
      setActiveFilename(null);
      setActiveTitle('');
      setGames([
        createEmptySession({
          orientation: session.orientation,
          autoFocusNote: session.autoFocusNote,
        }),
      ]);
      setActiveGameIndex(0);
      showTransientNotice('Ready for a new game');
      return;
    }
    setConfirmNewOpen(true);
  }, [totalStats.moveCount, totalStats.noteCount, session.orientation, session.autoFocusNote, showTransientNotice]);

  const handleConfirmNewSession = useCallback(() => {
    setConfirmNewOpen(false);
    setConfirmUndoOpen(false);
    clearNotebookSession();
    lastBranchChoiceRef.current = {};
    setActiveFilename(null);
    setActiveTitle('');
    setGames([
      createEmptySession({
        orientation: session.orientation,
        autoFocusNote: session.autoFocusNote,
      }),
    ]);
    setActiveGameIndex(0);
    showTransientNotice('Started a fresh notebook session');
  }, [session.orientation, session.autoFocusNote, showTransientNotice]);

  const handleSavedPgn = useCallback(
    (entry: SavedPgnEntry, storage: 'folder' | 'browser') => {
      setActiveFilename(entry.filename);
      setActiveTitle(entry.title);
      void refreshSavedPgns();
      onPgnsChanged?.();
      showTransientNotice(
        storage === 'folder'
          ? `Saved public/pgn/${entry.filename}`
          : `Saved ${entry.filename} in browser storage`,
      );
    },
    [refreshSavedPgns, onPgnsChanged, showTransientNotice],
  );

  const handleOpenSavedPgn = useCallback(
    async (entry: SavedPgnEntry) => {
      const result = await loadSavedPgnContent(entry);
      if (!result.ok) {
        showTransientNotice(result.error);
        return;
      }
      const parsed = parsePgnGames(result.pgn);
      if (!parsed.ok) {
        showTransientNotice(parsed.error);
        return;
      }
      lastBranchChoiceRef.current = {};
      setConfirmUndoOpen(false);
      setConfirmNewOpen(false);
      setActiveFilename(entry.filename);
      setActiveTitle(entry.title || formatTitleFromFilename(entry.filename));
      const orientation = session.orientation;
      const autoFocusNote = session.autoFocusNote;
      setGames(
        parsed.games.map((g) => ({
          ...g,
          orientation,
          autoFocusNote,
        })),
      );
      setActiveGameIndex(0);
      showTransientNotice(
        parsed.games.length > 1
          ? `Opened ${entry.filename} (${parsed.games.length} games)`
          : `Opened ${entry.filename}`,
      );
    },
    [session.orientation, session.autoFocusNote, showTransientNotice],
  );

  const handleDownloadSavedPgn = useCallback(
    async (entry: SavedPgnEntry) => {
      const result = await loadSavedPgnContent(entry);
      if (!result.ok) {
        showTransientNotice(result.error);
        return;
      }
      triggerPgnDownload(entry.filename, result.pgn);
      showTransientNotice(`Downloaded ${entry.filename}`);
    },
    [showTransientNotice],
  );

  const handleDeleteSavedPgn = useCallback(
    async (entry: SavedPgnEntry) => {
      const result = await deleteSavedPgn(entry);
      if (!result.ok) {
        showTransientNotice(result.error);
        return;
      }
      if (activeFilename === entry.filename) {
        setActiveFilename(null);
      }
      await refreshSavedPgns();
      onPgnsChanged?.();
      showTransientNotice(`Deleted ${entry.filename}`);
    },
    [activeFilename, refreshSavedPgns, onPgnsChanged, showTransientNotice],
  );

  const handleCopyPgn = useCallback(async () => {
    if (!livePgn.trim()) return;
    let success = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(livePgn);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success && pgnOutputRef.current) {
      try {
        pgnOutputRef.current.focus();
        pgnOutputRef.current.select();
        success = document.execCommand('copy');
      } catch {
        success = false;
      }
    }

    setCopiedState(success ? 'copied' : 'error');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedState('idle');
    }, 1800);
  }, [livePgn]);

  const handleDownloadPgn = useCallback(() => {
    if (!livePgn.trim()) return;
    const downloadName = activeFilename || 'annotated-game.pgn';
    triggerPgnDownload(downloadName, livePgn);
    showTransientNotice(`Downloaded ${downloadName}`);
  }, [activeFilename, livePgn, showTransientNotice]);

  const undoStats = !isRoot
    ? countSubtree(session.nodes, currentNode.id)
    : { moves: 0, notes: 0 };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)] gap-4 xl:gap-6 items-start">
      {/* Left Column: Free-Play Chessboard & Transport Controls */}
      <section
        aria-label="Free-play chessboard"
        className="min-w-0 bg-white border border-neutral-200 rounded-[12px] shadow-sm p-3 sm:p-4 flex flex-col items-center"
      >
        <div className="w-full max-w-[min(92vw,680px)] flex flex-col gap-2.5">
          {/* Unboxed Status Metadata Strip */}
          <div className="flex items-center justify-between gap-3 flex-wrap min-h-[24px]">
            <div className="flex items-center gap-2 ds-text-meta text-neutral-700">
              <span className="font-semibold text-neutral-900">
                {positionStatus}
              </span>
              <span aria-hidden="true" className="text-neutral-300">
                ·
              </span>
              <span className="font-mono-tabular text-neutral-500">
                Move {moveNumber}
              </span>
              <span aria-hidden="true" className="text-neutral-300">
                ·
              </span>
              <span className="text-neutral-500">
                {onMainLine ? 'Main line' : 'Variation'}
              </span>
            </div>

            {notice && (
              <span
                role="status"
                aria-live="polite"
                className="ds-text-meta font-semibold text-primary-700"
              >
                {notice}
              </span>
            )}
          </div>

          {/* Unlocked Chessboard — Play Both White & Black */}
          <ChessBoard
            fen={currentNode.fen}
            orientation={session.orientation}
            lastMove={lastMove}
            locked={false}
            onMakeMove={handleMakeMove}
          />

          {/* Compact Navigation & Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div
              role="group"
              aria-label="Move navigation"
              className="flex items-center gap-1"
            >
              <Button
                variant="secondary"
                size="sm"
                onClick={handleGoStart}
                disabled={!canGoBack}
                aria-label="Go to starting position"
                title="Start (Home)"
                className="px-2"
              >
                <ChevronsLeft className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleGoBack}
                disabled={!canGoBack}
                aria-label="Step back one move"
                title="Back (Left Arrow)"
                className="px-2"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleGoForward}
                disabled={!canGoForward}
                aria-label="Step forward one move"
                title="Forward (Right Arrow)"
                className="px-2"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleGoEnd}
                disabled={!canGoForward}
                aria-label="Go to end of line"
                title="End (End)"
                className="px-2"
              >
                <ChevronsRight className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleUndoClick}
                disabled={isRoot}
                aria-label="Undo current move"
                title="Undo current move"
                className="ml-1"
              >
                <Undo2 className="w-4 h-4" aria-hidden="true" />
                <span>Undo</span>
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleFlipBoard}
                aria-label="Flip board orientation"
                title="Flip board"
                className="px-2"
              >
                <FlipVertical2 className="w-4 h-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute move sounds' : 'Mute move sounds'}
                title={muted ? 'Unmute sounds' : 'Mute sounds'}
                className="px-2"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setImportOpen(true)}
                aria-label="Import PGN"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Import PGN</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleNewSessionClick}
                aria-label="Start new session"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>New</span>
              </Button>
            </div>
          </div>

          {/* Inline Undo Confirmation when deleting move with notes/follow-ups */}
          {confirmUndoOpen && !isRoot && (
            <div
              role="alert"
              className="px-3 py-2 rounded-[10px] bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2 ds-text-meta text-neutral-900"
            >
              <span>
                Undo <strong>{currentMoveLabel}</strong> and remove{' '}
                {undoStats.moves - 1 > 0
                  ? `${undoStats.moves - 1} follow-up move${undoStats.moves - 1 === 1 ? '' : 's'}`
                  : ''}
                {undoStats.moves - 1 > 0 && undoStats.notes > 0 ? ' and ' : ''}
                {undoStats.notes > 0
                  ? `${undoStats.notes} note${undoStats.notes === 1 ? '' : 's'}`
                  : ''}
                ?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmUndoOpen(false)}
                  className="px-2 py-1 rounded-[6px] font-semibold text-neutral-700 hover:bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmUndo}
                  className="px-2.5 py-1 rounded-[6px] font-semibold bg-error text-white hover:bg-red-700 cursor-pointer"
                >
                  Confirm undo
                </button>
              </div>
            </div>
          )}

          {/* Inline New Session Confirmation */}
          {confirmNewOpen && (
            <div
              role="alert"
              className="px-3 py-2 rounded-[10px] bg-accent-100/70 border border-amber-300 flex flex-wrap items-center justify-between gap-2 ds-text-meta text-neutral-900"
            >
              <span>
                Clear all{' '}
                {games.length > 1 ? `${games.length} games (` : ''}
                {totalStats.moveCount} move{totalStats.moveCount === 1 ? '' : 's'}{' '}
                and {totalStats.noteCount} note{totalStats.noteCount === 1 ? '' : 's'}
                {games.length > 1 ? ')' : ''} to start fresh?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmNewOpen(false)}
                  className="px-2 py-1 rounded-[6px] font-semibold text-neutral-700 hover:bg-white cursor-pointer"
                >
                  Keep session
                </button>
                <button
                  type="button"
                  onClick={handleConfirmNewSession}
                  className="px-2.5 py-1 rounded-[6px] font-semibold bg-primary-700 text-white hover:bg-primary-900 cursor-pointer"
                >
                  Clear &amp; start new
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right Column: Note Editor, Branching Move Tree & Live PGN Export */}
      <section
        aria-label="Notes and PGN output"
        className="min-w-0 bg-white border border-neutral-200 rounded-[12px] shadow-sm p-4 sm:p-5 flex flex-col gap-4"
      >
        {/* Header Summary */}
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h2 className="font-display ds-text-display text-neutral-900">
              Study Notebook
            </h2>
            {activeFilename && (
              <p className="ds-text-meta font-mono-tabular text-neutral-500 mt-0.5 truncate">
                {folderWritable ? `public/pgn/${activeFilename}` : activeFilename}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 ds-text-meta text-neutral-500 font-mono-tabular">
            {games.length > 1 && (
              <>
                <span className="font-semibold text-primary-700">
                  {games.length} games
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>
              {stats.moveCount} move{stats.moveCount === 1 ? '' : 's'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {stats.noteCount} note{stats.noteCount === 1 ? '' : 's'}
            </span>
            {stats.variationCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {stats.variationCount} branch
                  {stats.variationCount === 1 ? '' : 'es'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Multi-PGN Chapter Switcher (shown only when 2+ games are in the file) */}
        {games.length > 1 && (
          <div
            aria-label="Chapter selector"
            className="flex items-center gap-2 rounded-[10px] border border-neutral-200 bg-neutral-50 p-2"
          >
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleSelectGame(safeGameIndex - 1)}
              disabled={safeGameIndex <= 0}
              aria-label="Previous game"
              className="px-2 shrink-0"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </Button>
            <div className="min-w-0 flex-1">
              <label htmlFor="notebook-game-select" className="sr-only">
                Active chapter or game
              </label>
              <select
                id="notebook-game-select"
                value={safeGameIndex}
                onChange={(e) => handleSelectGame(Number(e.target.value))}
                className="w-full h-[32px] px-2 rounded-[8px] border border-neutral-300 bg-white ds-text-meta font-semibold text-neutral-900 focus:border-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-700/20"
              >
                {games.map((g, idx) => {
                  const subheading = derivePgnGameSubheading(
                    g.headers,
                    idx,
                    allGameHeaders,
                  );
                  const eco = g.headers.ECO?.trim();
                  return (
                    <option key={idx} value={idx}>
                      {idx + 1}/{games.length}: {subheading}
                      {eco ? ` (${eco})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleSelectGame(safeGameIndex + 1)}
              disabled={safeGameIndex >= games.length - 1}
              aria-label="Next game"
              className="px-2 shrink-0"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        {/* Active Move Note Editor */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              htmlFor="notebook-move-note"
              className="ds-text-label text-neutral-900"
            >
              {isRoot ? 'Starting note' : `Note after ${currentMoveLabel}`}
            </label>

            <label className="inline-flex items-center gap-1.5 ds-text-meta text-neutral-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={session.autoFocusNote}
                onChange={handleToggleAutoFocus}
                className="accent-primary-700 w-3.5 h-3.5 rounded cursor-pointer"
              />
              <span>Focus after move</span>
            </label>
          </div>

          <textarea
            ref={noteInputRef}
            id="notebook-move-note"
            value={currentNode.comment}
            onChange={(e) => handleNoteChange(e.target.value)}
            placeholder={
              isRoot
                ? 'Write an optional overview note before the first move…'
                : `Write your thoughts about ${currentMoveLabel} — saved directly into the PGN…`
            }
            rows={4}
            className="w-full rounded-[10px] border border-neutral-300 bg-neutral-50 p-3 ds-text-body text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:border-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-700/20 resize-y"
          />
          <p className="ds-text-meta text-neutral-500">
            Notes attach to the selected move as <span className="font-mono-tabular">{'{comments}'}</span> and save automatically in this browser.
          </p>
        </div>

        {/* Interactive Branching Move Tree */}
        <NotebookMoveTree
          session={session}
          onSelectNode={handleSelectNode}
          onPromoteVariation={handlePromoteVariation}
          onDeleteBranch={handleDeleteBranch}
        />

        {/* Live PGN Output & Primary Copy CTA */}
        <section
          aria-label="Generated PGN output"
          className="border-t border-neutral-200 pt-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              htmlFor="notebook-pgn-output"
              className="ds-text-label text-neutral-900"
            >
              Live PGN (with notes)
            </label>

            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDownloadPgn}
                disabled={!livePgn.trim()}
                aria-label="Download PGN file"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCopyPgn}
                disabled={!livePgn.trim()}
                aria-label="Copy PGN with notes"
              >
                {copiedState === 'copied' ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSaveOpen(true)}
                disabled={!livePgn.trim()}
                aria-label="Save PGN to public/pgn folder"
              >
                <FolderPlus className="w-4 h-4" aria-hidden="true" />
                <span>Save PGN</span>
              </Button>
            </div>
          </div>

          <textarea
            ref={pgnOutputRef}
            id="notebook-pgn-output"
            readOnly
            value={livePgn}
            placeholder="Your annotated PGN will appear here as you play moves and add notes."
            rows={5}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-[10px] border border-neutral-200 bg-neutral-50 p-3 font-mono-tabular text-[12.5px] leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:border-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-700/15 resize-y"
          />

          {copiedState === 'error' && (
            <p role="alert" className="ds-text-meta text-error">
              Could not access the clipboard automatically. Select the PGN box above and press Ctrl+C / Cmd+C.
            </p>
          )}
        </section>
        {/* Saved PGNs Browser (isolated public/pgn/ folder) */}
        <SavedPgnPanel
          entries={savedEntries}
          loading={loadingSaved}
          activeFilename={activeFilename}
          folderWritable={folderWritable}
          onOpen={(entry) => void handleOpenSavedPgn(entry)}
          onDownload={(entry) => void handleDownloadSavedPgn(entry)}
          onDelete={(entry) => void handleDeleteSavedPgn(entry)}
        />
      </section>

      <NotebookImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImportPgn}
      />

      <NotebookSaveModal
        open={saveOpen}
        pgn={livePgn}
        moveCount={totalStats.moveCount}
        noteCount={totalStats.noteCount}
        gameCount={games.length}
        defaultTitle={
          activeTitle ||
          (activeFilename ? formatTitleFromFilename(activeFilename) : '') ||
          (games.length > 1
            ? deriveMultiPgnTitle(allGameHeaders)
            : session.headers.Event || '')
        }
        folderWritable={folderWritable}
        onClose={() => setSaveOpen(false)}
        onSaved={handleSavedPgn}
      />
    </div>
  );
}
