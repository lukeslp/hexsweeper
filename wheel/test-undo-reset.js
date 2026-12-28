#!/usr/bin/env node
/**
 * File Purpose: in the Water Wheel, Undo brings back the sphere a Reset or a
 *   size change replaced, and saves written before that still load.
 * Primary Functions: createGame, snapshot, begun.
 * Inputs: sphere.js and hexasphere.js, run in a vm with the real geometry, a
 *   seeded Math.random and timers the test drives. Outputs: exit 0 on pass, 1
 *   on fail.
 *
 * The Sphere's twin is sphere/test-undo-reset.js. Here a reset used to keep
 * the old one-step undo, so Undo stamped the old sphere's open faces onto the
 * new one, which had no mines yet.
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Hexasphere = require(path.join(__dirname, "hexasphere.js"));

const sphereSource = fs.readFileSync(path.join(__dirname, "sphere.js"), "utf8");
const RUN_KEY = "hexwheel-run-v3";
const RUN_KEY_V2 = "hexwheel-run-v2";
const RUN_KEY_V1 = "hexwheel-run-v1";
const SIZE_KEY = "hexwheel-size-v2";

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

function makeCanvas() {
  const gradient = { addColorStop() {} };
  const base = {
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
    measureText: () => ({ width: 0 }),
  };
  const context = new Proxy(base, {
    get: (target, property) => (property in target ? target[property] : () => {}),
    set: (target, property, value) => {
      target[property] = value;
      return true;
    },
  });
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
  const listeners = {};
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
    addEventListener: (type, fn) => { listeners[type] = fn; },
    click: () => listeners.click({ preventDefault() {}, stopPropagation() {} }),
    focus() {},
  };
}

/**
 * Boot the real engine on real geometry. `size` is a CONFIG id; `stored` seeds
 * localStorage. `seconds(n)` runs the game clock, which is the only interval the
 * engine starts.
 */
function createGame(options) {
  options = options || {};
  const canvas = makeCanvas();
  const elements = {};
  for (const id of ["stats-mines", "stats-time", "sphere-banner", "banner-msg", "banner-meta", "banner-actions", "banner-undo-btn", "banner-again-btn", "reset-btn", "wheel-alert", "sphere-announce", "count-style-toast"]) {
    elements[id] = makeElement();
  }
  const localStorage = memoryStorage(
    Object.assign({ [SIZE_KEY]: options.size || "xsmall" }, options.stored || {})
  );
  const intervals = new Map();
  let nextInterval = 1;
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
    localStorage,
    sessionStorage: memoryStorage(),
    location: { search: options.search || "", pathname: "/wheel/", href: "https://example.test/wheel/" },
    navigator: { userAgent: "" },
    performance: { now: () => (clock += 16) },
    requestAnimationFrame: () => 1,
    setInterval: (fn) => {
      intervals.set(nextInterval, fn);
      return nextInterval++;
    },
    clearInterval: (id) => intervals.delete(id),
    setTimeout: () => 1,
    clearTimeout() {},
    URL,
    URLSearchParams,
    Uint8Array,
    Float32Array,
    Set,
    Map,
    Date,
    Math: Object.assign(Object.create(Math), { random: seeded(options.seed || 67) }),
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
  const api = sandbox.SphereSweeper.boot({ autoWelcome: false });
  return {
    api,
    state: api.getState(),
    elements,
    localStorage,
    clocks: () => intervals.size,
    seconds: (n) => {
      for (let i = 0; i < n; i++) for (const fn of [...intervals.values()]) fn();
    },
    saved: () => JSON.parse(localStorage.getItem(RUN_KEY)),
  };
}

/** Everything a player would call "my game", copied out of the live state. */
function snapshot(state) {
  const pick = (test) => state.cells.map((c, i) => (test(c) ? i : -1)).filter((i) => i >= 0);
  return {
    size: state.difficulty,
    faces: state.cells.length,
    mines: pick((c) => c.isMine),
    open: pick((c) => c.revealed),
    doused: pick((c) => c.doused),
    armed: state.armedMineIdx,
    rescues: state.rescueCount,
    flags: pick((c) => c.flagged),
    numbers: state.cells.map((c) => c.neighborMines),
    flagsPlaced: state.flagsPlaced,
    mineCount: state.mineCount,
    time: state.timeElapsed,
    first: state.isFirstClick,
    over: state.isGameOver,
    won: state.won,
    view: [state.rotX, state.rotY, state.rotZ, state.zoomFactor],
  };
}

/** Compare two snapshots by field, so a failure names it, not 1002 numbers. */
function assertSame(actual, expected, label) {
  const differ = Object.keys(expected).filter((key) => JSON.stringify(actual[key]) !== JSON.stringify(expected[key]));
  assert.strictEqual(differ.join(", "), "", `${label ? `${label}: ` : ""}these differ from the sphere before: ${differ.join(", ")}`);
}

const covered = (state, mine) =>
  state.cells.findIndex((c) => c.isMine === mine && !c.revealed && !c.flagged && !c.doused);

/** A game in progress: several digs, three flags, 42 seconds, a turned view. */
function begun(options) {
  const game = createGame(options);
  const { api, state } = game;
  api.digAt(0);
  for (let i = 0; i < 3; i++) api.flagAt(covered(state, true));
  for (let i = 0; i < 4; i++) api.digAt(covered(state, false));
  assert.strictEqual(state.isGameOver, false, "the fixture ended its own run");
  game.seconds(42);
  Object.assign(state, { rotX: 0.4, rotY: -1.1, rotZ: 0.2, zoomFactor: 0.9 });
  return game;
}

function assertBlank(state, size) {
  assert.strictEqual(state.difficulty, size);
  assert.strictEqual(state.cells.some((c) => c.revealed || c.flagged || c.doused), false, "the new sphere is not blank");
  assert.strictEqual(state.timeElapsed, 0);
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

console.log("Water Wheel undo after a reset tests…");

for (const size of ["xsmall", "medium", "xlarge"]) {
  test(`Reset, then Undo: the ${size} sphere comes back whole`, () => {
    const { api, state } = begun({ size });
    const before = snapshot(state);
    assert.ok(before.open.length >= 5 && before.flags.length === 3 && before.time === 42);
    api.reset();
    assertBlank(state, size);
    assert.strictEqual(api.canUndo(), true, "Undo is off right after a reset");
    assert.strictEqual(api.undo(), true, "Undo refused right after a reset");
    assertSame(snapshot(state), before);
  });
}

test("a size change, then Undo: the old sphere comes back at its old size", () => {
  const { api, state, localStorage } = begun({ size: "medium" });
  const before = snapshot(state);
  api.setSize("xsmall");
  assertBlank(state, "xsmall");
  assert.strictEqual(api.undo(), true);
  assertSame(snapshot(state), before);
  assert.strictEqual(localStorage.getItem(SIZE_KEY), "medium", "the next launch would start on the wrong size");
});

test("after the Undo the clock runs on and the run is saved again", () => {
  const game = begun();
  const { api, state } = game;
  api.reset();
  assert.strictEqual(game.localStorage.getItem(RUN_KEY), null, "a reset leaves the old run saved");
  api.undo();
  assert.strictEqual(game.clocks(), 1, "one clock, not two");
  game.seconds(3);
  assert.strictEqual(state.timeElapsed, 45);
  api.digAt(covered(state, false));
  const reopened = createGame({ stored: { [RUN_KEY]: JSON.stringify(game.saved()) } });
  assertSame(snapshot(reopened.state), snapshot(state));
});

test("a Reset while a mine is armed: Undo brings the mine back with its fuse held", () => {
  const { api, state } = begun();
  const mine = covered(state, true);
  const playing = snapshot(state);
  api.digAt(mine);
  assert.strictEqual(state.armedMineIdx, mine, "the dig did not arm the mine");
  const armed = snapshot(state);
  api.reset();
  assert.strictEqual(state.armedMineIdx, -1);
  api.undo();
  assertSame(snapshot(state), armed);
  assert.ok(state.fusePausedAt > 0, "the fuse burns before the player is back on the sphere");
  assert.ok(state.fuseDeadline > state.fusePausedAt, "the fuse came back spent");
  api.undo();
  assertSame(snapshot(state), playing, "the move undo came back too");
});

test("a second reset or size change keeps the sphere worth keeping", () => {
  const { api, state } = begun({ size: "medium" });
  const before = snapshot(state);
  api.reset();
  api.reset();
  api.setSize("xsmall");
  api.flagAt(4);
  api.setSize("easy");
  assert.strictEqual(api.undo(), true);
  assertSame(snapshot(state), before);
});

test("one dig on the new sphere can be taken back too; the second lets the old one go", () => {
  const { api, state } = begun();
  const before = snapshot(state);
  api.reset();
  api.digAt(0);
  api.undo();
  assert.strictEqual(state.cells.some((c) => c.revealed), false, "Undo did not take the dig back");
  assert.strictEqual(api.undo(), true);
  assertSame(snapshot(state), before);

  api.reset();
  api.digAt(0);
  api.digAt(covered(state, false));
  api.undo();
  assert.strictEqual(api.canUndo(), false, "the old sphere is still offered after two digs");
});

test("an untouched sphere leaves nothing to undo", () => {
  const { api } = createGame();
  api.reset();
  api.setSize("medium");
  assert.strictEqual(api.canUndo(), false);
  assert.strictEqual(api.undo(), false);
});

for (const [key, change] of [
  [RUN_KEY, () => {}],
  [RUN_KEY, (save) => { delete save.rotZ; }],
  [RUN_KEY_V2, (save) => { save.v = 2; delete save.rotZ; delete save.armed; }],
  [RUN_KEY_V1, (save) => { save.v = 1; delete save.rotZ; delete save.armed; delete save.doused; delete save.rescues; }],
]) {
  test(`a save from before (${key}) loads, and Undo restores it after a reset`, () => {
    const old = begun();
    const save = old.saved();
    change(save);
    const game = createGame({ stored: { [key]: JSON.stringify(save) } });
    const loaded = snapshot(game.state);
    assertSame({ ...loaded, view: null }, { ...snapshot(old.state), time: save.time, view: null });
    game.api.reset();
    game.api.undo();
    assertSame(snapshot(game.state), loaded);
  });
}

const mineFaces = (state) =>
  state.cells.map((c, i) => (c.isMine ? i : -1)).filter((i) => i >= 0);

test("Undo of the opening takes the deal back: the next dig is a safe opening", () => {
  const game = createGame({ seed: 11 });
  const { api, state } = game;
  api.digAt(4);
  game.seconds(5);
  const dealt = mineFaces(state);
  assert.ok(dealt.length > 0, "the opening dealt no mines");
  assert.strictEqual(api.undo(), true);
  assert.strictEqual(state.cells.some((c) => c.revealed), false, "Undo left a face open");
  assert.strictEqual(state.isFirstClick, true, "the board still counts as dealt");
  assert.strictEqual(mineFaces(state).length, 0, "mines are still down under a covered board");
  assert.strictEqual(game.clocks(), 0, "the clock runs on a board with no dig");
  assert.strictEqual(state.timeElapsed, 0);
  assert.strictEqual(game.localStorage.getItem(RUN_KEY), null, "the undone deal is still saved");
  // Every face that was a mine in the undone deal is now a safe first dig.
  for (const face of dealt.slice(0, 6)) {
    api.digAt(face);
    assert.strictEqual(state.isGameOver, false, `face ${face}, a mine in the undone deal, detonated`);
    assert.strictEqual(state.cells[face].neighborMines, 0, `face ${face} was not an opening`);
    api.undo();
  }
});

test("flags placed before the opening survive its Undo, on an undealt board", () => {
  const game = createGame({ seed: 11 });
  const { api, state } = game;
  api.flagAt(9);
  api.digAt(4);
  api.undo();
  assert.strictEqual(state.cells[9].flagged, true);
  assert.strictEqual(state.isFirstClick, true);
  assert.strictEqual(mineFaces(state).length, 0);
  const save = game.saved();
  assert.strictEqual(save.first, true);
  assert.deepStrictEqual(save.mines, []);
  assert.deepStrictEqual(save.flagged, [9]);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log("All passed");
