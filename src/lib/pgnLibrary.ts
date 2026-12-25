export interface SavedPgnEntry {
  filename: string;
  title: string;
  updatedAt: string;
  moveCount: number;
  noteCount: number;
  gameCount?: number;
  sizeBytes?: number;
  source: 'folder' | 'browser';
}

export interface SavePgnParams {
  filename: string;
  title: string;
  pgn: string;
  moveCount: number;
  noteCount: number;
  gameCount?: number;
  overwrite: boolean;
}

export type SavePgnResult =
  | { ok: true; entry: SavedPgnEntry; storage: 'folder' | 'browser' }
  | { ok: false; code?: 'FILE_EXISTS'; filename?: string; error: string };

const LOCAL_PGN_STORE_KEY = 'chessNotebookSavedPgns';

interface LocalSavedPgnRecord extends SavedPgnEntry {
  pgn: string;
}

export function toPgnFilename(rawTitle: string): string {
  const stem = rawTitle
    .trim()
    .replace(/\.pgn$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 76);
  return `${stem || 'study-game'}.pgn`;
}

export function formatTitleFromFilename(filename: string): string {
  return filename
    .replace(/\.pgn$/i, '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function readLocalRecords(): LocalSavedPgnRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PGN_STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LocalSavedPgnRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as LocalSavedPgnRecord).filename === 'string' &&
        typeof (item as LocalSavedPgnRecord).pgn === 'string',
    );
  } catch {
    return [];
  }
}

function writeLocalRecords(records: LocalSavedPgnRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_PGN_STORE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota restrictions
  }
}

export async function listSavedPgns(): Promise<{
  entries: SavedPgnEntry[];
  folderWritable: boolean;
}> {
  const localRecords = readLocalRecords();
  const localMap = new Map<string, SavedPgnEntry>();
  for (const rec of localRecords) {
    localMap.set(rec.filename, {
      filename: rec.filename,
      title: rec.title || formatTitleFromFilename(rec.filename),
      updatedAt: rec.updatedAt,
      moveCount: rec.moveCount,
      noteCount: rec.noteCount,
      gameCount: rec.gameCount,
      sizeBytes: rec.sizeBytes,
      source: 'browser',
    });
  }

  // Primary: server endpoint backing public/pgn/
  try {
    const res = await fetch('/api/pgn-files', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        writable?: boolean;
        files?: Array<Omit<SavedPgnEntry, 'source'>>;
      };
      const serverEntries: SavedPgnEntry[] = Array.isArray(data.files)
        ? data.files.map((item) => ({ ...item, source: 'folder' }))
        : [];
      const seen = new Set(serverEntries.map((e) => e.filename));
      const merged = [
        ...serverEntries,
        ...Array.from(localMap.values()).filter((e) => !seen.has(e.filename)),
      ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { entries: merged, folderWritable: Boolean(data.writable) };
    }
  } catch {
    // Fall through to static index check
  }

  // Secondary (static deploy): read-only public/pgn/index.json
  try {
    const res = await fetch('pgn/index.json', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        files?: Array<Omit<SavedPgnEntry, 'source'>>;
      };
      const staticEntries: SavedPgnEntry[] = Array.isArray(data.files)
        ? data.files.map((item) => ({ ...item, source: 'folder' }))
        : [];
      const seen = new Set(staticEntries.map((e) => e.filename));
      const merged = [
        ...staticEntries,
        ...Array.from(localMap.values()).filter((e) => !seen.has(e.filename)),
      ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { entries: merged, folderWritable: false };
    }
  } catch {
    // Fall through to browser-only list
  }

  return {
    entries: Array.from(localMap.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    ),
    folderWritable: false,
  };
}

export async function loadSavedPgnContent(
  entry: SavedPgnEntry,
): Promise<{ ok: true; pgn: string } | { ok: false; error: string }> {
  if (entry.source === 'browser') {
    const found = readLocalRecords().find((r) => r.filename === entry.filename);
    return found
      ? { ok: true, pgn: found.pgn }
      : { ok: false, error: 'Saved PGN was not found in browser storage.' };
  }

  try {
    const apiRes = await fetch(
      `/api/pgn-files/${encodeURIComponent(entry.filename)}`,
      { cache: 'no-store' },
    );
    if (apiRes.ok) {
      const data = (await apiRes.json()) as { pgn?: string };
      if (typeof data.pgn === 'string') {
        return { ok: true, pgn: data.pgn };
      }
    }
  } catch {
    // Fall back to static asset fetch
  }

  try {
    const staticRes = await fetch(
      `pgn/${encodeURIComponent(entry.filename)}`,
      { cache: 'no-store' },
    );
    if (staticRes.ok) {
      const pgn = await staticRes.text();
      return { ok: true, pgn };
    }
  } catch {
    // Ignore and return error below
  }

  return { ok: false, error: `Could not open ${entry.filename}.` };
}

export async function savePgnFile(params: SavePgnParams): Promise<SavePgnResult> {
  const filename = toPgnFilename(params.filename || params.title);
  const title = params.title.trim() || formatTitleFromFilename(filename);

  try {
    const res = await fetch('/api/pgn-files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename,
        title,
        pgn: params.pgn,
        moveCount: params.moveCount,
        noteCount: params.noteCount,
        gameCount: params.gameCount,
        overwrite: params.overwrite,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        file: Omit<SavedPgnEntry, 'source'>;
      };
      return {
        ok: true,
        storage: 'folder',
        entry: { ...data.file, source: 'folder' },
      };
    }

    const payload = (await res.json().catch(() => null)) as {
      error?: string;
      code?: string;
      filename?: string;
    } | null;

    if (res.status === 409 && payload?.code === 'FILE_EXISTS') {
      return {
        ok: false,
        code: 'FILE_EXISTS',
        filename: payload.filename || filename,
        error: payload.error || `A file named "${filename}" already exists.`,
      };
    }

    if (res.status >= 400 && res.status < 500 && res.status !== 404) {
      return {
        ok: false,
        error: payload?.error || 'Could not save PGN file.',
      };
    }
  } catch {
    // No write-enabled backend available; fall back to browser storage
  }

  // Fallback: save to browser localStorage when server route is unavailable
  const records = readLocalRecords();
  const existsIdx = records.findIndex((r) => r.filename === filename);
  if (existsIdx !== -1 && !params.overwrite) {
    return {
      ok: false,
      code: 'FILE_EXISTS',
      filename,
      error: `A browser-saved file named "${filename}" already exists.`,
    };
  }

  const nextEntry: LocalSavedPgnRecord = {
    filename,
    title,
    pgn: params.pgn,
    updatedAt: new Date().toISOString(),
    moveCount: params.moveCount,
    noteCount: params.noteCount,
    gameCount: params.gameCount,
    sizeBytes: new Blob([params.pgn]).size,
    source: 'browser',
  };

  if (existsIdx !== -1) {
    records[existsIdx] = nextEntry;
  } else {
    records.unshift(nextEntry);
  }
  writeLocalRecords(records);

  return {
    ok: true,
    storage: 'browser',
    entry: {
      filename: nextEntry.filename,
      title: nextEntry.title,
      updatedAt: nextEntry.updatedAt,
      moveCount: nextEntry.moveCount,
      noteCount: nextEntry.noteCount,
      gameCount: nextEntry.gameCount,
      sizeBytes: nextEntry.sizeBytes,
      source: 'browser',
    },
  };
}

export async function deleteSavedPgn(
  entry: SavedPgnEntry,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (entry.source === 'browser') {
    const remaining = readLocalRecords().filter(
      (r) => r.filename !== entry.filename,
    );
    writeLocalRecords(remaining);
    return { ok: true };
  }

  try {
    const res = await fetch(
      `/api/pgn-files/${encodeURIComponent(entry.filename)}`,
      { method: 'DELETE' },
    );
    if (res.ok) return { ok: true };
    const payload = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    return { ok: false, error: payload?.error || 'Could not delete PGN file.' };
  } catch {
    return { ok: false, error: 'Server unavailable to delete file from public/pgn/.' };
  }
}

export function triggerPgnDownload(filename: string, pgn: string): void {
  const safeName = toPgnFilename(filename);
  const blob = new Blob([`${pgn.trim()}\n`], {
    type: 'application/x-chess-pgn;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
