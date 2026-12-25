import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCoachTimeline } from '../src/lib/coachMessages.ts';
import {
  clearNotebookSession,
  loadNotebookGames,
  saveNotebookGames,
} from '../src/lib/notebookStorage.ts';
import {
  deriveMultiPgnTitle,
  derivePgnGameSubheading,
  parsePgnGames,
  serializeSessionsToPgn,
  splitPgnGames,
} from '../src/lib/notebookTree.ts';
import { pgnToOpeningEntry } from '../src/lib/pgnToOpening.ts';
import {
  filterOpeningsByQuery,
  formatVariationDisplay,
} from '../src/lib/variationDisplay.ts';

const USER_ITALIAN_MULTI_PGN = `[Event "Italian Game Chapter 1 - Main Line Giuoco Piano and Pianissimo"]
[Site "365Chess Italian Game guide - beginner study notes"]
[Date "2026.12.25"]
[Round "1"]
[White "White - beginner plan"]
[Black "Black - main defence"]
[Result "*"]
[ECO "C50"]
[Opening "Italian Game"]
[Annotator "Muse"]

1. e4 {Goal: claim the centre with a pawn and open lines for the queen on d1 and the bishop on c1. Attack idea for later: the e4 pawn supports a future d4 break and gives White space in the middle.}
1... e5 {Goal: Black mirrors White, claims the centre, and opens lines for the queen on d8 and bishop on f8. Watch out: this pawn becomes a target for Nf3 and later for d4.}
2. Nf3 {Goal: develop a knight toward the centre and attack the e5 pawn. Threat: if Black does nothing, White can capture on e5. This move also prepares castling kingside.}
2... Nc6 {Goal: defend the e5 pawn while developing. The knight also controls d4, an important central square White wants to use later.}
3. Bc4 {The Italian Game. Goal: put the bishop on the a2-g8 diagonal where it attacks f7. Why f7 matters: at the start f7 is defended only by the Black king, so it is the weakest square near Black's king. The bishop also controls d5 and helps White castle quickly.}
3... Bc5 {Giuoco Piano, meaning quiet game. Goal: Black copies White's idea. This bishop attacks f2, White's matching weak square, and controls d4 so White cannot expand in the centre for free.}
4. c3 {Goal: prepare the central break d4. The pawn on c3 will support a pawn arriving on d4, and it also gives the bishop on c4 a safe retreat square on c2 if Black attacks it. Beginner idea: do not rush d4 until your pieces are ready to use the open centre.}
4... Nf6 {Goal: develop and attack White's e4 pawn. Black also prepares to castle and controls d5, another key central square.}
5. d3 {Giuoco Pianissimo, meaning very quiet game. Goal: support e4, open the bishop on c1, and delay d4 until White is castled and developed. Attack goal: build slowly, then strike with d4 when the rook on e1 and bishop on c4 can use the open lines.}
5... d6 {Goal: support the e5 pawn and open the bishop on c8. Black keeps the centre solid and avoids giving White easy targets.}
6. O-O {Goal: put the White king safe behind the f2, g2 and h2 pawns. The rook comes to f1, where it defends f2 and can move to e1 next to support the centre.}
6... a6 {Goal: give the bishop on c5 a retreat route toward a7 and stop White from playing Bb5. It also prepares the queenside expansion b5, which would gain space and attack the bishop on c4.}
7. a4 {Goal: stop Black's b5 expansion before it starts and gain queenside space. This pawn also gives White's bishop a possible retreat square on a2.}
7... Ba7 {Goal: tuck the bishop safely away while keeping it on the a7-g1 diagonal, so it still eyes f2. Beginner point: a bishop does not need to stay close to the centre to be dangerous; from a7 it is safe and still attacks along the diagonal. It also makes d4 harder because Black is ready to react in the centre.}
8. Re1 {Goal: support the e4 pawn with the rook and prepare the d4 break. If the centre opens, this rook will already be on the e-file, aiming toward Black's king and e5 pawn.}
8... O-O {Goal: Black castles, so the king is safe and the rook on f8 now defends f7. This is important because f7 was the original target of Bc4.}
9. h3 {Goal: stop Black from pinning the knight on f3 with Bg4 and stop a knight jumping to g4. It also gives the White king a little breathing room. Beginner point: small pawn moves like h3 are often about preventing annoying piece moves before they happen.}
9... Ne7 {Goal: reroute the knight from c6 toward g6, where it supports e5 and watch f4 and h4. Moving from c6 also frees the c-pawn to play c6 later, supporting a Black counter-break with d5.}
10. d4 {The main central break, played only after White is castled and developed. Goal: attack both the e5 pawn and the bishop on c5 at the same time, because a pawn on d4 attacks c5 and e5. Attack goal: open lines for Re1, Bc4 and the bishop on c1, and create a target on e5 or d6.}
10... Ng6 {Goal: bring the knight to g6 where it supports e5 and keeps an eye on f4. Black keeps the tension in the centre instead of capturing immediately, because opening the centre could help White's rook on e1.}
11. Nbd2 {Goal: develop the last minor piece and support e4. The knight's route is usually Nf1 then Ng3, heading toward the kingside where it eyes f5 and h5. Beginner plan: knight tour first, attack later.}
11... c6 {Goal: prepare Black's own central counter-break d5 and control the d5 square. If Black can play d5 safely, the bishop on c4 will be challenged and Black will gain central space. End of the main line: White's next goals are Nf1-g3, Bb3 to keep the bishop safe on the f7 diagonal, Qd2 to connect the rooks, and pressure on e5 or d6. Black's goals are Re8, h6 to stop Bg5 or Ng5, Be6 to challenge the Italian bishop, and the freeing break d5.} *

[Event "Italian Game Chapter 2 - Evans Gambit"]
[Site "365Chess Italian Game guide - beginner study notes"]
[Date "2026.12.25"]
[Round "2"]
[White "White - gambit attacker"]
[Black "Black - gambit defender"]
[Result "*"]
[ECO "C51"]
[Opening "Italian Game, Evans Gambit"]
[Annotator "Muse"]

1. e4 {Claim the centre and open the bishop on c1 and queen on d1.}
1... e5 {Black claims the centre and opens the bishop on f8.}
2. Nf3 {Develop and attack e5, forcing Black to defend it.}
2... Nc6 {Defend e5 and control d4.}
3. Bc4 {Attack f7, the weak square defended only by the king, and prepare to castle.}
3... Bc5 {Black mirrors White and attacks f2.}
4. b4 {Evans Gambit. Goal: offer a pawn to deflect Black's bishop away from c5, where it attacks f2 and controls d4. If Black takes, White gains time with c3 and then builds a big centre with d4. Attack goal: trade one pawn for faster development, open lines, and pressure on f7.}
4... Bxb4 {Evans Gambit Accepted. Goal: Black takes the free pawn, but the bishop is now exposed on b4 and White will gain time by attacking it with c3.}
(4... Bb6 {Evans Gambit Declined. Goal: Black refuses the pawn and keeps the bishop safe on the a7-g1 diagonal, still eyeing f2.} 5. a4 {Goal: gain queenside space and threaten a5, which would attack the bishop on b6 and cramp Black.} 5... a6 {Goal: give the bishop room toward a7 and challenge White's queenside expansion before it becomes dangerous.} 6. Nc3 {Goal: develop, support e4, and control d5, a square White often wants for a knight outpost.} 6... Nf6 {Goal: develop and attack e4. The position is roughly equal, but White has extra queenside space from a4 and b4.})
5. c3 {Goal: attack the bishop on b4 with tempo, meaning Black must move it and White develops the centre for free. This pawn also prepares d4, exactly as in the main line, but now White is a pawn down and must play actively.}
5... Ba5 {Goal: retreat while keeping the bishop on a diagonal that eyes e1 and d2. Black hopes the extra pawn will matter if White's attack slows down.}
(5... Bf8 {Mayet Defense. Goal: Black runs all the way home and ignores the queenside fight. Beginner lesson: White has lost a pawn, so White must use the centre and development lead quickly with d4, Nc3, Ba3 and pressure on f7 before Black catches up.})
6. d4 {Goal: strike in the centre while Black's bishop is far from the kingside. The pawn attacks e5 and opens lines for the bishop on c1 and queen on d1. Attack goal: open the position while White has more pieces ready than Black.}
6... d6 {Goal: support e5 and keep the centre closed for now. Black wants to finish development and castle before the position opens.}
(6... exd4 {Morphy Attack direction. Goal: Black captures and stays a pawn up, but opens the e-file and centre while still uncastled.} 7. O-O {Goal: castle first and offer the second pawn on c3 if needed. White's compensation is development, the rook coming to e1, and Ba3 or Qb3 aiming at f7 and the Black king.} 7... d6 {Goal: support the centre and open the bishop on c8, trying to catch up in development.} 8. cxd4 {Goal: recapture and rebuild the pawn centre on d4 and e4. White now has open lines for both bishops.} 8... Bb6 {Goal: retreat the bishop to safety while still eyeing f2 along the diagonal.} 9. Nc3 {Goal: develop with pressure on d5 and e4 support. White's attack goals are Be3, Re1, Qd3 or Qb3, and e5 to open lines against the Black king.} 9... Nf6 {Goal: develop and attack e4. Black is still trying to castle and survive the first wave.})
7. Qb3 {Goal: create a battery behind the bishop on c4, increasing pressure toward f7, and attack the b7 pawn up the b-file. Beginner point: queen and bishop on the same diagonal are dangerous because if the bishop moves or captures, the queen's line opens.}
7... Qd7 {Goal: defend f7 along the seventh rank and connect Black's rooks. Black sees the f7 danger and covers it before castling.}
8. dxe5 {Goal: open the centre and attack the d6 pawn, because a pawn on e5 attacks d6 and f6. White wants lines open while Black's king is still in the middle.}
8... Bb6 {Goal: retreat the bishop to a safe square where it still eyes f2. End of this line: White's goals are Nc3, Be3, O-O, Rad1 and the break e6 to attack f7 and d7. Black's goal is simple and important: finish development, castle, and return a pawn if needed to stay safe.} *`;

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('Multi-PGN file support & header-derived subheadings', () => {
  it('1. parses the 2-chapter Italian Game multi-PGN example with header-derived subheadings and unique names', () => {
    const chunks = splitPgnGames(USER_ITALIAN_MULTI_PGN);
    assert.equal(chunks.length, 2);

    const parsed = parsePgnGames(USER_ITALIAN_MULTI_PGN);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.games.length, 2);

    const entry = pgnToOpeningEntry(
      {
        filename: 'italian-game-study.pgn',
        title: 'Italian Game Study',
        updatedAt: '2026-12-25T10:00:00.000Z',
        moveCount: 0,
        noteCount: 0,
        source: 'folder',
      },
      USER_ITALIAN_MULTI_PGN,
    );

    assert.ok(entry);
    assert.equal(entry.parsed.title, 'Italian Game');
    // Chapter 1: 1 main line; Chapter 2: 1 main line + 3 sidelines (4... Bb6, 5... Bf8, 6... exd4)
    assert.equal(entry.parsed.variations.length, 5);

    const uniqueNames = new Set(entry.parsed.variations.map((v) => v.name));
    assert.equal(uniqueNames.size, 5);

    const ch1 = entry.parsed.variations.filter((v) =>
      v.group?.includes('Chapter 1'),
    );
    const ch2 = entry.parsed.variations.filter((v) =>
      v.group?.includes('Chapter 2'),
    );
    assert.equal(ch1.length, 1);
    assert.equal(ch2.length, 4);
    assert.equal(
      ch1[0].group,
      'Italian Game Chapter 1 - Main Line Giuoco Piano and Pianissimo',
    );
    assert.equal(ch1[0].groupMeta, 'C50');
    assert.equal(ch1[0].displayName, 'Main Line');
    assert.equal(formatVariationDisplay(ch1[0]).primaryLabel, 'Main Line');

    assert.equal(ch2[0].group, 'Italian Game Chapter 2 - Evans Gambit');
    assert.equal(ch2[0].groupMeta, 'C51');
    assert.equal(ch2[0].displayName, 'Main Line');

    // Coach notes preserved verbatim
    const timeline = buildCoachTimeline(entry.parsed, ch1[0]);
    assert.ok(timeline.some((m) => m.triggerPly === 1 && m.text.includes('claim the centre')));
    assert.ok(timeline.some((m) => m.triggerPly === 22 && m.text.includes('End of the main line')));

    // Search matches subheading and ECO
    const bySubheading = filterOpeningsByQuery([entry], 'Evans Gambit');
    assert.equal(bySubheading.length, 1);
    assert.equal(bySubheading[0].variations.length, 4);

    const byEco = filterOpeningsByQuery([entry], 'C51');
    assert.equal(byEco.length, 1);
    assert.equal(byEco[0].variations.length, 4);
  });

  it('2. handles 3+ games in one file and round-trips all of them via serializeSessionsToPgn', () => {
    const threeGames = [
      '[Event "Italian Chapter 1"]\n[Opening "Italian Game"]\n[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *',
      '[Event "Italian Chapter 2"]\n[Opening "Italian Game, Evans Gambit"]\n[ECO "C51"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 *',
      '[Event "Italian Chapter 3"]\n[Opening "Italian Game, Two Knights"]\n[ECO "C55"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *',
      '[Event "Italian Chapter 4"]\n[Opening "Italian Game, Giuoco Pianissimo"]\n[ECO "C54"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 *',
    ].join('\n\n');

    const parsed = parsePgnGames(threeGames);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.games.length, 4);

    const combined = serializeSessionsToPgn(parsed.games);
    const reparsed = parsePgnGames(combined);
    assert.equal(reparsed.ok, true);
    assert.equal(reparsed.games.length, 4);

    const headers = reparsed.games.map((g) => g.headers);
    assert.equal(deriveMultiPgnTitle(headers), 'Italian Game');
    assert.equal(derivePgnGameSubheading(headers[2], 2, headers), 'Italian Chapter 3');
  });

  it('3. disambiguates subheadings when multiple games share identical Event headers', () => {
    const allHeaders = [
      { Event: 'Italian Study', Opening: 'Italian Game, Giuoco Piano', Round: '1' },
      { Event: 'Italian Study', Opening: 'Italian Game, Two Knights', Round: '2' },
    ];
    assert.equal(
      derivePgnGameSubheading(allHeaders[0], 0, allHeaders),
      'Italian Game, Giuoco Piano',
    );
    assert.equal(
      derivePgnGameSubheading(allHeaders[1], 1, allHeaders),
      'Italian Game, Two Knights',
    );

    const sameOpeningHeaders = [
      { Event: 'Club Match', Opening: 'Italian Game', White: 'Alice', Black: 'Bob' },
      { Event: 'Club Match', Opening: 'Italian Game', White: 'Carol', Black: 'Dave' },
    ];
    assert.equal(
      derivePgnGameSubheading(sameOpeningHeaders[0], 0, sameOpeningHeaders),
      'Italian Game — Alice vs Bob',
    );
    assert.equal(
      derivePgnGameSubheading(sameOpeningHeaders[1], 1, sameOpeningHeaders),
      'Italian Game — Carol vs Dave',
    );

    const roundOnlyHeaders = [
      { Event: 'Training', Round: '1' },
      { Event: 'Training', Round: '2' },
    ];
    assert.equal(
      derivePgnGameSubheading(roundOnlyHeaders[0], 0, roundOnlyHeaders),
      'Training — Round 1',
    );
    assert.equal(
      derivePgnGameSubheading(roundOnlyHeaders[1], 1, roundOnlyHeaders),
      'Training — Round 2',
    );
  });

  it('4. ignores header-like brackets inside brace and semicolon comments', () => {
    const pgn = [
      '[Event "Real Game 1"]',
      '',
      '1. e4 {',
      '[Event "Not a real game"]',
      '} e5',
      '; [Event "Also a comment"]',
      '2. Nf3 *',
      '',
      '[Event "Real Game 2"]',
      '',
      '1. d4 d5 *',
    ].join('\n');

    const chunks = splitPgnGames(pgn);
    assert.equal(chunks.length, 2);

    const parsed = parsePgnGames(pgn);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.games.length, 2);
    assert.equal(parsed.games[0].headers.Event, 'Real Game 1');
    assert.equal(parsed.games[1].headers.Event, 'Real Game 2');
  });

  it('5. reports game number and title when a later game has an illegal move', () => {
    const bad = [
      '[Event "Valid Chapter"]',
      '',
      '1. e4 e5 *',
      '',
      '[Event "Broken Chapter"]',
      '',
      '1. Nf9 *',
    ].join('\n');

    const parsed = parsePgnGames(bad);
    assert.equal(parsed.ok, false);
    assert.ok(parsed.error.includes('Game 2'));
    assert.ok(parsed.error.includes('Broken Chapter'));
  });

  it('6. persists and restores multi-game Notebook sessions cleanly', () => {
    const storage = createMemoryStorage();
    const parsed = parsePgnGames(USER_ITALIAN_MULTI_PGN);
    assert.equal(parsed.ok, true);

    saveNotebookGames(parsed.games, 1, storage);
    const loaded = loadNotebookGames(storage);
    assert.equal(loaded.games.length, 2);
    assert.equal(loaded.activeIndex, 1);
    assert.equal(loaded.games[1].headers.ECO, 'C51');

    clearNotebookSession(storage);
    const cleared = loadNotebookGames(storage);
    assert.equal(cleared.games.length, 1);
    assert.equal(cleared.activeIndex, 0);
  });
});
