// Maze generation and pathfinding for the Sunken Vault.
// A hall is a grid of cells; 1 = stone wall, 0 = corridor. The carver is a
// randomised depth-first walk, then a "braid" pass knocks through a few extra
// walls so the maze has loops: a wrong turn costs time and hearts, not the run.

export const WALL = 1;
export const FLOOR = 0;
export const DIRS = [
  { x: 1, y: 0, name: 'east' }, { x: -1, y: 0, name: 'west' },
  { x: 0, y: 1, name: 'south' }, { x: 0, y: -1, name: 'north' },
];

export function key(x, y) { return `${x},${y}`; }
export function inBounds(grid, x, y) {
  return y >= 0 && y < grid.length && x >= 0 && x < grid[0].length;
}
export function isFloor(grid, x, y) {
  return inBounds(grid, x, y) && grid[y][x] === FLOOR;
}

export function carveMaze(rng, width, height, braid = 0.14) {
  const grid = Array.from({ length: height }, () => new Array(width).fill(WALL));
  const stack = [{ x: 1, y: 1 }];
  grid[1][1] = FLOOR;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ x: cur.x + d.x * 2, y: cur.y + d.y * 2, wx: cur.x + d.x, wy: cur.y + d.y }))
      .filter((c) => c.x > 0 && c.y > 0 && c.x < width - 1 && c.y < height - 1 && grid[c.y][c.x] === WALL);
    if (!options.length) { stack.pop(); continue; }
    const next = rng.pick(options);
    grid[next.wy][next.wx] = FLOOR;
    grid[next.y][next.x] = FLOOR;
    stack.push({ x: next.x, y: next.y });
  }
  // Braid: open extra loops, preferring walls between two corridors.
  let knocked = 0;
  const target = Math.floor(width * height * braid * 0.12);
  for (let tries = 0; tries < width * height * 3 && knocked < target; tries++) {
    const x = rng.range(1, width - 2);
    const y = rng.range(1, height - 2);
    if (grid[y][x] !== WALL) continue;
    const horizontal = isFloor(grid, x - 1, y) && isFloor(grid, x + 1, y);
    const vertical = isFloor(grid, x, y - 1) && isFloor(grid, x, y + 1);
    if (horizontal !== vertical) { grid[y][x] = FLOOR; knocked++; }
  }
  return grid;
}

// Breadth-first distances over corridors. `blocked` is a Set of "x,y" cells
// (locked doors) treated as walls unless `passBlocked` says otherwise.
export function bfsDistances(grid, start, blocked = new Set()) {
  const dist = new Map([[key(start.x, start.y), 0]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d = dist.get(key(cur.x, cur.y));
    for (const dir of DIRS) {
      const nx = cur.x + dir.x;
      const ny = cur.y + dir.y;
      const k = key(nx, ny);
      if (!isFloor(grid, nx, ny) || dist.has(k) || blocked.has(k)) continue;
      dist.set(k, d + 1);
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

// Shortest corridor path from start to goal (inclusive), or null.
export function findPath(grid, start, goal, blocked = new Set()) {
  if (start.x === goal.x && start.y === goal.y) return [{ ...start }];
  const cameFrom = new Map([[key(start.x, start.y), null]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const dir of DIRS) {
      const nx = cur.x + dir.x;
      const ny = cur.y + dir.y;
      const k = key(nx, ny);
      if (!isFloor(grid, nx, ny) || cameFrom.has(k)) continue;
      if (blocked.has(k) && !(nx === goal.x && ny === goal.y)) continue;
      cameFrom.set(k, cur);
      if (nx === goal.x && ny === goal.y) {
        const path = [{ x: nx, y: ny }];
        let p = cur;
        while (p) { path.push({ ...p }); p = cameFrom.get(key(p.x, p.y)); }
        return path.reverse();
      }
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

export function deadEnds(grid) {
  const ends = [];
  for (let y = 1; y < grid.length - 1; y++) {
    for (let x = 1; x < grid[0].length - 1; x++) {
      if (grid[y][x] !== FLOOR) continue;
      const open = DIRS.filter((d) => isFloor(grid, x + d.x, y + d.y)).length;
      if (open === 1) ends.push({ x, y });
    }
  }
  return ends;
}

export function farthestCell(distances) {
  let best = null;
  let bestD = -1;
  for (const [k, d] of distances) {
    if (d > bestD) {
      bestD = d;
      const [x, y] = k.split(',').map(Number);
      best = { x, y, d };
    }
  }
  return best;
}

export function lineOfSight(grid, a, b, maxRange) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) return true;
  if (Math.hypot(dx, dy) > maxRange) return false;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(a.x + (dx * i) / steps);
    const y = Math.round(a.y + (dy * i) / steps);
    if (!isFloor(grid, x, y)) return false;
  }
  return true;
}
