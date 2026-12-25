import type { LoadedOpeningEntry } from './loader.ts';
import {
  getFenTurnAndMove,
  parsePgnToSession,
  type MoveNode,
  type NotebookSession,
} from './notebookTree.ts';
import type { ParsedOpening, ParsedVariation, PlayerColor } from './parser.ts';
import {
  formatTitleFromFilename,
  listSavedPgns,
  loadSavedPgnContent,
  type SavedPgnEntry,
} from './pgnLibrary.ts';

function formatDeviationLabel(parent: MoveNode, moveNode: MoveNode): string {
  const { turn, moveNumber } = getFenTurnAndMove(parent.fen);
  return turn === 'w' ? `${moveNumber}. ${moveNode.san}` : `${moveNumber}... ${moveNode.san}`;
}

function summarizeComment(comment: string): string {
  const clean = comment.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const firstClause = clean.split(/[.!?;]/)[0]?.trim() ?? '';
  if (!firstClause) return '';
  if (firstClause.length <= 42) return firstClause;
  return `${firstClause.slice(0, 39).trim()}...`;
}

/**
 * Converts a parsed NotebookSession tree (including nested PGN variations)
 * into drillable ParsedVariation lines while preserving per-move {comments}.
 */
export function extractVariationsFromPgnSession(
  session: NotebookSession,
  defaultColor: PlayerColor = 'white',
  eco = '',
): ParsedVariation[] {
  const variations: ParsedVariation[] = [];
  const usedNames = new Set<string>();

  const makeUniqueName = (base: string): string => {
    const clean = base.trim() || `Line ${variations.length + 1}`;
    if (!usedNames.has(clean)) {
      usedNames.add(clean);
      return clean;
    }
    let idx = 2;
    while (usedNames.has(`${clean} (${idx})`)) {
      idx += 1;
    }
    const candidate = `${clean} (${idx})`;
    usedNames.add(candidate);
    return candidate;
  };

  const walk = (
    nodeId: string,
    pathNodes: MoveNode[],
    deviationLabel: string | null,
    deviationComment: string,
  ): void => {
    const node = session.nodes[nodeId];
    if (!node) return;

    if (node.childrenIds.length === 0) {
      if (pathNodes.length === 0) return;

      const moves = pathNodes.map((n) => n.san);
      const moveComments: Record<number, string> = {};
      const notesSummaryParts: string[] = [];

      const rootComment = session.nodes[session.rootId]?.comment.trim();
      if (rootComment) {
        moveComments[0] = rootComment;
        notesSummaryParts.push(rootComment);
      }

      pathNodes.forEach((step, idx) => {
        const cleanComment = step.comment.trim();
        if (cleanComment) {
          moveComments[idx + 1] = cleanComment;
          notesSummaryParts.push(cleanComment);
        }
      });

      const rawTitle = deviationLabel
        ? (() => {
            const hint = summarizeComment(deviationComment);
            return hint ? `${deviationLabel} — ${hint}` : `Line: ${deviationLabel}`;
          })()
        : 'Main Line';

      variations.push({
        name: makeUniqueName(rawTitle),
        eco,
        playerColor: defaultColor,
        notes: notesSummaryParts.join(' '),
        moves,
        hasMovesBlock: true,
        valid: true,
        errors: [],
        moveComments,
      });
      return;
    }

    node.childrenIds.forEach((childId, childIdx) => {
      const child = session.nodes[childId];
      if (!child) return;

      if (childIdx === 0) {
        walk(childId, [...pathNodes, child], deviationLabel, deviationComment);
      } else {
        const label = formatDeviationLabel(node, child);
        walk(childId, [...pathNodes, child], label, child.comment);
      }
    });
  };

  walk(session.rootId, [], null, '');
  return variations;
}

export function pgnToOpeningEntry(
  entry: SavedPgnEntry,
  rawPgn: string,
): LoadedOpeningEntry | null {
  const parsedPgn = parsePgnToSession(rawPgn);
  if (!parsedPgn.ok) return null;

  const { session } = parsedPgn;
  const title =
    session.headers.Event?.trim() ||
    session.headers.Opening?.trim() ||
    entry.title ||
    formatTitleFromFilename(entry.filename);
  const eco = session.headers.ECO?.trim() || '';
  const playerColor: PlayerColor = 'white';

  const variations = extractVariationsFromPgnSession(session, playerColor, eco);
  if (variations.length === 0) return null;

  const rootComment = session.nodes[session.rootId]?.comment.trim() || '';
  const tags = ['pgn'];
  if (eco) tags.push(eco);
  if (session.headers.Opening?.trim()) {
    tags.push(session.headers.Opening.trim());
  }

  const opening: ParsedOpening = {
    formatVersion: 1,
    title,
    playerColor,
    tags,
    notes: rootComment,
    variations,
    errors: [],
  };

  return {
    path: `pgn/${entry.filename}`,
    rawMarkdown: rawPgn,
    parsed: opening,
  };
}

export async function loadPgnOpenings(): Promise<LoadedOpeningEntry[]> {
  const { entries } = await listSavedPgns();
  if (entries.length === 0) return [];

  const settled = await Promise.all(
    entries.map(async (entry) => {
      const loaded = await loadSavedPgnContent(entry);
      if (!loaded.ok) return null;
      return pgnToOpeningEntry(entry, loaded.pgn);
    }),
  );

  return settled.filter((item): item is LoadedOpeningEntry => item !== null);
}
