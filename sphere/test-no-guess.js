#!/usr/bin/env node
/**
 * File Purpose: A plain Sphere board never needs a guess (issue #84).
 * Primary Functions: createGame, playWithoutGuessing, forcedFaces.
 * Inputs: sphere.js and hexasphere.js, run in a vm with the real geometry and
 *   a seeded Math.random. Outputs: exit 0 on pass, 1 on fail.
 *
 * A player's first Medium sphere stopped right after the opening: 20 covered
 * faces touched a number, 72 mine layouts fitted every number, and no face
 * was the same in all of them. The deal was plain random, and about one
 * Medium deal in seven has such a spot. The engine now deals again until the
 * board can be cleared by the numbers alone.
 *
 * The check here is not the engine's. The engine reasons with one number and
 * with pairs of numbers; this file asks the full question instead: of every
 * mine layout that fits the open numbers, is some covered face the same in
 * all of them? A board the engine accepts must pass that too. Like the engine,
 * it never uses the count of mines left.
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Hexasphere = require(path.join(__dirname, "hexasphere.js"));

const sphereSource = fs.readFileSync(path.join(__dirname, "sphere.js"), "utf8");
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

/** Boot the real engine on real geometry. `boot` is passed to SphereSweeper.boot. */
function createGame(options) {
  const canvas = makeCanvas();
  const elements = {};
  for (const id of ["stats-mines", "stats-time", "sphere-banner", "banner-msg", "banner-meta", "banner-actions", "banner-undo-btn", "banner-again-btn", "lost-undo-btn", "reset-btn", "sphere-announce", "count-style-toast"]) {
    elements[id] = makeElement();
  }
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
    localStorage: memoryStorage({ [SIZE_KEY]: options.size }),
    sessionStorage: memoryStorage(),
    location: { search: "", pathname: "/sphere/", href: "https://example.test/sphere/" },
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
    Math: Object.assign(Object.create(Math), { random: seeded(options.seed) }),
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
  const api = sandbox.SphereSweeper.boot(Object.assign({ autoWelcome: false }, options.boot));
  return { api, state: api.getState() };
}

/**
 * Every covered face that is the same in all mine layouts fitting the clues.
 * A clue is { faces: [covered face ids], need: mines among them }.
 * Returns { safe: [...], mines: [...] }; both empty means the next dig is a guess.
 */
function forcedFaces(clues) {
  const ids = [...new Set(clues.flatMap((c) => c.faces))];
  const local = new Map(ids.map((id, i) => [id, i]));
  const cons = clues.map((c) => ({ faces: c.faces.map((f) => local.get(f)), need: c.need }));
  const touching = ids.map(() => []);
  cons.forEach((c, ci) => c.faces.forEach((f) => touching[f].push(ci)));
  const value = new Int8Array(ids.length).fill(-1);
  const need = cons.map((c) => c.need);
  const free = cons.map((c) => c.faces.length);
  const trail = [];

  function set(face, mine) {
    const todo = [[face, mine]];
    while (todo.length) {
      const [f, m] = todo.pop();
      if (value[f] !== -1) {
        if (value[f] !== m) return false;
        continue;
      }
      value[f] = m;
      trail.push(f);
      let broken = false;
      for (const ci of touching[f]) {
        free[ci]--;
        if (m) need[ci]--;
        if (need[ci] < 0 || need[ci] > free[ci]) broken = true;
      }
      if (broken) return false;
      for (const ci of touching[f]) {
        if (!free[ci]) continue;
        if (need[ci] === 0) cons[ci].faces.forEach((g) => value[g] === -1 && todo.push([g, 0]));
        else if (need[ci] === free[ci]) cons[ci].faces.forEach((g) => value[g] === -1 && todo.push([g, 1]));
      }
    }
    return true;
  }
  function undoTo(mark) {
    while (trail.length > mark) {
      const f = trail.pop();
      const m = value[f];
      value[f] = -1;
      for (const ci of touching[f]) {
        free[ci]++;
        if (m) need[ci]++;
      }
    }
  }
  /** Find one layout that fits, from the current partial one. */
  function fits(onLayout) {
    let pick = -1;
    let tightest = Infinity;
    for (let ci = 0; ci < cons.length; ci++) {
      if (free[ci] > 0 && free[ci] < tightest) {
        tightest = free[ci];
        pick = cons[ci].faces.find((f) => value[f] === -1);
      }
    }
    if (pick === -1) {
      onLayout(value);
      return true;
    }
    for (const mine of [1, 0]) {
      const mark = trail.length;
      const found = set(pick, mine) && fits(onLayout);
      undoTo(mark);
      if (found) return true;
    }
    return false;
  }

  const canBeMine = new Uint8Array(ids.length);
  const canBeSafe = new Uint8Array(ids.length);
  const note = (layout) => layout.forEach((m, f) => (m ? (canBeMine[f] = 1) : (canBeSafe[f] = 1)));
  assert.ok(fits(note), "the open numbers contradict each other");
  for (let f = 0; f < ids.length; f++) {
    for (const mine of [1, 0]) {
      if (mine ? canBeMine[f] : canBeSafe[f]) continue;
      if (set(f, mine)) fits(note);
      undoTo(0);
    }
  }
  return {
    safe: ids.filter((_, f) => canBeSafe[f] && !canBeMine[f]),
    mines: ids.filter((_, f) => canBeMine[f] && !canBeSafe[f]),
  };
}

/**
 * Play on from the faces the first dig opened, digging only faces proved
 * safe. Returns how many safe faces stay covered when no proof is left.
 */
function playWithoutGuessing(state) {
  const { tiles, cells } = state;
  const open = cells.map((c) => c.revealed);
  const mine = cells.map(() => false);
  const dig = (start) => {
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (open[i]) continue;
      assert.strictEqual(cells[i].isMine, false, `the checker proved face ${i} safe and it is a mine`);
      open[i] = true;
      if (cells[i].neighborMines === 0) stack.push(...tiles[i].neighborIndices);
    }
  };
  for (;;) {
    const clues = [];
    cells.forEach((cell, i) => {
      if (!open[i]) return;
      const faces = tiles[i].neighborIndices.filter((j) => !open[j] && !mine[j]);
      const found = tiles[i].neighborIndices.filter((j) => mine[j]).length;
      if (faces.length) clues.push({ faces, need: cell.neighborMines - found });
    });
    if (!clues.length) break;
    const forced = forcedFaces(clues);
    if (!forced.safe.length && !forced.mines.length) break;
    forced.mines.forEach((i) => {
      assert.strictEqual(cells[i].isMine, true, `the checker proved face ${i} a mine and it is safe`);
      mine[i] = true;
    });
    forced.safe.forEach(dig);
  }
  return cells.filter((c, i) => !c.isMine && !open[i]).length;
}

/** Deal `count` boards of one size from one seeded engine; first digs move around the sphere. */
function deals(size, count, seed, boot, each) {
  const game = createGame({ size, seed, boot });
  const { api, state } = game;
  const pickFirst = seeded(seed ^ 0x5eed);
  for (let n = 0; n < count; n++) {
    if (n) api.reset();
    const first = Math.floor(pickFirst() * state.cells.length);
    assert.strictEqual(api.digAt(first), true, `${size} deal ${n}: the first dig did not resolve`);
    each(state, first, n);
  }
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

console.log("sphere: no board needs a guess");

/*
 * The screenshot on issue #84, face by face. Columns run left to right; rows
 * are doubled, so a face's neighbours are (c, r±2) and (c±1, r±1). Numbers are
 * open faces. The six faces the player flagged are left covered here.
 */
const REPORTED = {
  "0,2": 2, "0,4": 3,
  "1,1": 1, "1,3": 1,
  "2,0": 1, "2,2": 0, "2,4": 1, "2,6": 2,
  "3,-1": 2, "3,1": 1, "3,3": 0, "3,5": 0, "3,7": 1,
  "4,2": 1, "4,4": 0, "4,6": 0, "4,8": 2,
  "5,-1": 2, "5,1": 1, "5,3": 0, "5,5": 0, "5,7": 2,
  "6,0": 2, "6,2": 2, "6,4": 1, "6,6": 1,
  "7,5": 2, "7,7": 2,
};
const REPORTED_FLAGS = ["1,5", "4,0", "5,9", "6,8", "7,1", "7,3"];

test("the reported position has no safe move: the six flags are all it proves", () => {
  const around = (key) => {
    const [c, r] = key.split(",").map(Number);
    return [[c, r - 2], [c, r + 2], [c - 1, r - 1], [c - 1, r + 1], [c + 1, r - 1], [c + 1, r + 1]].map((p) => p.join(","));
  };
  const cluesWith = (flags) =>
    Object.entries(REPORTED)
      .map(([key, number]) => ({
        faces: around(key).filter((k) => !(k in REPORTED) && !flags.includes(k)),
        need: number - around(key).filter((k) => flags.includes(k)).length,
      }))
      .filter((clue) => clue.faces.length);
  const first = forcedFaces(cluesWith([]));
  assert.deepStrictEqual(first.mines.sort(), REPORTED_FLAGS.slice().sort(), "the numbers prove exactly the six flagged mines");
  assert.deepStrictEqual(first.safe, []);
  const then = forcedFaces(cluesWith(REPORTED_FLAGS));
  assert.deepStrictEqual(then, { safe: [], mines: [] }, "with the flags down, nothing more can be proved");
});

const BATCH = [
  ["xsmall", 60, 162],
  ["easy", 60, 362],
  ["medium", 40, 1002],
  ["hard", 25, 1442],
  ["xlarge", 15, 2252],
];

for (const [size, count, faces] of BATCH) {
  test(`${size}: ${count} deals clear with no guess, and the old promises hold`, () => {
    deals(size, count, 84, {}, (state, first, n) => {
      const label = `${size} deal ${n} (first dig ${first})`;
      assert.strictEqual(state.cells.length, faces);
      const mines = state.cells.filter((c) => c.isMine).length;
      assert.strictEqual(mines, Math.round(faces * 0.17), `${label}: the mine count changed`);
      assert.strictEqual(state.mineCount, mines);
      assert.strictEqual(state.cells[first].neighborMines, 0, `${label}: the first dig is not an opening`);
      assert.strictEqual(state.isGameOver, false);
      state.cells.forEach((cell, i) => {
        const count = state.tiles[i].neighborIndices.filter((j) => state.cells[j].isMine).length;
        assert.strictEqual(cell.neighborMines, count, `${label}: face ${i} shows the wrong number`);
      });
      assert.strictEqual(playWithoutGuessing(state), 0, `${label}: safe faces are left that no number proves`);
    });
  });
}

test("the check has teeth: plain random deals (noGuess: false) do get stuck", () => {
  let stuck = 0;
  deals("medium", 40, 84, { noGuess: false }, (state) => {
    if (playWithoutGuessing(state) > 0) stuck++;
  });
  assert.ok(stuck > 0, "40 plain Medium deals all cleared; the checker would not notice a regression");
});

test("variants keep the plain deal", () => {
  // Find a seed whose plain deal gets stuck, so the two deals must differ.
  const plainDeal = (seed, boot) => {
    const { api, state } = createGame({ size: "easy", seed, boot });
    api.digAt(0);
    return { state, mines: state.cells.map((c, i) => (c.isMine ? i : -1)).filter((i) => i >= 0) };
  };
  let seed = 1;
  while (playWithoutGuessing(plainDeal(seed, { noGuess: false }).state) === 0) {
    seed++;
    assert.ok(seed < 500, "no stuck plain deal in 500 seeds");
  }
  const plain = plainDeal(seed, { noGuess: false });
  // A fixed run id keeps the variant from drawing its own from Math.random,
  // so the same seed gives the same shuffle.
  const variant = plainDeal(seed, {
    variant: {},
    storageKey: "test-variant-run-v1",
    runKind: "test-variant",
    createRunId: () => "test-run",
  });
  const sphere = plainDeal(seed, {});
  assert.deepStrictEqual(variant.mines, plain.mines, `seed ${seed}: a variant's deal changed`);
  assert.notDeepStrictEqual(sphere.mines, plain.mines, `seed ${seed}: plain Sphere kept a deal that needs a guess`);
  assert.strictEqual(playWithoutGuessing(sphere.state), 0);
});

if (failures) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall passed");
