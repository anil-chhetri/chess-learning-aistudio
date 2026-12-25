import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  clearNotebookSession,
  loadNotebookSession,
  NOTEBOOK_STORAGE_KEY,
  saveNotebookSession,
} from '../src/lib/notebookStorage.ts';
import {
  applyNotebookMove,
  countSessionStats,
  countSubtree,
  createEmptySession,
  deleteBranch,
  navigateBack,
  navigateEnd,
  navigateForward,
  navigateStart,
  parsePgnToSession,
  promoteVariation,
  sanitizePgnComment,
  serializeSessionToPgn,
  updateNodeComment,
} from '../src/lib/notebookTree.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

describe('Notebook move tree', () => {
  it('plays both sides, branches automatically on deviation, and reuses existing moves', () => {
    let session = createEmptySession();

    // 1. e4
    const e4 = applyNotebookMove(session, 'e2', 'e4');
    assert.ok(e4);
    assert.equal(e4.branched, false);
    assert.equal(e4.node.san, 'e4');
    session = e4.session;
    session = updateNodeComment(session, e4.node.id, 'Best opening move.');

    // 1... e5
    const e5 = applyNotebookMove(session, 'e7', 'e5');
    assert.ok(e5);
    assert.equal(e5.node.san, 'e5');
    session = e5.session;

    // 2. Nf3
    const nf3 = applyNotebookMove(session, 'g1', 'f3');
    assert.ok(nf3);
    session = nf3.session;

    // Step back twice to after 1. e4, then play 1... c5 (creates branch)
    session = navigateBack(session);
    session = navigateBack(session);
    const c5 = applyNotebookMove(session, 'c7', 'c5');
    assert.ok(c5);
    assert.equal(c5.branched, true);
    assert.equal(c5.reused, false);
    session = updateNodeComment(c5.session, c5.node.id, 'Sicilian counterattack.');

    // Step back and replay 1... e5 (reuses existing node)
    session = navigateBack(session);
    const e5Again = applyNotebookMove(session, 'e7', 'e5');
    assert.ok(e5Again);
    assert.equal(e5Again.reused, true);
    assert.equal(e5Again.branched, false);
    assert.equal(e5Again.node.id, e5.node.id);

    const pgn = serializeSessionToPgn(session);
    assert.equal(
      pgn,
      '1. e4 {Best opening move.} 1... e5 (1... c5 {Sicilian counterattack.}) 2. Nf3',
    );
  });

  it('promotes a variation to main line and deletes a branch safely', () => {
    const parsed = parsePgnToSession(
      '1. e4 e5 (1... c5 2. Nf3 {Main Sicilian idea.}) 2. Nf3',
    );
    assert.equal(parsed.ok, true);
    let session = parsed.session;

    const e4Id = session.nodes[session.rootId].childrenIds[0];
    const c5Id = session.nodes[e4Id].childrenIds[1];
    assert.equal(session.nodes[c5Id].san, 'c5');

    // Promote Sicilian over e5
    session = promoteVariation(session, c5Id);
    assert.equal(session.nodes[e4Id].childrenIds[0], c5Id);
    assert.equal(
      serializeSessionToPgn(session),
      '1. e4 c5 (1... e5 2. Nf3) 2. Nf3 {Main Sicilian idea.}',
    );

    // Count subtree before deleting promoted Sicilian
    const sub = countSubtree(session.nodes, c5Id);
    assert.deepEqual(sub, { moves: 2, notes: 1 });

    // Jump into deleted branch then delete it -> cursor moves safely to e4
    session = { ...session, currentNodeId: c5Id };
    session = deleteBranch(session, c5Id);
    assert.equal(session.currentNodeId, e4Id);
    assert.equal(serializeSessionToPgn(session), '1. e4 e5 2. Nf3');
  });

  it('navigates start, back, forward, and end cleanly', () => {
    const parsed = parsePgnToSession('1. d4 d5 2. c4 e6');
    assert.equal(parsed.ok, true);
    let session = parsed.session;

    assert.equal(session.currentNodeId, session.rootId);
    session = navigateEnd(session);
    assert.equal(session.nodes[session.currentNodeId].san, 'e6');
    session = navigateBack(session);
    assert.equal(session.nodes[session.currentNodeId].san, 'c4');
    session = navigateForward(session);
    assert.equal(session.nodes[session.currentNodeId].san, 'e6');
    session = navigateStart(session);
    assert.equal(session.currentNodeId, session.rootId);
  });
});

describe('PGN codec', () => {
  it('sanitizes braces in user notes so exported PGN remains valid', () => {
    assert.equal(
      sanitizePgnComment(' Watch {fork}  on \n f7! '),
      'Watch (fork) on f7!',
    );

    let session = createEmptySession();
    session = updateNodeComment(session, session.rootId, 'Intro {note}');
    const e4 = applyNotebookMove(session, 'e2', 'e4');
    assert.ok(e4);
    session = updateNodeComment(e4.session, e4.node.id, 'Controls {d5}');

    const exported = serializeSessionToPgn(session);
    assert.equal(exported, '{Intro (note)} 1. e4 {Controls (d5)}');

    const roundTrip = parsePgnToSession(exported);
    assert.equal(roundTrip.ok, true);
    assert.equal(roundTrip.session.nodes[roundTrip.session.rootId].comment, 'Intro (note)');
  });

  it('imports nested variations, comments, NAGs, semicolon notes, and 0-0 castling', () => {
    const sample = `[Event "Study"]
[Result "1-0"]

{Opening thoughts.} 1. e4 $1 e5; reply
2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. 0-0 (5. d3 {Solid.} d6) Be7 1-0`;

    const parsed = parsePgnToSession(sample);
    assert.equal(parsed.ok, true);

    const stats = countSessionStats(parsed.session);
    assert.equal(stats.moveCount, 12);
    assert.equal(stats.noteCount, 3);
    assert.equal(stats.variationCount, 1);

    const exported = serializeSessionToPgn(parsed.session);
    assert.ok(exported.includes('[Event "Study"]'));
    assert.ok(exported.includes('{Opening thoughts.}'));
    assert.ok(exported.includes('1. e4 e5 {reply}'));
    assert.ok(exported.includes('5. O-O (5. d3 {Solid.} 5... d6) 5... Be7 1-0'));
  });

  it('supports custom FEN starting positions with Black to move', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 1 2';
    const input = `[SetUp "1"]\n[FEN "${fen}"]\n\n2... Nf6 {Attacking e4.} 3. Nc3`;

    const parsed = parsePgnToSession(input);
    assert.equal(parsed.ok, true);
    const exported = serializeSessionToPgn(parsed.session);
    assert.ok(exported.includes(`[FEN "${fen}"]`));
    assert.ok(exported.includes('2... Nf6 {Attacking e4.} 3. Nc3'));
  });

  it('reports clear errors for malformed PGNs', () => {
    assert.equal(parsePgnToSession('').ok, false);
    assert.equal(parsePgnToSession('1. e4 {unclosed').ok, false);
    assert.equal(parsePgnToSession('1. e4 (1... e5').ok, false);
    assert.equal(parsePgnToSession('1. e4 e5)').ok, false);
    assert.equal(parsePgnToSession('1. Nf9').ok, false);
  });
});

describe('Notebook browser storage', () => {
  it('saves, loads, and clears the active session', () => {
    const storage = createMemoryStorage();
    let session = createEmptySession({ orientation: 'black', autoFocusNote: true });
    const e4 = applyNotebookMove(session, 'e2', 'e4');
    assert.ok(e4);
    session = updateNodeComment(e4.session, e4.node.id, 'Remember to study this.');

    saveNotebookSession(session, storage);
    const loaded = loadNotebookSession(storage);

    assert.equal(loaded.orientation, 'black');
    assert.equal(loaded.autoFocusNote, true);
    assert.equal(loaded.currentNodeId, e4.node.id);
    assert.equal(loaded.nodes[e4.node.id].comment, 'Remember to study this.');
    assert.equal(
      serializeSessionToPgn(loaded),
      '1. e4 {Remember to study this.}',
    );

    clearNotebookSession(storage);
    const cleared = loadNotebookSession(storage);
    assert.equal(countSessionStats(cleared).moveCount, 0);
  });

  it('recovers gracefully from corrupted storage payloads', () => {
    const storage = createMemoryStorage();
    storage.setItem(NOTEBOOK_STORAGE_KEY, '{not valid json');
    const recovered = loadNotebookSession(storage);
    assert.equal(recovered.currentNodeId, recovered.rootId);
    assert.equal(countSessionStats(recovered).moveCount, 0);
  });
});
