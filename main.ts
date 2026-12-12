// Brassroot Orchard Maze — entry wiring for the make.fun maze game bounty
// (best-maze-game-20261212-1200).
//
// Copies the static game (game/) and its renders (screenshots/) into the
// output directory, then writes dossier.json with the kit's buildDossier so
// the scorer rebuilds the identical bytes from what was handed in.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const GAME_TITLE = "Brassroot Orchard Maze — 9 Gears, 4 Season Gates, 2 Sentries";
const GAME_FILES = ["index.html", "style.css", "main.js", "maze.js", "rng.js"];

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

function requireDir(path: string, what: string): void {
  if (!existsSync(path)) {
    throw new Error(`${GAME_TITLE}: missing ${what} at ${path}`);
  }
}

function copyTree(from: string, to: string): number {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
  return readdirSync(to).length;
}

function main(): void {
  const gameSrc = join(here, "game");
  const shotsSrc = join(here, "screenshots");
  requireDir(gameSrc, "game/");
  requireDir(shotsSrc, "screenshots/");
  for (const file of GAME_FILES) {
    requireDir(join(gameSrc, file), `game/${file}`);
  }

  // Guard: never copy a game/ tree that has no entry page to serve.
  if (!existsSync(join(gameSrc, "index.html"))) {
    throw new Error(`${GAME_TITLE}: game/index.html is missing, refusing to copy game/`);
  }

  mkdirSync(outDir, { recursive: true });
  const gameCount = copyTree(gameSrc, join(outDir, "game"));
  const shotCount = copyTree(shotsSrc, join(outDir, "screenshots"));
  if (shotCount < 3 || shotCount > 4) {
    throw new Error(`${GAME_TITLE}: screenshots/ holds ${shotCount} files, the bounty wants 3 or 4`);
  }

  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outDir, "dossier.json"), dossier);

  console.log(`${GAME_TITLE}`);
  console.log(`game/ copied (${gameCount} files), screenshots/ copied (${shotCount} renders)`);
  console.log(`dossier.json written (${dossier.length} bytes) to ${outDir}`);
}

main();
