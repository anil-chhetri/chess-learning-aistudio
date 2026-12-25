import { Chess, type Square } from 'chess.js';
import {
  getFenTurnAndMove,
  getNodeLinePath,
  parsePgnGames,
  STANDARD_START_FEN,
  type NotebookSession,
} from './notebookTree.ts';
import type { PlayerColor } from './parser.ts';
import type { MoveSoundType } from './sound.ts';

export const PUZZLE_REPLAY_STEP_MS = 380;
export const PUZZLE_OPPONENT_DELAY_MS = 520;
export const PUZZLE_WRONG_FLASH_MS = 700;
export const PUZZLE_MAX_HEARTS = 3;

export type PuzzleMode = 'survival' | 'free';

export type PuzzleStatus =
  | 'IDLE'
  | 'REPLAYING'
  | 'PLAYER_TURN'
  | 'OPPONENT_REPLY'
  | 'SOLVED'
  | 'RUN_OVER';

export type HintTier = 0 | 1 | 2 | 3;

export interface PuzzleMove {
  san: string;
  from: Square;
  to: Square;
  promotion?: 'q' | 'r' | 'b' | 'n';
  fenAfter: string;
  comment: string;
  moveNumber: number;
  turn: 'w' | 'b';
}

export interface PuzzleItem {
  id: string;
  packFilename: string;
  packTitle: string;
  title: string;
  opening: string;
  eco: string;
  startFen: string;
  moves: PuzzleMove[];
  puzzleStartPly: number;
  playerColor: PlayerColor;
  userMovesCount: number;
  promptLabel: string;
  lessonNote: string;
  headerHint: string;
}

export interface PuzzlePack {
  filename: string;
  title: string;
  puzzles: PuzzleItem[];
  gameCount: number;
  source: 'folder' | 'browser';
}

export interface PuzzleHistoryEntry {
  moveNumber: number;
  san: string;
  turn: 'w' | 'b';
}

export interface PuzzleSolveReward {
  baseXp: number;
  streakBonus: number;
  hintPenalty: number;
  mistakePenalty: number;
  totalXp: number;
  scoreDelta: number;
}

export interface PuzzleRunState {
  status: PuzzleStatus;
  mode: PuzzleMode;
  queue: PuzzleItem[];
  queueIndex: number;
  puzzle: PuzzleItem | null;
  plyIndex: number;
  fen: string;
  history: PuzzleHistoryEntry[];
  lastMove: { from: Square; to: Square } | null;
  hintTier: HintTier;
  hearts: number;
  maxHearts: number;
  streak: number;
  bestRunStreak: number;
  sessionScore: number;
  sessionXp: number;
  solvedCount: number;
  mistakesOnPuzzle: number;
  hintsUsedOnPuzzle: number;
  wrongSquare: Square | null;
  wrongAttemptSeq: number;
  feedback: 'correct' | 'wrong' | 'solved' | null;
  lastPlayedComment: string;
  lastReward: PuzzleSolveReward | null;
  completesAfterReply: boolean;
}

const KEY_MOVE_MARKER_RE =
  /\b(?:key\s+trap\s+move|key\s+move|trap\s+move|puzzle\s+move|winning\s+move|tactical\s+blow)\s*:/i;

const LESSON_MARKER_RE = /\b(?:lesson|takeaway|moral)\s*:\s*([^]+)$/i;

function normalizeSanToken(san: string): string {
  return san.replace(/[+#!?]+/g, '').trim();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLeadingCommentLabels(text: string): string {
  return text
    .replace(
      /^(?:key\s+trap\s+move|key\s+move|trap\s+move|puzzle\s+move|winning\s+move|goal|idea|beginner\s+point|end\s+of\s+this\s+line)\s*:\s*/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractLessonNote(
  moves: PuzzleMove[],
  headerLesson = '',
): string {
  if (headerLesson.trim()) return headerLesson.trim();
  for (let i = moves.length - 1; i >= 0; i -= 1) {
    const comment = moves[i].comment;
    if (!comment) continue;
    const match = comment.match(LESSON_MARKER_RE);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }
  const lastWithComment = [...moves]
    .reverse()
    .find((m) => m.comment.trim().length > 0);
  return lastWithComment?.comment.trim() ?? '';
}

export function buildIdeaClue(move: PuzzleMove, headerHint = ''): string {
  const raw = (move.comment || headerHint || '').trim();
  if (!raw) {
    return move.turn === 'w'
      ? 'Look for the most forcing move for White to seize the initiative.'
      : 'Look for the most active counterplay or tactical blow for Black.';
  }

  let clue = stripLeadingCommentLabels(raw.replace(LESSON_MARKER_RE, '').trim());
  if (!clue) {
    clue = stripLeadingCommentLabels(raw);
  }

  // Mask exact SAN references to the answer move so Tier 1 stays a genuine clue
  const exactSan = move.san.trim();
  const baseSan = normalizeSanToken(exactSan);
  if (baseSan.length >= 2) {
    const sanRe = new RegExp(`\\b${escapeRegExp(baseSan)}[+#!?]*\\b`, 'gi');
    clue = clue.replace(sanRe, 'the key move');
  }
  if (move.to && baseSan.length >= 2 && /^[KQRBN]/.test(baseSan)) {
    const destRe = new RegExp(`\\b${escapeRegExp(move.to)}\\b`, 'g');
    clue = clue.replace(destRe, 'the target square');
  }

  return clue.charAt(0).toUpperCase() + clue.slice(1);
}

function buildPromptLabel(
  moves: PuzzleMove[],
  startPly: number,
  playerColor: PlayerColor,
  title: string,
): string {
  const sideLabel = playerColor === 'white' ? 'White to play' : 'Black to play';
  const targetMove = moves[startPly];
  const combinedText = `${title} ${targetMove?.comment ?? ''}`.toLowerCase();

  if (combinedText.includes('exchange sacrifice')) {
    return `${sideLabel} — find the exchange sacrifice`;
  }
  if (combinedText.includes('poisoned pawn')) {
    return `${sideLabel} — set the trap against the greedy queen`;
  }
  if (combinedText.includes('fork')) {
    return `${sideLabel} — spot the fork`;
  }
  if (combinedText.includes('pin')) {
    return `${sideLabel} — exploit the pin`;
  }
  if (combinedText.includes('mate')) {
    return `${sideLabel} — find the mating attack`;
  }
  return `${sideLabel} — find the best tactical move`;
}

function computeSoundType(chess: Chess, isCapture: boolean): MoveSoundType {
  if (chess.isCheckmate() || chess.inCheck()) return 'check';
  if (isCapture) return 'capture';
  return 'move';
}

function detectPuzzleStart(
  moves: PuzzleMove[],
  headers: Record<string, string>,
  startFen: string,
): { startPly: number; playerColor: PlayerColor } {
  const explicitPlyRaw =
    headers.PuzzleStartPly ?? headers.StartPly ?? headers.PuzzleMove;
  const explicitSideRaw = (headers.PuzzleSide ?? headers.SideToMove ?? '')
    .trim()
    .toLowerCase();
  const explicitColor: PlayerColor | null =
    explicitSideRaw === 'white' || explicitSideRaw === 'w'
      ? 'white'
      : explicitSideRaw === 'black' || explicitSideRaw === 'b'
        ? 'black'
        : null;

  let startPly: number | null = null;

  if (explicitPlyRaw !== undefined) {
    const parsed = Number.parseInt(explicitPlyRaw, 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed < moves.length) {
      startPly = parsed;
    }
  }

  if (startPly === null) {
    const markerIdx = moves.findIndex((m) => KEY_MOVE_MARKER_RE.test(m.comment));
    if (markerIdx !== -1) {
      startPly = markerIdx;
    }
  }

  if (startPly === null) {
    const isCustomFen = startFen.trim() !== STANDARD_START_FEN;
    if (isCustomFen) {
      startPly = 0;
    } else if (moves.length <= 2) {
      startPly = 0;
    } else if (moves.length <= 6) {
      // Short opening puzzle: animate 1-2 setup moves and quiz the rest
      startPly = Math.max(0, moves.length - 3);
    } else {
      // Longer unannotated game: animate the opening and quiz the final punch
      startPly = Math.max(0, moves.length - 3);
    }
  }

  if (explicitColor) {
    const moveTurnColor: PlayerColor =
      moves[startPly].turn === 'w' ? 'white' : 'black';
    if (moveTurnColor !== explicitColor) {
      if (startPly + 1 < moves.length) {
        startPly += 1;
      } else if (startPly > 0) {
        startPly -= 1;
      }
    }
  }

  const playerColor: PlayerColor =
    moves[startPly].turn === 'w' ? 'white' : 'black';

  return { startPly, playerColor };
}

function buildMainLineMoves(session: NotebookSession): PuzzleMove[] | null {
  const root = session.nodes[session.rootId];
  if (!root) return null;

  const mainNodes = [];
  let cursor = root;
  while (cursor.childrenIds.length > 0) {
    const nextId = cursor.childrenIds[0];
    const nextNode = session.nodes[nextId];
    if (!nextNode) break;
    mainNodes.push(nextNode);
    cursor = nextNode;
  }

  if (mainNodes.length === 0) return null;

  const fullPath = getNodeLinePath(
    session.nodes,
    session.rootId,
    mainNodes[mainNodes.length - 1].id,
  );
  const startFen = root.fen || STANDARD_START_FEN;
  const chess = new Chess(startFen);
  const parsedMoves: PuzzleMove[] = [];

  for (const node of fullPath) {
    if (!node.parentId || !node.san) continue;
    const { turn, moveNumber } = getFenTurnAndMove(chess.fen());
    let applied;
    try {
      applied = chess.move(node.san);
    } catch {
      return null;
    }
    if (!applied) return null;
    parsedMoves.push({
      san: applied.san,
      from: applied.from,
      to: applied.to,
      promotion: applied.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
      fenAfter: chess.fen(),
      comment: node.comment.trim(),
      moveNumber,
      turn,
    });
  }

  return parsedMoves;
}

function makePuzzleId(packFilename: string, index: number, title: string): string {
  const slug = `${packFilename}-${index + 1}-${title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return slug || `puzzle-${index + 1}`;
}

export function parsePgnToPuzzlePack(
  pack: { filename: string; title: string; source: 'folder' | 'browser' },
  rawPgn: string,
): PuzzlePack | null {
  const parsed = parsePgnGames(rawPgn);
  if (!parsed.ok || parsed.games.length === 0) return null;

  const puzzles: PuzzleItem[] = [];

  parsed.games.forEach((session, idx) => {
    const startFen =
      session.headers.FEN?.trim() ||
      session.nodes[session.rootId]?.fen ||
      STANDARD_START_FEN;

    const moves = buildMainLineMoves(session);
    if (!moves || moves.length === 0) return;

    const { startPly, playerColor } = detectPuzzleStart(
      moves,
      session.headers,
      startFen,
    );

    const playerTurnChar = playerColor === 'white' ? 'w' : 'b';
    const userMovesCount = Math.max(
      1,
      moves
        .slice(startPly)
        .filter((m) => m.turn === playerTurnChar).length,
    );

    const title =
      session.headers.Event?.trim() ||
      session.headers.Opening?.trim() ||
      `${pack.title} #${idx + 1}`;
    const opening =
      session.headers.Opening?.trim() || pack.title;
    const eco = session.headers.ECO?.trim() || '';
    const lessonNote = extractLessonNote(moves, session.headers.Lesson ?? '');
    const headerHint = session.headers.Hint?.trim() ?? '';

    puzzles.push({
      id: makePuzzleId(pack.filename, idx, title),
      packFilename: pack.filename,
      packTitle: pack.title,
      title,
      opening,
      eco,
      startFen,
      moves,
      puzzleStartPly: startPly,
      playerColor,
      userMovesCount,
      promptLabel: buildPromptLabel(moves, startPly, playerColor, title),
      lessonNote,
      headerHint,
    });
  });

  if (puzzles.length === 0) return null;

  return {
    filename: pack.filename,
    title: pack.title,
    puzzles,
    gameCount: puzzles.length,
    source: pack.source,
  };
}

export function shufflePuzzles(items: PuzzleItem[]): PuzzleItem[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function calculateSolveReward(params: {
  userMovesCount: number;
  streakBeforeSolve: number;
  hintsUsed: number;
  mistakes: number;
}): PuzzleSolveReward {
  const baseXp = Math.min(200, 80 + params.userMovesCount * 20);
  const streakBonus = Math.min(6, params.streakBeforeSolve) * 25;
  const hintPenalty = params.hintsUsed * 20;
  const mistakePenalty = params.mistakes * 25;
  const totalXp = Math.max(20, baseXp + streakBonus - hintPenalty);
  const scoreDelta = Math.max(10, baseXp + streakBonus - hintPenalty - mistakePenalty);
  return {
    baseXp,
    streakBonus,
    hintPenalty,
    mistakePenalty,
    totalXp,
    scoreDelta,
  };
}

export function createIdlePuzzleRunState(mode: PuzzleMode = 'survival'): PuzzleRunState {
  return {
    status: 'IDLE',
    mode,
    queue: [],
    queueIndex: 0,
    puzzle: null,
    plyIndex: 0,
    fen: STANDARD_START_FEN,
    history: [],
    lastMove: null,
    hintTier: 0,
    hearts: PUZZLE_MAX_HEARTS,
    maxHearts: PUZZLE_MAX_HEARTS,
    streak: 0,
    bestRunStreak: 0,
    sessionScore: 0,
    sessionXp: 0,
    solvedCount: 0,
    mistakesOnPuzzle: 0,
    hintsUsedOnPuzzle: 0,
    wrongSquare: null,
    wrongAttemptSeq: 0,
    feedback: null,
    lastPlayedComment: '',
    lastReward: null,
    completesAfterReply: false,
  };
}

function buildStateAtPly(puzzle: PuzzleItem, targetPly: number): {
  fen: string;
  history: PuzzleHistoryEntry[];
  lastMove: { from: Square; to: Square } | null;
  lastPlayedComment: string;
} {
  const clamped = Math.max(0, Math.min(puzzle.moves.length, targetPly));
  const history: PuzzleHistoryEntry[] = puzzle.moves
    .slice(0, clamped)
    .map((m) => ({
      moveNumber: m.moveNumber,
      san: m.san,
      turn: m.turn,
    }));

  if (clamped === 0) {
    return {
      fen: puzzle.startFen,
      history,
      lastMove: null,
      lastPlayedComment: '',
    };
  }

  const prevMove = puzzle.moves[clamped - 1];
  return {
    fen: prevMove.fenAfter,
    history,
    lastMove: { from: prevMove.from, to: prevMove.to },
    lastPlayedComment: prevMove.comment,
  };
}

export function loadPuzzleIntoRun(
  prev: PuzzleRunState,
  puzzle: PuzzleItem,
  options?: {
    queue?: PuzzleItem[];
    queueIndex?: number;
    skipReplay?: boolean;
    resetRunMetrics?: boolean;
    mode?: PuzzleMode;
  },
): PuzzleRunState {
  const nextMode = options?.mode ?? prev.mode;
  const resetMetrics = Boolean(options?.resetRunMetrics);
  const shouldReplay = !options?.skipReplay && puzzle.puzzleStartPly > 0;
  const initialPly = shouldReplay ? 0 : puzzle.puzzleStartPly;
  const boardSnapshot = buildStateAtPly(puzzle, initialPly);

  return {
    ...prev,
    mode: nextMode,
    queue: options?.queue ?? prev.queue,
    queueIndex: options?.queueIndex ?? prev.queueIndex,
    puzzle,
    status: shouldReplay ? 'REPLAYING' : 'PLAYER_TURN',
    plyIndex: initialPly,
    fen: boardSnapshot.fen,
    history: boardSnapshot.history,
    lastMove: boardSnapshot.lastMove,
    hintTier: 0,
    hearts: resetMetrics ? PUZZLE_MAX_HEARTS : prev.hearts,
    streak: resetMetrics ? 0 : prev.streak,
    bestRunStreak: resetMetrics ? 0 : prev.bestRunStreak,
    sessionScore: resetMetrics ? 0 : prev.sessionScore,
    sessionXp: resetMetrics ? 0 : prev.sessionXp,
    solvedCount: resetMetrics ? 0 : prev.solvedCount,
    mistakesOnPuzzle: 0,
    hintsUsedOnPuzzle: 0,
    wrongSquare: null,
    feedback: null,
    lastPlayedComment: boardSnapshot.lastPlayedComment,
    lastReward: null,
    completesAfterReply: false,
  };
}

export function stepReplayMove(state: PuzzleRunState): {
  state: PuzzleRunState;
  soundType: MoveSoundType | null;
} {
  if (state.status !== 'REPLAYING' || !state.puzzle) {
    return { state, soundType: null };
  }

  const nextPly = state.plyIndex + 1;
  if (nextPly > state.puzzle.puzzleStartPly) {
    return {
      state: { ...state, status: 'PLAYER_TURN' },
      soundType: null,
    };
  }

  const move = state.puzzle.moves[state.plyIndex];
  const chess = new Chess(state.fen);
  const applied = chess.move({
    from: move.from,
    to: move.to,
    promotion: move.promotion,
  });
  const soundType = applied
    ? computeSoundType(chess, Boolean(applied.captured))
    : 'move';

  const nextSnapshot = buildStateAtPly(state.puzzle, nextPly);
  const reachedStart = nextPly >= state.puzzle.puzzleStartPly;

  return {
    state: {
      ...state,
      status: reachedStart ? 'PLAYER_TURN' : 'REPLAYING',
      plyIndex: nextPly,
      fen: nextSnapshot.fen,
      history: nextSnapshot.history,
      lastMove: nextSnapshot.lastMove,
      lastPlayedComment: nextSnapshot.lastPlayedComment,
    },
    soundType,
  };
}

export function skipReplayToTurn(state: PuzzleRunState): PuzzleRunState {
  if (!state.puzzle || state.status !== 'REPLAYING') return state;
  const snapshot = buildStateAtPly(state.puzzle, state.puzzle.puzzleStartPly);
  return {
    ...state,
    status: 'PLAYER_TURN',
    plyIndex: state.puzzle.puzzleStartPly,
    fen: snapshot.fen,
    history: snapshot.history,
    lastMove: snapshot.lastMove,
    lastPlayedComment: snapshot.lastPlayedComment,
  };
}

export function advanceHintTier(state: PuzzleRunState): PuzzleRunState {
  if (state.status !== 'PLAYER_TURN' || !state.puzzle) return state;
  if (state.hintTier >= 3) return state;
  const nextTier = (state.hintTier + 1) as HintTier;
  return {
    ...state,
    hintTier: nextTier,
    hintsUsedOnPuzzle: state.hintsUsedOnPuzzle + 1,
  };
}

export function applyUserPuzzleMove(
  state: PuzzleRunState,
  from: Square,
  to: Square,
  promotion?: 'q' | 'r' | 'b' | 'n',
): {
  state: PuzzleRunState;
  result: 'ignored' | 'correct' | 'solved' | 'wrong' | 'game_over';
  soundType: MoveSoundType | null;
} {
  if (state.status !== 'PLAYER_TURN' || !state.puzzle) {
    return { state, result: 'ignored', soundType: null };
  }

  const expected = state.puzzle.moves[state.plyIndex];
  if (!expected) {
    return { state, result: 'ignored', soundType: null };
  }

  const chess = new Chess(state.fen);
  let applied;
  try {
    applied = chess.move({ from, to, promotion });
  } catch {
    applied = null;
  }

  if (!applied) {
    return { state, result: 'ignored', soundType: null };
  }

  const isExactMatch =
    normalizeSanToken(applied.san) === normalizeSanToken(expected.san) &&
    applied.from === expected.from &&
    applied.to === expected.to;

  if (!isExactMatch) {
    const nextMistakes = state.mistakesOnPuzzle + 1;
    const isSurvival = state.mode === 'survival';
    const nextHearts = isSurvival
      ? Math.max(0, state.hearts - 1)
      : state.hearts;
    const nextStreak = isSurvival ? 0 : state.streak;
    const isRunOver = isSurvival && nextHearts === 0;

    return {
      result: isRunOver ? 'game_over' : 'wrong',
      soundType: 'wrong',
      state: {
        ...state,
        status: isRunOver ? 'RUN_OVER' : 'PLAYER_TURN',
        hearts: nextHearts,
        streak: nextStreak,
        mistakesOnPuzzle: nextMistakes,
        wrongSquare: to,
        wrongAttemptSeq: state.wrongAttemptSeq + 1,
        feedback: 'wrong',
      },
    };
  }

  // Correct move!
  const nextPly = state.plyIndex + 1;
  const snapshot = buildStateAtPly(state.puzzle, nextPly);
  const soundType = computeSoundType(chess, Boolean(applied.captured));
  const playerTurnChar = state.puzzle.playerColor === 'white' ? 'w' : 'b';
  const remainingMoves = state.puzzle.moves.slice(nextPly);
  const hasMoreUserMoves = remainingMoves.some((m) => m.turn === playerTurnChar);

  if (!hasMoreUserMoves) {
    // If there's one final opponent recapture (e.g. 14... gxf6), animate it before showing Solved
    if (remainingMoves.length > 0) {
      return {
        result: 'correct',
        soundType,
        state: {
          ...state,
          status: 'OPPONENT_REPLY',
          plyIndex: nextPly,
          fen: snapshot.fen,
          history: snapshot.history,
          lastMove: snapshot.lastMove,
          hintTier: 0,
          wrongSquare: null,
          feedback: 'correct',
          lastPlayedComment: expected.comment,
          completesAfterReply: true,
        },
      };
    }

    const reward = calculateSolveReward({
      userMovesCount: state.puzzle.userMovesCount,
      streakBeforeSolve: state.streak,
      hintsUsed: state.hintsUsedOnPuzzle,
      mistakes: state.mistakesOnPuzzle,
    });
    const nextStreak = state.mistakesOnPuzzle === 0 ? state.streak + 1 : state.streak;

    return {
      result: 'solved',
      soundType: 'end',
      state: {
        ...state,
        status: 'SOLVED',
        plyIndex: nextPly,
        fen: snapshot.fen,
        history: snapshot.history,
        lastMove: snapshot.lastMove,
        hintTier: 0,
        wrongSquare: null,
        feedback: 'solved',
        streak: nextStreak,
        bestRunStreak: Math.max(state.bestRunStreak, nextStreak),
        sessionScore: state.sessionScore + reward.scoreDelta,
        sessionXp: state.sessionXp + reward.totalXp,
        solvedCount: state.solvedCount + 1,
        lastPlayedComment: expected.comment,
        lastReward: reward,
        completesAfterReply: false,
      },
    };
  }

  return {
    result: 'correct',
    soundType,
    state: {
      ...state,
      status: 'OPPONENT_REPLY',
      plyIndex: nextPly,
      fen: snapshot.fen,
      history: snapshot.history,
      lastMove: snapshot.lastMove,
      hintTier: 0,
      wrongSquare: null,
      feedback: 'correct',
      lastPlayedComment: expected.comment,
      completesAfterReply: false,
    },
  };
}

export function applyOpponentPuzzleReply(state: PuzzleRunState): {
  state: PuzzleRunState;
  solved: boolean;
  soundType: MoveSoundType | null;
} {
  if (state.status !== 'OPPONENT_REPLY' || !state.puzzle) {
    return { state, solved: false, soundType: null };
  }

  const reply = state.puzzle.moves[state.plyIndex];
  if (!reply) {
    return {
      state: { ...state, status: 'PLAYER_TURN' },
      solved: false,
      soundType: null,
    };
  }

  const chess = new Chess(state.fen);
  const applied = chess.move({
    from: reply.from,
    to: reply.to,
    promotion: reply.promotion,
  });
  const nextPly = state.plyIndex + 1;
  const snapshot = buildStateAtPly(state.puzzle, nextPly);

  if (state.completesAfterReply || nextPly >= state.puzzle.moves.length) {
    const reward = calculateSolveReward({
      userMovesCount: state.puzzle.userMovesCount,
      streakBeforeSolve: state.streak,
      hintsUsed: state.hintsUsedOnPuzzle,
      mistakes: state.mistakesOnPuzzle,
    });
    const nextStreak = state.mistakesOnPuzzle === 0 ? state.streak + 1 : state.streak;

    return {
      solved: true,
      soundType: 'end',
      state: {
        ...state,
        status: 'SOLVED',
        plyIndex: nextPly,
        fen: snapshot.fen,
        history: snapshot.history,
        lastMove: snapshot.lastMove,
        hintTier: 0,
        feedback: 'solved',
        streak: nextStreak,
        bestRunStreak: Math.max(state.bestRunStreak, nextStreak),
        sessionScore: state.sessionScore + reward.scoreDelta,
        sessionXp: state.sessionXp + reward.totalXp,
        solvedCount: state.solvedCount + 1,
        lastPlayedComment: reply.comment,
        lastReward: reward,
        completesAfterReply: false,
      },
    };
  }

  const soundType = applied
    ? computeSoundType(chess, Boolean(applied.captured))
    : 'move';

  return {
    solved: false,
    soundType,
    state: {
      ...state,
      status: 'PLAYER_TURN',
      plyIndex: nextPly,
      fen: snapshot.fen,
      history: snapshot.history,
      lastMove: snapshot.lastMove,
      lastPlayedComment: reply.comment,
      completesAfterReply: false,
    },
  };
}
