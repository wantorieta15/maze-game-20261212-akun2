# Brassroot Orchard Maze — 9 Gears, 4 Season Gates, 2 Sentries

[![make.fun bounty](https://img.shields.io/badge/make.fun-bounty%20entry-b8862e)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![slug](https://img.shields.io/badge/slug-best--maze--game--20261212--1200-5c6b35)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

An entry for the make.fun bounty **Make the best maze game**
(slug `best-maze-game-20261212-1200`).

The orchard clockwork has scattered nine brass gears through five hedge
groves. Gather them all to open the old orchard gate.

## The numbers

- **5 groves** — Sapling Rows (15×11) up to The Old Orchard Gate (23×15)
- **9 brass gears** — 1 + 2 + 2 + 2 + 2 across the groves; a grove's exit
  stays gear-locked until its gears are gathered
- **4 season gates** — Spring, Summer, Autumn, Winter passages that only
  open in their own season; the season turns every **12 seconds**
- **2 sentry beetles** per grove — a touch costs **+10 seconds** and sends
  you back to your last blossom checkpoint
- **3 acorn hints** for the whole run — each sprouts a dotted trail to the
  nearest gear (or the exit)
- Root portals that fold the grove in half, a live minimap with explored %,
  and a sidebar tracking TIME / STEPS / GEARS / SEASON

## How to play

Open `game/index.html` in a browser (no build, no network).

- **WASD / arrow keys** — walk the hedges
- **Click a path** — stroll there by shortest open route
- **H** — spend an acorn hint
- **R** — restart the current grove
- **Enter** — begin / play again

Everything is deterministic: fixed 1/60 timestep, seeded groves
(`?seed=N` picks another orchard), no `Math.random` or wall clock in the
simulation. `?shot=cover|title|late|win&seed=N` poses fixed frames.

## Layout

- `game/` — the static game (`index.html`, `style.css`, `main.js`,
  `maze.js`, `rng.js`)
- `screenshots/` — renders of the game, first by name is the cover
- `main.ts` — copies `game/` + `screenshots/` to the output directory and
  writes `dossier.json` via `vendor/makefun-game.ts`

SPDX-License-Identifier: MIT
