import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';

interface PgnCatalogEntry {
  filename: string;
  title: string;
  updatedAt: string;
  moveCount: number;
  noteCount: number;
  gameCount?: number;
  sizeBytes: number;
}

interface PgnCatalogFile {
  files: PgnCatalogEntry[];
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_PGN_BYTES = 2 * 1024 * 1024;
const VALID_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9-_]{0,79}\.pgn$/;
const VALID_PUZZLE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,119}\.pgn$/i;

const WORKSPACE_ROOT = process.cwd();
const PGN_DIR = path.resolve(WORKSPACE_ROOT, 'public/pgn');
const PGN_INDEX_PATH = path.resolve(PGN_DIR, 'index.json');
const PUZZLE_DIR = path.resolve(WORKSPACE_ROOT, 'public/puzzle');
const PUZZLE_INDEX_PATH = path.resolve(PUZZLE_DIR, 'index.json');
const DIST_DIR = path.resolve(WORKSPACE_ROOT, 'dist');

function ensurePgnDir(): void {
  if (!fs.existsSync(PGN_DIR)) {
    fs.mkdirSync(PGN_DIR, { recursive: true });
  }
  if (!fs.existsSync(PGN_INDEX_PATH)) {
    fs.writeFileSync(
      PGN_INDEX_PATH,
      `${JSON.stringify({ files: [] }, null, 2)}\n`,
      'utf8',
    );
  }
}

function resolveSafePgnPath(filename: string): string | null {
  if (typeof filename !== 'string' || !VALID_FILENAME_RE.test(filename)) {
    return null;
  }
  const resolved = path.resolve(PGN_DIR, filename);
  if (!resolved.startsWith(PGN_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function normalizeFilenameInput(rawInput: string): string {
  const base = rawInput
    .trim()
    .replace(/\.pgn$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 76);
  const safeBase = base || 'study-game';
  return `${safeBase}.pgn`;
}

function titleFromFilename(filename: string): string {
  const stem = filename.replace(/\.pgn$/i, '');
  return stem
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function readCatalogFile(): Map<string, PgnCatalogEntry> {
  ensurePgnDir();
  const map = new Map<string, PgnCatalogEntry>();
  try {
    const raw = fs.readFileSync(PGN_INDEX_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PgnCatalogFile>;
    if (Array.isArray(parsed.files)) {
      for (const item of parsed.files) {
        if (
          item &&
          typeof item.filename === 'string' &&
          VALID_FILENAME_RE.test(item.filename)
        ) {
          map.set(item.filename, {
            filename: item.filename,
            title:
              typeof item.title === 'string' && item.title.trim()
                ? item.title.trim()
                : titleFromFilename(item.filename),
            updatedAt:
              typeof item.updatedAt === 'string'
                ? item.updatedAt
                : new Date().toISOString(),
            moveCount:
              typeof item.moveCount === 'number' && Number.isFinite(item.moveCount)
                ? Math.max(0, Math.round(item.moveCount))
                : 0,
            noteCount:
              typeof item.noteCount === 'number' && Number.isFinite(item.noteCount)
                ? Math.max(0, Math.round(item.noteCount))
                : 0,
            ...(typeof item.gameCount === 'number' && Number.isFinite(item.gameCount)
              ? { gameCount: Math.max(1, Math.round(item.gameCount)) }
              : {}),
            sizeBytes:
              typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes)
                ? Math.max(0, Math.round(item.sizeBytes))
                : 0,
          });
        }
      }
    }
  } catch {
    // Return empty map if index.json is unreadable
  }
  return map;
}

const PGN_HEADER_LINE_RE =
  /^\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\](?:\s*\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\])*$/;

function countPgnGames(pgn: string): number {
  const lines = pgn.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  let games = 0;
  let hasContent = false;
  let inBrace = false;
  let parenDepth = 0;
  let seenHeader = false;
  let seenEvent = false;
  let seenMovetext = false;
  let seenBlankAfterHeader = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inBrace && parenDepth === 0 && PGN_HEADER_LINE_RE.test(trimmed)) {
      const startsWithEvent = /^\[Event\s+"/i.test(trimmed);
      if (
        hasContent &&
        (seenMovetext || (seenHeader && startsWithEvent && (seenEvent || seenBlankAfterHeader)))
      ) {
        games += 1;
        seenHeader = false;
        seenEvent = false;
        seenMovetext = false;
        seenBlankAfterHeader = false;
      }
      hasContent = true;
      seenHeader = true;
      seenBlankAfterHeader = false;
      if (/\[Event\s+"/i.test(trimmed)) seenEvent = true;
      continue;
    }
    if (!trimmed) {
      if (seenHeader && !seenMovetext) seenBlankAfterHeader = true;
      continue;
    }
    hasContent = true;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inBrace) {
        if (ch === '}') inBrace = false;
        continue;
      }
      if (ch === ';') break;
      if (ch === '{') {
        inBrace = true;
        if (seenHeader) seenMovetext = true;
        continue;
      }
      if (ch === '(') {
        parenDepth += 1;
        seenMovetext = true;
        continue;
      }
      if (ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        seenMovetext = true;
        continue;
      }
      if (!/\s/.test(ch)) seenMovetext = true;
    }
  }
  return hasContent ? games + 1 : 0;
}

function estimatePgnStats(pgn: string): {
  moveCount: number;
  noteCount: number;
  gameCount: number;
} {
  const comments = pgn.match(/\{[^}]*\}/g) ?? [];
  const withoutHeaders = pgn
    .split(/\r?\n/)
    .filter((line) => !/^\s*\[.*\]\s*$/.test(line))
    .join(' ');
  const withoutComments = withoutHeaders.replace(/\{[^}]*\}/g, ' ');
  const tokens = withoutComments
    .replace(/[()]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length > 0 &&
        !/^\d+\.+$/.test(t) &&
        !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) &&
        !/^\$\d+$/.test(t),
    );
  return {
    moveCount: tokens.length,
    noteCount: comments.filter((c) => c.slice(1, -1).trim().length > 0).length,
    gameCount: countPgnGames(pgn),
  };
}

function writeCatalogAtomic(entries: PgnCatalogEntry[]): void {
  ensurePgnDir();
  const payload = `${JSON.stringify({ files: entries }, null, 2)}\n`;
  const tmpPath = path.resolve(PGN_DIR, `.index.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmpPath, payload, 'utf8');
  fs.renameSync(tmpPath, PGN_INDEX_PATH);
}

function syncCatalogWithDisk(): PgnCatalogEntry[] {
  ensurePgnDir();
  const existing = readCatalogFile();
  const diskFiles = fs
    .readdirSync(PGN_DIR)
    .filter((name) => VALID_FILENAME_RE.test(name))
    .sort((a, b) => a.localeCompare(b));

  const synced: PgnCatalogEntry[] = [];
  for (const filename of diskFiles) {
    const safePath = resolveSafePgnPath(filename);
    if (!safePath) continue;
    const stat = fs.statSync(safePath);
    const meta = existing.get(filename);
    if (meta && meta.sizeBytes === stat.size && typeof meta.gameCount === 'number') {
      synced.push(meta);
    } else {
      const content = fs.readFileSync(safePath, 'utf8');
      const est = estimatePgnStats(content);
      synced.push({
        filename,
        title: meta?.title || titleFromFilename(filename),
        updatedAt: stat.mtime.toISOString(),
        moveCount: meta && meta.sizeBytes === stat.size ? meta.moveCount || est.moveCount : est.moveCount,
        noteCount: meta && meta.sizeBytes === stat.size ? meta.noteCount || est.noteCount : est.noteCount,
        gameCount: est.gameCount,
        sizeBytes: stat.size,
      });
    }
  }

  synced.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  writeCatalogAtomic(synced);
  return synced;
}

function ensurePuzzleDir(): void {
  if (!fs.existsSync(PUZZLE_DIR)) {
    fs.mkdirSync(PUZZLE_DIR, { recursive: true });
  }
  if (!fs.existsSync(PUZZLE_INDEX_PATH)) {
    fs.writeFileSync(
      PUZZLE_INDEX_PATH,
      `${JSON.stringify({ files: [] }, null, 2)}\n`,
      'utf8',
    );
  }
}

function resolveSafePuzzlePath(filename: string): string | null {
  if (
    typeof filename !== 'string' ||
    filename.includes('..') ||
    filename.includes('/') ||
    filename.includes('\\') ||
    !VALID_PUZZLE_FILENAME_RE.test(filename)
  ) {
    return null;
  }
  const resolved = path.resolve(PUZZLE_DIR, filename);
  if (!resolved.startsWith(PUZZLE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function readPuzzleCatalogFile(): Map<string, PgnCatalogEntry> {
  ensurePuzzleDir();
  const map = new Map<string, PgnCatalogEntry>();
  try {
    const raw = fs.readFileSync(PUZZLE_INDEX_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PgnCatalogFile>;
    if (Array.isArray(parsed.files)) {
      for (const item of parsed.files) {
        if (
          item &&
          typeof item.filename === 'string' &&
          resolveSafePuzzlePath(item.filename)
        ) {
          map.set(item.filename, {
            filename: item.filename,
            title:
              typeof item.title === 'string' && item.title.trim()
                ? item.title.trim()
                : titleFromFilename(item.filename.replace(/\.pgn$/i, '.pgn')),
            updatedAt:
              typeof item.updatedAt === 'string'
                ? item.updatedAt
                : new Date().toISOString(),
            moveCount:
              typeof item.moveCount === 'number' && Number.isFinite(item.moveCount)
                ? Math.max(0, Math.round(item.moveCount))
                : 0,
            noteCount:
              typeof item.noteCount === 'number' && Number.isFinite(item.noteCount)
                ? Math.max(0, Math.round(item.noteCount))
                : 0,
            ...(typeof item.gameCount === 'number' && Number.isFinite(item.gameCount)
              ? { gameCount: Math.max(1, Math.round(item.gameCount)) }
              : {}),
            sizeBytes:
              typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes)
                ? Math.max(0, Math.round(item.sizeBytes))
                : 0,
          });
        }
      }
    }
  } catch {
    // Ignore unreadable catalog
  }
  return map;
}

function writePuzzleCatalogAtomic(entries: PgnCatalogEntry[]): void {
  ensurePuzzleDir();
  const payload = `${JSON.stringify({ files: entries }, null, 2)}\n`;
  const tmpPath = path.resolve(
    PUZZLE_DIR,
    `.index.${process.pid}.${Date.now()}.tmp`,
  );
  fs.writeFileSync(tmpPath, payload, 'utf8');
  fs.renameSync(tmpPath, PUZZLE_INDEX_PATH);
}

function syncPuzzleCatalogWithDisk(): PgnCatalogEntry[] {
  ensurePuzzleDir();
  const existing = readPuzzleCatalogFile();
  const diskFiles = fs
    .readdirSync(PUZZLE_DIR)
    .filter((name) => resolveSafePuzzlePath(name) !== null)
    .sort((a, b) => a.localeCompare(b));

  const synced: PgnCatalogEntry[] = [];
  for (const filename of diskFiles) {
    const safePath = resolveSafePuzzlePath(filename);
    if (!safePath) continue;
    const stat = fs.statSync(safePath);
    const meta = existing.get(filename);
    if (meta && meta.sizeBytes === stat.size && typeof meta.gameCount === 'number') {
      synced.push(meta);
    } else {
      const content = fs.readFileSync(safePath, 'utf8');
      const est = estimatePgnStats(content);
      synced.push({
        filename,
        title:
          meta?.title ||
          titleFromFilename(filename.replace(/\.pgn$/i, '')),
        updatedAt: stat.mtime.toISOString(),
        moveCount:
          meta && meta.sizeBytes === stat.size
            ? meta.moveCount || est.moveCount
            : est.moveCount,
        noteCount:
          meta && meta.sizeBytes === stat.size
            ? meta.noteCount || est.noteCount
            : est.noteCount,
        gameCount: est.gameCount,
        sizeBytes: stat.size,
      });
    }
  }

  synced.sort((a, b) => a.title.localeCompare(b.title));
  writePuzzleCatalogAtomic(synced);
  return synced;
}

async function startServer(): Promise<void> {
  ensurePgnDir();
  ensurePuzzleDir();
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // List all saved PGNs inside public/pgn (strictly isolated from public/lines)
  app.get('/api/pgn-files', (_req, res) => {
    try {
      const files = syncCatalogWithDisk();
      res.json({ writable: true, files });
    } catch (err) {
      console.error('Failed to list public/pgn:', err);
      res.status(500).json({ error: 'Could not read saved PGN folder.' });
    }
  });

  // Read a single PGN file from public/pgn
  app.get('/api/pgn-files/:filename', (req, res) => {
    const safePath = resolveSafePgnPath(req.params.filename);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid PGN filename.' });
      return;
    }
    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'PGN file not found.' });
      return;
    }
    try {
      const pgn = fs.readFileSync(safePath, 'utf8');
      res.json({ filename: req.params.filename, pgn });
    } catch (err) {
      console.error('Failed to read PGN file:', err);
      res.status(500).json({ error: 'Could not read PGN file.' });
    }
  });

  // Save or overwrite a PGN file inside public/pgn
  app.post('/api/pgn-files', (req, res) => {
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request body.' });
      return;
    }

    const rawName =
      typeof body.filename === 'string' && body.filename.trim()
        ? body.filename
        : typeof body.title === 'string'
          ? body.title
          : '';
    if (!rawName.trim()) {
      res.status(400).json({ error: 'Please enter a file name.' });
      return;
    }

    const rawPgn = typeof body.pgn === 'string' ? body.pgn.trim() : '';
    if (!rawPgn) {
      res.status(400).json({ error: 'PGN content is empty. Play at least one move or add a note.' });
      return;
    }

    const serialized = `${rawPgn}\n`;
    const byteLength = Buffer.byteLength(serialized, 'utf8');
    if (byteLength > MAX_PGN_BYTES) {
      res.status(413).json({ error: 'PGN file exceeds the 2 MB limit.' });
      return;
    }

    const filename = normalizeFilenameInput(rawName);
    const safePath = resolveSafePgnPath(filename);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid PGN filename.' });
      return;
    }

    const overwrite = body.overwrite === true;
    if (fs.existsSync(safePath) && !overwrite) {
      res.status(409).json({
        error: `A file named "${filename}" already exists.`,
        code: 'FILE_EXISTS',
        filename,
      });
      return;
    }

    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : titleFromFilename(filename);

    const est = estimatePgnStats(serialized);
    const moveCount =
      typeof body.moveCount === 'number' && Number.isFinite(body.moveCount)
        ? Math.max(0, Math.round(body.moveCount))
        : est.moveCount;
    const noteCount =
      typeof body.noteCount === 'number' && Number.isFinite(body.noteCount)
        ? Math.max(0, Math.round(body.noteCount))
        : est.noteCount;

    const gameCount =
      typeof body.gameCount === 'number' && Number.isFinite(body.gameCount)
        ? Math.max(1, Math.round(body.gameCount))
        : est.gameCount;

    try {
      ensurePgnDir();
      const tmpPath = path.resolve(
        PGN_DIR,
        `.${filename}.${process.pid}.${Date.now()}.tmp`,
      );
      fs.writeFileSync(tmpPath, serialized, 'utf8');
      fs.renameSync(tmpPath, safePath);

      const entry: PgnCatalogEntry = {
        filename,
        title,
        updatedAt: new Date().toISOString(),
        moveCount,
        noteCount,
        gameCount,
        sizeBytes: byteLength,
      };

      const existing = readCatalogFile();
      existing.set(filename, entry);
      const updatedList = Array.from(existing.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
      writeCatalogAtomic(updatedList);

      res.status(200).json({ file: entry, files: updatedList });
    } catch (err) {
      console.error('Failed to write PGN file:', err);
      res.status(500).json({ error: 'Could not save PGN file to disk.' });
    }
  });

  // Delete a PGN file from public/pgn
  app.delete('/api/pgn-files/:filename', (req, res) => {
    const safePath = resolveSafePgnPath(req.params.filename);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid PGN filename.' });
      return;
    }
    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'PGN file not found.' });
      return;
    }

    try {
      fs.unlinkSync(safePath);
      const files = syncCatalogWithDisk();
      res.json({ deleted: req.params.filename, files });
    } catch (err) {
      console.error('Failed to delete PGN file:', err);
      res.status(500).json({ error: 'Could not delete PGN file.' });
    }
  });

  // List all puzzle PGNs inside public/puzzle (strictly isolated from public/pgn and public/lines)
  app.get('/api/puzzle-files', (_req, res) => {
    try {
      const files = syncPuzzleCatalogWithDisk();
      res.json({ files });
    } catch (err) {
      console.error('Failed to list public/puzzle:', err);
      res.status(500).json({ error: 'Could not read puzzle folder.' });
    }
  });

  // Read a single puzzle PGN file from public/puzzle
  app.get('/api/puzzle-files/:filename', (req, res) => {
    const safePath = resolveSafePuzzlePath(req.params.filename);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid puzzle filename.' });
      return;
    }
    if (!fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Puzzle file not found.' });
      return;
    }
    try {
      const pgn = fs.readFileSync(safePath, 'utf8');
      res.json({ filename: req.params.filename, pgn });
    } catch (err) {
      console.error('Failed to read puzzle file:', err);
      res.status(500).json({ error: 'Could not read puzzle file.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    app.use('/pgn', express.static(PGN_DIR));
    app.use('/puzzle', express.static(PUZZLE_DIR));
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(DIST_DIR, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
