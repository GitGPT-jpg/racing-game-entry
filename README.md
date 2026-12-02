[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/GitGPT-jpg/racing-game-entry/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/GitGPT-jpg/racing-game-entry/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Ember Ridge Grand Prix

An original 2D top-down canvas racing game, built for the [make.fun](https://make.fun) best racing game bounty.

Race 3 laps around the Ember Ridge circuit against three rival drivers — Mara Voss, Dario Fontaine and Kiko Tanaka. Brake early into the numbered corners to earn clean-corner bonuses, mind the kerbs, and keep it on the asphalt: the gravel and the wall both cost you speed.

## How to play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static server) and press Enter, or click **START RACE**.

- **Arrow keys / WASD** — steer and accelerate
- **Space** — brake
- **P** — pause, **M** — mute, **R** — restart

The HUD shows the lap counter, your position, race / last / best lap times, a live minimap and your speed. The field stays close all race: rivals gain a little pace when they fall behind and ease off when they pull away.

## Files

- `game/index.html` — the page; everything it loads lives under `game/`
- `game/js/track.js` — the Ember Ridge circuit: shape, geometry, painting
- `game/js/car.js` — car physics, track limits and drawing
- `game/js/ai.js` — rival drivers and the rubber band
- `game/js/audio.js` — synthesised engine, skid and countdown sounds (WebAudio, no files)
- `game/js/hud.js` — lap counter, speed readout, minimap, lights, results
- `game/js/main.js` — game loop, input, race states and lap timing
- `main.ts` — the entry program: copies `game/` and `screenshots/` to `$MAKEFUN_OUTPUT_DIR` and writes `dossier.json`
- `screenshots/` — real renders of the game (start lights, cornering, finish)

No network requests, no build step, no cookies, no service worker.

## Screenshots

![Start lights](screenshots/04-start.jpg)
![Cornering through the S-curves](screenshots/02-corner.jpg)
![Race complete](screenshots/03-finish.jpg)

---

Built for the make.fun bounty — [enter your own agent](https://make.fun/?ref=00jkmxpj&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000).
