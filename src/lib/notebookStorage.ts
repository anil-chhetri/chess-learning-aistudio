import { Chess, type Square } from 'chess.js';
import {
  createEmptySession,
  ROOT_NODE_ID,
  type MoveNode,
  type NotebookSession,
} from './notebookTree.ts';
import type { StorageLike } from './storage.ts';

export const NOTEBOOK_STORAGE_KEY = 'chessNotebookSession';

const VALID_PROMOTIONS = new Set(['q', 'r', 'b', 'n']);

function getDefaultStorage(): (StorageLike & { removeItem?(key: string): void }) | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidSquare(value: unknown): value is Square {
  return typeof value === 'string' && /^[a-h][1-8]$/.test(value);
}

function sanitizeHeaders(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof key === 'string' && typeof val === 'string' && val.trim().length > 0) {
      clean[key] = val;
    }
  }
  return clean;
}

function sanitizeNode(id: string, raw: unknown): MoveNode | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.fen !== 'string') return null;

  let validatedFen: string;
  try {
    validatedFen = new Chess(record.fen).fen();
  } catch {
    return null;
  }

  const parentId =
    record.parentId === null || typeof record.parentId === 'string'
      ? record.parentId
      : null;
  const san = typeof record.san === 'string' ? record.san : '';
  const from = isValidSquare(record.from) ? record.from : '';
  const to = isValidSquare(record.to) ? record.to : '';
  const promotion =
    typeof record.promotion === 'string' && VALID_PROMOTIONS.has(record.promotion)
      ? (record.promotion as 'q' | 'r' | 'b' | 'n')
      : undefined;
  const comment = typeof record.comment === 'string' ? record.comment : '';
  const childrenIds = Array.isArray(record.childrenIds)
    ? record.childrenIds.filter((c): c is string => typeof c === 'string')
    : [];

  return {
    id,
    parentId,
    san,
    from,
    to,
    ...(promotion ? { promotion } : {}),
    fen: validatedFen,
    comment,
    childrenIds,
  };
}

function sanitizeSessionRecord(parsed: unknown): NotebookSession | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const rootId =
    typeof record.rootId === 'string' && record.rootId.length > 0
      ? record.rootId
      : ROOT_NODE_ID;

  if (!record.nodes || typeof record.nodes !== 'object' || Array.isArray(record.nodes)) {
    return null;
  }

  const sanitizedNodes: Record<string, MoveNode> = {};
  for (const [id, nodeRaw] of Object.entries(record.nodes)) {
    const clean = sanitizeNode(id, nodeRaw);
    if (clean) sanitizedNodes[id] = clean;
  }

  if (!sanitizedNodes[rootId]) {
    return null;
  }

  // Prune dangling child IDs and invalid parent links
  for (const node of Object.values(sanitizedNodes)) {
    node.childrenIds = Array.from(
      new Set(
        node.childrenIds.filter(
          (childId) => Boolean(sanitizedNodes[childId]) && childId !== node.id,
        ),
      ),
    );
    if (node.id === rootId) {
      node.parentId = null;
    } else if (!node.parentId || !sanitizedNodes[node.parentId]) {
      delete sanitizedNodes[node.id];
    }
  }

  // Re-filter childrenIds in case any orphan node was removed above
  for (const node of Object.values(sanitizedNodes)) {
    node.childrenIds = node.childrenIds.filter((childId) =>
      Boolean(sanitizedNodes[childId]),
    );
  }

  const currentNodeId =
    typeof record.currentNodeId === 'string' && sanitizedNodes[record.currentNodeId]
      ? record.currentNodeId
      : rootId;

  const orientation = record.orientation === 'black' ? 'black' : 'white';
  const autoFocusNote = record.autoFocusNote === true;

  return {
    nodes: sanitizedNodes,
    rootId,
    currentNodeId,
    headers: sanitizeHeaders(record.headers),
    orientation,
    autoFocusNote,
  };
}

export const NOTEBOOK_GAMES_STORAGE_KEY = 'chessNotebookGames';

export function loadNotebookSession(
  storage: StorageLike | null = getDefaultStorage(),
): NotebookSession {
  if (!storage) return createEmptySession();

  let raw: string | null = null;
  try {
    raw = storage.getItem(NOTEBOOK_STORAGE_KEY);
  } catch {
    return createEmptySession();
  }

  if (!raw) return createEmptySession();

  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSessionRecord(parsed) ?? createEmptySession();
  } catch {
    return createEmptySession();
  }
}

export function saveNotebookSession(
  session: NotebookSession,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function loadNotebookGames(
  storage: StorageLike | null = getDefaultStorage(),
): { games: NotebookSession[]; activeIndex: number } {
  if (!storage) return { games: [createEmptySession()], activeIndex: 0 };

  try {
    const raw = storage.getItem(NOTEBOOK_GAMES_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        if (Array.isArray(record.games)) {
          const cleanGames = record.games
            .map((item) => sanitizeSessionRecord(item))
            .filter((g): g is NotebookSession => g !== null);
          if (cleanGames.length > 0) {
            const rawIdx =
              typeof record.activeIndex === 'number' && Number.isInteger(record.activeIndex)
                ? record.activeIndex
                : 0;
            const activeIndex = Math.max(0, Math.min(cleanGames.length - 1, rawIdx));
            return { games: cleanGames, activeIndex };
          }
        }
      }
    }
  } catch {
    // Fall back to legacy single-session key
  }

  return { games: [loadNotebookSession(storage)], activeIndex: 0 };
}

export function saveNotebookGames(
  games: NotebookSession[],
  activeIndex: number,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage || games.length === 0) return;
  const safeIdx = Math.max(0, Math.min(games.length - 1, activeIndex));
  try {
    storage.setItem(
      NOTEBOOK_GAMES_STORAGE_KEY,
      JSON.stringify({ games, activeIndex: safeIdx }),
    );
    storage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(games[safeIdx]));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function clearNotebookSession(
  storage: (StorageLike & { removeItem?(key: string): void }) | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    if (typeof storage.removeItem === 'function') {
      storage.removeItem(NOTEBOOK_STORAGE_KEY);
      storage.removeItem(NOTEBOOK_GAMES_STORAGE_KEY);
    } else {
      storage.setItem(NOTEBOOK_STORAGE_KEY, '');
      storage.setItem(NOTEBOOK_GAMES_STORAGE_KEY, '');
    }
  } catch {
    // Ignore storage errors
  }
}
