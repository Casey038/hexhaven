# Hexhaven: notes for Claude

Hexhaven is a browser board game: an island-trading game that follows the base Catan rules for 3 to 4 players, plus the 5 to 6 player extension rules (bigger island, build phase between turns), with bots, pass-and-play on one screen, and online rooms where each player is on their own laptop. Everything ships as one HTML file, `docs/index.html`, served by GitHub Pages.

It is an unofficial fan project. Do not use the Catan name, logo, art or other trademarks in the product itself.

Read `HANDOFF.md` for the current status, decisions so far and the roadmap.

## Commands

| What | Command |
|---|---|
| Build the game | `python3 build.py` (writes `docs/index.html` and `docs/.nojekyll`) |
| Rules and bot test, no browser | `node tests/sim.js 200` (cycles 3 to 6 players; must end with `stuck: 0`) |
| Full local game through the UI | `python3 tests/ui_local.py [players]` (3 to 6, default 4) |
| Trade panel tests | `python3 tests/ui_trade.py` and `python3 tests/ui_trade_declines.py` |
| Online game test | `npm install`, then `node tests/peersrv.js` in one terminal and `python3 tests/net_online.py` in another |
| Online, 6 people | same server, then `python3 tests/net_six.py`: full room, room full message, blocked network message, Try again |
| Invite link test | the above plus `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`, then `python3 tests/net_invite.py` |

Browser tests need Playwright for Python: `pip install playwright && playwright install chromium`. Set `CHROME_PATH` to use an installed Chrome instead. Screenshots land in `tests/shots/` (ignored by git).

## Shipping a change

1. Edit files in `src/` (never edit `docs/index.html` by hand; it is generated).
2. `python3 build.py`
3. `node tests/sim.js 200`, plus the browser test that covers what you touched.
4. Commit the `src/` change and the rebuilt `docs/index.html` together, then push to `main`. GitHub Pages republishes in about a minute.

## Architecture

The four scripts are concatenated in this order into one `<script>`, so everything is global and later files call earlier ones.

- `src/engine.js`: rules and game state `G` (plain JSON). No DOM. Board topology, setup, dice and production, robber, building, development cards, Longest Road, Largest Army, bank and harbor trades, win check. Every action validates itself and returns true or false.
  - Two boards. `BOARDS` holds the counts (tiles, number tokens, harbors, cards, development deck) and `TOPOS` the layouts: `std` (19 hexes, 3 or 4 players) and `big` (30 hexes, 5 or 6 players). `G.board` says which; games without it are `std`. The global `TOPO` is the current layout: `newGame` sets it, and anything that replaces `G` (loading a save, a state from the host) must call `syncBoard()`.
  - Build phase (5 or 6 players): after `endTurn`, `G.stage` becomes `'special'` and `G.cur` moves through the other players in order, skipping anyone who cannot build or is away; `G.sbFrom` is the player whose turn ended. Building and buying development cards work; trading, playing development cards and winning do not (`checkWin` waits until the player's own turn). `endTurn` during it means Done.
- `src/ai.js`: bots (`botStep` does one action at a time, `botSpecial` handles the build phase) and player-to-player offers (`proposeTrade`, `respondTrade`, `executeTrade`).
- `src/net.js`: online rooms over PeerJS (WebRTC). The host's browser runs the real game and sends each player a redacted copy of `G`. Includes the heartbeat, rejoin by token, invite links (`#join=CODE`), the STUN and TURN servers (`STUN_SERVERS`, `TURN_SERVERS`), and the 20 second join timeout that tells a friend what to try instead of showing "Connecting..." forever.
- `src/ui.js`: SVG board, player cards around the edges (corners for 3 or 4 players, plus the middle of each side for 5 or 6), the dock (dice, hand, build buttons), the trade panel, modals, keyboard shortcuts, bot pacing, autosave to localStorage.
- `src/template.html`: page markup and all SVG icons as `<symbol>`s. `src/style.css`: all styles.
- `vendor/peerjs.min.js`: PeerJS 1.5.5, MIT licensed (see `vendor/PEERJS-LICENSE`).

## Rules for changes

- Every change a person makes to the game goes through `act(name, ...args)`, which calls `applyAct(seat, name, args)`. That one path makes it work in local, host and client modes. Add new actions to `ACT_FNS` and validate the seat there. UI handlers must not change `G` directly.
- Trades never reveal hands: no automatic declines for people and no reasons in `G.trade`. Keep it that way.
- Clients only see redacted state: other players' `res` is all zeros with a `nCards` count, and their development cards are `'?'`. In the UI use `cardCount(p)`, never `sumRes(p.res)`, for anyone but the viewer.
- Anything arriving from the network is untrusted. Clean it with `cleanRes` and `cleanName`.
- `G` must stay JSON-serializable. If its shape changes in a way old saves cannot load, bump `SAVE_KEY` in `ui.js`.
- Log lines use tokens: `{p2}` for a player, `{r:ore}` for a resource icon. For private details use `log(publicText, privateText, [pids])`.
- Use `setHTML()` for regions that re-render often. It skips unchanged HTML so clicks are not lost mid-render.
- Keep bots on the same rule functions as people. `tests/sim.js` checks resource conservation, piece counts and the distance rule after every bot action.

## House style

- No em dashes or en dashes anywhere: code, comments, UI copy, docs. `build.py` refuses to build if `src/` contains one. Use commas, colons or periods.
- UI copy is short, warm and plain. Status text tells the player exactly what to do next.

## Testing gotchas

- Board spots pulse forever, so Playwright clicks on them need `force=True`.
- Bots sometimes offer trades to the human and a 7 can force a discard. Test loops must answer both or they stall.
- A starting settlement on a harbor changes bank rates (3:1 or 2:1). Read `tradeRatio(G.cur, r)` instead of assuming 4.
- In 5 and 6 player games a person can be asked to build between turns (stage `'special'`). Test loops must build or press E (Done), or they stall.
- Page address options for testing online play: `?peerhost=127.0.0.1&peerport=9000` (local matchmaking server), `?turnsecs=6` (short turn timer on the host), `?relay=1` (allow only relayed connections, which simulates a blocked network when no relay is set), `?jointimeout=4000` (shorter join wait), `?turn=...&turnuser=...&turnpass=...` (try a relay without rebuilding).
- With five or six browsers re-rendering at once, test clicks often land on an element that was just replaced. Use a short default timeout (`set_default_timeout`) so a missed click does not stall the loop.
