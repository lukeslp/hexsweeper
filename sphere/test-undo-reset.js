#!/usr/bin/env node
/**
 * File Purpose: Undo brings back the sphere a Reset or a size change replaced
 *   (issue #67), and saves written before that still load.
 * Primary Functions: createGame, snapshot, begun.
 * Inputs: sphere.js and hexasphere.js, run in a vm with the real geometry, a
 *   seeded Math.random and timers the test drives. Outputs: exit 0 on pass, 1
 *   on fail.
 *
 * On a phone Undo, New sphere and Flag sit in one row. A thumb that missed
 * lost the whole run, because a reset emptied the one-step undo as well.
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Hexasphere = require(path.join(__dirname, "hexasphere.js"));

const sphereSource = fs.readFileSync(path.join(__dirname, "sphere.js"), "utf8");
const RUN_KEY = "hexsweeper-sphere-run-v2";
const RUN_KEY_V1 = "hexsweeper-sphere-run-v1";
const SIZE_KEY = "hexsweeper-sphere-size-v1";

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
  for (const id of ["stats-mines", "stats-time", "sphere-banner", "banner-msg", "banner-meta", "banner-actions", "banner-undo-btn", "banner-again-btn", "lost-undo-btn", "reset-btn", "sphere-announce", "count-style-toast"]) {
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
    location: { search: options.search || "", pathname: "/sphere/", href: "https://example.test/sphere/" },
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
  state.cells.findIndex((c) => c.isMine === mine && !c.revealed && !c.flagged);

/** A game in progress: several digs, three flags, 42 seconds, a turned view. */
function begun(options) {
  const game = createGame(options);
  const { api, state } = game;
  assert.strictEqual(api.digAt(0), true, "the first dig did not resolve");
  for (let i = 0; i < 3; i++) assert.strictEqual(api.flagAt(covered(state, true)), true);
  for (let i = 0; i < 4; i++) assert.strictEqual(api.digAt(covered(state, false)), true);
  assert.strictEqual(state.isGameOver, false, "the fixture ended its own run");
  game.seconds(42);
  Object.assign(state, { rotX: 0.4, rotY: -1.1, rotZ: 0.2, zoomFactor: 0.9 });
  return game;
}

function assertBlank(state, size) {
  assert.strictEqual(state.difficulty, size);
  assert.strictEqual(state.cells.some((c) => c.revealed || c.flagged), false, "the new sphere is not blank");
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

console.log("Undo after a reset tests…");

for (const size of ["xsmall", "medium", "xlarge"]) {
  test(`Reset, then Undo: the ${size} sphere comes back whole (issue #67)`, () => {
    const game = begun({ size });
    const { api, state } = game;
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
  const game = begun({ size: "medium" });
  const { api, state, localStorage } = game;
  const before = snapshot(state);
  api.setSize("xsmall");
  assertBlank(state, "xsmall");
  assert.strictEqual(api.undo(), true);
  assertSame(snapshot(state), before);
  assert.strictEqual(localStorage.getItem("hexsweeper-sphere-size-v2"), "medium", "the next launch would start on the wrong size");
});

test("after the Undo the clock runs on and the run is saved again", () => {
  const game = begun();
  const { api, state } = game;
  api.reset();
  assert.strictEqual(game.localStorage.getItem(RUN_KEY), null, "a reset leaves the old run saved");
  game.seconds(5);
  assert.strictEqual(state.timeElapsed, 0, "the clock runs on an untouched sphere");
  api.undo();
  assert.strictEqual(game.clocks(), 1, "one clock, not two");
  game.seconds(3);
  assert.strictEqual(state.timeElapsed, 45);
  api.digAt(covered(state, false));

  const reopened = createGame({ stored: { [RUN_KEY]: JSON.stringify(game.saved()) } });
  assertSame(snapshot(reopened.state), snapshot(state));
});

test("Reset instead of Undo after a mine: Undo returns the lost sphere, then takes the move back", () => {
  const { api, state, elements } = begun();
  const playing = snapshot(state);
  const mine = covered(state, true);
  api.digAt(mine);
  assert.strictEqual(state.isGameOver && !state.won, true);
  const lost = snapshot(state);

  elements["reset-btn"].click();
  assert.strictEqual(elements["lost-undo-btn"].hidden, true, "the loss Undo stays over a new sphere");
  assert.strictEqual(api.undo(), true);
  // A lost board shows every mine; one that carried a flag shows the mine, as after a reload.
  assertSame({ ...snapshot(state), flags: null }, { ...lost, flags: null });
  assert.strictEqual(state.detonatorIdx, mine);
  assert.strictEqual(elements["lost-undo-btn"].hidden, false, "the lost sphere came back without its Undo");

  elements["lost-undo-btn"].click();
  assertSame(snapshot(state), playing);
});

test("a cleared sphere comes back cleared, with its card", () => {
  const { api, state, elements } = begun();
  while (!state.isGameOver) api.digAt(covered(state, false));
  assert.strictEqual(state.won, true);
  const before = snapshot(state);
  elements["banner-again-btn"].click();
  assertBlank(state, "xsmall");
  api.undo();
  assertSame(snapshot(state), before);
  assert.strictEqual(elements["sphere-banner"].classList.contains("visible"), true);
  assert.strictEqual(elements["banner-msg"].textContent, "Cleared the sphere!");
});

test("a second Reset, a size or a stray flag on the new sphere does not lose the old one", () => {
  const { api, state } = begun();
  const before = snapshot(state);
  api.reset();
  api.reset();
  api.setSize("easy");
  api.setSize("medium");
  api.flagAt(5);
  api.reset();
  assert.strictEqual(api.undo(), true);
  assertSame(snapshot(state), before);
  assert.strictEqual(api.undoRestoresSphere(), false);
});

test("one dig on the new sphere can still be backed out; a second lets the old sphere go", () => {
  const back = begun();
  const before = snapshot(back.state);
  back.api.reset();
  back.api.digAt(3);
  assert.strictEqual(back.api.undoRestoresSphere(), false, "Undo would skip the dig");
  assert.strictEqual(back.api.undo(), true);
  assert.strictEqual(back.state.cells.some((c) => c.revealed), false);
  assert.strictEqual(back.api.undoRestoresSphere(), true);
  assert.strictEqual(back.api.undo(), true);
  assertSame(snapshot(back.state), before);

  const on = begun();
  on.api.reset();
  on.api.digAt(3);
  on.api.digAt(covered(on.state, false));
  assert.strictEqual(on.api.undo(), true, "the move undo still works");
  const kept = snapshot(on.state);
  assert.ok(kept.open.length > 0);
  assert.strictEqual(on.api.canUndo(), false, "Undo would replace a sphere in play");
  assert.strictEqual(on.api.undo(), false);
  assertSame(snapshot(on.state), kept);
});

test("flags alone are worth bringing back; an untouched sphere is not", () => {
  const { api, state } = createGame();
  api.reset();
  assert.strictEqual(api.canUndo(), false, "Undo is on with nothing to restore");
  assert.strictEqual(api.undo(), false);
  api.flagAt(7);
  const before = snapshot(state);
  api.reset();
  assert.strictEqual(api.undo(), true);
  assertSame(snapshot(state), before);
});

test("saves from earlier versions load, and survive a Reset and Undo", () => {
  const source = begun({ size: "easy" });
  source.api.flagAt(covered(source.state, true));
  const current = source.saved();
  // v2 as 1.0.20 wrote it is today's format; before the trackball it had no
  // roll; v1 sat under its own key.
  const noRoll = { ...current };
  delete noRoll.rotZ;
  const eras = {
    "v2 save": { [RUN_KEY]: JSON.stringify(current) },
    "v2 save without a roll": { [RUN_KEY]: JSON.stringify(noRoll) },
    "v1 save": { [RUN_KEY_V1]: JSON.stringify({ ...noRoll, v: 1 }) },
  };
  for (const [era, stored] of Object.entries(eras)) {
    const { api, state } = createGame({ stored });
    const loaded = snapshot(state);
    assert.strictEqual(loaded.size, "easy", era);
    assert.deepStrictEqual([...loaded.open], current.revealed, era);
    assert.deepStrictEqual([...loaded.flags], current.flagged, era);
    assert.strictEqual(loaded.time, 42, era);
    assert.strictEqual(api.canUndo(), false, `${era}: Undo is on before any move`);
    api.reset();
    assert.strictEqual(api.undo(), true, era);
    assertSame(snapshot(state), loaded, era);
  }
});

test("a preview board (?deal=1) is not written over the player's save", () => {
  const game = createGame({ size: "medium", search: "?deal=1" });
  const before = snapshot(game.state);
  assert.ok(before.open.length > 0);
  game.api.reset();
  assert.strictEqual(game.api.undo(), true);
  assertSame(snapshot(game.state), before);
  assert.strictEqual(game.localStorage.getItem(RUN_KEY), null);
});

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

test("a save of a dealt board with nothing open loads as an undealt board", () => {
  // What Undo of the opening used to write.
  const source = createGame({ seed: 11 });
  source.api.digAt(4);
  const stale = { ...source.saved(), revealed: [] };
  assert.ok(stale.mines.length > 0 && stale.first === false);
  const { api, state } = createGame({ stored: { [RUN_KEY]: JSON.stringify(stale) } });
  assert.strictEqual(state.isFirstClick, true);
  assert.strictEqual(mineFaces(state).length, 0);
  api.digAt(stale.mines[0]);
  assert.strictEqual(state.isGameOver, false, "the first dig after loading detonated");
  assert.strictEqual(state.cells[stale.mines[0]].neighborMines, 0);
});

console.log(failures ? `\n${failures} failed` : "\nAll passed");
process.exit(failures ? 1 : 0);
