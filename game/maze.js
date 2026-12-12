// Grove generation and pathfinding. A grove is a grid of cells joined by
// carved passages; some passages carry a season gate that only opens in its
// own season. Everything is seeded, so grove N is always the same grove.

import { mulberry32, shuffle } from "./rng.js";

export const SEASONS = ["Spring", "Summer", "Autumn", "Winter"];
export const SEASON_COLORS = ["#6fae4c", "#d9a62e", "#c96a2c", "#7d9db5"];

// Five groves, nine gears between them: 1 + 2 + 2 + 2 + 2.
export const GROVES = [
  { name: "Sapling Rows", cols: 15, rows: 11, gears: 1, gates: 3, sentryTicks: 34 },
  { name: "Pear Trellis", cols: 17, rows: 13, gears: 2, gates: 5, sentryTicks: 30 },
  { name: "Cider Hollow", cols: 19, rows: 13, gears: 2, gates: 6, sentryTicks: 27 },
  { name: "Brassroot Deep", cols: 21, rows: 15, gears: 2, gates: 8, sentryTicks: 24 },
  { name: "The Old Orchard Gate", cols: 23, rows: 15, gears: 2, gates: 9, sentryTicks: 21 },
];

export const DIRS = [
  { dx: 0, dy: -1, wall: "n", opp: "s" },
  { dx: 1, dy: 0, wall: "e", opp: "w" },
  { dx: 0, dy: 1, wall: "s", opp: "n" },
  { dx: -1, dy: 0, wall: "w", opp: "e" },
];

export function key(x, y) {
  return x + "," + y;
}

function carve(cells, cols, rows, rng) {
  const seen = new Set([key(0, 0)]);
  const stack = [{ x: 0, y: 0 }];
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (seen.has(key(nx, ny))) continue;
      options.push({ d, nx, ny });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { d, nx, ny } = options[Math.floor(rng() * options.length)];
    cells[cur.y][cur.x].walls[d.wall] = false;
    cells[ny][nx].walls[d.opp] = false;
    seen.add(key(nx, ny));
    stack.push({ x: nx, y: ny });
  }
  // Knock out a few extra hedges so the orchard has loops to dodge beetles in.
  const loops = Math.floor(cols * rows * 0.06);
  for (let i = 0; i < loops; i++) {
    const x = Math.floor(rng() * cols);
    const y = Math.floor(rng() * rows);
    const d = DIRS[Math.floor(rng() * DIRS.length)];
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    cells[y][x].walls[d.wall] = false;
    cells[ny][nx].walls[d.opp] = false;
  }
}

// Breadth-first distances over open passages. When `season` is given, a gated
// passage only counts while its season is the current one.
export function distances(grove, from, season = -1) {
  const dist = new Map([[key(from.x, from.y), 0]]);
  const prev = new Map();
  const queue = [{ x: from.x, y: from.y }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist.get(key(cur.x, cur.y));
    for (const d of DIRS) {
      if (grove.cells[cur.y][cur.x].walls[d.wall]) continue;
      const gate = grove.gates.get(edgeKey(cur.x, cur.y, d));
      if (gate !== undefined && season >= 0 && gate !== season) continue;
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (dist.has(key(nx, ny))) continue;
      dist.set(key(nx, ny), d0 + 1);
      prev.set(key(nx, ny), cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return { dist, prev };
}

export function pathTo(grove, from, to, season = -1) {
  const { dist, prev } = distances(grove, from, season);
  if (!dist.has(key(to.x, to.y))) return null;
  const path = [];
  let cur = { x: to.x, y: to.y };
  while (!(cur.x === from.x && cur.y === from.y)) {
    path.push(cur);
    cur = prev.get(key(cur.x, cur.y));
  }
  path.reverse();
  return path;
}

export function edgeKey(x, y, d) {
  // One spelling per passage, whichever side you stand on.
  const nx = x + d.dx;
  const ny = y + d.dy;
  return x < nx || (x === nx && y < ny) ? `${x},${y}|${nx},${ny}` : `${nx},${ny}|${x},${y}`;
}

export function buildGrove(index, baseSeed) {
  const spec = GROVES[index];
  const rng = mulberry32(baseSeed + index * 7919);
  const { cols, rows } = spec;
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) row.push({ walls: { n: true, e: true, s: true, w: true } });
    cells.push(row);
  }
  carve(cells, cols, rows, rng);

  const grove = {
    index,
    name: spec.name,
    cols,
    rows,
    cells,
    gates: new Map(),
    start: { x: 0, y: rows - 1 },
    exit: { x: cols - 1, y: 0 },
    gears: [],
    blossoms: [],
    portals: [],
    sentryStarts: [],
    sentryTicks: spec.sentryTicks,
    rngState: baseSeed + index * 104729,
  };

  const fromStart = distances(grove, grove.start).dist;
  const far = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = fromStart.get(key(x, y)) || 0;
      far.push({ x, y, d });
    }
  }
  far.sort((a, b) => b.d - a.d);
  const taken = new Set([key(grove.start.x, grove.start.y), key(grove.exit.x, grove.exit.y)]);
  const claim = (spot) => {
    taken.add(key(spot.x, spot.y));
    return { x: spot.x, y: spot.y };
  };
  const spread = (count, minGap) => {
    const out = [];
    for (const spot of far) {
      if (out.length >= count) break;
      if (taken.has(key(spot.x, spot.y))) continue;
      if (out.some((o) => Math.abs(o.x - spot.x) + Math.abs(o.y - spot.y) < minGap)) continue;
      out.push(claim(spot));
    }
    return out;
  };

  grove.gears = spread(spec.gears, 6).map((g) => ({ ...g, taken: false }));
  grove.blossoms = spread(3, 7);
  const portalPair = spread(2, 10);
  if (portalPair.length === 2) grove.portals = portalPair;
  grove.sentryStarts = spread(2, 8);

  // Season gates on real passages, spread through the grove, never on the
  // first step out of the start cell so a grove never begins locked.
  const passages = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      for (const d of [DIRS[1], DIRS[2]]) {
        if (cells[y][x].walls[d.wall]) continue;
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (nx >= cols || ny >= rows) continue;
        const nearStart = Math.abs(x - grove.start.x) + Math.abs(y - grove.start.y) <= 1;
        if (nearStart) continue;
        passages.push({ x, y, d });
      }
    }
  }
  shuffle(rng, passages);
  let season = Math.floor(rng() * 4);
  for (const p of passages) {
    if (grove.gates.size >= spec.gates) break;
    const ek = edgeKey(p.x, p.y, p.d);
    if (grove.gates.has(ek)) continue;
    grove.gates.set(ek, season % 4);
    season++;
  }
  return grove;
}
