# Hexhaven

Build, trade and settle the island. A browser board game for 3 to 4 players: play against bots, pass one laptop around, or play online with friends on their own computers. No accounts, no ads, no installs.

**Play:** `https://<your-username>.github.io/hexhaven/` (after GitHub Pages is turned on; see HANDOFF.md)

## Playing online with friends

1. Open the game, choose **Host online**, and click **Copy invite link**.
2. Send the link to your friends. They open it, type a name, and join.
3. Click **Start game**. Empty seats are played by bots. Keep your tab open while you play.

## Developing

- Source lives in `src/`. `python3 build.py` produces the single page in `docs/index.html`.
- `node tests/sim.js 200` plays 200 bot games and checks the rules after every move.
- See `CLAUDE.md` for architecture and conventions, and `HANDOFF.md` for status and the roadmap.

## Credits

Online play uses [PeerJS](https://peerjs.com) (MIT License), included in `vendor/`.

Hexhaven is an unofficial fan project and is not affiliated with or endorsed by Catan GmbH.
