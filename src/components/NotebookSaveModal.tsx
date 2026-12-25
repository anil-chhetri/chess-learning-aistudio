import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FolderPlus, X } from 'lucide-react';
import {
  savePgnFile,
  toPgnFilename,
  type SavedPgnEntry,
} from '../lib/pgnLibrary.ts';
import { Button } from './Button.tsx';

interface NotebookSaveModalProps {
  open: boolean;
  pgn: string;
  moveCount: number;
  noteCount: number;
  gameCount?: number;
  defaultTitle: string;
  folderWritable: boolean;
  onClose: () => void;
  onSaved: (entry: SavedPgnEntry, storage: 'folder' | 'browser') => void;
}

export function NotebookSaveModal({
  open,
  pgn,
  moveCount,
  noteCount,
  gameCount = 1,
  defaultTitle,
  folderWritable,
  onClose,
  onSaved,
}: NotebookSaveModalProps) {
  const [title, setTitle] = useState(defaultTitle);
  const [error, setError] = useState<string | null>(null);
  const [conflictFile, setConflictFile] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle);
    setError(null);
    setConflictFile(null);
    setSaving(false);
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, defaultTitle]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const previewFilename = toPgnFilename(title || 'study-game');

  const performSave = async (overwrite: boolean) => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Enter a name for this study game.');
      return;
    }
    if (!pgn.trim()) {
      setError('Play at least one move or add a note before saving.');
      return;
    }

    setSaving(true);
    setError(null);

    const result = await savePgnFile({
      filename: previewFilename,
      title: trimmedTitle,
      pgn,
      moveCount,
      noteCount,
      gameCount,
      overwrite,
    });

    setSaving(false);

    if (result.ok) {
      setConflictFile(null);
      onSaved(result.entry, result.storage);
      onClose();
      return;
    }

    if (result.code === 'FILE_EXISTS') {
      setConflictFile(result.filename || previewFilename);
      setError(result.error);
      return;
    }

    setError(result.error);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void performSave(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-pgn-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white border border-neutral-200 rounded-[12px] shadow-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2
              id="save-pgn-modal-title"
              className="font-display ds-text-display text-neutral-900"
            >
              Save PGN Game
            </h2>
            <p className="ds-text-meta text-neutral-500">
              {folderWritable
                ? 'Saves to public/pgn/ — kept separate from your Opening Library.'
                : 'Saves locally in this browser (and you can also download the .pgn file).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="p-1 text-neutral-500 hover:text-neutral-900 rounded-[6px] hover:bg-neutral-100 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="save-pgn-title"
              className="ds-text-label text-neutral-900 block"
            >
              Game name
            </label>
            <input
              ref={inputRef}
              id="save-pgn-title"
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setConflictFile(null);
                setError(null);
              }}
              placeholder="e.g., Caro-Kann Advance Ideas"
              maxLength={80}
              className="w-full h-[40px] px-3 rounded-[10px] border border-neutral-300 bg-neutral-50 ds-text-body text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:border-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-700/20"
            />
            <p className="ds-text-meta text-neutral-500">
              File:{' '}
              <span className="font-mono-tabular text-neutral-700">
                {previewFilename}
              </span>{' '}
              {gameCount > 1 && (
                <>
                  <span aria-hidden="true">·</span>{' '}
                  <span className="font-mono-tabular">
                    {gameCount} games
                  </span>{' '}
                </>
              )}
              <span aria-hidden="true">·</span>{' '}
              <span className="font-mono-tabular">
                {moveCount} {moveCount === 1 ? 'move' : 'moves'}
              </span>{' '}
              <span aria-hidden="true">·</span>{' '}
              <span className="font-mono-tabular">
                {noteCount} {noteCount === 1 ? 'note' : 'notes'}
              </span>
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[10px] border border-amber-300 bg-accent-100/60 px-3 py-2 ds-text-meta text-neutral-900 space-y-2"
            >
              <p>{error}</p>
              {conflictFile && (
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConflictFile(null)}
                    className="px-2 py-1 rounded-[6px] font-semibold text-neutral-700 hover:bg-white cursor-pointer"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void performSave(true)}
                    className="px-2.5 py-1 rounded-[6px] font-semibold bg-primary-700 text-white hover:bg-primary-900 cursor-pointer disabled:opacity-50"
                  >
                    Overwrite file
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              disabled={saving || !pgn.trim()}
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save PGN'}</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
