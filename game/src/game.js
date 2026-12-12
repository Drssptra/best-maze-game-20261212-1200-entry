// Lantern of the Sunken Vault — a timed, counted maze run through five
// flooded halls. Find the brass key, open the vault door, gather star-gems,
// dodge the named wardens and their spike traps, and escape through the
// glowing Sun Door while your cartographer's map inks itself in.

import { Rng, WARDEN_NAMES, WARDEN_TITLES, HALL_NAMES, HALL_FLAVOUR } from './random.js';
import { carveMaze, bfsDistances, findPath, deadEnds, farthestCell, lineOfSight, isFloor, key, DIRS } from './maze.js';
import { drawScene, drawMinimap, tileLayout } from './render.js';
import { VaultAudio } from './audio.js';

const LEVELS = [
  { w: 23, h: 15, wardens: 2, gems: 8, coins: 10, traps: 4, doors: 1, par: 75 },
  { w: 27, h: 17, wardens: 3, gems: 10, coins: 12, traps: 6, doors: 1, par: 105 },
  { w: 31, h: 19, wardens: 4, gems: 12, coins: 14, traps: 8, doors: 2, par: 140 },
  { w: 35, h: 21, wardens: 5, gems: 14, coins: 16, traps: 10, doors: 2, par: 180 },
  { w: 39, h: 23, wardens: 6, gems: 16, coins: 18, traps: 12, doors: 2, par: 230 },
];
const WARDEN_HUES = ['#5b2a86', '#7a1f3d', '#274690', '#6d3b12', '#14532d', '#71326e'];

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const mapCtx = $('minimap').getContext('2d');
const audio = new VaultAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const baseSeed = params.get('seed') || 'sunken-vault';

const state = {
  levelIndex: 0, grid: [], w: 0, h: 0, exit: { x: 1, y: 1 }, start: { x: 1, y: 1 },
  player: { x: 1, y: 1, px: 1, py: 1, face: { x: 1, y: 0 }, fromX: 1, fromY: 1, moveT: 1, moveDur: 150 },
  wardens: [], items: new Map(), doors: new Map(),
  explored: new Set(), visible: new Set(), path: null,
  hearts: 3, maxHearts: 5, keys: 0, gems: 0, gemsTotal: 0, coins: 0,
  score: 0, steps: 0, wrongTurns: 0, combo: 0,
  levelTime: 0, totalTime: 0, running: false, paused: false, over: false,
  lanternRadius: 4.6, oilLeft: 0, invulnerableUntil: 0, flashUntil: 0, shake: 0,
  particles: [], floaters: [], visited: new Set(), frozen: false,
  seedLabel: '', distToExit: null, solution: [],
};

let heldDirs = [];
let clickPath = [];
let lastFrame = performance.now();
let hudClock = 0;
let toastTimer = null;

function fmtTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}
function log(message) { $('ticker').textContent = message; }
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}
function burst(x, y, color, n = 16, size = 3) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 0.6 + Math.random() * 2.2;
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7, life: 1, color, size: size * (0.6 + Math.random() * 0.8) });
  }
}
function floater(x, y, text, color = '#ffe9a8') {
  state.floaters.push({ x, y, text, color, life: 1 });
}

function closedDoorCells() {
  const blocked = new Set();
  for (const door of state.doors.values()) if (!door.open) blocked.add(key(door.x, door.y));
  return blocked;
}
function refreshDistToExit() {
  const blocked = state.keys > 0 ? new Set() : closedDoorCells();
  const path = findPath(state.grid, state.player, state.exit, blocked);
  state.distToExit = path ? path.length - 1 : null;
}

function updateVisibility() {
  state.visible.clear();
  const r = Math.ceil(state.lanternRadius);
  for (let y = state.player.y - r; y <= state.player.y + r; y++) {
    for (let x = state.player.x - r; x <= state.player.x + r; x++) {
      if (x < 0 || y < 0 || x >= state.w || y >= state.h) continue;
      const d = Math.hypot(x - state.player.x, y - state.player.y);
      if (d > state.lanternRadius) continue;
      if (d > 1.6 && !lineOfSight(state.grid, state.player, { x, y }, state.lanternRadius + 0.5)) continue;
      state.visible.add(key(x, y));
      state.explored.add(key(x, y));
    }
  }
}

function placeItems(rng, cfg, dist, solutionSet) {
  const used = new Set([key(state.start.x, state.start.y), key(state.exit.x, state.exit.y)]);
  for (const d of state.doors.values()) used.add(key(d.x, d.y));
  const floors = [];
  for (let y = 1; y < state.h - 1; y++) {
    for (let x = 1; x < state.w - 1; x++) {
      if (!isFloor(state.grid, x, y)) continue;
      const d = dist.get(key(x, y));
      if (d === undefined || d < 4) continue;
      floors.push({ x, y, d, onSolution: solutionSet.has(key(x, y)) });
    }
  }
  const take = (pool) => {
    const shuffled = rng.shuffle(pool.filter((c) => !used.has(key(c.x, c.y))));
    if (!shuffled.length) return null;
    const cell = shuffled[0];
    used.add(key(cell.x, cell.y));
    return cell;
  };
  const add = (type, cell) => {
    if (cell) state.items.set(key(cell.x, cell.y), { type, x: cell.x, y: cell.y, taken: false });
    return cell;
  };
  // Keys first: each key hides in a dead end (or corridor) reachable before
  // its door, so a hall is always solvable in order.
  const ends = deadEnds(state.grid);
  for (const door of state.doors.values()) {
    const doorDist = dist.get(key(door.x, door.y)) ?? 999;
    const before = (c) => (dist.get(key(c.x, c.y)) ?? 999) < doorDist - 2 && !used.has(key(c.x, c.y));
    const deadBefore = ends.filter(before);
    const pool = deadBefore.length ? deadBefore : floors.filter(before);
    const cell = pool.length ? rng.pick(rng.shuffle(pool).slice(0, Math.max(1, pool.length >> 1))) : null;
    if (cell) { used.add(key(cell.x, cell.y)); add('key', cell); door.keyCell = { x: cell.x, y: cell.y }; }
  }
  // Star-gems favour dead ends: detours are rewarded, wrong turns pay.
  let placedGems = 0;
  for (const end of rng.shuffle(ends)) {
    if (placedGems >= Math.ceil(cfg.gems * 0.6)) break;
    if (used.has(key(end.x, end.y)) || (dist.get(key(end.x, end.y)) ?? 0) < 5) continue;
    used.add(key(end.x, end.y));
    add('gem', end);
    placedGems++;
  }
  while (placedGems < cfg.gems && add('gem', take(floors))) placedGems++;
  state.gemsTotal = placedGems;
  for (let i = 0; i < cfg.coins; i++) add('coin', take(floors));
  // Traps mostly guard shortcuts and gem alcoves, a few sit on the true path.
  for (let i = 0; i < cfg.traps; i++) {
    const pool = i < Math.ceil(cfg.traps * 0.3) ? floors.filter((c) => c.onSolution) : floors.filter((c) => !c.onSolution);
    add('trap', take(pool.length ? pool : floors));
  }
  add('oil', take(floors));
  add('oil', take(floors));
  add('heart', take(ends.length ? ends : floors));
}

function shortWardenName(name) {
  const words = name.split(' ');
  if (words.length <= 2) return name;
  return `${words[0]} ${words[words.length - 1]}`;
}

function spawnWardens(rng, cfg, dist) {
  const names = rng.shuffle(WARDEN_NAMES);
  const titles = rng.shuffle(WARDEN_TITLES);
  const maxD = Math.max(...dist.values());
  const candidates = [];
  for (let y = 1; y < state.h - 1; y++) {
    for (let x = 1; x < state.w - 1; x++) {
      const d = dist.get(key(x, y));
      if (d !== undefined && d > maxD * 0.38 && !(x === state.exit.x && y === state.exit.y)) candidates.push({ x, y });
    }
  }
  const chosen = [];
  for (const cell of rng.shuffle(candidates)) {
    if (chosen.length >= cfg.wardens) break;
    if (chosen.some((c) => Math.hypot(c.x - cell.x, c.y - cell.y) < 6)) continue;
    chosen.push(cell);
  }
  state.wardens = chosen.map((cell, i) => ({
    x: cell.x, y: cell.y, px: cell.x, py: cell.y, fromX: cell.x, fromY: cell.y, moveT: 1,
    name: names[i % names.length],
    shortName: shortWardenName(names[i % names.length]),
    title: titles[i % titles.length],
    hue: WARDEN_HUES[i % WARDEN_HUES.length],
    state: 'patrolling', target: null, path: [], stepClock: Math.random() * 300,
    face: { x: -1, y: 0 }, phase: i * 1.7, spawn: { ...cell }, stunUntil: 0,
  }));
}

function startLevel(index, keepRun = true) {
  const cfg = LEVELS[index];
  const rng = new Rng(`${baseSeed}-hall-${index + 1}`);
  state.levelIndex = index;
  state.w = cfg.w; state.h = cfg.h;
  state.grid = carveMaze(rng, cfg.w, cfg.h, 0.1 + index * 0.03);
  state.start = { x: 1, y: 1 };
  const dist = bfsDistances(state.grid, state.start);
  const far = farthestCell(dist);
  state.exit = { x: far.x, y: far.y };
  state.solution = findPath(state.grid, state.start, state.exit) || [];
  const solutionSet = new Set(state.solution.map((p) => key(p.x, p.y)));

  state.doors = new Map();
  const fractions = cfg.doors === 2 ? [0.44, 0.72] : [0.68];
  for (const f of fractions) {
    const at = state.solution[Math.floor(state.solution.length * f)];
    if (at && !(at.x === state.exit.x && at.y === state.exit.y)) {
      state.doors.set(key(at.x, at.y), { x: at.x, y: at.y, open: false });
    }
  }
  state.items = new Map();
  placeItems(rng, cfg, dist, solutionSet);
  spawnWardens(rng, cfg, dist);

  state.player = { x: 1, y: 1, px: 1, py: 1, face: { x: 1, y: 0 }, fromX: 1, fromY: 1, moveT: 1, moveDur: 150 };
  state.explored = new Set();
  state.visited = new Set([key(1, 1)]);
  state.path = null;
  clickPath = [];
  heldDirs = [];
  state.keys = 0; state.gems = 0; state.coins = 0; state.combo = 0;
  state.steps = 0; state.wrongTurns = 0; state.levelTime = 0;
  state.oilLeft = 0; state.lanternRadius = 4.6;
  state.paused = false; state.over = false; state.running = true;
  state.particles = []; state.floaters = [];
  if (!keepRun) { state.hearts = 3; state.score = 0; state.totalTime = 0; }
  state.seedLabel = `${baseSeed} · hall ${index + 1}`;
  $('seedLabel').textContent = `seed ${state.seedLabel} · maze ${cfg.w}×${cfg.h} · par ${fmtTime(cfg.par)}`;
  $('levelName').textContent = HALL_NAMES[index];
  $('objective').textContent = `Objective: ${cfg.doors > 1 ? 'find both brass keys, open both vault doors' : 'find the brass key, open the vault door'}, gather star-gems, escape through the glowing Sun Door.`;
  $('overlay').hidden = true;
  updateVisibility();
  refreshDistToExit();
  log(`Hall ${index + 1} of 5. ${HALL_FLAVOUR[index]} The Sun Door is ${state.distToExit} steps away — if the wardens let you count that far.`);
  updateHud(true);
}

function gradeFor() {
  const cfg = LEVELS[state.levelIndex];
  const gemShare = state.gemsTotal ? state.gems / state.gemsTotal : 0;
  const pace = cfg.par / Math.max(1, state.levelTime || cfg.par);
  const points = gemShare * 55 + Math.min(1.4, pace) * 30 + state.hearts * 5 - state.wrongTurns * 0.4;
  if (points >= 95) return 'S — Sunken Legend';
  if (points >= 78) return 'A — Master Cartographer';
  if (points >= 60) return 'B — Lantern Adept';
  if (points >= 42) return 'C — Damp but Alive';
  return 'D — The Vault Keeps Secrets';
}

function updateHud(force = false) {
  $('hudTime').textContent = fmtTime(state.levelTime);
  $('hudSteps').textContent = state.steps.toLocaleString('en-US');
  $('hudScore').textContent = state.score.toLocaleString('en-US');
  $('hudLevel').textContent = `${state.levelIndex + 1} / 5`;
  $('hudGems').textContent = `${state.gems} / ${state.gemsTotal}`;
  $('gemMeter').style.width = `${state.gemsTotal ? (state.gems / state.gemsTotal) * 100 : 0}%`;
  $('hudKeys').textContent = state.keys > 0 ? `${'⚷'.repeat(state.keys)} (${state.keys})` : 'none';
  $('hudCoins').textContent = state.coins;
  $('hudOil').textContent = state.oilLeft > 0 ? `bright · ${Math.ceil(state.oilLeft)}s` : 'steady';
  $('oilMeter').style.width = `${Math.min(100, (state.oilLeft / 20) * 100)}%`;
  $('hudDist').textContent = state.distToExit === null ? 'blocked by a locked door' : `${state.distToExit} steps`;
  const hunting = state.wardens.filter((w) => w.state === 'hunting').length;
  $('hudWardens').textContent = hunting ? `${state.wardens.length} (${hunting} hunting you!)` : state.wardens.length;
  $('hudWrong').textContent = state.wrongTurns;
  $('runGrade').textContent = `Grade ${gradeFor().split(' ')[0]}`;
  $('wardenMood').textContent = hunting ? 'HUNTING' : 'patrolling';
  $('wardenMood').style.color = hunting ? '#ff5d73' : '';
  let hearts = '';
  for (let i = 0; i < state.maxHearts; i++) hearts += i < state.hearts ? '♥' : '<span class="lost">♥</span>';
  $('hearts').innerHTML = hearts;
  const floorTotal = state.grid.flat().filter((c) => c === 0).length;
  let charted = 0;
  for (const k of state.explored) {
    const [x, y] = k.split(',').map(Number);
    if (isFloor(state.grid, x, y)) charted++;
  }
  $('exploredPct').textContent = `${floorTotal ? Math.round((charted / floorTotal) * 100) : 0}% charted`;
  if (force || hudClock % 6 === 0) {
    $('wardenList').innerHTML = state.wardens.map((w) => {
      const d = Math.round(Math.hypot(w.x - state.player.x, w.y - state.player.y));
      return `<li title="${w.title}"><span class="wname">${w.name}</span>` +
        `<span class="wstate ${w.state === 'hunting' ? 'hunting' : ''}">${w.state === 'hunting' ? 'HUNTING YOU' : w.state} · ${d} tiles</span></li>`;
    }).join('');
  }
}

function showOverlay({ kicker, title, body, stats, button, onButton }) {
  $('overlayKicker').textContent = kicker;
  $('overlayTitle').textContent = title;
  $('overlayBody').textContent = body;
  $('overlayStats').innerHTML = stats.map(([label, value]) => `<div><label>${label}</label><strong>${value}</strong></div>`).join('');
  const btn = $('overlayButton');
  btn.textContent = button;
  btn.onclick = () => { audio.ensure(); onButton(); };
  $('overlay').hidden = false;
  btn.focus();
}

function completeLevel() {
  state.over = true;
  state.running = false;
  const cfg = LEVELS[state.levelIndex];
  const timeBonus = Math.max(0, Math.round((cfg.par - state.levelTime) * 4));
  const gemBonus = state.gems === state.gemsTotal ? 400 : 0;
  const heartBonus = state.hearts * 100;
  state.score += 500 + timeBonus + gemBonus + heartBonus;
  burst(state.exit.x, state.exit.y, '#2ee6c8', 42, 4);
  burst(state.exit.x, state.exit.y, '#ffc857', 30, 3);
  audio.win();
  const last = state.levelIndex >= LEVELS.length - 1;
  log(last ? 'Daylight. Real daylight. The Sunken Vault keeps your map as a souvenir.' :
    `The Sun Door sighs open. Hall ${state.levelIndex + 1} charted in ${fmtTime(state.levelTime)} and ${state.steps} steps.`);
  showOverlay({
    kicker: last ? 'THE VAULT IS BEHIND YOU' : `HALL ${state.levelIndex + 1} COMPLETE`,
    title: last ? 'You walk into the sun' : 'The Sun Door opens',
    body: last
      ? `Five halls, ${state.score.toLocaleString('en-US')} points, and a map no living cartographer has ever finished. The wardens bow — grudgingly — as you leave.`
      : `${HALL_NAMES[state.levelIndex]} is charted. Below, ${HALL_NAMES[state.levelIndex + 1]} waits: larger, darker, and better guarded. Your hearts and score carry down with you.`,
    stats: [
      ['TIME', fmtTime(state.levelTime)], ['STEPS', state.steps],
      ['STAR-GEMS', `${state.gems}/${state.gemsTotal}`], ['WRONG TURNS', state.wrongTurns],
      ['BONUS', `+${500 + timeBonus + gemBonus + heartBonus}`], ['GRADE', gradeFor()],
    ],
    button: last ? 'Run the vault again' : 'Descend to the next hall',
    onButton: () => { if (last) startLevel(0, false); else startLevel(state.levelIndex + 1, true); },
  });
  updateHud(true);
}

function gameOver(reason) {
  state.over = true;
  state.running = false;
  audio.lose();
  burst(state.player.x, state.player.y, '#ff5d73', 36, 4);
  showOverlay({
    kicker: 'THE LANTERN GOES OUT',
    title: 'The vault keeps you',
    body: `${reason} Your half-inked map floats to the surface, where some braver fool will find it and try again.`,
    stats: [
      ['HALL REACHED', `${state.levelIndex + 1} / 5`], ['TIME', fmtTime(state.totalTime)],
      ['STEPS', state.steps], ['STAR-GEMS', `${state.gems}/${state.gemsTotal}`],
      ['SCORE', state.score.toLocaleString('en-US')], ['GRADE', gradeFor()],
    ],
    button: 'Light a new lantern',
    onButton: () => startLevel(state.levelIndex, false),
  });
  updateHud(true);
}

function hurtPlayer(source, now) {
  if (now < state.invulnerableUntil || state.over) return;
  state.hearts--;
  state.combo = 0;
  state.invulnerableUntil = now + 2200;
  state.flashUntil = now + 320;
  state.shake = 9;
  burst(state.player.x, state.player.y, '#ff5d73', 22, 3.4);
  floater(state.player.x, state.player.y, '−1 ♥', '#ff8fa3');
  if (state.hearts <= 0) {
    gameOver(source === 'trap'
      ? 'The last spike trap was older and patient-er than you.'
      : 'A warden finally collects the lantern it has been promised.');
  } else {
    log(source === 'trap'
      ? `Spikes! The trap takes a heart (${state.hearts} left) and your dash with it.`
      : `Caught! You tear free with ${state.hearts} heart${state.hearts === 1 ? '' : 's'} left — run, and do not look back.`);
    toast(source === 'trap' ? '☠ Spike trap! −1 heart' : '☠ A warden caught you! −1 heart');
  }
  updateHud(true);
}

function collectAt(x, y, now) {
  const item = state.items.get(key(x, y));
  if (!item || item.taken) return;
  if (item.type === 'trap') {
    item.taken = true;
    audio.trap();
    hurtPlayer('trap', now);
    return;
  }
  item.taken = true;
  if (item.type === 'gem') {
    state.gems++; state.combo++;
    const points = 150 + (state.combo - 1) * 25;
    state.score += points;
    audio.gem(state.combo);
    burst(x, y, '#6ee7ff', 18, 3);
    floater(x, y, `◆ +${points}`, '#8ff1ff');
    log(`Star-gem ${state.gems} of ${state.gemsTotal}. It hums a note only drowned things can hear.${state.combo > 2 ? ` Combo ×${state.combo}!` : ''}`);
    if (state.gems === state.gemsTotal) toast('◆ Every star-gem in this hall is yours!');
  } else if (item.type === 'coin') {
    state.coins++; state.score += 25;
    audio.coin();
    burst(x, y, '#ffd23d', 8, 2.4);
    floater(x, y, '+25', '#ffd23d');
  } else if (item.type === 'key') {
    state.keys++; state.score += 100;
    audio.key();
    burst(x, y, '#ffb347', 20, 3.2);
    floater(x, y, '⚷ BRASS KEY', '#ffb347');
    toast('⚷ Brass key found — a vault door can open now');
    log('A brass key, warm as if recently held. Somewhere a locked door just became a suggestion.');
  } else if (item.type === 'oil') {
    state.oilLeft = 20; state.lanternRadius = 6.3; state.score += 40;
    audio.oil();
    burst(x, y, '#ffc857', 18, 3);
    floater(x, y, '✦ LANTERN BRIGHT', '#ffc857');
    toast('✦ Lantern oil — light widened for 20s');
    log('Oil! The lantern flares wide. Wardens hate being seen first.');
    updateVisibility();
  } else if (item.type === 'heart') {
    state.hearts = Math.min(state.maxHearts, state.hearts + 1); state.score += 60;
    audio.heart();
    burst(x, y, '#ff5d73', 18, 3);
    floater(x, y, '+1 ♥', '#ff8fa3');
    toast('♥ A spare heart, still beating politely');
  }
  updateHud(true);
}

function tryStep(dx, dy, now, dash) {
  const p = state.player;
  if (p.moveT < 1 || state.over || state.paused) return false;
  p.face = { x: dx, y: dy };
  const nx = p.x + dx;
  const ny = p.y + dy;
  const door = state.doors.get(key(nx, ny));
  if (door && !door.open) {
    if (state.keys > 0) {
      state.keys--;
      door.open = true;
      state.score += 200;
      audio.door();
      burst(nx, ny, '#ffc857', 26, 3.6);
      floater(nx, ny, '⚷ DOOR OPEN +200', '#ffe9a8');
      toast('⚷ The brass door grinds open');
      log('Key turns, bolts argue, door surrenders. The way to the Sun Door is shorter now.');
      refreshDistToExit();
      updateHud(true);
    } else {
      audio.locked();
      state.shake = Math.max(state.shake, 3);
      toast('🔒 Locked — find the brass key first');
      log('Locked fast. The keyhole is shaped exactly like the key you do not have yet. Check the dead ends.');
      return false;
    }
  }
  if (!isFloor(state.grid, nx, ny)) {
    audio.bump();
    state.shake = Math.max(state.shake, 2.5);
    return false;
  }
  const beforeDist = state.distToExit;
  p.fromX = p.x; p.fromY = p.y;
  p.x = nx; p.y = ny; p.moveT = 0;
  p.moveDur = dash ? 92 : 148;
  state.steps++;
  audio.step(dash);
  const k = key(nx, ny);
  if (state.visited.has(k)) {
    state.wrongTurns++;
    if (state.wrongTurns % 6 === 0) log(`Wrong turn number ${state.wrongTurns}. A warden somewhere is keeping score too.`);
  }
  state.visited.add(k);
  updateVisibility();
  refreshDistToExit();
  if (beforeDist !== null && state.distToExit !== null && state.distToExit > beforeDist + 2 && state.steps % 5 === 0) {
    log(`The Sun Door feels farther (${state.distToExit} steps). The compass needle above your head disagrees with this corridor.`);
  }
  collectAt(nx, ny, now);
  if (nx === state.exit.x && ny === state.exit.y) {
    p.px = nx; p.py = ny; p.moveT = 1;
    completeLevel();
  }
  return true;
}

function wardenStep(warden, now) {
  if (now < warden.stunUntil || state.over) return;
  const distToPlayer = Math.hypot(warden.x - state.player.x, warden.y - state.player.y);
  const sees = distToPlayer <= 6.5 && lineOfSight(state.grid, warden, state.player, 6.5);
  const wasHunting = warden.state === 'hunting';
  warden.state = sees || distToPlayer <= 2.2 ? 'hunting' : 'patrolling';
  if (warden.state === 'hunting' && !wasHunting) {
    audio.bell();
    toast(`☠ ${warden.name} has seen your lantern!`);
    log(`${warden.name} rings its little bell and comes for the light. Break line of sight, or outrun it.`);
  }
  let path = null;
  if (warden.state === 'hunting') {
    path = findPath(state.grid, warden, state.player, closedDoorCells());
  } else {
    if (!warden.target || (warden.x === warden.target.x && warden.y === warden.target.y) || !warden.path.length) {
      const dist = bfsDistances(state.grid, warden, closedDoorCells());
      const cells = [...dist.entries()].filter(([, d]) => d >= 6 && d <= 16);
      if (cells.length) {
        const [k] = cells[Math.floor(Math.random() * cells.length)];
        const [tx, ty] = k.split(',').map(Number);
        warden.target = { x: tx, y: ty };
      }
    }
    if (warden.target) path = findPath(state.grid, warden, warden.target, closedDoorCells());
  }
  if (!path || path.length < 2) return;
  const next = path[1];
  warden.face = { x: next.x - warden.x, y: next.y - warden.y };
  warden.fromX = warden.x; warden.fromY = warden.y;
  warden.x = next.x; warden.y = next.y; warden.moveT = 0;
  if (warden.x === state.player.x && warden.y === state.player.y) {
    hurtPlayer('warden', now);
    warden.stunUntil = now + 2600;
    warden.state = 'patrolling';
    warden.target = null;
  }
}

function update(dt, now) {
  if (!state.frozen && state.running && !state.paused && !state.over) {
    state.levelTime += dt / 1000;
    state.totalTime += dt / 1000;
    if (state.oilLeft > 0) {
      state.oilLeft -= dt / 1000;
      if (state.oilLeft <= 0) {
        state.oilLeft = 0;
        state.lanternRadius = 4.6;
        log('The oil burns down. The dark politely returns to its usual distance.');
        updateVisibility();
      }
    }
    // Held keys first, then a queued click-path.
    const p = state.player;
    if (p.moveT >= 1) {
      const dash = heldDirs.some((d) => d.dash);
      if (heldDirs.length) {
        const d = heldDirs[heldDirs.length - 1];
        clickPath = [];
        state.path = null;
        tryStep(d.x, d.y, now, dash);
      } else if (clickPath.length) {
        const next = clickPath[0];
        if (next.x === p.x && next.y === p.y) clickPath.shift();
        else if (tryStep(next.x - p.x, next.y - p.y, now, false)) clickPath.shift();
        else { clickPath = []; state.path = null; }
        if (state.path) state.path = [{ x: p.x, y: p.y }, ...clickPath];
      }
    }
    const stepMs = Math.max(300, 460 - state.levelIndex * 34);
    for (const warden of state.wardens) {
      warden.stepClock += dt;
      const interval = warden.state === 'hunting' ? stepMs * 0.72 : stepMs;
      if (warden.stepClock >= interval) {
        warden.stepClock = 0;
        wardenStep(warden, now);
      }
    }
  }
  // Smooth tile-to-tile gliding for player and wardens.
  const p = state.player;
  if (p.moveT < 1) {
    p.moveT = Math.min(1, p.moveT + dt / p.moveDur);
    const e = 1 - Math.pow(1 - p.moveT, 2);
    p.px = p.fromX + (p.x - p.fromX) * e;
    p.py = p.fromY + (p.y - p.fromY) * e;
  } else { p.px = p.x; p.py = p.y; }
  for (const warden of state.wardens) {
    if (warden.moveT < 1) {
      warden.moveT = Math.min(1, warden.moveT + dt / 300);
      const e = 1 - Math.pow(1 - warden.moveT, 2);
      warden.px = warden.fromX + (warden.x - warden.fromX) * e;
      warden.py = warden.fromY + (warden.y - warden.fromY) * e;
    } else { warden.px = warden.x; warden.py = warden.y; }
  }
  state.particles = state.particles.filter((pt) => {
    pt.life -= dt / 750;
    pt.x += pt.vx * dt / 1000;
    pt.y += pt.vy * dt / 1000;
    pt.vy += 2.4 * dt / 1000;
    return pt.life > 0;
  });
  state.floaters = state.floaters.filter((f) => { f.life -= dt / 1500; return f.life > 0; });
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 0.03);
}

function frame(now) {
  const dt = Math.min(80, now - lastFrame);
  lastFrame = now;
  update(dt, now);
  drawScene(ctx, state, now);
  drawMinimap(mapCtx, state, now);
  hudClock++;
  if (hudClock % 5 === 0) updateHud();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ input
const KEY_DIRS = {
  arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
};
let dashHeld = false;
window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (k === 'shift') { dashHeld = true; return; }
  if (KEY_DIRS[k]) {
    event.preventDefault();
    audio.ensure();
    const [x, y] = KEY_DIRS[k];
    if (!heldDirs.some((d) => d.k === k)) heldDirs.push({ k, x, y, dash: dashHeld });
    heldDirs.forEach((d) => { d.dash = dashHeld; });
    if (state.paused) togglePause(false);
    return;
  }
  if (k === 'p' || k === 'escape') togglePause();
  else if (k === 'r') { audio.ensure(); startLevel(state.levelIndex, state.levelIndex > 0); toast('↻ Hall restarted — fresh lantern, same maze'); }
  else if (k === 'm') toggleSound();
  else if (k === 'enter' && !$('overlay').hidden) $('overlayButton').click();
});
window.addEventListener('keyup', (event) => {
  const k = event.key.toLowerCase();
  if (k === 'shift') { dashHeld = false; heldDirs.forEach((d) => { d.dash = false; }); return; }
  heldDirs = heldDirs.filter((d) => d.k !== k);
});

canvas.addEventListener('pointerdown', (event) => {
  audio.ensure();
  if (state.over || state.frozen) return;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const { tile, ox, oy } = tileLayout(state, canvas);
  const gx = Math.floor(((event.clientX - rect.left) * scaleX - ox) / tile);
  const gy = Math.floor(((event.clientY - rect.top) * scaleY - oy) / tile);
  if (!isFloor(state.grid, gx, gy)) {
    log('That is solid stone. Click a corridor and your feet will find the way.');
    return;
  }
  const blocked = state.keys > 0 ? new Set() : closedDoorCells();
  const path = findPath(state.grid, state.player, { x: gx, y: gy }, blocked);
  if (!path || path.length < 2) {
    log(state.keys > 0 ? 'No corridor leads there from here.' : 'No open route there — a locked door may be in the way. Find its brass key.');
    audio.locked();
    return;
  }
  clickPath = path.slice(1);
  state.path = path;
  log(`Path charted: ${path.length - 1} steps. Watch the wardens while your feet follow the gold thread.`);
});

document.querySelectorAll('#stepButtons button').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.ensure();
    const [x, y] = btn.dataset.dir.split(',').map(Number);
    if (x === 0 && y === 0) { log('You hold still and listen. Dripping water, distant bells, your own brave heartbeat.'); return; }
    clickPath = []; state.path = null;
    tryStep(x, y, performance.now(), false);
  });
});

function togglePause(force) {
  if (state.over) return;
  state.paused = force !== undefined ? force : !state.paused;
  $('btnPause').textContent = state.paused ? 'Resume' : 'Pause';
  if (state.paused) {
    showOverlay({
      kicker: 'PAUSED', title: 'The lantern holds its breath',
      body: `${HALL_NAMES[state.levelIndex]} · ${fmtTime(state.levelTime)} elapsed · ${state.steps} steps · ${state.gems}/${state.gemsTotal} star-gems. The wardens wait with theatrical patience.`,
      stats: [['TIME', fmtTime(state.levelTime)], ['STEPS', state.steps], ['SCORE', state.score.toLocaleString('en-US')]],
      button: 'Keep exploring',
      onButton: () => { state.paused = false; $('btnPause').textContent = 'Pause'; $('overlay').hidden = true; },
    });
  } else {
    $('overlay').hidden = true;
  }
}
function toggleSound() {
  audio.ensure();
  audio.setMuted(!audio.muted);
  $('btnSound').textContent = audio.muted ? 'Sound: off' : 'Sound: on';
  toast(audio.muted ? '🔇 Sound off' : '🔊 Sound on — drips, bells and gem-chimes');
}
$('btnPause').addEventListener('click', () => { audio.ensure(); togglePause(); });
$('btnRestart').addEventListener('click', () => { audio.ensure(); startLevel(state.levelIndex, state.levelIndex > 0); toast('↻ Hall restarted'); });
$('btnSound').addEventListener('click', toggleSound);

// ------------------------------------------------- deterministic shot states
// ?shot=1..4 stages rich mid-run moments (charted map, wardens in frame,
// HUD populated) so screenshots are real renders of this exact code.
function stageShot(n) {
  const configs = {
    1: { level: 1, fraction: 0.8, time: 96.4, gems: 7, coins: 7, keys: 0, hearts: 4, score: 2840, hunting: 1, oil: 0, wrong: 5 },
    2: { level: 0, fraction: 0.42, time: 41.2, gems: 3, coins: 4, keys: 1, hearts: 3, score: 1125, hunting: 0, oil: 0, wrong: 2 },
    3: { level: 3, fraction: 0.56, time: 158.7, gems: 9, coins: 11, keys: 1, hearts: 2, score: 5210, hunting: 2, oil: 13, wrong: 11 },
    4: { level: 2, fraction: 0.985, time: 132.9, gems: 11, coins: 12, keys: 0, hearts: 4, score: 6475, hunting: 0, oil: 0, wrong: 7 },
  };
  const cfg = configs[n] || configs[1];
  startLevel(cfg.level, false);
  state.frozen = true;
  const path = state.solution;
  const at = Math.min(path.length - 2, Math.floor(path.length * cfg.fraction));
  const here = path[at];
  // Ink the map along the walked route, with side alcoves explored.
  const inkAround = (cx, cy, r) => {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= state.w || y >= state.h) continue;
        if (Math.hypot(x - cx, y - cy) <= r + 0.4) state.explored.add(key(x, y));
      }
    }
  };
  for (let i = 0; i <= at; i += 2) inkAround(path[i].x, path[i].y, 3);
  inkAround(state.exit.x, state.exit.y, 3);
  for (const door of state.doors.values()) {
    inkAround(door.x, door.y, 2);
    const doorAt = path.findIndex((p) => p.x === door.x && p.y === door.y);
    if (doorAt >= 0 && doorAt < at) door.open = true;
    if (door.keyCell) inkAround(door.keyCell.x, door.keyCell.y, 2);
  }
  state.player.x = here.x; state.player.y = here.y;
  state.player.px = here.x; state.player.py = here.y;
  state.player.fromX = here.x; state.player.fromY = here.y;
  const next = path[Math.min(path.length - 1, at + 1)];
  state.player.face = { x: Math.sign(next.x - here.x) || 1, y: Math.sign(next.y - here.y) };
  state.steps = at + cfg.wrong * 3 + 14;
  state.wrongTurns = cfg.wrong;
  state.levelTime = cfg.time;
  state.totalTime = cfg.time * (cfg.level + 1);
  state.hearts = cfg.hearts;
  state.score = cfg.score;
  state.coins = cfg.coins;
  state.oilLeft = cfg.oil;
  state.lanternRadius = cfg.oil > 0 ? 6.3 : 4.6;
  // Collect a believable share of the loot (nearest the start first);
  // leave the rest glinting in the dark for the screenshot.
  const distFromStart = bfsDistances(state.grid, state.start);
  const byDistance = [...state.items.values()]
    .sort((a, b) => (distFromStart.get(key(a.x, a.y)) ?? 999) - (distFromStart.get(key(b.x, b.y)) ?? 999));
  let gemsTaken = 0;
  let coinsTaken = 0;
  let keysTaken = 0;
  const openDoors = [...state.doors.values()].filter((d) => d.open).length;
  for (const item of byDistance) {
    if (item.type === 'gem' && gemsTaken < cfg.gems) { item.taken = true; gemsTaken++; }
    else if (item.type === 'coin' && coinsTaken < cfg.coins) { item.taken = true; coinsTaken++; }
    else if (item.type === 'key' && keysTaken < openDoors + cfg.keys) { item.taken = true; keysTaken++; }
  }
  state.gems = gemsTaken;
  state.keys = cfg.keys;
  // Bring wardens into frame at believable corridor distances.
  const near = [...bfsDistances(state.grid, here).entries()]
    .filter(([, d]) => d >= 3 && d <= 6)
    .map(([k]) => { const [x, y] = k.split(',').map(Number); return { x, y }; })
    .filter((c) => !(c.x === state.exit.x && c.y === state.exit.y));
  const spread = [];
  for (const cell of near) {
    if (spread.length >= state.wardens.length) break;
    if (spread.some((c) => Math.hypot(c.x - cell.x, c.y - cell.y) < 4)) continue;
    spread.push(cell);
  }
  state.wardens.forEach((warden, i) => {
    const spot = spread[i] || near[Math.floor((i + 0.5) * near.length / Math.max(1, state.wardens.length))] || warden.spawn;
    if (spot) {
      warden.x = spot.x; warden.y = spot.y; warden.px = spot.x; warden.py = spot.y;
      warden.fromX = spot.x; warden.fromY = spot.y;
      warden.face = { x: Math.sign(here.x - spot.x) || -1, y: Math.sign(here.y - spot.y) };
      inkAround(spot.x, spot.y, 2);
    }
    warden.state = i < cfg.hunting ? 'hunting' : 'patrolling';
  });
  // Gold thread onward toward the Sun Door.
  const onward = findPath(state.grid, here, state.exit, state.keys > 0 ? new Set() : closedDoorCells());
  state.path = onward ? onward.slice(0, 14) : null;
  updateVisibility();
  refreshDistToExit();
  const lines = {
    1: `Star-gem ${state.gems} of ${state.gemsTotal}. Behind you, ${state.wardens[0]?.name || 'a warden'} rings a little bell — your lantern has been seen.`,
    2: 'Brass key in your satchel. The locked vault door is somewhere east; the map is inking itself as you go.',
    3: 'Oil-bright lantern, two hearts, two wardens hunting. The Choir Below the Waterline is not forgiving.',
    4: 'The Sun Door. Eleven star-gems, four hearts, and daylight close enough to taste.',
  };
  log(lines[n] || lines[1]);
  if (n === 1) toast(`☠ ${state.wardens[0]?.name || 'A warden'} has seen your lantern!`);
  if (n === 3) toast('✦ Lantern oil — light widened · 13s');
  if (n === 4) {
    state.player.x = state.exit.x; state.player.y = state.exit.y;
    state.player.px = state.exit.x; state.player.py = state.exit.y;
    updateVisibility();
    completeLevel();
    state.frozen = true;
  }
  updateHud(true);
}

if (shotMode) stageShot(Number(shotMode) || 1);
else startLevel(0, false);
requestAnimationFrame(frame);
