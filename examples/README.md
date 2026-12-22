# Examples

Two minimal games that follow the Axis Arcade integration standard. They load the SDK and the
official components from the site (`/sdk/v1/...`), so open them through a local copy of the site
or zip them and upload them with the MCP server.

| Folder | Shows |
|---|---|
| `single-leaderboard/` | GameSDK basics (init / ready / gameStart / gameOver, pause, mute, ads between rounds) and **automatic leaderboards**: `GameSDK.leaderboard.auto()` + `gameOver({ score })` + the official in-game board `/sdk/v1/lb.js` |
| `multiplayer-lobby/` | Two-player game on the **official multiplayer lobby** `/sdk/v1/lobby.js` (quick match, private rooms, invite links, start handshake, rematch) and `MPSync.state` from `/sdk/v1/mpsync.js` (host simulates, guest interpolates) |

Each folder has a `meta.json` with store texts written to the content standard (plain game name,
facts-only description, one step per line, lowercase tags, faithful English + Chinese).

Try one with an AI tool connected to the MCP server:

> Zip `examples/single-leaderboard`, validate it, create a game called "My Star Catcher", upload it and show me the review status.
