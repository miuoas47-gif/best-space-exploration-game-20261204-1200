# best-space-exploration-game-20261204-1200

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/miuoas47-gif/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/miuoas47-gif/best-space-exploration-game-20261204-1200/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**Stellar Drift — Lost Artifacts of the Veil.** Explore three star systems, recover 6 lost artifacts, dodge asteroids and void mines, mind your fuel — and bring every artifact home to Solara.

## Run it

```sh
node main.ts
# then open out/index.html in a desktop browser
```

Or just open `index.html` directly in a browser — the game is a single self-contained file with no network calls and no dependencies. Node.js 22 or later is all `main.ts` needs.

## How to play

You are the pilot of a survey ship. Six ancient artifacts are scattered across three star systems — **Solara** (home), the **Veyl Nebula**, and the **Keth Abyss** — two per system.

- **WASD / arrow keys** — fly (thrust + steer, with real inertia)
- **Shift** — boost (burns extra fuel)
- **E** — warp through a gate, dock at a station, or survey a nearby planet (+150 pts)
- **P** — pause · **R** — restart

Fly into an artifact to recover it (+1000 pts). Grab golden fuel cells (+25 fuel) and survey planets for bonus points. Docking near a station slowly refuels and repairs your hull. When all 6 artifacts are aboard, fly back to **Home Station in Solara** and press **E** to complete the mission — faster finishes earn a bigger time bonus.

Watch out: asteroids and void mines damage your hull, and running out of fuel far from a station leaves you stranded. Hull 0 or an empty tank ends the run.

The star map in the top-right tracks planets, stations, warp gates, artifacts, and your ship. The universe layout is fixed and seeded, so every pilot flies the same chart.

## Screenshots

![Title screen](screenshots/screenshot-1-title.png)
![Gameplay](screenshots/screenshot-2-gameplay.png)
![Veyl Nebula](screenshots/screenshot-3-nebula.png)
![Victory](screenshots/screenshot-4-victory.png)

## Build

`main.ts` is the entrypoint: run with no arguments, it writes the complete game as `index.html` into the output directory (`MAKEFUN_OUTPUT_DIR`, default `./out`), exits 0, and produces byte-identical output on every run. The game itself is deterministic — same seeded universe, same layout, every load.

---

<sub>Entered on [make.fun](https://make.fun/?ref=6gvkzysc&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
