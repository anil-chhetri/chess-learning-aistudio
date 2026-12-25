import {
  parsePgnToPuzzlePack,
  type PuzzlePack,
} from './puzzleEngine.ts';

interface PuzzleCatalogFileItem {
  filename: string;
  title?: string;
  updatedAt?: string;
  moveCount?: number;
  noteCount?: number;
  gameCount?: number;
  sizeBytes?: number;
}

function titleFromPuzzleFilename(filename: string): string {
  return filename
    .replace(/\.pgn$/i, '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

async function listPuzzleFiles(): Promise<PuzzleCatalogFileItem[]> {
  // Primary: server endpoint backing public/puzzle/
  try {
    const res = await fetch('/api/puzzle-files', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { files?: PuzzleCatalogFileItem[] };
      if (Array.isArray(data.files)) return data.files;
    }
  } catch {
    // Fall through to static index
  }

  // Secondary (static deploy): public/puzzle/index.json
  try {
    const res = await fetch('puzzle/index.json', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { files?: PuzzleCatalogFileItem[] };
      if (Array.isArray(data.files)) return data.files;
    }
  } catch {
    // Return empty list if unavailable
  }

  return [];
}

async function fetchPuzzlePgnText(filename: string): Promise<string | null> {
  try {
    const apiRes = await fetch(
      `/api/puzzle-files/${encodeURIComponent(filename)}`,
      { cache: 'no-store' },
    );
    if (apiRes.ok) {
      const data = (await apiRes.json()) as { pgn?: string };
      if (typeof data.pgn === 'string') return data.pgn;
    }
  } catch {
    // Fall back to static asset fetch
  }

  try {
    const staticRes = await fetch(`puzzle/${encodeURIComponent(filename)}`, {
      cache: 'no-store',
    });
    if (staticRes.ok) {
      return await staticRes.text();
    }
  } catch {
    // Ignore
  }

  return null;
}

export async function loadPuzzlePacks(): Promise<{
  packs: PuzzlePack[];
  errors: string[];
}> {
  const catalog = await listPuzzleFiles();
  if (catalog.length === 0) {
    return { packs: [], errors: [] };
  }

  const errors: string[] = [];
  const settled = await Promise.all(
    catalog.map(async (item) => {
      const pgn = await fetchPuzzlePgnText(item.filename);
      if (!pgn) {
        errors.push(`Could not load puzzle file "${item.filename}".`);
        return null;
      }
      const title =
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim()
          : titleFromPuzzleFilename(item.filename);
      const pack = parsePgnToPuzzlePack(
        { filename: item.filename, title, source: 'folder' },
        pgn,
      );
      if (!pack) {
        errors.push(`No valid puzzles found in "${item.filename}".`);
        return null;
      }
      return pack;
    }),
  );

  return {
    packs: settled.filter((pack): pack is PuzzlePack => pack !== null),
    errors,
  };
}
