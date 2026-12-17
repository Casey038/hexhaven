# Hexhaven

Build, trade and settle the island. A browser board game for 3 to 6 players: play against bots, pass one laptop around, or play online with friends on their own computers. Games with 5 or 6 players use a bigger island and a short build phase between turns. No accounts, no ads, no installs.

**Play:** https://casey038.github.io/hexhaven/

## Playing online with friends

1. Open the game, choose **Host online**, pick the number of players, and click **Copy invite link**.
2. Send the link to your friends. They open it, type a name, and join.
3. Click **Start game**. Empty seats are played by bots. Keep your tab open while you play.

If a friend cannot connect, the game tells them after about 20 seconds. That usually means their network blocks direct connections between browsers (some work or school wifi, VPNs and phone hotspots). Trying another network usually works; see HANDOFF.md for the permanent fix, a relay server.

## Developing

- Source lives in `src/`. `python3 build.py` produces the single page in `docs/index.html`.
- `node tests/sim.js 200` plays 200 bot games (3 to 6 players) and checks the rules after every move.
- See `CLAUDE.md` for architecture and conventions, and `HANDOFF.md` for status and the roadmap.

## Credits

Online play uses [PeerJS](https://peerjs.com) (MIT License), included in `vendor/`.

Hexhaven is an unofficial fan project and is not affiliated with or endorsed by Catan GmbH.
