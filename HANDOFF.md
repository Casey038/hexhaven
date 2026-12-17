# Hexhaven handoff

Last updated December 16, 2026. Built with Claude in chat; continuing in VS Code with Claude Code.

## Where it stands

Hexhaven is a finished, playable game in one file. What it does today:

- **Full base rules for 3 or 4 players.** Random board each game (6 and 8 never touch), 9 harbors, setup in snake order, dice and production, the robber and discards on a 7, roads, settlements and cities with piece limits, all 25 development cards with the real timing rules, Longest Road, Largest Army, the bank shortage rule, and a win check at any point in your own turn.
- **5 or 6 players** (added December 16, 2026, after the first real try with more than 4 people). A bigger island of 30 hexes (6 forest, 6 pasture, 6 fields, 5 hills, 5 mountains, 2 deserts) with 28 number tokens and 11 harbors, 24 of each resource, 34 development cards (20 knights, 3 each of Road Building, Year of Plenty and Monopoly, 5 Victory Points), and two more colors, purple and pearl. After each turn comes a **build phase**: every other player, in turn order, may build or buy development cards with the cards in hand, then clicks Done. No trading and no playing development cards in it, and you can only win on your own turn. Players who cannot afford anything are skipped automatically.
- **Three ways to play.** Against bots on one laptop; pass-and-play with several people on one screen (hands stay hidden between turns); online, with each player on their own laptop.
- **Online rooms.** The host gets a 5-letter room code and an invite link. Friends tap the link, type a name and join. Empty seats become bots. If someone drops out, their card shows OFFLINE; the host can let a bot play for them, and they can rejoin into the same seat. Anyone who cannot get in is told why: the room is full, the game has started, the host changed the room size, or (after 20 seconds) the connection could not be made, with a Try again button.
- **Full-screen laptop layout.** The board fills the center, and each player has a corner card in their color like split-screen; with 5 or 6 players the extra cards sit in the middle of each side and the bank drops its cost list (the build buttons show costs). Your card always sits bottom left. Checked down to a 1280 by 620 browser window. The log is on the left, the bank and costs on the right, and the dock along the bottom holds the dice, your hand and the build buttons. Press F for true full screen.
- **Colonist-style trading.** Click Trade (or press T). Pick what you want in the top row, then click cards in your hand to fill "You give" just above it. Then choose **Offer to players** or **Trade with bank** (mixed and harbor rates supported). Answers show on each player's corner card. Offers are declined automatically, with the reason, for anyone missing the cards, and the whole offer is declined if nobody has them.
- **Bots** that place well, trade with the bank and with players, move the robber toward the leader, and play development cards.
- **Autosave.** Refreshing the page resumes the game. A host who refreshes can reopen the same room.
- **Keys:** R roll, E end turn (or Done in the build phase), T trade, F full screen, Esc cancel.
- **Board picker** (added December 16, 2026). Every board follows tournament-style rules: no 6 or 8 touching another 6 or 8, no 2 or 12 touching another 2 or 12, no matching numbers side by side, and no identical terrain sharing an edge. The 50 fairest of 20,000 generated boards per size ship as presets ("Top board #7 of 50", fairness 0 to 100: dice odds spread evenly across resources, best corners close together, no runaway corner). In the menu and the lobby: arrows to step through them, Shuffle, and Look at it to see the whole board. Friends in the lobby see the host's pick live. No public list of tournament boards exists to copy (the world championship generates its own each round), so Hexhaven ranks its own.
- **Casino-grade dice.** Dice, shuffles and steals use the browser's cryptographic generator with rejection sampling (no bias). 12 million test rolls passed chi-square checks for each face, two-dice totals and roll-to-roll independence.
- **Trade answers show at once:** a pop-up tells the offerer the moment someone accepts or declines (about 30 ms on a local network), and the person answering sees their answer immediately.
- **The host is named JohnCatan** by default (its own field in the Host tab).
- **Turn timer** (host switch: menu, lobby, Timer in the top bar, or click the clock; off by default). 1:00 a turn, half that for a build-phase step; each build or completed trade adds 15 seconds. The host's computer keeps the clock and sends friends the time left. When time runs out the game only does what must happen (rolls, moves the robber, discards on a 7, the way a bot would) and ends the turn; it never spends the player's cards. A bot's offer that a person ignores is declined for them.
- **Private hands in trades.** Nobody sees that someone lacks a resource: people always answer offers themselves, everyone else only sees "Declines", and no reason is stored or sent. Only the person lacking the cards sees "You do not have those cards."
- **Chat** under the game log for everyone at the table, shown exactly as typed (no word filter; the page escapes it so it cannot break anything), with a pop-up for new messages.
- **Dice tracker** (dice button in the top bar): the last 20 rolls, each total's count, share and fair share, HOT and COLD flags, and a live fairness check on this game's rolls. The host can switch the dice to **Balanced** (all 36 combinations once each, in random order, before a reshuffle) for fewer streaks; the default stays real random. The dice use the browser's cryptographic generator and passed every test: 2 million rolls in a browser match the true odds to within 0.05 percent.
- **Development cards** can only be played from the turn after they were bought (Victory Points count at once). The simulator checks this on every move.
- **Player card counters** in color: blue with a white star for resource cards, purple for development cards, a gray shield for knights played, a road for road length.
- **Secret victory points.** Cards show public points to everyone; the owner of Victory Point cards also sees their secret total, for example 5 (6). Everything is revealed when the game ends.

### What has been tested

- 500+ bot-only games with rule checks after every action: no stuck games, no resource leaks. The simulator now cycles through 3, 4, 5 and 6 players and also checks that nobody gains cards, plays a development card, or wins during a build phase.
- Full games played through the real UI by a scripted player, including bank trades, player offers, development cards, discards and the robber; for 6 players, the build phase too.
- Full online games with three browsers plus a bot, including a player closing their tab mid-game and rejoining.
- A full online game with six people in six browsers on the big board, with the build phase; a 7th person seeing "The room is full."; a friend on a blocked network seeing the can't-connect message and Try again; a friend let go when the host shrank the room, then rejoining.
- Invite links from a real web address: host plus three friends joining by link.
- All online testing used a matchmaking server running locally, apart from the first real try (see below).

### What happened on the first real try

More than 4 people tried to play. Two separate problems:

1. **The game only allowed 4 players.** Fixed: 5 and 6 player games now exist.
2. **One friend sat on "Connecting..." forever.** Their computer never reached the host's. Direct browser-to-browser connections fail on some networks (certain ISPs, phone hotspots, VPNs, work or school wifi), and then the game needs a **relay (TURN) server**. PeerJS used to include free relays at `us-0.turn.peerjs.com` and `eu-0.turn.peerjs.com`, but those names no longer exist (checked December 16, 2026: they do not resolve), so Hexhaven had no relay at all, and the game never told the friend anything. Fixed so far: the dead relays are removed, friends now get a clear message and Try again after 20 seconds, and there is one place to add a relay (`TURN_SERVERS` in `src/net.js`). **Still to do: add a relay.** See next steps.

## Put it online with GitHub Pages (one time)

Done on December 16, 2026. The repo is https://github.com/Casey038/hexhaven and the game is live at https://casey038.github.io/hexhaven/. The steps below are kept for reference.

GitHub Pages is free for public repositories on a free GitHub account. The repo holds nothing secret.

1. Open this folder in VS Code.
2. Publish it to GitHub as a **public** repository named `hexhaven`. Either use Source Control, then Publish to GitHub, or ask Claude Code to do it (it needs the GitHub CLI signed in: `gh auth login`).
3. On github.com, open the repo, then **Settings, Pages**. Under Build and deployment choose **Deploy from a branch**, branch `main`, folder `/docs`, and Save.
4. After about a minute the game is live at `https://<your-username>.github.io/hexhaven/`.

## Pushing updates

1. Change files in `src/`.
2. Run `python3 build.py` and `node tests/sim.js 200`.
3. Commit both the `src/` change and `docs/index.html`, then push to `main`.
4. The site updates in about a minute. Anyone mid-game keeps the version they loaded until they refresh.

## Game night

1. Open your link, choose **Host online**, and click **Copy invite link**.
2. Paste it in the group text. Friends tap it on a laptop, type a name, and click **Join room**.
3. Click **Start game** when everyone is in. Keep your tab open: your browser runs the game.

## How online play works, and what it shares

- The free PeerJS cloud server only introduces the browsers to each other. After that, game data flows directly between players, encrypted.
- Nobody signs up, gives an email, or sees ads. The game has no trackers.
- Players' IP addresses are visible to each other and to the PeerJS server, like a video call. GitHub also logs the IP address of anyone who opens the page.
- Other players' cards are never sent to your computer, so nobody can peek with browser tools. The host's computer does hold the full game.
- Once a relay (TURN) server is added, players whose network needs it send their game traffic through the relay. It stays encrypted, so the relay sees IP addresses but not the game.

### Weak spots

- **No relay yet.** Until one is added to `TURN_SERVERS` in `src/net.js`, a friend on a network that blocks direct connections cannot join at all. They now see a clear message instead of "Connecting...". Trying a phone hotspot or another wifi, or turning off a VPN, often works in the meantime.
- The free PeerJS server comes with no uptime promise. If it ever fails on game night, the fix is to run your own matchmaking server. `tests/peersrv.js` already is one. Host it on a free service, then open the game with `?peerhost=YOUR_HOST&peerport=443&peersecure=1`, or change the default in `peerOptions()` in `src/net.js`.
- There is no host migration. If the host closes their tab, the game pauses until they reopen it and choose Reopen room.

## Decisions so far

- **Name and look:** "Hexhaven", with original art and icons, because Catan is a trademark. The rules are the standard base game.
- **One HTML file:** it works offline for local games and needs only static hosting.
- **Online model:** the host's browser is the referee and PeerJS (WebRTC) connects the players. This was chosen over Firebase or a game server: no backend, no cost, no accounts.
- **Hosting:** GitHub Pages, so updates go live with a push. Cloudflare was the runner-up. Netlify was ruled out because its free plan can pause sites when monthly credits run out, and a bug in 2026 left some free sites stuck paused.
- **Trading:** modeled on colonist.io. Get on top, give at the bottom next to your hand, and two exits: offer to players or trade with the bank.
- **Laptop first.** The phone layout comes later.
- **5 and 6 players use the classic build phase between turns.** In 2021 the official rules replaced it with a "paired players" rule. The build phase was kept because it is the version most people know and the one colonist.io uses. Everyone who can afford something gets a turn to build, in order; anyone who cannot is skipped so the game does not stall. Paired players could be added later as an option.
- **Extra colors are purple and pearl,** chosen to stand apart from red, blue, orange and green and from the tile colors. Pearl uses dark text on its badges.
- **Board counts for 5 or 6 players** come from the extension's piece list added to the base set (11 more hexes, 28 number tokens, 2 more harbors, 5 more of each resource, 9 more development cards), checked against colonist.io's published totals for cards.

## Next steps, in order

1. **Add a relay (TURN) server** so every friend can connect, whatever their network. This needs a free account with a relay provider, which only Casey can sign up for (two that publish PeerJS guides: ExpressTURN and Metered; check their current free limits). Then put the server address, username and password into `TURN_SERVERS` in `src/net.js`, rebuild, test and push. To test without rebuilding, open the game with `?turn=turn:HOST:PORT&turnuser=NAME&turnpass=SECRET&relay=1` on two computers: if they connect, the relay works. The relay password ends up in the public page, so anyone could spend the free allowance; for a small friends' game that risk is low.
2. **Play one real game** with 5 or 6 friends on different networks. Confirm everyone connects and the build phase feels quick enough.
3. **Beginner boards and a pre-start shuffle routine** (planned as the next session):
   - the official beginner layout as a preset
   - the 10 most balanced boards as presets
   - a Shuffle board button in the lobby before anyone places
   - a fairness score for each board (pips per resource, 6 and 8 spacing, harbor access) so you can see why a board is good
4. **Bot difficulty:** Easy, Normal and Hard. Hard should plan around harbors and Longest Road.
5. **Game feel:** cards that fly from a hex to the player who got them, sounds for dice and building, and an optional turn timer for online games.
6. **Online extras:** quick chat or emotes, stats for each player at the end, and a backup matchmaking server.
7. **Phone layout.**
8. **Bigger additions:** new maps, the paired-players option for 5 or 6, more player counts.

To watch bot-only games, open Menu, then This computer, and set every seat to Bot.

## Prompt to start Claude Code

Paste this into Claude Code in VS Code with this folder open:

> Read CLAUDE.md and HANDOFF.md. I signed up for a relay (TURN) service; help me add it to the game, test it, and push it live. After that we will continue with the next steps in HANDOFF.md.
