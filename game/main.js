// Brassroot Orchard Maze — 9 Gears, 4 Season Gates, 2 Sentries.
// Five hedge groves. Gather all nine brass gears, slip through season gates
// while their season lasts (the season turns every 12 seconds), dodge the
// two sentry beetles, and leave by the old orchard gate.
//
// Fixed timestep (1/60), seeded everything: no Math.random, no wall clock in
// the simulation. ?seed=N picks the orchard; ?shot=cover|title|late|win
// poses a deterministic frame for screenshots.

import { mulberry32 } from "./rng.js";
import { GROVES, SEASONS, SEASON_COLORS, DIRS, buildGrove, pathTo, edgeKey, key } from "./maze.js";

const W = 960;
const H = 640;
const TICK = 1 / 60;
const SEASON_TICKS = 12 * 60;
const TOTAL_GEARS = 9;

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") || 20261212) >>> 0;
const shot = params.get("shot") || "";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const minimap = document.getElementById("minimap");
const mctx = minimap.getContext("2d");
const el = (id) => document.getElementById(id);

const state = {
  mode: "title", // title | play | win
  groveIndex: 0,
  grove: null,
  player: { x: 0, y: 0, px: 0, py: 0, tx: 0, ty: 0, moveT: 1, face: 1 },
  checkpoint: { x: 0, y: 0 },
  sentries: [],
  gearsHeld: 0,
  ticks: 0,
  penaltyTicks: 0,
  steps: 0,
  acorns: 3,
  hintPath: null,
  hintTicks: 0,
  walkPath: [],
  explored: new Set(),
  message: "",
  messageTicks: 0,
  catches: 0,
  frozen: shot !== "",
};

function seasonNow() {
  return Math.floor(state.ticks / SEASON_TICKS) % 4;
}

function say(text) {
  state.message = text;
  state.messageTicks = 60 * 6;
  el("message").textContent = text;
}

function loadGrove(index, keepTotals = true) {
  state.groveIndex = index;
  state.grove = buildGrove(index, seed);
  const g = state.grove;
  state.player = { x: g.start.x, y: g.start.y, px: g.start.x, py: g.start.y, tx: g.start.x, ty: g.start.y, moveT: 1, face: 1 };
  state.checkpoint = { ...g.start };
  state.walkPath = [];
  state.hintPath = null;
  state.explored = new Set([key(g.start.x, g.start.y)]);
  const rng = mulberry32(g.rngState);
  state.sentries = g.sentryStarts.map((s) => ({
    x: s.x, y: s.y, px: s.x, py: s.y, tx: s.x, ty: s.y, moveT: 1,
    wait: 20 + Math.floor(rng() * 30), path: [], rng,
  }));
  if (!keepTotals) {
    state.gearsHeld = 0;
    state.ticks = 0;
    state.penaltyTicks = 0;
    state.steps = 0;
    state.acorns = 3;
    state.catches = 0;
  }
  markExplored();
}

function markExplored() {
  const g = state.grove;
  const p = state.player;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (x >= 0 && y >= 0 && x < g.cols && y < g.rows) state.explored.add(key(x, y));
    }
  }
}

function canStep(x, y, d) {
  const g = state.grove;
  if (g.cells[y][x].walls[d.wall]) return false;
  const gate = g.gates.get(edgeKey(x, y, d));
  if (gate !== undefined && gate !== seasonNow()) return false;
  return true;
}

function gearAt(x, y) {
  return state.grove.gears.find((g) => !g.taken && g.x === x && g.y === y);
}

function groveGearsLeft() {
  return state.grove.gears.filter((g) => !g.taken).length;
}

function startMove(nx, ny) {
  const p = state.player;
  p.tx = nx;
  p.ty = ny;
  p.moveT = 0;
  if (nx !== p.x) p.face = nx > p.x ? 1 : -1;
  state.steps++;
}

function arrive() {
  const g = state.grove;
  const p = state.player;
  p.x = p.tx;
  p.y = p.ty;
  p.px = p.x;
  p.py = p.y;
  markExplored();

  const gear = gearAt(p.x, p.y);
  if (gear) {
    gear.taken = true;
    state.gearsHeld++;
    if (state.gearsHeld >= TOTAL_GEARS) say("Nine gears! The old orchard gate will open now — head for the exit.");
    else if (groveGearsLeft() === 0) say(`Grove cleared of gears (${state.gearsHeld} / ${TOTAL_GEARS}). The way onward is open.`);
    else say(`Brass gear ${state.gearsHeld} of ${TOTAL_GEARS}. It hums against your ribs.`);
  }
  if (g.blossoms.some((b) => b.x === p.x && b.y === p.y)) {
    if (state.checkpoint.x !== p.x || state.checkpoint.y !== p.y) {
      state.checkpoint = { x: p.x, y: p.y };
      say("Blossom checkpoint. The beetles can only send you back this far.");
    }
  }
  const portalIdx = g.portals.findIndex((pt) => pt.x === p.x && pt.y === p.y);
  if (portalIdx >= 0 && g.portals.length === 2) {
    const other = g.portals[1 - portalIdx];
    p.x = other.x; p.y = other.y; p.px = other.x; p.py = other.y; p.tx = other.x; p.ty = other.y;
    state.walkPath = [];
    markExplored();
    say("The root portal folds the orchard in half. You pop out smelling of sap.");
  }
  if (p.x === g.exit.x && p.y === g.exit.y) {
    if (groveGearsLeft() > 0) {
      say(`The gate is gear-locked: ${groveGearsLeft()} gear${groveGearsLeft() > 1 ? "s" : ""} still hide in ${g.name}.`);
    } else if (state.groveIndex >= GROVES.length - 1) {
      state.mode = "win";
    } else {
      loadGrove(state.groveIndex + 1);
      say(`Grove ${state.groveIndex + 1}: ${state.grove.name}. ${state.grove.gears.length} gears, ${state.grove.gates.size} season gates, 2 sentries.`);
    }
  }
}

function tryStep(dx, dy) {
  const p = state.player;
  if (p.moveT < 1) return;
  const d = DIRS.find((dd) => dd.dx === dx && dd.dy === dy);
  if (!d) return;
  if (!canStep(p.x, p.y, d)) {
    const gate = state.grove.gates.get(edgeKey(p.x, p.y, d));
    if (gate !== undefined && !state.grove.cells[p.y][p.x].walls[d.wall]) {
      say(`A ${SEASONS[gate]} gate. It opens when ${SEASONS[gate]} comes round — now it is ${SEASONS[seasonNow()]}.`);
    }
    return;
  }
  state.walkPath = [];
  startMove(p.x + dx, p.y + dy);
}

function sentryTarget(s) {
  const g = state.grove;
  for (let tries = 0; tries < 12; tries++) {
    const x = Math.floor(s.rng() * g.cols);
    const y = Math.floor(s.rng() * g.rows);
    const path = pathTo(g, { x: s.x, y: s.y }, { x, y }, seasonNow());
    if (path && path.length >= 4) return path;
  }
  return [];
}

function caught() {
  state.catches++;
  state.penaltyTicks += 10 * 60;
  const c = state.checkpoint;
  const p = state.player;
  p.x = c.x; p.y = c.y; p.px = c.x; p.py = c.y; p.tx = c.x; p.ty = c.y; p.moveT = 1;
  state.walkPath = [];
  markExplored();
  say("Caught by a sentry beetle! +10 seconds, and back to your blossom you go.");
}

function useHint() {
  if (state.mode !== "play") return;
  if (state.acorns <= 0) {
    say("No acorns left. The orchard keeps its own counsel now.");
    return;
  }
  const g = state.grove;
  const targets = g.gears.filter((gr) => !gr.taken).map((gr) => ({ x: gr.x, y: gr.y }));
  if (targets.length === 0) targets.push({ ...g.exit });
  let best = null;
  for (const t of targets) {
    const path = pathTo(g, state.player, t, seasonNow());
    if (path && (!best || path.length < best.length)) best = path;
  }
  if (!best) {
    say("The acorn rolls in a circle: every route is season-locked right now. Wait for the turn.");
    return;
  }
  state.acorns--;
  state.hintPath = best;
  state.hintTicks = 60 * 6;
  say(`The acorn sprouts a dotted trail (${best.length} steps). ${state.acorns} acorn${state.acorns === 1 ? "" : "s"} left.`);
}

function update() {
  if (state.mode !== "play" || state.frozen) return;
  state.ticks++;
  if (state.hintTicks > 0 && --state.hintTicks === 0) state.hintPath = null;
  if (state.messageTicks > 0) state.messageTicks--;

  const p = state.player;
  if (p.moveT < 1) {
    p.moveT = Math.min(1, p.moveT + 1 / 9);
    p.px = p.x + (p.tx - p.x) * p.moveT;
    p.py = p.y + (p.ty - p.y) * p.moveT;
    if (p.moveT >= 1) arrive();
  } else if (state.walkPath.length > 0) {
    const next = state.walkPath[0];
    const d = DIRS.find((dd) => p.x + dd.dx === next.x && p.y + dd.dy === next.y);
    if (d && canStep(p.x, p.y, d)) {
      state.walkPath.shift();
      startMove(next.x, next.y);
    } else {
      state.walkPath = [];
    }
  }

  for (const s of state.sentries) {
    if (s.moveT < 1) {
      s.moveT = Math.min(1, s.moveT + 1 / state.grove.sentryTicks);
      s.px = s.x + (s.tx - s.x) * s.moveT;
      s.py = s.y + (s.ty - s.y) * s.moveT;
      if (s.moveT >= 1) { s.x = s.tx; s.y = s.ty; }
    } else if (s.path.length > 0) {
      const next = s.path.shift();
      const d = DIRS.find((dd) => s.x + dd.dx === next.x && s.y + dd.dy === next.y);
      if (d && canStep(s.x, s.y, d)) {
        s.tx = next.x; s.ty = next.y; s.moveT = 0;
      } else {
        s.path = [];
      }
    } else if (--s.wait <= 0) {
      s.path = sentryTarget(s);
      s.wait = 40 + Math.floor(s.rng() * 50);
    }
    if (Math.abs(s.px - p.px) < 0.55 && Math.abs(s.py - p.py) < 0.55) caught();
  }
}

// ------------------------------------------------------------------ drawing

function cellSize() {
  const g = state.grove;
  return Math.min((W - 56) / g.cols, (H - 96) / g.rows);
}

function origin() {
  const g = state.grove;
  const cs = cellSize();
  return { x: (W - cs * g.cols) / 2, y: 64 + (H - 96 - cs * g.rows) / 2, cs };
}

function drawGear(cx, cy, r, angle, bright) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = bright ? "#e8b64a" : "#b8862e";
  ctx.strokeStyle = "#7a5514";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x1 = Math.cos(a) * r * 0.78;
    const y1 = Math.sin(a) * r * 0.78;
    const x2 = Math.cos(a + 0.22) * r;
    const y2 = Math.sin(a + 0.22) * r;
    const x3 = Math.cos(a + 0.45) * r;
    const y3 = Math.sin(a + 0.45) * r;
    const x4 = Math.cos(a + 0.67) * r * 0.78;
    const y4 = Math.sin(a + 0.67) * r * 0.78;
    if (i === 0) ctx.moveTo(x1, y1); else ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = "#f6ecd7";
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawGrove() {
  const g = state.grove;
  const { x: ox, y: oy, cs } = origin();
  const season = seasonNow();

  // Orchard floor: mown cream paths with a checker of pale grass.
  ctx.fillStyle = "#e9dcba";
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < g.rows; y++) {
    for (let x = 0; x < g.cols; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#f3e7c9" : "#ecdcb6";
      ctx.fillRect(ox + x * cs, oy + y * cs, cs, cs);
    }
  }
  // Explored tint.
  ctx.fillStyle = "rgba(184,134,46,0.10)";
  for (const k of state.explored) {
    const [x, y] = k.split(",").map(Number);
    ctx.fillRect(ox + x * cs, oy + y * cs, cs, cs);
  }

  // Hint trail.
  if (state.hintPath) {
    ctx.fillStyle = "#b0522a";
    for (const step of state.hintPath) {
      ctx.beginPath();
      ctx.arc(ox + (step.x + 0.5) * cs, oy + (step.y + 0.5) * cs, Math.max(2.5, cs * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Blossom checkpoints.
  for (const b of g.blossoms) {
    const cx = ox + (b.x + 0.5) * cs;
    const cy = oy + (b.y + 0.5) * cs;
    const active = state.checkpoint.x === b.x && state.checkpoint.y === b.y;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * cs * 0.16, cy + Math.sin(a) * cs * 0.16, cs * 0.13, 0, Math.PI * 2);
      ctx.fillStyle = active ? "#e2799f" : "#efc3d4";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, cs * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = "#e0aa3e";
    ctx.fill();
  }

  // Root portals.
  for (const pt of g.portals) {
    const cx = ox + (pt.x + 0.5) * cs;
    const cy = oy + (pt.y + 0.5) * cs;
    for (let ring = 3; ring >= 1; ring--) {
      ctx.beginPath();
      ctx.arc(cx, cy, cs * 0.13 * ring, state.ticks * 0.02 * ring, state.ticks * 0.02 * ring + Math.PI * 1.5);
      ctx.strokeStyle = ring % 2 ? "#6e4a1f" : "#b8862e";
      ctx.lineWidth = Math.max(2, cs * 0.07);
      ctx.stroke();
    }
  }

  // Exit gate.
  {
    const cx = ox + (g.exit.x + 0.5) * cs;
    const cy = oy + (g.exit.y + 0.5) * cs;
    const open = groveGearsLeft() === 0;
    ctx.strokeStyle = open ? "#b8862e" : "#8a7a55";
    ctx.lineWidth = Math.max(3, cs * 0.12);
    ctx.beginPath();
    ctx.arc(cx, cy + cs * 0.28, cs * 0.34, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - cs * 0.34, cy + cs * 0.28);
    ctx.lineTo(cx - cs * 0.34, cy + cs * 0.42);
    ctx.moveTo(cx + cs * 0.34, cy + cs * 0.28);
    ctx.lineTo(cx + cs * 0.34, cy + cs * 0.42);
    ctx.stroke();
    drawGear(cx, cy - cs * 0.06, cs * 0.2, state.ticks * 0.01, open);
    if (!open) {
      ctx.fillStyle = "#8a7a55";
      ctx.font = `bold ${Math.max(11, cs * 0.34)}px Georgia, serif`;
      ctx.textAlign = "center";
      ctx.fillText(String(groveGearsLeft()), cx, cy + cs * 0.42);
    }
  }

  // Gears.
  for (const gear of g.gears) {
    if (gear.taken) continue;
    const cx = ox + (gear.x + 0.5) * cs;
    const cy = oy + (gear.y + 0.5) * cs + Math.sin(state.ticks * 0.06 + gear.x) * 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy + cs * 0.3, cs * 0.24, cs * 0.07, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(90,70,30,0.25)";
    ctx.fill();
    drawGear(cx, cy, cs * 0.3, state.ticks * 0.015 + gear.y, true);
  }

  // Hedges.
  ctx.lineCap = "round";
  const hedge = (x1, y1, x2, y2) => {
    ctx.strokeStyle = "#42531f";
    ctx.lineWidth = Math.max(5, cs * 0.24);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = "#5c6b35";
    ctx.lineWidth = Math.max(3, cs * 0.15);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = "rgba(150,170,90,0.8)";
    ctx.lineWidth = Math.max(1.4, cs * 0.05);
    ctx.beginPath(); ctx.moveTo(x1, y1 - cs * 0.04); ctx.lineTo(x2, y2 - cs * 0.04); ctx.stroke();
  };
  for (let y = 0; y < g.rows; y++) {
    for (let x = 0; x < g.cols; x++) {
      const cell = g.cells[y][x];
      const px = ox + x * cs;
      const py = oy + y * cs;
      if (cell.walls.n) hedge(px, py, px + cs, py);
      if (cell.walls.w) hedge(px, py, px, py + cs);
      if (x === g.cols - 1 && cell.walls.e) hedge(px + cs, py, px + cs, py + cs);
      if (y === g.rows - 1 && cell.walls.s) hedge(px, py + cs, px + cs, py + cs);
    }
  }

  // Season gates drawn over their passage.
  for (const [ek, gateSeason] of g.gates) {
    const [a, b] = ek.split("|").map((s) => s.split(",").map(Number));
    const mx = ox + ((a[0] + b[0]) / 2 + 0.5) * cs;
    const my = oy + ((a[1] + b[1]) / 2 + 0.5) * cs;
    const vertical = a[0] !== b[0];
    const open = gateSeason === season;
    ctx.save();
    ctx.translate(mx, my);
    if (!vertical) ctx.rotate(Math.PI / 2);
    ctx.globalAlpha = open ? 0.35 : 1;
    ctx.fillStyle = SEASON_COLORS[gateSeason];
    const gw = cs * 0.16;
    const gh = cs * 0.92;
    ctx.fillRect(-gw / 2, -gh / 2, gw, gh);
    ctx.strokeStyle = "#3e4c22";
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-gw / 2, -gh / 2, gw, gh);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-gw / 2, i * gh * 0.28);
      ctx.lineTo(gw / 2, i * gh * 0.28);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = open ? "rgba(62,76,34,0.75)" : "#33301f";
    ctx.font = `bold ${Math.max(10, cs * 0.3)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(SEASONS[gateSeason][0], mx + (vertical ? 0 : cs * 0.3), my + (vertical ? -cs * 0.34 : 0));
  }
  ctx.textBaseline = "alphabetic";

  // Sentry beetles.
  for (const s of state.sentries) {
    const cx = ox + (s.px + 0.5) * cs;
    const cy = oy + (s.py + 0.5) * cs;
    const wiggle = Math.sin(state.ticks * 0.35 + s.x) * cs * 0.03;
    ctx.strokeStyle = "#33241a";
    ctx.lineWidth = Math.max(1.6, cs * 0.05);
    for (const side of [-1, 1]) {
      for (let leg = 0; leg < 3; leg++) {
        ctx.beginPath();
        ctx.moveTo(cx + side * cs * 0.16, cy + (leg - 1) * cs * 0.14);
        ctx.lineTo(cx + side * cs * 0.34, cy + (leg - 1) * cs * 0.2 + wiggle * side);
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy, cs * 0.24, cs * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#4a3421";
    ctx.fill();
    ctx.strokeStyle = "#2c1d10";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - cs * 0.3);
    ctx.lineTo(cx, cy + cs * 0.3);
    ctx.strokeStyle = "#b8862e";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - cs * 0.34, cs * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = "#33241a";
    ctx.fill();
    ctx.fillStyle = "#e8b64a";
    ctx.beginPath(); ctx.arc(cx - cs * 0.05, cy - cs * 0.36, cs * 0.035, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + cs * 0.05, cy - cs * 0.36, cs * 0.035, 0, Math.PI * 2); ctx.fill();
  }

  // The gardener.
  {
    const p = state.player;
    const cx = ox + (p.px + 0.5) * cs;
    const bob = p.moveT < 1 ? Math.abs(Math.sin(p.moveT * Math.PI)) * cs * 0.06 : 0;
    const cy = oy + (p.py + 0.5) * cs - bob;
    ctx.beginPath();
    ctx.ellipse(cx, cy + cs * 0.34 + bob, cs * 0.22, cs * 0.07, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(90,70,30,0.3)";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + cs * 0.12, cs * 0.2, cs * 0.26, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#b0522a";
    ctx.fill();
    ctx.strokeStyle = "#7c3517";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - cs * 0.16, cs * 0.17, 0, Math.PI * 2);
    ctx.fillStyle = "#f0c8a0";
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy - cs * 0.26, cs * 0.3, cs * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#d9a62e";
    ctx.fill();
    ctx.strokeStyle = "#8a6414";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - cs * 0.28, cs * 0.16, Math.PI, 0);
    ctx.fillStyle = "#e8b64a";
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#33301f";
    ctx.beginPath(); ctx.arc(cx + p.face * cs * 0.06, cy - cs * 0.15, cs * 0.03, 0, Math.PI * 2); ctx.fill();
  }

  // Header ribbon.
  ctx.fillStyle = "rgba(62,76,34,0.94)";
  ctx.fillRect(0, 0, W, 52);
  ctx.fillStyle = "#f6ecd7";
  ctx.font = "bold 24px Georgia, serif";
  ctx.textAlign = "left";
  ctx.fillText(`Grove ${state.groveIndex + 1} — ${g.name}`, 22, 35);
  ctx.textAlign = "right";
  ctx.font = "19px Georgia, serif";
  ctx.fillStyle = SEASON_COLORS[season];
  ctx.fillText(`${SEASONS[season]}  ·  gears ${state.gearsHeld}/${TOTAL_GEARS}`, W - 22, 35);
  ctx.textAlign = "left";
}

function drawMinimap() {
  const g = state.grove;
  const mw = minimap.width;
  const mh = minimap.height;
  const cs = Math.min(mw / g.cols, mh / g.rows);
  const ox = (mw - cs * g.cols) / 2;
  const oy = (mh - cs * g.rows) / 2;
  mctx.fillStyle = "#e7d9b8";
  mctx.fillRect(0, 0, mw, mh);
  for (let y = 0; y < g.rows; y++) {
    for (let x = 0; x < g.cols; x++) {
      if (!state.explored.has(key(x, y))) continue;
      mctx.fillStyle = "#f6ecd7";
      mctx.fillRect(ox + x * cs, oy + y * cs, cs, cs);
      mctx.strokeStyle = "#5c6b35";
      mctx.lineWidth = 1.4;
      const cell = g.cells[y][x];
      mctx.beginPath();
      if (cell.walls.n) { mctx.moveTo(ox + x * cs, oy + y * cs); mctx.lineTo(ox + (x + 1) * cs, oy + y * cs); }
      if (cell.walls.w) { mctx.moveTo(ox + x * cs, oy + y * cs); mctx.lineTo(ox + x * cs, oy + (y + 1) * cs); }
      if (cell.walls.e) { mctx.moveTo(ox + (x + 1) * cs, oy + y * cs); mctx.lineTo(ox + (x + 1) * cs, oy + (y + 1) * cs); }
      if (cell.walls.s) { mctx.moveTo(ox + x * cs, oy + (y + 1) * cs); mctx.lineTo(ox + (x + 1) * cs, oy + (y + 1) * cs); }
      mctx.stroke();
    }
  }
  for (const gear of g.gears) {
    if (gear.taken || !state.explored.has(key(gear.x, gear.y))) continue;
    mctx.fillStyle = "#b8862e";
    mctx.beginPath();
    mctx.arc(ox + (gear.x + 0.5) * cs, oy + (gear.y + 0.5) * cs, Math.max(2, cs * 0.28), 0, Math.PI * 2);
    mctx.fill();
  }
  mctx.fillStyle = "#b0522a";
  mctx.beginPath();
  mctx.arc(ox + (state.player.px + 0.5) * cs, oy + (state.player.py + 0.5) * cs, Math.max(2.4, cs * 0.34), 0, Math.PI * 2);
  mctx.fill();
  mctx.strokeStyle = "#f6ecd7";
  mctx.lineWidth = 1.2;
  mctx.stroke();
}

function fmtTime(ticks) {
  const total = Math.floor(ticks / 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function drawHud() {
  const season = seasonNow();
  el("st-time").textContent = fmtTime(state.ticks + state.penaltyTicks);
  el("st-steps").textContent = String(state.steps);
  el("st-gears").textContent = `${state.gearsHeld} / ${TOTAL_GEARS}`;
  el("st-season").textContent = SEASONS[season];
  el("st-season").style.color = SEASON_COLORS[season];
  el("st-grove").textContent = `${state.groveIndex + 1} / ${GROVES.length}`;
  el("st-acorns").textContent = String(state.acorns);
  const into = (state.ticks % SEASON_TICKS) / SEASON_TICKS;
  el("seasonfill").style.width = `${Math.round(into * 100)}%`;
  const left = Math.ceil((SEASON_TICKS - (state.ticks % SEASON_TICKS)) / 60);
  el("seasonnote").textContent =
    `${SEASONS[season]} gates stand open. ${SEASONS[(season + 1) % 4]} turns in ${left}s.`;
  const total = state.grove.cols * state.grove.rows;
  el("st-explored").textContent = `${Math.round((state.explored.size / total) * 100)}%`;
}

function panel(x, y, w, h) {
  ctx.fillStyle = "rgba(246,236,215,0.96)";
  ctx.strokeStyle = "#3e4c22";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#b8862e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x + 8, y + 8, w - 16, h - 16, 12);
  ctx.stroke();
}

function drawTitle() {
  drawGrove();
  ctx.fillStyle = "rgba(46,58,22,0.45)";
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 330, 92, 660, 456);
  ctx.textAlign = "center";
  drawGear(W / 2 - 238, 168, 30, 0.4, true);
  drawGear(W / 2 + 238, 168, 30, -0.4, true);
  ctx.fillStyle = "#3e4c22";
  ctx.font = "bold 52px Georgia, serif";
  ctx.fillText("Brassroot Orchard", W / 2, 162);
  ctx.font = "bold 52px Georgia, serif";
  ctx.fillText("Maze", W / 2, 218);
  ctx.fillStyle = "#b0522a";
  ctx.font = "italic 23px Georgia, serif";
  ctx.fillText("9 gears · 4 season gates · 2 sentries · 5 groves", W / 2, 258);
  ctx.fillStyle = "#33301f";
  ctx.font = "19px Georgia, serif";
  const lines = [
    "The orchard clockwork has scattered nine brass gears",
    "through five hedge groves. Gather them all to open",
    "the old gate — but season gates only yield in their",
    "own season, and it turns every 12 seconds.",
    "",
    "Two sentry beetles patrol each grove. A touch costs",
    "+10 seconds and sends you to your last blossom.",
    "Root portals fold the orchard; three acorn hints",
    "will sprout a trail when you are truly lost.",
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 302 + i * 25));
  ctx.fillStyle = "#5c6b35";
  ctx.font = "bold 22px Georgia, serif";
  ctx.fillText("Press Enter or click to begin", W / 2, 522);
  ctx.textAlign = "left";
}

function drawWin() {
  drawGrove();
  ctx.fillStyle = "rgba(46,58,22,0.45)";
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 300, 130, 600, 380);
  ctx.textAlign = "center";
  for (let i = 0; i < 9; i++) {
    drawGear(W / 2 - 200 + i * 50, 196, 19, i * 0.35, true);
  }
  ctx.fillStyle = "#3e4c22";
  ctx.font = "bold 46px Georgia, serif";
  ctx.fillText("The Gate Swings Open", W / 2, 272);
  ctx.fillStyle = "#b0522a";
  ctx.font = "italic 21px Georgia, serif";
  ctx.fillText("All nine gears turn together. The orchard exhales.", W / 2, 308);
  ctx.fillStyle = "#33301f";
  ctx.font = "22px Georgia, serif";
  ctx.fillText(`Time  ${fmtTime(state.ticks + state.penaltyTicks)}`, W / 2, 362);
  ctx.fillText(`Steps  ${state.steps}      Beetle catches  ${state.catches}`, W / 2, 398);
  ctx.fillText(`Acorns unspent  ${state.acorns} of 3`, W / 2, 434);
  ctx.fillStyle = "#5c6b35";
  ctx.font = "bold 21px Georgia, serif";
  ctx.fillText("Press Enter to walk the orchard again", W / 2, 482);
  ctx.textAlign = "left";
}

function draw() {
  if (state.mode === "title") drawTitle();
  else if (state.mode === "win") drawWin();
  else drawGrove();
  drawMinimap();
  drawHud();
}

// -------------------------------------------------------------------- input

function begin() {
  if (state.mode === "title" || state.mode === "win") {
    loadGrove(0, false);
    state.mode = "play";
    say("Grove 1: Sapling Rows. One gear hides here; Spring gates are open.");
  }
}

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
};

addEventListener("keydown", (event) => {
  if (event.code === "Enter" || event.code === "Space") {
    if (state.mode !== "play") { begin(); event.preventDefault(); }
    return;
  }
  if (state.mode !== "play") return;
  const dir = KEY_DIRS[event.code];
  if (dir) {
    tryStep(dir[0], dir[1]);
    event.preventDefault();
  } else if (event.code === "KeyH") {
    useHint();
  } else if (event.code === "KeyR") {
    restartGrove();
  }
});

function restartGrove() {
  if (state.mode !== "play") return;
  const heldBefore = state.gearsHeld - state.grove.gears.filter((g) => g.taken).length;
  const index = state.groveIndex;
  loadGrove(index);
  state.gearsHeld = heldBefore;
  say(`${state.grove.name}, from the top. The hedges pretend not to know you.`);
}

canvas.addEventListener("click", (event) => {
  if (state.mode !== "play") { begin(); return; }
  const rect = canvas.getBoundingClientRect();
  const mx = ((event.clientX - rect.left) / rect.width) * W;
  const my = ((event.clientY - rect.top) / rect.height) * H;
  const { x: ox, y: oy, cs } = origin();
  const cx = Math.floor((mx - ox) / cs);
  const cy = Math.floor((my - oy) / cs);
  const g = state.grove;
  if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return;
  const from = { x: state.player.tx, y: state.player.ty };
  const path = pathTo(g, from, { x: cx, y: cy }, seasonNow());
  if (path && path.length > 0) {
    state.walkPath = path;
  } else if (cx !== from.x || cy !== from.y) {
    say("No open route there this season. The hedges are patient; so must you be.");
  }
});

el("btn-hint").addEventListener("click", useHint);
el("btn-restart").addEventListener("click", restartGrove);

// ------------------------------------------------------- deterministic poses

function poseShot() {
  if (shot === "cover" || shot === "title") {
    loadGrove(0, false);
    state.mode = "title";
    state.ticks = 60 * 3;
    return;
  }
  if (shot === "late") {
    loadGrove(3, false);
    state.mode = "play";
    state.gearsHeld = 7;
    state.grove.gears[0].taken = true;
    state.ticks = SEASON_TICKS * 1 + 60 * 5; // Summer, mid-turn
    state.steps = 412;
    state.acorns = 1;
    const g = state.grove;
    const mid = { x: Math.floor(g.cols / 2), y: Math.floor(g.rows / 2) };
    state.player.x = mid.x; state.player.y = mid.y;
    state.player.px = mid.x; state.player.py = mid.y;
    state.player.tx = mid.x; state.player.ty = mid.y;
    state.checkpoint = { ...g.blossoms[0] };
    for (let y = 0; y < g.rows; y++) {
      for (let x = 0; x < g.cols; x++) {
        if (Math.abs(x - mid.x) + Math.abs(y - mid.y) <= 9) state.explored.add(key(x, y));
      }
    }
    const target = g.gears.find((gr) => !gr.taken);
    state.hintPath = pathTo(g, mid, target, seasonNow()) || pathTo(g, mid, target);
    state.hintTicks = 9999;
    say("Brassroot Deep. Seven gears down, Summer gates open, beetles astir.");
    return;
  }
  if (shot === "win") {
    loadGrove(4, false);
    state.mode = "win";
    state.gearsHeld = TOTAL_GEARS;
    for (const gear of state.grove.gears) gear.taken = true;
    state.ticks = 60 * 754;
    state.steps = 689;
    state.catches = 2;
    state.acorns = 1;
    const g = state.grove;
    for (let y = 0; y < g.rows; y++) {
      for (let x = 0; x < g.cols; x++) state.explored.add(key(x, y));
    }
    return;
  }
  loadGrove(0, false);
  state.mode = "title";
}

poseShot();
draw();

// Fixed-timestep loop: simulation advances in exact 1/60 steps, however the
// display refreshes. The accumulator uses the frame timestamp only to count
// steps; nothing inside the simulation reads a clock.
let last = null;
let acc = 0;
function frame(now) {
  if (last === null) last = now;
  acc += Math.min(0.25, (now - last) / 1000);
  last = now;
  while (acc >= TICK) {
    update();
    acc -= TICK;
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
