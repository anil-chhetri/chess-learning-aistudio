import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  Trash2,
} from 'lucide-react';
import type { SavedPgnEntry } from '../lib/pgnLibrary.ts';

interface SavedPgnPanelProps {
  entries: SavedPgnEntry[];
  loading: boolean;
  activeFilename: string | null;
  folderWritable: boolean;
  onOpen: (entry: SavedPgnEntry) => void;
  onDownload: (entry: SavedPgnEntry) => void;
  onDelete: (entry: SavedPgnEntry) => void;
}

function formatUpdatedDate(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function SavedPgnPanel({
  entries,
  loading,
  activeFilename,
  folderWritable,
  onOpen,
  onDownload,
  onDelete,
}: SavedPgnPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<string | null>(null);

  return (
    <section
      aria-label="Saved PGN files"
      className="border-t border-neutral-200 pt-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 ds-text-label text-neutral-900 hover:text-primary-800 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded"
        >
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-neutral-500" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-neutral-500" aria-hidden="true" />
          )}
          <span>Saved PGNs</span>
          <span className="font-mono-tabular text-neutral-500 font-normal">
            ({entries.length})
          </span>
        </button>

        <span className="ds-text-meta text-neutral-500">
          {folderWritable ? 'public/pgn/' : 'Browser storage'}
        </span>
      </div>

      {expanded && (
        <div className="space-y-1">
          {loading ? (
            <p className="ds-text-meta text-neutral-500 py-2">
              Loading saved PGNs...
            </p>
          ) : entries.length === 0 ? (
            <p className="ds-text-meta text-neutral-500 py-2 leading-relaxed">
              No saved games yet. Click <span className="font-semibold text-neutral-700">Save PGN</span> to store annotated games inside{' '}
              <span className="font-mono-tabular text-neutral-700">public/pgn/</span>{' '}
              and drill them from the Opening Library.
            </p>
          ) : (
            <ul className="divide-y divide-neutral-200 border border-neutral-200 rounded-[10px] overflow-hidden bg-neutral-50/50">
              {entries.map((entry) => {
                const isActive = activeFilename === entry.filename;
                const isConfirming = confirmDeleteFile === entry.filename;
                const updatedLabel = formatUpdatedDate(entry.updatedAt);

                return (
                  <li
                    key={`${entry.source}:${entry.filename}`}
                    className={`px-3 py-2.5 transition-colors ${
                      isActive ? 'bg-primary-50/80' : 'bg-white hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpen(entry)}
                        className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700 rounded"
                      >
                        <div className="ds-text-body-bold text-neutral-900 truncate">
                          {entry.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 ds-text-meta text-neutral-500 mt-0.5 font-mono-tabular">
                          {(entry.gameCount ?? 1) > 1 && (
                            <>
                              <span className="font-semibold text-primary-700">
                                {entry.gameCount} games
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>
                            {entry.moveCount}{' '}
                            {entry.moveCount === 1 ? 'move' : 'moves'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {entry.noteCount}{' '}
                            {entry.noteCount === 1 ? 'note' : 'notes'}
                          </span>
                          {updatedLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans">{updatedLabel}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-sans">
                            {entry.source === 'folder' ? 'public/pgn' : 'Browser'}
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpen(entry)}
                          title={`Open ${entry.filename}`}
                          aria-label={`Open ${entry.title}`}
                          className="p-1.5 text-neutral-500 hover:text-primary-800 hover:bg-neutral-100 rounded-[6px] cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700"
                        >
                          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownload(entry)}
                          title={`Download ${entry.filename}`}
                          aria-label={`Download ${entry.title}`}
                          className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-[6px] cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteFile(isConfirming ? null : entry.filename)
                          }
                          title={`Delete ${entry.filename}`}
                          aria-label={`Delete ${entry.title}`}
                          className="p-1.5 text-neutral-500 hover:text-error hover:bg-red-50 rounded-[6px] cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="mt-2 pt-2 border-t border-neutral-200 flex items-center justify-between gap-2 ds-text-meta">
                        <span className="text-neutral-700">
                          Delete <span className="font-mono-tabular">{entry.filename}</span>?
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFile(null)}
                            className="px-2 py-0.5 rounded-[6px] text-neutral-600 hover:bg-neutral-100 font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteFile(null);
                              onDelete(entry);
                            }}
                            className="px-2 py-0.5 rounded-[6px] bg-error text-white hover:bg-red-700 font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
