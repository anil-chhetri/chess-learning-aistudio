import { structureStudyNotes } from './notesParser.ts';
import type { ParsedOpening, ParsedVariation } from './parser.ts';

export type CoachMessageKind =
  | 'welcome'
  | 'move_tip'
  | 'plan'
  | 'watch_out'
  | 'recap';

export interface CoachMessage {
  id: string;
  kind: CoachMessageKind;
  label: string;
  triggerPly: number;
  moveTag?: string;
  text: string;
}

const MOVE_REF_RE = /(\d+)\s*(\.\.\.|\.)\s*([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|O-O-O|O-O)/g;

function normalizeSan(san: string): string {
  return san.replace(/[+#!?]+$/g, '');
}

function findMatchingPly(moves: string[], moveNumber: number, isBlack: boolean, san: string): number | null {
  const expectedIndex = (moveNumber - 1) * 2 + (isBlack ? 1 : 0);
  const target = normalizeSan(san);

  if (expectedIndex >= 0 && expectedIndex < moves.length) {
    if (normalizeSan(moves[expectedIndex]) === target) {
      return expectedIndex + 1;
    }
  }

  // Fallback: check nearby plies in case numbering in prose is off by one
  for (let delta = -2; delta <= 2; delta += 1) {
    const idx = expectedIndex + delta;
    if (idx >= 0 && idx < moves.length && normalizeSan(moves[idx]) === target) {
      return idx + 1;
    }
  }

  return null;
}

function formatPlyLabel(ply: number, moves: string[]): string {
  if (ply <= 0 || ply > moves.length) return '';
  const moveNumber = Math.floor((ply - 1) / 2) + 1;
  const isBlack = ply % 2 === 0;
  return `${moveNumber}${isBlack ? '...' : '.'}${moves[ply - 1]}`;
}

function findEarliestReferencedPly(text: string, moves: string[]): { ply: number; ref: string } | null {
  MOVE_REF_RE.lastIndex = 0;
  let match: RegExpExecArray | null = null;
  let best: { ply: number; ref: string } | null = null;

  while ((match = MOVE_REF_RE.exec(text)) !== null) {
    const moveNumber = Number(match[1]);
    const isBlack = match[2] === '...';
    const san = match[3];
    const ply = findMatchingPly(moves, moveNumber, isBlack, san);
    if (ply !== null) {
      if (!best || ply < best.ply) {
        best = { ply, ref: `${moveNumber}${match[2]}${san}` };
      }
    }
  }

  return best;
}

function clampPly(ply: number, totalMoves: number): number {
  if (totalMoves <= 0) return 0;
  return Math.max(0, Math.min(totalMoves, Math.round(ply)));
}

function splitProseSentences(text: string): string[] {
  return text
    .replace(/`/g, '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Deterministically transforms an opening's structured notes into progressive
 * coach chat messages that unlock move-by-move as the learner plays.
 */
export function buildCoachTimeline(
  opening: ParsedOpening | null,
  variation: ParsedVariation | null,
): CoachMessage[] {
  if (!variation) {
    return [
      {
        id: 'empty-welcome',
        kind: 'welcome',
        label: 'Getting Started',
        triggerPly: 0,
        text: 'Pick any opening variation on the left to start practicing. As you play moves, I will share ideas, plans, and key tactical watch-outs step by step.',
      },
    ];
  }

  const moves = variation.moves;
  const totalMoves = moves.length;
  const sideLabel = variation.playerColor === 'black' ? 'Black' : 'White';

  // Rich PGN mode: show each exact move {comment} as its own progressive coach bubble
  if (variation.moveComments && Object.keys(variation.moveComments).length > 0) {
    const pgnMessages: CoachMessage[] = [];
    const rootNote = variation.moveComments[0]?.trim();
    pgnMessages.push({
      id: `${variation.name}-pgn-welcome`,
      kind: 'welcome',
      label: `PGN Study · ${sideLabel}`,
      triggerPly: 0,
      text:
        rootNote ||
        `Practice "${variation.name}" (${totalMoves} moves). Coach notes will appear right as each annotated move is played.`,
    });

    const sortedPlies = Object.keys(variation.moveComments)
      .map((k) => Number(k))
      .filter((ply) => Number.isInteger(ply) && ply >= 1 && ply <= totalMoves)
      .sort((a, b) => a - b);

    for (const ply of sortedPlies) {
      const comment = variation.moveComments[ply]?.trim();
      if (!comment) continue;
      const isCaution = /\b(blunder|greedy|losing|loses|trap|checkmate|mate|avoid|mistake|danger|should not)\b/i.test(
        comment,
      );
      pgnMessages.push({
        id: `${variation.name}-pgn-ply-${ply}`,
        kind: isCaution ? 'watch_out' : 'move_tip',
        label: isCaution ? 'Key Moment' : 'Move Note',
        triggerPly: ply,
        moveTag: formatPlyLabel(ply, moves),
        text: comment,
      });
    }

    pgnMessages.push({
      id: `${variation.name}-pgn-recap`,
      kind: 'recap',
      label: 'Line Complete',
      triggerPly: Math.max(1, totalMoves),
      text: `Nice work finishing ${variation.name}. Replay the line or pick another branch from the library to drill the traps too.`,
    });

    return pgnMessages;
  }

  const structured = structureStudyNotes(variation, opening?.notes);
  const messages: CoachMessage[] = [];
  const usedTexts = new Set<string>();

  const registerText = (text: string): boolean => {
    const norm = text.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!norm || usedTexts.has(norm)) return false;
    usedTexts.add(norm);
    return true;
  };

  // 1. Opening Welcome / Core Idea (always visible at ply 0)
  registerText(structured.idea);
  messages.push({
    id: `${variation.name}-welcome`,
    kind: 'welcome',
    label: `Opening Idea · ${sideLabel}`,
    triggerPly: 0,
    text: structured.idea,
  });

  // 2. Plan message — triggered at referenced move if present, otherwise early checkpoint
  const planRef = findEarliestReferencedPly(structured.plan, moves);
  const defaultPlanPly = totalMoves >= 6 ? Math.max(2, Math.floor(totalMoves * 0.25)) : Math.min(2, totalMoves);
  const planPly = clampPly(planRef ? planRef.ply : defaultPlanPly, totalMoves);
  if (registerText(structured.plan)) {
    messages.push({
      id: `${variation.name}-plan`,
      kind: 'plan',
      label: planPly > 0 ? 'Plan' : 'Game Plan',
      triggerPly: planPly,
      moveTag: planPly > 0 ? formatPlyLabel(planPly, moves) : undefined,
      text: structured.plan,
    });
  }

  // 3. Watch Out caution — triggered at referenced move if present, otherwise mid-line checkpoint
  const watchRef = findEarliestReferencedPly(structured.watchOut, moves);
  const defaultWatchPly =
    totalMoves >= 6 ? Math.max(planPly + 2, Math.floor(totalMoves * 0.55)) : Math.min(totalMoves, Math.max(3, planPly + 1));
  const watchPly = clampPly(watchRef ? watchRef.ply : defaultWatchPly, totalMoves);
  if (registerText(structured.watchOut)) {
    messages.push({
      id: `${variation.name}-watch`,
      kind: 'watch_out',
      label: 'Watch Out',
      triggerPly: watchPly,
      moveTag: watchPly > 0 ? formatPlyLabel(watchPly, moves) : undefined,
      text: structured.watchOut,
    });
  }

  // 4. Extra prose sentences referencing specific moves (e.g., from long notes blocks)
  if (structured.fullText) {
    const extraSentences = splitProseSentences(structured.fullText);
    extraSentences.forEach((sentence, idx) => {
      const ref = findEarliestReferencedPly(sentence, moves);
      if (!ref) return;
      if (!registerText(sentence)) return;
      messages.push({
        id: `${variation.name}-tip-${idx}-${ref.ply}`,
        kind: 'move_tip',
        label: 'Coach Tip',
        triggerPly: ref.ply,
        moveTag: formatPlyLabel(ref.ply, moves),
        text: sentence,
      });
    });
  }

  // 5. Opening-level background context (if distinct from variation notes)
  const openingOverview = (opening?.notes || '').replace(/`/g, '').trim();
  if (openingOverview && registerText(openingOverview)) {
    const bgPly = clampPly(Math.min(totalMoves, Math.max(1, Math.floor(totalMoves * 0.4))), totalMoves);
    messages.push({
      id: `${variation.name}-context`,
      kind: 'move_tip',
      label: 'Why This Opening Works',
      triggerPly: bgPly,
      moveTag: bgPly > 0 ? formatPlyLabel(bgPly, moves) : undefined,
      text: openingOverview,
    });
  }

  // 6. Line completion recap
  messages.push({
    id: `${variation.name}-recap`,
    kind: 'recap',
    label: 'Line Complete',
    triggerPly: Math.max(1, totalMoves),
    text: `Well played! You reached the end of ${variation.name}. Review the ideas above or replay once more to lock the sequence into memory.`,
  });

  // Sort chronologically by triggerPly, keeping welcome first and recap last
  const kindRank: Record<CoachMessageKind, number> = {
    welcome: 0,
    plan: 1,
    move_tip: 2,
    watch_out: 3,
    recap: 4,
  };

  return messages.sort((a, b) => {
    if (a.kind === 'welcome' && b.kind !== 'welcome') return -1;
    if (b.kind === 'welcome' && a.kind !== 'welcome') return 1;
    if (a.kind === 'recap' && b.kind !== 'recap') return 1;
    if (b.kind === 'recap' && a.kind !== 'recap') return -1;
    if (a.triggerPly !== b.triggerPly) return a.triggerPly - b.triggerPly;
    return kindRank[a.kind] - kindRank[b.kind];
  });
}

export function buildWrongMoveNudge(
  sessionMode: 'practice' | 'test',
  guidedMoveSan: string | null,
): string {
  if (sessionMode === 'practice' && guidedMoveSan) {
    return `Close—try ${guidedMoveSan} here to stay on the main idea.`;
  }
  return 'Not quite the book move here. Look again at piece activity and central pressure.';
}
