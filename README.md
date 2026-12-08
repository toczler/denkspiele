# Denkspiele

Six classic thinking games that run entirely in the browser: Chess, Skat, International Draughts, Nine Men's Morris,
Kugelschub (hex marble pushing) and Tonfolge (a colour and tone memory game). Every game has a computer opponent or
a score list. Plain HTML, CSS and JavaScript: no build step, no server, no accounts, no requests to other servers.

**Play online:** https://toczler.github.io/denkspiele/

The interface is in **German** ("Denkspiele" means "thinking games"). Source code comments are in English; the
identifiers are German.

![Start page](docs/index.png)

## Games

| Game | File | What it offers |
|---|---|---|
| **Schach** (chess) | `schach.html` | Own engine (0x88 board, alpha-beta, quiescence search, Zobrist table) in a Web Worker, five levels from beginner to master, hints, evaluation bar, PGN import/export, move input with German or English piece letters, **blindfold mode** (pieces hidden) |
| **Skat** | `skat.html` | You against two computer players: bidding, skat or hand, discarding, declaring (suit, grand, null), trick play, scoring with matadors, a game list and a **trainer** with quizzes on counting card points, which cards are trumps, game values and who wins a trick |
| **Dame** (international draughts) | `dame.html` | 10×10 rules: majority capture rule, flying kings, promotion only at the end of a move, multiple captures clicked square by square, official square numbers 1–50 and notation, draw rules, undo |
| **Mühle** (Nine Men's Morris) | `muehle.html` | Placing, moving and flying phases, AI with negamax, alpha-beta and iterative deepening (three levels with time limits), draws by threefold repetition and 50 moves without a capture, undo |
| **Kugelschub** | `kugelschub.html` | Hexagonal board with 61 cells and 14 marbles each: inline and broadside moves of 1–3 marbles, pushing with a majority (2 against 1, 3 against 1, 3 against 2). Push six opponent marbles off the board to win. AI with three levels |
| **Tonfolge** | `tonfolge.html` | Four coloured pads with tones; repeat the growing sequence. Modes: classic, backwards, reshuffled. Tempo rises with the rounds, keyboard keys (Q W A S or 7 8 4 5), top 10 per mode |

| | |
|---|---|
| ![Chess](docs/schach.png) | ![Skat](docs/skat.png) |
| ![Draughts](docs/dame.png) | ![Kugelschub](docs/kugelschub.png) |

## Run it locally

Open `index.html` in a browser. All games work from the file system.

Chess runs its engine in a Web Worker; some browsers block workers on `file://` pages. The engine then runs in the
main thread, which works but can make the page stutter at higher levels. A small local server avoids that:

```sh
python3 -m http.server 8765
# then open http://localhost:8765/
```

## Saved data

Scores, the Skat game list and a running chess game are kept in the browser's `localStorage` under the prefix
`denkspiele:`. Nothing leaves the device. Clear the site data in the browser to reset everything.

## Files

| Path | What it is |
|---|---|
| `index.html` | Start page with the game tiles |
| `<game>.html`, `js/<game>.js` | One page and one script per game |
| `js/gemeinsam.js` | Shared helpers: storage with fallback, one shared `AudioContext`, end-of-game overlay |
| `js/schach-engine.js` | The chess engine (also usable on its own, see below) |
| `css/spiele.css` | One stylesheet for all games, light and dark mode follow the system |
| `vendor/chess.js` | [chess.js](https://github.com/jhlywa/chess.js) by Jeff Hlywa (BSD 2-Clause), used for move legality, SAN and PGN in the chess UI |
| `docs/` | Screenshots |

### Chess engine on its own

```js
// in a page or a worker: <script src="js/schach-engine.js"></script>
const r = SchachEngine.suche(fen, { tiefe: 4, zeit: 800, rauschen: 0 }); // depth, time in ms, noise
// r = { zug: "e2e4", wert: 30, matt: null, tiefe: 4, knoten: 12345 }
SchachEngine.perft(fen, 4); // 197281 from the start position
```

## Licence

MIT, see [LICENSE](LICENSE). `vendor/chess.js` keeps its own BSD 2-Clause licence (notice at the top of the file).

Kugelschub and Tonfolge are independent implementations of well-known game mechanics; they use no names, artwork
or sounds of commercial products.
