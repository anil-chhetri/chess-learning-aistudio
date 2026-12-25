import { useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Button } from './Button.tsx';

interface NotebookImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (rawPgn: string) => { ok: true } | { ok: false; error: string };
}

const EXAMPLE_PGN =
  '1. e4 e5 {Solid central response.} (1... c5 2. Nf3 {Sicilian defense.}) 2. Nf3 Nc6 3. Bb5 {Ruy Lopez.}';

export function NotebookImportModal({
  open,
  onClose,
  onImport,
}: NotebookImportModalProps) {
  const [pgnText, setPgnText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const id = window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = () => {
    const result = onImport(pgnText);
    if (result.ok) {
      setPgnText('');
      setError(null);
      onClose();
    } else {
      setError(result.error);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-pgn-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white border border-neutral-200 rounded-[12px] shadow-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="import-pgn-title"
              className="font-display ds-text-heading text-neutral-900"
            >
              Import PGN
            </h2>
            <p className="ds-text-meta text-neutral-500 mt-0.5">
              Paste a game or opening with optional {'{comments}'}, nested (variations), or a FEN header.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-1.5 rounded-[8px] text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-primary-700"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="import-pgn-textarea"
              className="ds-text-label text-neutral-700"
            >
              PGN text
            </label>
            <button
              type="button"
              onClick={() => {
                setPgnText(EXAMPLE_PGN);
                setError(null);
              }}
              className="ds-text-meta font-semibold text-primary-700 hover:underline cursor-pointer"
            >
              Load example
            </button>
          </div>
          <textarea
            ref={textareaRef}
            id="import-pgn-textarea"
            value={pgnText}
            onChange={(e) => {
              setPgnText(e.target.value);
              if (error) setError(null);
            }}
            placeholder={EXAMPLE_PGN}
            rows={8}
            className="w-full rounded-[10px] border border-neutral-300 bg-neutral-50 p-3 font-mono-tabular text-[13px] leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:bg-white focus:border-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-700/20 resize-y"
          />
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[10px] bg-red-50 border border-red-200 px-3 py-2 ds-text-meta text-error"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="ds-text-meta text-neutral-500">
            Replaces the current notebook session.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSubmit}>
              Import PGN
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
