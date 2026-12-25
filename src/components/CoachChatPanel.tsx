import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelRightClose } from 'lucide-react';
import {
  buildCoachTimeline,
  buildWrongMoveNudge,
  type CoachMessage,
} from '../lib/coachMessages.ts';
import type { ParsedOpening, ParsedVariation } from '../lib/parser.ts';
import type { SessionMode } from './TurnBanner.tsx';

interface CoachChatPanelProps {
  opening: ParsedOpening | null;
  selectedVariation: ParsedVariation | null;
  drillIndex: number;
  isComplete: boolean;
  sessionMode: SessionMode;
  wrongAttemptSeq: number;
  guidedMoveSan: string | null;
  onHide?: () => void;
}

const BUBBLE_TONE: Record<CoachMessage['kind'], string> = {
  welcome: 'bg-white border-neutral-200 text-neutral-800',
  plan: 'bg-white border-neutral-200 text-neutral-800',
  move_tip: 'bg-primary-50/70 border-primary-100 text-neutral-900',
  watch_out: 'bg-accent-100/45 border-amber-200 text-neutral-900',
  recap: 'bg-primary-50 border-primary-100 text-primary-900',
};

const LABEL_TONE: Record<CoachMessage['kind'], string> = {
  welcome: 'text-neutral-500',
  plan: 'text-primary-900',
  move_tip: 'text-primary-900',
  watch_out: 'text-amber-800',
  recap: 'text-primary-900',
};

export function CoachChatPanel({
  opening,
  selectedVariation,
  drillIndex,
  isComplete,
  sessionMode,
  wrongAttemptSeq,
  guidedMoveSan,
  onHide,
}: CoachChatPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const [lastNudge, setLastNudge] = useState<{ seq: number; text: string } | null>(
    null,
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const prevVariationRef = useRef<string | null>(null);

  const timeline = useMemo(
    () => buildCoachTimeline(opening, selectedVariation),
    [opening, selectedVariation],
  );

  // Reset transient coach nudge when switching variations
  useEffect(() => {
    const varName = selectedVariation?.name ?? null;
    if (prevVariationRef.current !== varName) {
      prevVariationRef.current = varName;
      setLastNudge(null);
      setShowAll(false);
    }
  }, [selectedVariation?.name]);

  // Capture wrong-move coaching nudge cleanly without cluttering history
  useEffect(() => {
    if (wrongAttemptSeq <= 0 || !selectedVariation) return;
    setLastNudge({
      seq: wrongAttemptSeq,
      text: buildWrongMoveNudge(sessionMode, guidedMoveSan),
    });
  }, [wrongAttemptSeq, sessionMode, guidedMoveSan, selectedVariation]);

  // Clear nudge once player moves forward
  useEffect(() => {
    setLastNudge(null);
  }, [drillIndex, isComplete]);

  const unlockedMessages = useMemo(() => {
    if (showAll) return timeline;
    return timeline.filter((msg) => {
      if (msg.kind === 'recap') return isComplete;
      return drillIndex >= msg.triggerPly;
    });
  }, [timeline, showAll, drillIndex, isComplete]);

  const nextLocked = useMemo(() => {
    if (showAll) return null;
    return (
      timeline.find((msg) => {
        if (msg.kind === 'recap') return !isComplete;
        return drillIndex < msg.triggerPly;
      }) ?? null
    );
  }, [timeline, showAll, drillIndex, isComplete]);

  const lockedCount = showAll
    ? 0
    : Math.max(0, timeline.length - unlockedMessages.length);

  // Gently keep latest coach message visible inside the chat pane only
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: 'smooth',
    });
  }, [unlockedMessages.length, lastNudge?.seq, showAll]);

  return (
    <aside
      aria-label="Coach study notes"
      className="bg-white border border-neutral-200 rounded-[12px] shadow-sm flex flex-col overflow-hidden lg:h-[calc(100dvh-88px)] lg:min-h-[540px] lg:max-h-[820px]"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-neutral-200 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="ds-text-heading text-neutral-900">Coach Notes</h2>
          </div>
          {selectedVariation ? (
            <p className="ds-text-meta text-neutral-500 truncate mt-0.5">
              {selectedVariation.name}
              {selectedVariation.eco ? (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="font-mono-tabular">
                    {selectedVariation.eco}
                  </span>
                </>
              ) : null}
            </p>
          ) : (
            <p className="ds-text-meta text-neutral-500 mt-0.5">
              Move-by-move coaching
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Coach note pacing"
            className="inline-flex rounded-[8px] border border-neutral-200 bg-neutral-100 p-0.5"
          >
            <button
              type="button"
              aria-pressed={!showAll}
              onClick={() => setShowAll(false)}
              className={`px-2 py-1 text-[11px] font-semibold rounded-[6px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
                !showAll
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              Live
            </button>
            <button
              type="button"
              aria-pressed={showAll}
              onClick={() => setShowAll(true)}
              className={`px-2 py-1 text-[11px] font-semibold rounded-[6px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
                showAll
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              All
            </button>
          </div>

          {onHide && (
            <button
              type="button"
              onClick={onHide}
              aria-label="Hide coach notes"
              title="Hide coach notes"
              className="p-1 text-neutral-500 hover:text-neutral-900 rounded-[6px] hover:bg-neutral-100 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-primary-700"
            >
              <PanelRightClose className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Chat Message Stream */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-neutral-50/60"
      >
        {unlockedMessages.map((msg) => (
          <div
            key={msg.id}
            className="flex items-start gap-2.5 animate-coach-in"
          >
            <div
              aria-hidden="true"
              className="w-7 h-7 rounded-full bg-primary-100 text-primary-900 font-display font-bold text-[13px] flex items-center justify-center shrink-0 mt-0.5 select-none"
            >
              C
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 ds-text-meta">
                <span className="font-semibold text-neutral-900">Coach</span>
                <span aria-hidden="true" className="text-neutral-300">
                  ·
                </span>
                <span className={`font-semibold ${LABEL_TONE[msg.kind]}`}>
                  {msg.label}
                </span>
                {msg.moveTag && (
                  <>
                    <span aria-hidden="true" className="text-neutral-300">
                      ·
                    </span>
                    <span className="font-mono-tabular text-neutral-500">
                      {msg.moveTag}
                    </span>
                  </>
                )}
              </div>

              <div
                className={`rounded-[12px] rounded-tl-[4px] border px-3.5 py-2.5 ds-text-body leading-relaxed ${BUBBLE_TONE[msg.kind]}`}
              >
                {msg.text}
              </div>
            </div>
          </div>
        ))}

        {lastNudge && (
          <div
            key={`nudge-${lastNudge.seq}`}
            role="status"
            aria-live="polite"
            className="flex items-start gap-2.5 animate-coach-in"
          >
            <div
              aria-hidden="true"
              className="w-7 h-7 rounded-full bg-accent-100 text-amber-800 font-display font-bold text-[13px] flex items-center justify-center shrink-0 mt-0.5 select-none"
            >
              C
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 ds-text-meta">
                <span className="font-semibold text-neutral-900">Coach</span>
                <span aria-hidden="true" className="text-neutral-300">
                  ·
                </span>
                <span className="font-semibold text-amber-800">Try again</span>
              </div>
              <div className="rounded-[12px] rounded-tl-[4px] border border-amber-200 bg-accent-100/50 px-3.5 py-2.5 ds-text-body text-neutral-900 leading-relaxed">
                {lastNudge.text}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quiet Footer Cue */}
      <div className="px-4 py-2.5 border-t border-neutral-200 bg-white flex items-center justify-between gap-2 shrink-0 ds-text-meta text-neutral-500">
        {nextLocked ? (
          <>
            <span className="truncate">
              {nextLocked.kind === 'recap'
                ? 'Finish the line for recap'
                : `Next tip unlocks at move ${Math.ceil(nextLocked.triggerPly / 2)}`}
            </span>
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="font-semibold text-primary-700 hover:text-primary-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded"
            >
              Reveal {lockedCount}
            </button>
          </>
        ) : (
          <span>
            {timeline.length > 1
              ? `Showing all ${timeline.length} coach notes`
              : 'Ready when you are'}
          </span>
        )}
      </div>
    </aside>
  );
}
