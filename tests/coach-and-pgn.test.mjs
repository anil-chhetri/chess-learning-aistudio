import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildCoachTimeline,
  buildWrongMoveNudge,
} from '../src/lib/coachMessages.ts';
import { toPgnFilename } from '../src/lib/pgnLibrary.ts';
import { pgnToOpeningEntry } from '../src/lib/pgnToOpening.ts';
import { parseAndValidateOpening } from '../src/lib/validate.ts';

describe('Progressive Coach Chat & Isolated PGN Library', () => {
  it('1. buildCoachTimeline schedules Idea at ply 0 and unlocks Plan / Watch Out / Recap progressively', () => {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'public/lines/queens-gambit.md'),
      'utf8',
    );
    const opening = parseAndValidateOpening(raw);
    const variation = opening.variations[0];
    const timeline = buildCoachTimeline(opening, variation);

    assert.ok(timeline.length >= 4);
    assert.equal(timeline[0].kind, 'welcome');
    assert.equal(timeline[0].triggerPly, 0);

    const recap = timeline[timeline.length - 1];
    assert.equal(recap.kind, 'recap');
    assert.equal(recap.triggerPly, variation.moves.length);

    const planMsg = timeline.find((m) => m.kind === 'plan');
    assert.ok(planMsg);
    assert.ok(planMsg.triggerPly > 0);
  });

  it('2. buildWrongMoveNudge reveals SAN only in practice mode', () => {
    const practice = buildWrongMoveNudge('practice', 'O-O');
    const test = buildWrongMoveNudge('test', 'O-O');
    assert.ok(practice.includes('O-O'));
    assert.ok(!test.includes('O-O'));
  });

  it('3. toPgnFilename sanitizes arbitrary titles safely', () => {
    assert.equal(toPgnFilename('Caro-Kann Advance Ideas!'), 'caro-kann-advance-ideas.pgn');
    assert.equal(toPgnFilename('../../etc/passwd'), 'etc-passwd.pgn');
    assert.equal(toPgnFilename('   '), 'study-game.pgn');
  });

  it('4. public/pgn/index.json stays isolated from public/manifest.json', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/manifest.json'), 'utf8'),
    );
    const pgnIndex = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/pgn/index.json'), 'utf8'),
    );
    assert.ok(Array.isArray(manifest.files));
    assert.ok(manifest.files.every((f) => f.startsWith('lines/')));
    assert.ok(Array.isArray(pgnIndex.files));
  });

  it('5. Italian Game test PGN extracts main line + nested variations with exact move-by-move coach bubbles', () => {
    const pgn = fs.readFileSync(
      path.resolve(process.cwd(), 'public/pgn/italian-game-main-ideas-and-traps.pgn'),
      'utf8',
    );
    const entry = pgnToOpeningEntry(
      {
        filename: 'italian-game-main-ideas-and-traps.pgn',
        title: 'Italian Game - Main Ideas and Traps',
        updatedAt: '2026-12-25T09:00:00.000Z',
        moveCount: 56,
        noteCount: 31,
        source: 'folder',
      },
      pgn,
    );

    assert.ok(entry);
    assert.equal(entry.parsed.title, 'Italian Game - Main Ideas and Traps');
    assert.equal(entry.parsed.variations.length, 23);
    assert.equal(new Set(entry.parsed.variations.map((v) => v.name)).size, 23);
    assert.equal(entry.parsed.variations[0].displayName, 'Main Line');
    assert.equal(
      entry.parsed.variations[0].group,
      'Italian Game Chapter 1 - Main Line Giuoco Piano and Pianissimo',
    );

    const mainCoach = buildCoachTimeline(entry.parsed, entry.parsed.variations[0]);
    assert.ok(mainCoach.some((m) => m.triggerPly === 1 && m.text.includes('claim the centre')));
    assert.ok(mainCoach.some((m) => m.moveTag === '3.Bc4'));
    assert.ok(
      entry.parsed.variations.some((v) => v.name.includes('Shilling Gambit')),
    );
    assert.ok(entry.parsed.variations.some((v) => v.name.includes('Evans Gambit')));
    assert.ok(entry.parsed.variations.some((v) => v.name.includes('Two Knights Defense')));
  });
});
