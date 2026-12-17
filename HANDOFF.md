# Hexhaven handoff

Last updated December 16, 2026. Built with Claude in chat; continuing in VS Code with Claude Code.

## Where it stands

Hexhaven is a finished, playable game in one file. What it does today:

- **Full base rules for 3 or 4 players.** Random board each game (6 and 8 never touch), 9 harbors, setup in snake order, dice and production, the robber and discards on a 7, roads, settlements and cities with piece limits, all 25 development cards with the real timing rules, Longest Road, Largest Army, the bank shortage rule, and a win check at any point in your own turn.
- **Three ways to play.** Against bots on one laptop; pass-and-play with several people on one screen (hands stay hidden between turns); online, with each player on their own laptop.
- **Online rooms.** The host gets a 5-letter room code and an invite link. Friends tap the link, type a name and join. Empty seats become bots. If someone drops out, their card shows OFFLINE; the host can let a bot play for them, and they can rejoin into the same seat.
- **Full-screen laptop layout.** The board fills the center, and each player has a corner card in their color like split-screen. Your card always sits bottom left. The log is on the left, the bank and costs on the right, and the dock along the bottom holds the dice, your hand and the build buttons. Press F for true full screen.
- **Colonist-style trading.** Click Trade (or press T). Pick what you want in the top row, then click cards in your hand to fill "You give" just above it. Then choose **Offer to players** or **Trade with bank** (mixed and harbor rates supported). Answers show on each player's corner card. Offers are declined automatically, with the reason, for anyone missing the cards, and the whole offer is declined if nobody has them.
- **Bots** that place well, trade with the bank and with players, move the robber toward the leader, and play development cards.
- **Autosave.** Refreshing the page resumes the game. A host who refreshes can reopen the same room.
- **Keys:** R roll, E end turn, T trade, F full screen, Esc cancel.

### What has been tested

- 500+ bot-only games with rule checks after every action: no stuck games, no resource leaks.
- Full games played through the real UI by a scripted player, including bank trades, player offers, development cards, discards and the robber.
- Full online games with three browsers plus a bot, including a player closing their tab mid-game and rejoining.
- Invite links from a real web address: host plus three friends joining by link.
- All online testing used a matchmaking server running locally. **A real game night with friends on different networks has not happened yet.** That is the first next step.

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

### Weak spots

- The free PeerJS server comes with no uptime promise. If it ever fails on game night, the fix is to run your own matchmaking server. `tests/peersrv.js` already is one. Host it on a free service, then open the game with `?peerhost=YOUR_HOST&peerport=443&peersecure=1`, or change the default in `peerOptions()` in `src/net.js`.
- There is no host migration. If the host closes their tab, the game pauses until they reopen it and choose Reopen room.
- Very locked-down networks, like some office or school wifi, can block the peer-to-peer connection.

## Decisions so far

- **Name and look:** "Hexhaven", with original art and icons, because Catan is a trademark. The rules are the standard base game.
- **One HTML file:** it works offline for local games and needs only static hosting.
- **Online model:** the host's browser is the referee and PeerJS (WebRTC) connects the players. This was chosen over Firebase or a game server: no backend, no cost, no accounts.
- **Hosting:** GitHub Pages, so updates go live with a push. Cloudflare was the runner-up. Netlify was ruled out because its free plan can pause sites when monthly credits run out, and a bug in 2026 left some free sites stuck paused.
- **Trading:** modeled on colonist.io. Get on top, give at the bottom next to your hand, and two exits: offer to players or trade with the bank.
- **Laptop first.** The phone layout comes later.

## Next steps, in order

1. **Play one real game** with friends on different networks. Confirm the public matchmaking server connects everyone.
2. **Confirm the player count.** Casey mentioned playing with 4 friends. If that is 5 people total, add the 5 to 6 player rules: the larger board, extra pieces and number tokens, and the special build phase between turns.
3. **Beginner boards and a pre-start shuffle routine** (planned as the next session):
   - the official beginner layout as a preset
   - the 10 most balanced boards as presets
   - a Shuffle board button in the lobby before anyone places
   - a fairness score for each board (pips per resource, 6 and 8 spacing, harbor access) so you can see why a board is good
4. **Bot difficulty:** Easy, Normal and Hard. Hard should plan around harbors and Longest Road.
5. **Game feel:** cards that fly from a hex to the player who got them, sounds for dice and building, and an optional turn timer for online games.
6. **Online extras:** quick chat or emotes, stats for each player at the end, and a backup matchmaking server.
7. **Phone layout.**
8. **Bigger additions:** new maps, more player counts.

To watch bot-only games, open Menu, then This computer, and set every seat to Bot.

## Prompt to start Claude Code

Paste this into Claude Code in VS Code with this folder open:

> Read CLAUDE.md and HANDOFF.md. Then help me publish this repo to GitHub as a public repository named hexhaven and turn on GitHub Pages from the /docs folder on main. When it is live, give me the link. After that we will start on the next steps in HANDOFF.md.
