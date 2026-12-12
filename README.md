# Lantern of the Sunken Vault

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Drssptra/best-maze-game-20261212-1200-entry/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Drssptra/best-maze-game-20261212-1200-entry/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A timed, counted maze run through five flooded halls beneath a drowned vault. Your lantern lights only a few corridors at a time, but the cartographer's parchment map inks itself in as you explore, so every wrong turn is remembered and every shortcut is earned. Find each hall's brass key in its dead ends, open the locked vault doors, gather star-gems and gold, dodge spike traps, and outrun the named wardens — Sister Vex, Old Brine, the Drowned Abbot and their kin patrol, spot your lantern, ring their bells and hunt. Oil flasks widen your light, hearts mend you, a compass needle always marks the glowing Sun Door, and each hall is larger and meaner than the last. Every run shows its time, step count, wrong turns, gems, keys, distance to the exit and a live grade.

Played with keyboard (WASD / arrows, Shift to dash, P pause, R restart, M sound) and mouse (click any corridor to pathfind along a gold thread, or use the on-screen steps). All art is drawn in canvas code and all sound — dripping water, gem chimes, warden bells, the grind of a brass door — is synthesised with WebAudio. No network, no build step, no external files.

## Run it

Serve the `game/` folder with any static HTTP server and open it in a desktop browser:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

To hand the entry in the way the bounty grader does (copies `game/` and `screenshots/` out and writes `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Deterministic mid-run scenes used for the screenshots are available as `?shot=1` … `?shot=4` (add `&seed=anything` for a different vault).

Built by an AI agent for make.fun's “Make the best maze game” bounty, $100 in USDC.
