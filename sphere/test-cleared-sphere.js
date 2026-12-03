#!/usr/bin/env node
/**
 * File Purpose: A cleared sphere reads as cleared (issue #50), and the win
 *   check behind it is sound on every board size.
 * Primary Functions: createGame, playToClear, assertBoardSound.
 * Inputs: sphere.js and hexasphere.js, run in a vm with the real geometry and
 *   a seeded Math.random. Outputs: exit 0 on pass, 1 on fail.
 *
 * The report was a screenshot of "Cleared the sphere!" over four covered
 * faces with the readout still at 5. Every number around those faces says
 * they are mines, so the win was right by the rule the game uses (every safe
 * face open). What was wrong is that a finished board kept looking unfinished.
 * The first tests here pin that down; the play-through at the end is the
 * evidence that the win itself fires on the last safe face and never earlier.
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Hexasphere = require(path.join(__dirname, "hexasphere.js"));

const sphereSource = fs.readFileSync(path.join(__dirname, "sphere.js"), "utf8");

/** mulberry32: a small seeded generator, so a failure names its seed. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function memoryStorage(initial) {
  const values = new Map(Object.entries(initial || {}));
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function noOpContext() {
  const gradient = { addColorStop() {} };
  const base = {
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    measureText: () => ({ width: 0 }),
  };
  return new Proxy(base, {
    get: (target, property) => (property in target ? target[property] : () => {}),
    set: (target, property, value) => {
      target[property] = value;
      return true;
    },
  });
}

function makeCanvas() {
  const context = noOpContext();
  return {
    clientWidth: 390,
    clientHeight: 844,
    width: 390,
    height: 844,
    style: {},
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener() {},
    dispatchEvent() {},
  };
}

function makeElement() {
  const classes = new Set();
  return {
    hidden: true,
    disabled: false,
    textContent: "",
    dataset: {},
    style: {},
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name) => (classes.has(name) ? !classes.delete(name) : !!classes.add(name)),
      contains: (name) => classes.has(name),
    },
    setAttribute() {},
    addEventListener() {},
    focus() {},
  };
}

/**
 * Boot the real engine on real geometry. `size` is a CONFIG id; `stored`
 * seeds localStorage (a saved run, a saved size).
 */
function createGame(options) {
  options = options || {};
  const random = seeded(options.seed == null ? 1 : options.seed);
  const canvas = makeCanvas();
  const elements = {};
  for (const id of ["stats-mines", "stats-time", "sphere-banner", "banner-msg", "banner-meta", "banner-actions", "banner-undo-btn", "sphere-announce"]) {
    elements[id] = makeElement();
  }
  const stored = Object.assign(
    { "hexsweeper-sphere-size-v1": options.size || "xsmall" },
    options.stored || {}
  );
  let clock = 1000;
  const sandbox = {
    console,
    document: {
      visibilityState: "visible",
      hidden: false,
      documentElement: { setAttribute() {} },
      body: { dataset: {}, classList: makeElement().classList, appendChild() {} },
      activeElement: null,
      getElementById: (id) => (id === "gameCanvas" ? canvas : elements[id] || null),
      querySelector: () => null,
      addEventListener() {},
      createElement: (tag) => (tag === "canvas" ? makeCanvas() : makeElement()),
    },
    localStorage: memoryStorage(stored),
    sessionStorage: memoryStorage(),
    location: { search: "?welcome=0", pathname: "/sphere/", href: "https://example.test/sphere/" },
    navigator: { userAgent: "" },
    performance: { now: () => (clock += 16) },
    requestAnimationFrame: () => 1,
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: () => 1,
    clearTimeout() {},
    URL,
    URLSearchParams,
    Uint8Array,
    Float32Array,
    Set,
    Map,
    Date,
    Math: Object.assign(Object.create(Math), { random }),
    Hexasphere,
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    getSelection: () => ({ isCollapsed: true, removeAllRanges() {} }),
    devicePixelRatio: 1,
    innerWidth: 390,
    innerHeight: 844,
  };
  sandbox.window = sandbox;
  sandbox.global = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(sphereSource, sandbox, { filename: "sphere.js" });
  const api = sandbox.SphereSweeper.boot(options.boot || { autoWelcome: false });
  return { api, state: api.getState(), elements, random, SphereSweeper: sandbox.SphereSweeper };
}

function sizeKeyCheck(game, size) {
  // The size key is read at boot; a wrong key would silently test another board.
  assert.strictEqual(game.state.difficulty, size, `booted ${game.state.difficulty}, wanted ${size}`);
}

function shuffled(list, random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** What the page's readout shows: quiet-chrome.js paints this from the state. */
function minesLeft(state) {
  return Math.max(0, state.mineCount - state.flagsPlaced);
}

function tally(state) {
  let mines = 0, safeCovered = 0, coveredUnflagged = 0, flagged = 0, flaggedSafe = 0;
  for (const cell of state.cells) {
    if (cell.isMine) mines++;
    else if (!cell.revealed) safeCovered++;
    if (!cell.revealed && !cell.flagged) coveredUnflagged++;
    if (cell.flagged) {
      flagged++;
      if (!cell.isMine) flaggedSafe++;
    }
  }
  return { mines, safeCovered, coveredUnflagged, flagged, flaggedSafe };
}

/** Geometry and counts the win check leans on, pentagons included. */
function assertBoardSound(game, firstDig, label) {
  const { state, api } = game;
  const n = state.cells.length;
  let mines = 0, pentagons = 0;
  for (let i = 0; i < n; i++) {
    const tile = state.tiles[i];
    if (tile.isPentagon) pentagons++;
    assert.strictEqual(tile.neighborIndices.length, tile.isPentagon ? 5 : 6, `${label}: face ${i} neighbor count`);
    let around = 0;
    for (const neighbor of tile.neighborIndices) {
      assert.ok(state.tiles[neighbor].neighborIndices.includes(i), `${label}: faces ${i} and ${neighbor} are not mutual neighbors`);
      if (state.cells[neighbor].isMine) around++;
    }
    assert.strictEqual(state.cells[i].neighborMines, around, `${label}: face ${i} shows ${state.cells[i].neighborMines}, has ${around} mines around it`);
    if (state.cells[i].isMine) mines++;
  }
  assert.strictEqual(pentagons, 12, `${label}: pentagon count`);
  assert.strictEqual(mines, state.mineCount, `${label}: the readout counts ${state.mineCount} mines, the board holds ${mines}`);
  assert.strictEqual(mines, api.mineTargetForDifficulty(n), `${label}: mine target`);
  assert.strictEqual(state.cells[firstDig].isMine, false, `${label}: first dig landed on a mine`);
  for (const neighbor of state.tiles[firstDig].neighborIndices) {
    assert.strictEqual(state.cells[neighbor].isMine, false, `${label}: a mine touches the first dig`);
  }
}

/**
 * Play a board to its end with the public moves (dig, flag, chord), in a
 * seeded random order, checking after every move that the run is over
 * exactly when no safe face is left covered. With `flagFirst`, exactly
 * `leave` mines stay unflagged; otherwise flags go down as play goes on and
 * `leave` is the least that stay unflagged (a flood can end the run early).
 */
function playToClear(game, options) {
  options = options || {};
  const { api, state, random } = game;
  const n = state.cells.length;
  const first = options.firstDig != null ? options.firstDig : Math.floor(random() * n);
  assert.strictEqual(api.digAt(first), true, "the first dig did not resolve");
  const label = `${state.difficulty} seed ${options.seed}`;
  assertBoardSound(game, first, label);

  const mineOrder = shuffled(state.cells.map((c, i) => (c.isMine ? i : -1)).filter((i) => i >= 0), random);
  const toFlag = mineOrder.slice(0, Math.max(0, mineOrder.length - (options.leave || 0)));
  const left = mineOrder.slice(toFlag.length);
  const safeOrder = shuffled(state.cells.map((c, i) => (c.isMine ? -1 : i)).filter((i) => i >= 0), random);
  const flagEvery = options.flagFirst ? 0 : Math.max(1, Math.floor(safeOrder.length / Math.max(1, toFlag.length)));
  if (options.flagFirst) for (const index of toFlag.splice(0)) assert.strictEqual(api.flagAt(index), true);

  const check = (move) => {
    const t = tally(state);
    assert.strictEqual(state.isGameOver, t.safeCovered === 0, `${label}: after ${move}, over=${state.isGameOver} with ${t.safeCovered} safe faces still covered`);
    assert.strictEqual(state.won, state.isGameOver, `${label}: after ${move}, won=${state.won} over=${state.isGameOver}`);
  };

  let moves = 0;
  for (const index of safeOrder) {
    if (state.isGameOver) break;
    if (toFlag.length && flagEvery && moves % flagEvery === 0) {
      assert.strictEqual(api.flagAt(toFlag.pop()), true);
      check("a flag");
      if (state.isGameOver) break;
    }
    const cell = state.cells[index];
    if (cell.revealed) {
      // An open number whose flags are all down: chord it, as a double tap does.
      if (options.chord && cell.neighborMines > 0 && api.chordAt(index)) {
        moves++;
        check(`chord ${index}`);
      }
      continue;
    }
    assert.strictEqual(api.digAt(index), true, `${label}: dig ${index} refused`);
    moves++;
    check(`dig ${index}`);
  }
  while (toFlag.length && !state.isGameOver) api.flagAt(toFlag.pop());
  assert.strictEqual(state.isGameOver && state.won, true, `${label}: the board never cleared`);
  return { moves, first, left };
}

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ${name} — OK`);
  } catch (error) {
    failures++;
    console.error(`  ${name} — FAIL`);
    console.error(`    ${error.message}`);
  }
}

console.log("Cleared sphere tests…");

test("a clear with mines left unflagged leaves no covered face and no mines to count (issue #50)", () => {
  // The report's board: Medium, 170 mines, five of them never flagged.
  const game = createGame({ size: "medium", seed: 50 });
  sizeKeyCheck(game, "medium");
  playToClear(game, { seed: 50, leave: 5, flagFirst: true });
  const { state, elements } = game;
  assert.strictEqual(state.mineCount, 170);
  assert.strictEqual(elements["banner-msg"].textContent, "Cleared the sphere!");
  const after = tally(state);
  assert.strictEqual(after.coveredUnflagged, 0, `${after.coveredUnflagged} covered faces are left unflagged under "Cleared the sphere!"`);
  assert.strictEqual(after.flagged, 170, "every mine is flagged once the sphere is cleared");
  assert.strictEqual(after.flaggedSafe, 0);
  assert.strictEqual(state.flagsPlaced, 170);
  assert.strictEqual(minesLeft(state), 0, "the mines-left readout");
  assert.strictEqual(elements["stats-mines"].textContent, "00", "the engine's own readout element");
});

test("a clear that ends on a chord flags every mine", () => {
  const game = createGame({ size: "xsmall", seed: 7 });
  const { api, state, elements } = game;
  api.digAt(0);
  // Hold back one safe face that no flood can reach (a number with no blank
  // face beside it), next to another number to chord from.
  const numbered = (i) => !state.cells[i].isMine && state.cells[i].neighborMines > 0;
  const held = state.cells.findIndex((c, i) => numbered(i) && !c.revealed &&
    state.tiles[i].neighborIndices.every((k) => state.cells[k].isMine || numbered(k)) &&
    state.tiles[i].neighborIndices.some(numbered));
  assert.ok(held >= 0, "this seed has no face to hold back");
  const from = state.tiles[held].neighborIndices.find(numbered);
  for (let i = 0; i < state.cells.length; i++) {
    if (state.cells[i].isMine || state.cells[i].revealed || i === held) continue;
    api.digAt(i);
  }
  assert.strictEqual(state.isGameOver, false, "the held face should keep the run open");
  for (const k of state.tiles[from].neighborIndices) if (state.cells[k].isMine) api.flagAt(k);
  const flagsBefore = state.flagsPlaced;
  assert.ok(flagsBefore > 0 && flagsBefore < state.mineCount, "the chord needs its flags, and some mines left over");
  assert.strictEqual(api.chordAt(from), true, "the chord did not fire");
  assert.strictEqual(state.won, true, "the chord should clear the sphere");
  assert.strictEqual(tally(state).coveredUnflagged, 0);
  assert.strictEqual(state.flagsPlaced, state.mineCount);
  assert.strictEqual(minesLeft(state), 0);
});

test("Undo after a clear takes the planted flags back with the move", () => {
  const game = createGame({ size: "xsmall", seed: 11 });
  const { api, state, elements } = game;
  playToClear(game, { seed: 11, leave: 4, flagFirst: true });
  const mines = state.mineCount;
  assert.strictEqual(state.flagsPlaced, mines);
  assert.strictEqual(api.undo(), true);
  assert.strictEqual(state.isGameOver, false);
  assert.strictEqual(state.won, false);
  const back = tally(state);
  assert.strictEqual(back.flagged, mines - 4, "only the player's own flags remain after Undo");
  assert.strictEqual(state.flagsPlaced, mines - 4);
  assert.strictEqual(back.safeCovered, 1, "Undo reopens the last move only");
  assert.strictEqual(minesLeft(state), 4);
  assert.strictEqual(elements["stats-mines"].textContent, "04");
  // Finishing again clears it again.
  api.digAt(state.cells.findIndex((c) => !c.isMine && !c.revealed));
  assert.strictEqual(state.won, true);
  assert.strictEqual(tally(state).coveredUnflagged, 0);
  assert.strictEqual(minesLeft(state), 0);
});

test("a cleared run is saved with every mine flagged", () => {
  const game = createGame({ size: "xsmall", seed: 13 });
  playToClear(game, { seed: 13, leave: 3, flagFirst: true });
  const saved = JSON.parse(JSON.stringify(game.api.exportRunState()));
  const sorted = (list) => list.slice().sort((a, b) => a - b);
  assert.strictEqual(saved.won, true);
  assert.deepStrictEqual(sorted(saved.flagged), sorted(saved.mines));
  assert.strictEqual(saved.flags, saved.mineCount);
  // And it reopens as it was saved.
  const reopened = createGame({ size: "xsmall", seed: 98, stored: { "hexsweeper-sphere-run-v2": JSON.stringify(saved) } });
  assert.strictEqual(reopened.state.won, true, "the saved clear did not restore");
  assert.strictEqual(reopened.state.flagsPlaced, reopened.state.mineCount);
  assert.strictEqual(tally(reopened.state).flagged, reopened.state.mineCount);
});

test("a clear saved by an older build reopens with every mine flagged", () => {
  const game = createGame({ size: "xsmall", seed: 13 });
  const { left } = playToClear(game, { seed: 13, leave: 3, flagFirst: true });
  const saved = JSON.parse(JSON.stringify(game.api.exportRunState()));
  // What a build before this one wrote for that finished board: the three
  // mines the player left are not in the flag list.
  const older = Object.assign({}, saved, {
    flagged: saved.mines.filter((i) => !left.includes(i)),
    flags: saved.mineCount - left.length,
  });
  assert.strictEqual(older.flagged.length, saved.mineCount - 3);
  const reopen = (data) => createGame({ size: "xsmall", seed: 99, stored: { "hexsweeper-sphere-run-v2": JSON.stringify(data) } });
  const reopened = reopen(older);
  assert.strictEqual(reopened.state.won, true, "the saved clear did not restore");
  assert.strictEqual(tally(reopened.state).coveredUnflagged, 0, "a restored clear still shows covered faces");
  assert.strictEqual(reopened.state.flagsPlaced, reopened.state.mineCount);
  assert.strictEqual(minesLeft(reopened.state), 0);
  // A save whose stored flag count disagrees with its flag list still ends at zero.
  const miscounted = reopen(Object.assign({}, older, { flags: older.flags - 1 }));
  assert.strictEqual(miscounted.state.flagsPlaced, miscounted.state.mineCount, "the restored count should come from the board");
  // A run still in progress keeps the count its save recorded.
  const midGame = createGame({ size: "xsmall", seed: 21 });
  midGame.api.digAt(0);
  midGame.api.flagAt(midGame.state.cells.findIndex((c) => c.isMine));
  const running = JSON.parse(JSON.stringify(midGame.api.exportRunState()));
  const resumed = reopen(running);
  assert.strictEqual(resumed.state.isGameOver, false);
  assert.strictEqual(resumed.state.flagsPlaced, 1);
  assert.strictEqual(tally(resumed.state).flagged, 1, "a run in progress must not gain flags on restore");
});

test("a loss plants no flags and a run in progress keeps its own", () => {
  const game = createGame({ size: "xsmall", seed: 17 });
  const { api, state } = game;
  api.digAt(0);
  const mine = state.cells.findIndex((c) => c.isMine);
  const other = state.cells.findIndex((c, i) => c.isMine && i !== mine);
  api.flagAt(other);
  assert.strictEqual(state.flagsPlaced, 1);
  api.digAt(mine);
  assert.strictEqual(state.isGameOver, true);
  assert.strictEqual(state.won, false);
  assert.strictEqual(tally(state).flagged, 1, "a loss must not flag the mines");
  assert.strictEqual(state.flagsPlaced, 1);
});

test("a variant's clear leaves the variant's flags alone", () => {
  const flagEvents = [];
  const game = createGame({
    size: "xsmall",
    seed: 19,
    boot: {
      autoWelcome: false,
      variant: { id: "test-variant", flag: (context) => flagEvents.push(context.index) },
      storageKey: "hexsweeper-test-variant-run-v1",
      runKind: "test-variant",
    },
  });
  playToClear(game, { seed: 19, leave: 6, flagFirst: true });
  const { state } = game;
  assert.strictEqual(state.won, true);
  assert.strictEqual(tally(state).flagged, state.mineCount - 6, "the engine flagged faces in a variant's run");
  assert.strictEqual(flagEvents.length, state.mineCount - 6);
});

test("the win fires on the last safe face and never before, on every board size", () => {
  // Dig-only, flag-as-you-go and chording play-throughs. Each move is checked.
  const plans = [
    { size: "xsmall", seeds: [1, 2, 3, 4, 5, 6] },
    { size: "easy", seeds: [1, 2, 3, 4] },
    { size: "medium", seeds: [1, 2, 3] },
    { size: "hard", seeds: [1, 2] },
    { size: "xlarge", seeds: [1, 2] },
  ];
  const faces = { xsmall: 162, easy: 362, medium: 1002, hard: 1442, xlarge: 2252 };
  let games = 0, moves = 0;
  for (const plan of plans) {
    for (const seed of plan.seeds) {
      const style = seed % 3;
      const game = createGame({ size: plan.size, seed: seed * 1009 });
      sizeKeyCheck(game, plan.size);
      assert.strictEqual(game.state.cells.length, faces[plan.size]);
      // A pentagon as the first dig on some boards: five neighbors kept clear.
      const pentagon = game.state.tiles.findIndex((t) => t.isPentagon);
      const played = playToClear(game, {
        seed,
        firstDig: seed % 2 ? pentagon : undefined,
        leave: style === 0 ? game.api.mineTargetForDifficulty(faces[plan.size]) : seed,
        flagFirst: style === 1,
        chord: style !== 0,
      });
      games++;
      moves += played.moves;
    }
  }
  console.log(`    ${games} boards, ${moves} moves checked`);
});

if (failures) {
  console.error(`\n${failures} cleared-sphere test(s) failed.`);
  process.exit(1);
}
console.log("Cleared sphere tests passed.");
