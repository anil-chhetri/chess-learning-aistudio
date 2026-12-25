import { Chess, type Square } from 'chess.js';
import type { PlayerColor } from './parser.ts';
import type { MoveSoundType } from './sound.ts';

export const STANDARD_START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const ROOT_NODE_ID = 'root';

export interface MoveNode {
  id: string;
  parentId: string | null;
  san: string;
  from: Square | '';
  to: Square | '';
  promotion?: 'q' | 'r' | 'b' | 'n';
  fen: string;
  comment: string;
  childrenIds: string[];
}

export interface NotebookSession {
  nodes: Record<string, MoveNode>;
  rootId: string;
  currentNodeId: string;
  headers: Record<string, string>;
  orientation: PlayerColor;
  autoFocusNote: boolean;
}

export type ApplyMoveOutcome = {
  session: NotebookSession;
  node: MoveNode;
  branched: boolean;
  reused: boolean;
  soundType: MoveSoundType;
};

export type PgnParseResult =
  | { ok: true; session: NotebookSession }
  | { ok: false; error: string };

export type PgnMultiParseResult =
  | { ok: true; games: NotebookSession[] }
  | { ok: false; error: string };

const TERMINAL_RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '*']);
const SEVEN_TAG_ORDER = [
  'Event',
  'Site',
  'Date',
  'Round',
  'White',
  'Black',
  'Result',
];

let nodeIdCounter = 0;

export function createNodeId(): string {
  nodeIdCounter += 1;
  return `m_${Date.now().toString(36)}_${nodeIdCounter.toString(36)}`;
}

export function getFenTurnAndMove(fen: string): {
  turn: 'w' | 'b';
  moveNumber: number;
} {
  const parts = fen.trim().split(/\s+/);
  const turn = parts[1] === 'b' ? 'b' : 'w';
  const parsedMove = Number.parseInt(parts[5] ?? '1', 10);
  const moveNumber =
    Number.isFinite(parsedMove) && parsedMove >= 1 ? parsedMove : 1;
  return { turn, moveNumber };
}

export function createEmptySession(options?: {
  fen?: string;
  orientation?: PlayerColor;
  autoFocusNote?: boolean;
  headers?: Record<string, string>;
}): NotebookSession {
  const requestedFen = options?.fen?.trim() || STANDARD_START_FEN;
  let validatedFen = STANDARD_START_FEN;
  try {
    validatedFen = new Chess(requestedFen).fen();
  } catch {
    validatedFen = STANDARD_START_FEN;
  }

  const root: MoveNode = {
    id: ROOT_NODE_ID,
    parentId: null,
    san: '',
    from: '',
    to: '',
    fen: validatedFen,
    comment: '',
    childrenIds: [],
  };

  const headers: Record<string, string> = { ...(options?.headers ?? {}) };
  if (validatedFen !== STANDARD_START_FEN && !headers.FEN) {
    headers.SetUp = '1';
    headers.FEN = validatedFen;
  }

  return {
    nodes: { [ROOT_NODE_ID]: root },
    rootId: ROOT_NODE_ID,
    currentNodeId: ROOT_NODE_ID,
    headers,
    orientation: options?.orientation ?? 'white',
    autoFocusNote: options?.autoFocusNote ?? false,
  };
}

export function getCurrentNode(session: NotebookSession): MoveNode {
  return session.nodes[session.currentNodeId] ?? session.nodes[session.rootId];
}

export function getLastMoveForNode(
  node: MoveNode,
): { from: Square; to: Square } | null {
  if (!node.from || !node.to) return null;
  return { from: node.from, to: node.to };
}

export function getMoveDisplayLabel(
  node: MoveNode,
  nodes: Record<string, MoveNode>,
): string {
  if (!node.parentId) return 'Starting position';
  const parent = nodes[node.parentId];
  if (!parent) return node.san;
  const { turn, moveNumber } = getFenTurnAndMove(parent.fen);
  return turn === 'w' ? `${moveNumber}. ${node.san}` : `${moveNumber}... ${node.san}`;
}

export function isOnMainLine(
  nodes: Record<string, MoveNode>,
  rootId: string,
  nodeId: string,
): boolean {
  let cursor: MoveNode | undefined = nodes[nodeId];
  while (cursor && cursor.id !== rootId) {
    if (!cursor.parentId) return false;
    const parent: MoveNode | undefined = nodes[cursor.parentId];
    if (!parent || parent.childrenIds[0] !== cursor.id) return false;
    cursor = parent;
  }
  return true;
}

export function getNodeLinePath(
  nodes: Record<string, MoveNode>,
  rootId: string,
  targetId: string,
): MoveNode[] {
  const path: MoveNode[] = [];
  const visited = new Set<string>();
  let cursor: MoveNode | undefined = nodes[targetId];
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    path.push(cursor);
    if (cursor.id === rootId || !cursor.parentId) break;
    cursor = nodes[cursor.parentId];
  }
  return path.reverse();
}

export function countSubtree(
  nodes: Record<string, MoveNode>,
  nodeId: string,
): { moves: number; notes: number } {
  const start = nodes[nodeId];
  if (!start) return { moves: 0, notes: 0 };
  let moves = 0;
  let notes = 0;
  const stack: string[] = [nodeId];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const node = nodes[id];
    if (!node) continue;
    if (node.parentId !== null) {
      moves += 1;
    }
    if (node.comment.trim().length > 0) {
      notes += 1;
    }
    for (const childId of node.childrenIds) {
      stack.push(childId);
    }
  }
  return { moves, notes };
}

export function countSessionStats(session: NotebookSession): {
  moveCount: number;
  noteCount: number;
  variationCount: number;
} {
  let moveCount = 0;
  let noteCount = 0;
  let variationCount = 0;

  for (const node of Object.values(session.nodes)) {
    if (node.parentId !== null) moveCount += 1;
    if (node.comment.trim().length > 0) noteCount += 1;
    if (node.childrenIds.length > 1) {
      variationCount += node.childrenIds.length - 1;
    }
  }

  return { moveCount, noteCount, variationCount };
}

export function applyNotebookMove(
  session: NotebookSession,
  from: Square,
  to: Square,
  promotion?: 'q' | 'r' | 'b' | 'n',
): ApplyMoveOutcome | null {
  const parent = getCurrentNode(session);
  if (!parent) return null;

  let chess: Chess;
  try {
    chess = new Chess(parent.fen);
  } catch {
    return null;
  }

  let playedMove;
  try {
    playedMove = chess.move({ from, to, promotion });
  } catch {
    return null;
  }
  if (!playedMove) return null;

  let soundType: MoveSoundType = 'move';
  if (chess.isGameOver()) {
    soundType = chess.inCheck() ? 'check' : 'end';
  } else if (chess.inCheck()) {
    soundType = 'check';
  } else if (playedMove.isCapture() || playedMove.isEnPassant()) {
    soundType = 'capture';
  }

  // If this exact move already exists from the current position, follow it cleanly.
  for (const childId of parent.childrenIds) {
    const existing = session.nodes[childId];
    if (existing && existing.san === playedMove.san) {
      return {
        session: {
          ...session,
          currentNodeId: existing.id,
        },
        node: existing,
        branched: false,
        reused: true,
        soundType,
      };
    }
  }

  const newId = createNodeId();
  const newNode: MoveNode = {
    id: newId,
    parentId: parent.id,
    san: playedMove.san,
    from: playedMove.from,
    to: playedMove.to,
    ...(playedMove.promotion
      ? { promotion: playedMove.promotion as 'q' | 'r' | 'b' | 'n' }
      : {}),
    fen: chess.fen(),
    comment: '',
    childrenIds: [],
  };

  const branched = parent.childrenIds.length > 0;
  const updatedParent: MoveNode = {
    ...parent,
    childrenIds: [...parent.childrenIds, newId],
  };

  return {
    session: {
      ...session,
      nodes: {
        ...session.nodes,
        [parent.id]: updatedParent,
        [newId]: newNode,
      },
      currentNodeId: newId,
    },
    node: newNode,
    branched,
    reused: false,
    soundType,
  };
}

export function updateNodeComment(
  session: NotebookSession,
  nodeId: string,
  comment: string,
): NotebookSession {
  const target = session.nodes[nodeId];
  if (!target || target.comment === comment) return session;
  return {
    ...session,
    nodes: {
      ...session.nodes,
      [nodeId]: {
        ...target,
        comment,
      },
    },
  };
}

export function setCurrentNode(
  session: NotebookSession,
  nodeId: string,
): NotebookSession {
  if (!session.nodes[nodeId] || session.currentNodeId === nodeId) {
    return session;
  }
  return {
    ...session,
    currentNodeId: nodeId,
  };
}

export function navigateStart(session: NotebookSession): NotebookSession {
  return setCurrentNode(session, session.rootId);
}

export function navigateBack(session: NotebookSession): NotebookSession {
  const current = getCurrentNode(session);
  if (!current.parentId || !session.nodes[current.parentId]) return session;
  return {
    ...session,
    currentNodeId: current.parentId,
  };
}

export function navigateForward(
  session: NotebookSession,
  preferredChildId?: string,
): NotebookSession {
  const current = getCurrentNode(session);
  if (current.childrenIds.length === 0) return session;
  const nextId =
    preferredChildId && current.childrenIds.includes(preferredChildId)
      ? preferredChildId
      : current.childrenIds[0];
  if (!session.nodes[nextId]) return session;
  return {
    ...session,
    currentNodeId: nextId,
  };
}

export function navigateEnd(session: NotebookSession): NotebookSession {
  let cursor = getCurrentNode(session);
  const visited = new Set<string>([cursor.id]);
  while (cursor.childrenIds.length > 0) {
    const nextId = cursor.childrenIds[0];
    if (visited.has(nextId)) break;
    const nextNode = session.nodes[nextId];
    if (!nextNode) break;
    visited.add(nextId);
    cursor = nextNode;
  }
  return setCurrentNode(session, cursor.id);
}

export function deleteBranch(
  session: NotebookSession,
  nodeId: string,
): NotebookSession {
  if (nodeId === session.rootId) return session;
  const target = session.nodes[nodeId];
  if (!target || !target.parentId) return session;
  const parent = session.nodes[target.parentId];
  if (!parent) return session;

  const toRemove = new Set<string>();
  const stack: string[] = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (toRemove.has(id)) continue;
    toRemove.add(id);
    const node = session.nodes[id];
    if (!node) continue;
    for (const childId of node.childrenIds) {
      stack.push(childId);
    }
  }

  const nextNodes: Record<string, MoveNode> = {};
  for (const [id, node] of Object.entries(session.nodes)) {
    if (!toRemove.has(id)) {
      nextNodes[id] = node;
    }
  }

  nextNodes[parent.id] = {
    ...parent,
    childrenIds: parent.childrenIds.filter((id) => id !== nodeId),
  };

  const nextCurrentId = toRemove.has(session.currentNodeId)
    ? parent.id
    : session.currentNodeId;

  return {
    ...session,
    nodes: nextNodes,
    currentNodeId: nextCurrentId,
  };
}

export function promoteVariation(
  session: NotebookSession,
  nodeId: string,
): NotebookSession {
  const target = session.nodes[nodeId];
  if (!target || !target.parentId) return session;
  const parent = session.nodes[target.parentId];
  if (!parent) return session;

  const currentIdx = parent.childrenIds.indexOf(nodeId);
  if (currentIdx <= 0) return session;

  const nextChildren = [
    nodeId,
    ...parent.childrenIds.filter((id) => id !== nodeId),
  ];

  return {
    ...session,
    nodes: {
      ...session.nodes,
      [parent.id]: {
        ...parent,
        childrenIds: nextChildren,
      },
    },
  };
}

export function sanitizePgnComment(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHeaderValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim();
}

export function serializeSessionToPgn(session: NotebookSession): string {
  const headerLines: string[] = [];
  const emittedKeys = new Set<string>();

  for (const key of SEVEN_TAG_ORDER) {
    const val = session.headers[key];
    if (val && val.trim().length > 0) {
      headerLines.push(`[${key} "${escapeHeaderValue(val)}"]`);
      emittedKeys.add(key);
    }
  }

  for (const [key, val] of Object.entries(session.headers)) {
    if (emittedKeys.has(key)) continue;
    if (val && val.trim().length > 0) {
      headerLines.push(`[${key} "${escapeHeaderValue(val)}"]`);
      emittedKeys.add(key);
    }
  }

  const root = session.nodes[session.rootId];
  const tokens: string[] = [];

  if (root) {
    const rootComment = sanitizePgnComment(root.comment);
    if (rootComment.length > 0) {
      tokens.push(`{${rootComment}}`);
    }

    const emitBranchFromChild = (
      parentNode: MoveNode,
      childId: string,
      forceMoveNumber: boolean,
    ): string[] => {
      const out: string[] = [];
      let currentParent: MoveNode | undefined = parentNode;
      let currentChildId: string | undefined = childId;
      let needNumber = forceMoveNumber;

      while (currentParent && currentChildId) {
        const node: MoveNode | undefined = session.nodes[currentChildId];
        if (!node) break;

        const { turn, moveNumber } = getFenTurnAndMove(currentParent.fen);
        if (turn === 'w') {
          out.push(`${moveNumber}. ${node.san}`);
          needNumber = false;
        } else if (needNumber) {
          out.push(`${moveNumber}... ${node.san}`);
          needNumber = false;
        } else {
          out.push(node.san);
        }

        const sanitized = sanitizePgnComment(node.comment);
        if (sanitized.length > 0) {
          out.push(`{${sanitized}}`);
          needNumber = true;
        }

        // Emit sibling variations branching off currentParent right after main move
        // (Only at the first step when called for a main-line continuation; recursive calls handle deeper splits)
        if (currentParent.childrenIds[0] === currentChildId && currentParent.childrenIds.length > 1) {
          for (let i = 1; i < currentParent.childrenIds.length; i += 1) {
            const altTokens = emitBranchFromChild(
              currentParent,
              currentParent.childrenIds[i],
              true,
            );
            if (altTokens.length > 0) {
              out.push(`(${altTokens.join(' ')})`);
              needNumber = true;
            }
          }
        }

        currentParent = node;
        currentChildId = node.childrenIds[0];
      }

      return out;
    };

    if (root.childrenIds.length > 0) {
      tokens.push(...emitBranchFromChild(root, root.childrenIds[0], true));
    }
  }

  const resultHeader = session.headers.Result?.trim();
  if (resultHeader && TERMINAL_RESULTS.has(resultHeader) && resultHeader !== '*') {
    tokens.push(resultHeader);
  }

  const movetext = tokens.join(' ');
  if (headerLines.length === 0) return movetext;
  if (movetext.length === 0) return headerLines.join('\n');
  return `${headerLines.join('\n')}\n\n${movetext}`;
}

export function serializeSessionsToPgn(sessions: NotebookSession[]): string {
  return sessions
    .map((s) => serializeSessionToPgn(s).trim())
    .filter((chunk) => chunk.length > 0)
    .join('\n\n');
}

const PLACEHOLDER_HEADER_RE = /^(?:\?+|\.{2,}|----+|\?{4}\.\?{2}\.\?{2})$/;
const PGN_HEADER_LINE_RE =
  /^\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\](?:\s*\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\])*$/;

function cleanHeaderValue(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || PLACEHOLDER_HEADER_RE.test(trimmed)) return '';
  return trimmed;
}

function getHeaderBase(raw: string): string {
  const cleaned = cleanHeaderValue(raw);
  if (!cleaned) return '';
  // Split at common PGN hierarchy delimiters like ", ", ": ", " - ", " — "
  const base = cleaned
    .split(/\s*(?:,|—|–|:|\s-\s)\s*/)[0]
    ?.replace(/\s+(?:chapter|part|lesson|game|round)\s+\d+$/i, '')
    .trim();
  return base || cleaned;
}

/**
 * Derives a clear human-readable subheading for a game inside a multi-PGN file
 * using its PGN headers, automatically disambiguating shared Event headers.
 */
export function derivePgnGameSubheading(
  headers: Record<string, string>,
  index: number,
  allHeaders: Array<Record<string, string>> = [headers],
): string {
  const event = cleanHeaderValue(headers.Event);
  const opening = cleanHeaderValue(headers.Opening);
  const variation = cleanHeaderValue(headers.Variation);
  const white = cleanHeaderValue(headers.White);
  const black = cleanHeaderValue(headers.Black);
  const round = cleanHeaderValue(headers.Round);

  const eventCount = event
    ? allHeaders.filter((h) => cleanHeaderValue(h.Event) === event).length
    : 0;
  const openingCount = opening
    ? allHeaders.filter((h) => cleanHeaderValue(h.Opening) === opening).length
    : 0;

  const appendVariationIfNew = (base: string): string => {
    if (!variation) return base;
    if (base.toLowerCase().includes(variation.toLowerCase())) return base;
    return `${base} — ${variation}`;
  };

  if (event && eventCount <= 1) {
    return appendVariationIfNew(event);
  }

  if (opening && openingCount <= 1) {
    return appendVariationIfNew(opening);
  }

  if (variation) {
    const varCount = allHeaders.filter(
      (h) => cleanHeaderValue(h.Variation) === variation,
    ).length;
    if (varCount <= 1) {
      return opening ? `${opening} — ${variation}` : event ? `${event} — ${variation}` : variation;
    }
  }

  if (white && black) {
    const matchup = `${white} vs ${black}`;
    const matchupCount = allHeaders.filter((h) => {
      const w = cleanHeaderValue(h.White);
      const b = cleanHeaderValue(h.Black);
      return w && b && `${w} vs ${b}` === matchup;
    }).length;
    if (matchupCount <= 1) {
      return opening ? `${opening} — ${matchup}` : matchup;
    }
  }

  if (round) {
    const roundLabel = /^round\b/i.test(round) ? round : `Round ${round}`;
    const base = event || opening;
    const roundCount = allHeaders.filter((h) => cleanHeaderValue(h.Round) === round).length;
    if (roundCount <= 1) {
      return base ? `${base} — ${roundLabel}` : roundLabel;
    }
  }

  const fallbackBase = event || opening || variation;
  if (fallbackBase) {
    return allHeaders.length > 1 ? `${fallbackBase} (Game ${index + 1})` : fallbackBase;
  }
  return `Game ${index + 1}`;
}

/**
 * Derives a compact group metadata label from a game's PGN headers (e.g. "C50 · Round 1").
 */
export function derivePgnGameMeta(headers: Record<string, string>): string {
  const parts: string[] = [];
  const eco = cleanHeaderValue(headers.ECO);
  if (eco) parts.push(eco);
  const opening = cleanHeaderValue(headers.Opening);
  const event = cleanHeaderValue(headers.Event);
  if (opening && event) {
    const eventLower = event.toLowerCase();
    const openingParts = opening
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const allCovered = openingParts.every((p) =>
      eventLower.includes(p.toLowerCase()),
    );
    if (!allCovered) {
      parts.push(opening);
    }
  }
  return parts.join(' · ');
}

/**
 * Derives a shared opening title for a multi-PGN file from common headers.
 */
export function deriveMultiPgnTitle(
  allHeaders: Array<Record<string, string>>,
  fallback = '',
): string {
  if (allHeaders.length === 0) return fallback;

  const openingBases = allHeaders
    .map((h) => getHeaderBase(h.Opening ?? ''))
    .filter(Boolean);
  if (openingBases.length === allHeaders.length) {
    const first = openingBases[0];
    if (openingBases.every((b) => b.toLowerCase() === first.toLowerCase())) {
      return first;
    }
  }

  const eventBases = allHeaders
    .map((h) => getHeaderBase(h.Event ?? ''))
    .filter(Boolean);
  if (eventBases.length === allHeaders.length) {
    const first = eventBases[0];
    if (eventBases.every((b) => b.toLowerCase() === first.toLowerCase())) {
      return first;
    }
  }

  return fallback || cleanHeaderValue(allHeaders[0]?.Event) || cleanHeaderValue(allHeaders[0]?.Opening) || 'PGN Study';
}

/**
 * Splits a PGN file containing one or more games into individual PGN game strings.
 * Safely ignores header-like brackets inside {brace} or ;line comments.
 */
export function splitPgnGames(rawPgn: string): string[] {
  if (typeof rawPgn !== 'string') return [];
  const normalized = rawPgn.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!normalized.trim()) return [];

  const lines = normalized.split('\n');
  const games: string[] = [];
  let currentLines: string[] = [];

  let inBraceComment = false;
  let parenDepth = 0;
  let seenHeader = false;
  let seenEventHeader = false;
  let seenMovetext = false;
  let seenBlankAfterHeader = false;

  const flushCurrent = () => {
    const chunk = currentLines.join('\n').trim();
    if (chunk.length > 0) {
      games.push(chunk);
    }
    currentLines = [];
    inBraceComment = false;
    parenDepth = 0;
    seenHeader = false;
    seenEventHeader = false;
    seenMovetext = false;
    seenBlankAfterHeader = false;
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (!inBraceComment && parenDepth === 0 && trimmed.length > 0) {
      const isHeaderLine = PGN_HEADER_LINE_RE.test(trimmed);
      if (isHeaderLine) {
        const startsWithEvent = /^\[Event\s+"/i.test(trimmed);
        const startsNewGame =
          seenMovetext ||
          (seenHeader && startsWithEvent && (seenEventHeader || seenBlankAfterHeader));
        if (startsNewGame) {
          flushCurrent();
        }
        currentLines.push(line);
        seenHeader = true;
        seenBlankAfterHeader = false;
        if (/\[Event\s+"/i.test(trimmed)) {
          seenEventHeader = true;
        }
        continue;
      }
    }

    if (trimmed === '') {
      if (currentLines.length > 0) {
        currentLines.push(line);
      }
      if (seenHeader && !seenMovetext) {
        seenBlankAfterHeader = true;
      }
      continue;
    }

    currentLines.push(line);

    // Scan line for comments, paren depth, and non-comment movetext
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inBraceComment) {
        if (ch === '}') inBraceComment = false;
        continue;
      }
      if (ch === ';') {
        // Rest of line is a semicolon comment
        break;
      }
      if (ch === '{') {
        inBraceComment = true;
        if (seenHeader) seenMovetext = true;
        continue;
      }
      if (ch === '(') {
        parenDepth += 1;
        seenMovetext = true;
        continue;
      }
      if (ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        seenMovetext = true;
        continue;
      }
      if (!/\s/.test(ch)) {
        seenMovetext = true;
      }
    }
  }

  flushCurrent();
  return games;
}

type PgnToken =
  | { kind: 'openParen' }
  | { kind: 'closeParen' }
  | { kind: 'comment'; text: string }
  | { kind: 'san'; text: string }
  | { kind: 'result'; text: string };

function tokenizePgnMovetext(
  input: string,
): { ok: true; tokens: PgnToken[] } | { ok: false; error: string } {
  const tokens: PgnToken[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Brace comment { ... }
    if (ch === '{') {
      const end = input.indexOf('}', i + 1);
      if (end === -1) {
        return { ok: false, error: 'Unclosed comment "{" in PGN.' };
      }
      tokens.push({ kind: 'comment', text: input.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }

    // End-of-line semicolon comment ; ...
    if (ch === ';') {
      const end = input.indexOf('\n', i + 1);
      const text =
        end === -1 ? input.slice(i + 1).trim() : input.slice(i + 1, end).trim();
      if (text) tokens.push({ kind: 'comment', text });
      i = end === -1 ? len : end + 1;
      continue;
    }

    // Variations
    if (ch === '(') {
      tokens.push({ kind: 'openParen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'closeParen' });
      i += 1;
      continue;
    }

    // NAG glyph ($1, $2, ...)
    if (ch === '$') {
      i += 1;
      while (i < len && /\d/.test(input[i])) i += 1;
      continue;
    }

    // Generic word token
    const start = i;
    while (i < len && !/[\s{}();]/.test(input[i])) {
      i += 1;
    }
    const word = input.slice(start, i);

    if (TERMINAL_RESULTS.has(word)) {
      tokens.push({ kind: 'result', text: word });
      continue;
    }

    // Pure move numbers like "1.", "12...", "3..."
    if (/^\d+\.+$/.test(word)) {
      continue;
    }

    // Skip ellipsis standalone "..."
    if (/^\.+$/.test(word)) {
      continue;
    }

    // Attached move number like "1.e4" or "12...c5"
    const attachedMatch = word.match(/^\d+\.+(.+)$/);
    const moveWord = attachedMatch ? attachedMatch[1] : word;

    if (moveWord.length > 0) {
      tokens.push({ kind: 'san', text: moveWord });
    }
  }

  return { ok: true, tokens };
}

function normalizeImportedSan(raw: string): string {
  // Strip trailing annotation glyphs (!, ?, !?, etc.) and convert digit-zero castling
  return raw
    .replace(/[!?]+$/g, '')
    .replace(/^0-0-0([+#]?)$/, 'O-O-O$1')
    .replace(/^0-0([+#]?)$/, 'O-O$1');
}

function appendComment(existing: string, incoming: string): string {
  const cleanIncoming = incoming.trim();
  if (!cleanIncoming) return existing;
  if (!existing.trim()) return cleanIncoming;
  return `${existing.trim()} ${cleanIncoming}`;
}

export function parsePgnToSession(rawPgn: string): PgnParseResult {
  if (typeof rawPgn !== 'string' || rawPgn.trim().length === 0) {
    return { ok: false, error: 'Please paste a PGN to import.' };
  }

  const normalized = rawPgn.replace(/\r\n/g, '\n').trim();

  // Extract leading header tag pairs
  const headers: Record<string, string> = {};
  let cursor = 0;
  while (cursor < normalized.length) {
    while (cursor < normalized.length && /\s/.test(normalized[cursor])) {
      cursor += 1;
    }
    if (normalized[cursor] !== '[') break;
    const match = normalized
      .slice(cursor)
      .match(/^\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]/);
    if (!match) break;
    const key = match[1];
    const value = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    headers[key] = value;
    cursor += match[0].length;
  }

  const startFen = headers.FEN?.trim() || STANDARD_START_FEN;
  try {
    new Chess(startFen);
  } catch {
    return {
      ok: false,
      error: `Invalid starting FEN in PGN header: "${startFen}".`,
    };
  }

  const movetext = normalized.slice(cursor).trim();
  const tokenized = tokenizePgnMovetext(movetext);
  if (!tokenized.ok) return tokenized;

  const session = createEmptySession({
    fen: startFen,
    headers,
  });

  const nodes = session.nodes;
  const tokens = tokenized.tokens;
  let tokenIndex = 0;
  let resultFromMovetext = '';

  const parseSequence = (
    startNodeId: string,
    isVariation: boolean,
  ): { ok: true } | { ok: false; error: string } => {
    let currentId = startNodeId;
    let lastMoveParentId: string | null = null;

    while (tokenIndex < tokens.length) {
      const token = tokens[tokenIndex];

      if (token.kind === 'closeParen') {
        if (!isVariation) {
          return {
            ok: false,
            error: 'Unexpected closing parenthesis ")" in PGN.',
          };
        }
        tokenIndex += 1;
        return { ok: true };
      }

      if (token.kind === 'openParen') {
        tokenIndex += 1;
        const variationAnchorId = lastMoveParentId ?? currentId;
        const subResult = parseSequence(variationAnchorId, true);
        if (!subResult.ok) return subResult;
        continue;
      }

      if (token.kind === 'comment') {
        const target = nodes[currentId];
        if (target) {
          nodes[currentId] = {
            ...target,
            comment: appendComment(target.comment, token.text),
          };
        }
        tokenIndex += 1;
        continue;
      }

      if (token.kind === 'result') {
        if (!isVariation && token.text !== '*') {
          resultFromMovetext = token.text;
        }
        tokenIndex += 1;
        continue;
      }

      // Move SAN token
      const san = normalizeImportedSan(token.text);
      const parent = nodes[currentId];
      if (!parent) {
        return { ok: false, error: 'Malformed variation structure in PGN.' };
      }

      let chess: Chess;
      try {
        chess = new Chess(parent.fen);
      } catch {
        return { ok: false, error: 'Invalid board position encountered in PGN.' };
      }

      let played;
      try {
        played = chess.move(san);
      } catch {
        const { moveNumber } = getFenTurnAndMove(parent.fen);
        return {
          ok: false,
          error: `Illegal or unrecognized move "${token.text}" around move ${moveNumber}.`,
        };
      }

      if (!played) {
        const { moveNumber } = getFenTurnAndMove(parent.fen);
        return {
          ok: false,
          error: `Illegal or unrecognized move "${token.text}" around move ${moveNumber}.`,
        };
      }

      // Reuse identical child if the variation starts by repeating an existing move
      const existingChildId = parent.childrenIds.find(
        (id) => nodes[id]?.san === played.san,
      );

      if (existingChildId) {
        lastMoveParentId = parent.id;
        currentId = existingChildId;
      } else {
        const newId = createNodeId();
        nodes[newId] = {
          id: newId,
          parentId: parent.id,
          san: played.san,
          from: played.from,
          to: played.to,
          ...(played.promotion
            ? { promotion: played.promotion as 'q' | 'r' | 'b' | 'n' }
            : {}),
          fen: chess.fen(),
          comment: '',
          childrenIds: [],
        };
        nodes[parent.id] = {
          ...parent,
          childrenIds: [...parent.childrenIds, newId],
        };
        lastMoveParentId = parent.id;
        currentId = newId;
      }

      tokenIndex += 1;
    }

    if (isVariation) {
      return { ok: false, error: 'Unclosed variation "(" in PGN.' };
    }
    return { ok: true };
  };

  const seqResult = parseSequence(session.rootId, false);
  if (!seqResult.ok) return seqResult;

  if (resultFromMovetext && !session.headers.Result) {
    session.headers.Result = resultFromMovetext;
  }

  // Keep user at the root if they imported a game with a starting note, else start at root ready to step through
  session.currentNodeId = session.rootId;
  return { ok: true, session };
}

/**
 * Parses a PGN string that may contain one or many games into NotebookSession objects.
 */
export function parsePgnGames(rawPgn: string): PgnMultiParseResult {
  if (typeof rawPgn !== 'string' || rawPgn.trim().length === 0) {
    return { ok: false, error: 'Please paste a PGN to import.' };
  }

  const chunks = splitPgnGames(rawPgn);
  if (chunks.length === 0) {
    return { ok: false, error: 'Please paste a PGN to import.' };
  }

  const games: NotebookSession[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const parsed = parsePgnToSession(chunks[i]);
    if (!parsed.ok) {
      if (chunks.length === 1) return parsed;
      const eventMatch = chunks[i].match(/^\[Event\s+"((?:\\.|[^"\\])*)"\]/m);
      const label = eventMatch?.[1]?.trim()
        ? `Game ${i + 1} ("${eventMatch[1].trim()}")`
        : `Game ${i + 1}`;
      return { ok: false, error: `${label}: ${parsed.error}` };
    }
    games.push(parsed.session);
  }

  return { ok: true, games };
}
