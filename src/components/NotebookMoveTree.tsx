import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Trash2 } from 'lucide-react';
import {
  countSubtree,
  getFenTurnAndMove,
  getMoveDisplayLabel,
  type MoveNode,
  type NotebookSession,
} from '../lib/notebookTree.ts';

interface NotebookMoveTreeProps {
  session: NotebookSession;
  onSelectNode: (nodeId: string) => void;
  onPromoteVariation: (nodeId: string) => void;
  onDeleteBranch: (nodeId: string) => void;
}

interface TreeSegmentProps {
  nodes: Record<string, MoveNode>;
  startParentId: string;
  startChildId: string;
  currentNodeId: string;
  depth: number;
  activeButtonRef: { current: HTMLButtonElement | null };
  onSelectNode: (nodeId: string) => void;
}

function renderNoteSnippet(comment: string): string {
  const clean = comment.replace(/\s+/g, ' ').trim();
  if (clean.length <= 42) return clean;
  return `${clean.slice(0, 41)}…`;
}

function TreeLineSequence({
  nodes,
  startParentId,
  startChildId,
  currentNodeId,
  depth,
  activeButtonRef,
  onSelectNode,
}: TreeSegmentProps) {
  const items: Array<
    | {
        kind: 'move';
        node: MoveNode;
        prefix: string;
      }
    | {
        kind: 'variations';
        parentId: string;
        altChildIds: string[];
      }
  > = [];

  let currentParent: MoveNode | undefined = nodes[startParentId];
  let currentChildId: string | undefined = startChildId;
  let needBlackNumber = true;

  while (currentParent && currentChildId) {
    const node: MoveNode | undefined = nodes[currentChildId];
    if (!node) break;

    const { turn, moveNumber } = getFenTurnAndMove(currentParent.fen);
    let prefix = '';
    if (turn === 'w') {
      prefix = `${moveNumber}.`;
      needBlackNumber = false;
    } else if (needBlackNumber) {
      prefix = `${moveNumber}...`;
      needBlackNumber = false;
    }

    items.push({ kind: 'move', node, prefix });

    const hasNote = node.comment.trim().length > 0;
    if (hasNote) {
      needBlackNumber = true;
    }

    if (
      currentParent.childrenIds[0] === currentChildId &&
      currentParent.childrenIds.length > 1
    ) {
      items.push({
        kind: 'variations',
        parentId: currentParent.id,
        altChildIds: currentParent.childrenIds.slice(1),
      });
      needBlackNumber = true;
    }

    currentParent = node;
    currentChildId = node.childrenIds[0];
  }

  return (
    <span className={depth === 0 ? 'inline leading-7' : 'inline leading-6'}>
      {items.map((item) => {
        if (item.kind === 'variations') {
          return (
            <span key={`vars-${item.parentId}`} className="block my-1 pl-4 text-[13px] text-neutral-700">
              {item.altChildIds.map((altId) => (
                <span key={altId} className="block">
                  <span className="font-mono-tabular text-neutral-400 mr-1" aria-hidden="true">
                    (
                  </span>
                  <TreeLineSequence
                    nodes={nodes}
                    startParentId={item.parentId}
                    startChildId={altId}
                    currentNodeId={currentNodeId}
                    depth={depth + 1}
                    activeButtonRef={activeButtonRef}
                    onSelectNode={onSelectNode}
                  />
                  <span className="font-mono-tabular text-neutral-400 ml-0.5" aria-hidden="true">
                    )
                  </span>
                </span>
              ))}
            </span>
          );
        }

        const { node, prefix } = item;
        const isActive = node.id === currentNodeId;
        const hasNote = node.comment.trim().length > 0;

        return (
          <span key={node.id} className="inline">
            {prefix && (
              <span className="font-mono-tabular text-neutral-400 mr-0.5 text-[12px] select-none">
                {prefix}
              </span>
            )}
            <button
              ref={isActive ? activeButtonRef : null}
              type="button"
              onClick={() => onSelectNode(node.id)}
              aria-current={isActive ? 'step' : undefined}
              title={hasNote ? node.comment.trim() : undefined}
              className={`inline-flex items-baseline gap-1 px-1.5 py-0.5 mr-1 rounded-[6px] font-mono-tabular text-[13px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-700 ${
                isActive
                  ? 'bg-primary-700 text-white font-semibold'
                  : hasNote
                    ? 'bg-accent-100/80 text-neutral-900 hover:bg-accent-100 underline decoration-accent-500 decoration-2 underline-offset-2'
                    : 'text-neutral-900 hover:bg-neutral-100'
              }`}
            >
              <span>{node.san}</span>
            </button>
            {hasNote && (
              <span
                className="font-sans italic text-[12px] text-neutral-500 mr-2 break-words"
                title={node.comment.trim()}
              >
                {renderNoteSnippet(node.comment)}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function NotebookMoveTree({
  session,
  onSelectNode,
  onPromoteVariation,
  onDeleteBranch,
}: NotebookMoveTreeProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const root = session.nodes[session.rootId];
  const currentNode = session.nodes[session.currentNodeId];
  const isRoot = session.currentNodeId === session.rootId;
  const parent = currentNode?.parentId
    ? session.nodes[currentNode.parentId]
    : null;
  const canPromote = Boolean(
    parent && parent.childrenIds.indexOf(currentNode.id) > 0,
  );
  const subtreeStats = !isRoot
    ? countSubtree(session.nodes, session.currentNodeId)
    : { moves: 0, notes: 0 };

  // Reset inline delete confirmation whenever user moves selection
  useEffect(() => {
    setConfirmDeleteId(null);
  }, [session.currentNodeId]);

  // Keep active move smoothly scrolled into view inside the tree panel
  useEffect(() => {
    const btn = activeButtonRef.current;
    const container = scrollContainerRef.current;
    if (!btn || !container) return;
    const btnRect = btn.getBoundingClientRect();
    const contRect = container.getBoundingClientRect();
    if (btnRect.top < contRect.top + 12 || btnRect.bottom > contRect.bottom - 12) {
      btn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [session.currentNodeId]);

  const handleRequestDelete = () => {
    if (isRoot) return;
    if (subtreeStats.moves > 1 || subtreeStats.notes > 0) {
      setConfirmDeleteId(session.currentNodeId);
    } else {
      onDeleteBranch(session.currentNodeId);
    }
  };

  return (
    <section
      aria-label="Move tree and variations"
      className="flex flex-col border-t border-neutral-200 pt-3 min-h-0"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="ds-text-label text-neutral-900 whitespace-nowrap">
            Moves &amp; Variations
          </h3>
          <span className="ds-text-meta text-neutral-500 whitespace-nowrap truncate">
            {root?.childrenIds.length
              ? 'Click any move to jump'
              : 'No moves yet'}
          </span>
        </div>

        {!isRoot && (
          <div className="flex items-center gap-1 shrink-0">
            {canPromote && (
              <button
                type="button"
                onClick={() => onPromoteVariation(session.currentNodeId)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] ds-text-meta font-semibold text-primary-700 hover:bg-primary-50 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary-700"
                title="Promote this branch to become the main line"
              >
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                Promote
              </button>
            )}
            <button
              type="button"
              onClick={handleRequestDelete}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] ds-text-meta font-semibold text-neutral-500 hover:text-error hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary-700"
              title="Delete this move and its continuation"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>
        )}
      </div>

      {confirmDeleteId === session.currentNodeId && currentNode && (
        <div
          role="alert"
          className="mb-2 px-3 py-2 rounded-[10px] bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2 ds-text-meta text-neutral-900"
        >
          <span>
            Delete <strong>{getMoveDisplayLabel(currentNode, session.nodes)}</strong>
            {subtreeStats.moves > 1 ? ` and ${subtreeStats.moves - 1} follow-up move${subtreeStats.moves - 1 === 1 ? '' : 's'}` : ''}
            {subtreeStats.notes > 0 ? ` (${subtreeStats.notes} note${subtreeStats.notes === 1 ? '' : 's'})` : ''}?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDeleteId(null)}
              className="px-2 py-1 rounded-[6px] font-semibold text-neutral-700 hover:bg-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteId(null);
                onDeleteBranch(session.currentNodeId);
              }}
              className="px-2.5 py-1 rounded-[6px] font-semibold bg-error text-white hover:bg-red-700 cursor-pointer"
            >
              Delete branch
            </button>
          </div>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        className="max-h-[240px] min-h-[96px] overflow-y-auto rounded-[10px] bg-neutral-50 border border-neutral-200 p-3"
      >
        <div className="mb-1.5 flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onSelectNode(session.rootId)}
            aria-current={isRoot ? 'step' : undefined}
            className={`px-2 py-0.5 rounded-[6px] ds-text-meta font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 ${
              isRoot
                ? 'bg-primary-700 text-white'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            Start
          </button>
          {root && root.comment.trim().length > 0 && (
            <span
              className="font-sans italic text-[12px] text-neutral-500 break-words"
              title={root.comment.trim()}
            >
              {renderNoteSnippet(root.comment)}
            </span>
          )}
        </div>

        {root && root.childrenIds.length > 0 ? (
          <TreeLineSequence
            nodes={session.nodes}
            startParentId={root.id}
            startChildId={root.childrenIds[0]}
            currentNodeId={session.currentNodeId}
            depth={0}
            activeButtonRef={activeButtonRef}
            onSelectNode={onSelectNode}
          />
        ) : (
          <p className="ds-text-meta text-neutral-500 py-2">
            Make a move on the board for White or Black, or import a PGN to start annotating.
          </p>
        )}
      </div>
    </section>
  );
}
