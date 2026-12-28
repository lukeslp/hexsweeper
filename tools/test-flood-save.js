#!/usr/bin/env node
/**
 * File Purpose: A save taken while a flood is still rolling out keeps the
 *   cells the flood has already chosen, and a board finished by that flood
 *   loads as won.
 * Primary Functions: boot, openRest.
 * Inputs: core.js, run in a vm with a seeded Math.random, full effects and a
 *   frozen clock, so a flood stays pending. Outputs: exit 0 on pass, 1 on fail.
 *
 * Classic and Infinite save when the page is hidden or closed. The flood opens
 * its cells over most of a second, so a refresh in that time used to cover
 * them again, and a win that landed inside the wave was never declared.
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");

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
    clientWidth: 800,
    clientHeight: 600,
    width: 800,
    height: 600,
    style: {},
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    addEventListener() {},
    setAttribute() {},
    focus() {},
    tagName: "CANVAS",
  };
}

function makeElement() {
  const classes = new Set();
  return {
    hidden: true,
    disabled: false,
    textContent: "",
    innerText: "",
    dataset: {},
    style: {},
    classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle() {},
      contains: (name) => classes.has(name),
    },
    setAttribute() {},
    getAttribute() { return null; },
    addEventListener() {},
    focus() {},
    appendChild() {},
    closest() { return null; },
    tagName: "DIV",
  };
}

function boot(seed) {
  const canvas = makeCanvas();
  const elements = {};
  for (const id of ["stats-mines", "stats-time", "modal-overlay", "stats-toggle"]) {
    elements[id] = makeElement();
  }
  const sandbox = {
    console,
    document: {
      visibilityState: "visible",
      hidden: false,
      documentElement: { setAttribute() {}, style: {} },
      body: { dataset: {}, classList: makeElement().classList, appendChild() {}, style: {} },
      activeElement: null,
      getElementById: (id) => (id === "gameCanvas" ? canvas : elements[id] || null),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      createElement: () => makeElement(),
    },
    localStorage: memoryStorage({ "hexsweeper-effects-v1": "full" }),
    sessionStorage: memoryStorage(),
    location: { search: "", pathname: "/" },
    navigator: { userAgent: "" },
    performance: { now: () => 5000 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: () => 1,
    clearTimeout() {},
    URL,
    URLSearchParams,
    Set,
    Map,
    Date,
    Path2D: class Path2D {
      moveTo() {}
      lineTo() {}
      closePath() {}
    },
    Math: Object.assign(Object.create(Math), { random: seeded(seed) }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    devicePixelRatio: 1,
    innerWidth: 800,
    innerHeight: 600,
    getComputedStyle: () => ({ visibility: "visible" }),
  };
  sandbox.window = sandbox;
  sandbox.global = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "core.js"), "utf8"), sandbox, { filename: "core.js" });
  const api = sandbox.Hexsweeper.boot({ canvasId: "gameCanvas", difficulty: "easy" });
  return { api, state: api.state };
}

function keyOf(cell) {
  return cell.q + "," + cell.r;
}

function openRest(api, state) {
  let guard = 0;
  while (guard++ < 400) {
    const next = [...state.map.values()].find(
      (cell) => !cell.isMine && !cell.revealed && !cell._pendingReveal && !cell.flagged
    );
    if (!next) return;
    api.dig(keyOf(next));
  }
  throw new Error("could not reach the end of the safe cells");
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

const cellsOf = (state) => [...state.map.values()];

console.log("Flood save tests…");

test("a save during the opening flood keeps every cell the flood chose", () => {
  const played = boot(4);
  const start = cellsOf(played.state).find((cell) => cell.q === 0 && cell.r === 0);
  played.api.dig(keyOf(start));
  const pending = cellsOf(played.state).filter((cell) => cell._pendingReveal);
  assert.ok(pending.length > 0, "the flood committed at once, so nothing is tested");
  const open = cellsOf(played.state).filter((cell) => cell.revealed).length;
  const saved = played.api.exportRunState();
  const missing = pending.filter((cell) => !saved.revealed.includes(keyOf(cell)));
  assert.strictEqual(missing.length, 0, `${missing.length} of ${pending.length} flooded cells are missing from the save`);
  assert.strictEqual(new Set(saved.revealed).size, saved.revealed.length, "a cell is saved twice");
  assert.strictEqual(saved.revealed.length, open + pending.length);
  assert.strictEqual(saved.cleared, saved.revealed.length, "the cleared count does not match the open cells");

  const restored = boot(99);
  assert.strictEqual(restored.api.applyRunState(saved), true, "the save would not load");
  for (const cell of pending) {
    assert.strictEqual(restored.state.map.get(keyOf(cell)).revealed, true, `cell ${keyOf(cell)} is covered again`);
  }
  assert.strictEqual(restored.state.isGameOver, false, "an unfinished board loaded as over");
});

test("a save while the winning flood rolls out loads as a win", () => {
  const played = boot(4);
  openRest(played.api, played.state);
  const pending = cellsOf(played.state).filter((cell) => cell._pendingReveal);
  assert.ok(pending.length > 0, "the flood committed at once, so nothing is tested");
  const saved = played.api.exportRunState();
  const restored = boot(99);
  assert.strictEqual(restored.api.applyRunState(saved), true, "the save would not load");
  const covered = cellsOf(restored.state).filter((cell) => !cell.isMine && !cell.revealed);
  assert.strictEqual(covered.length, 0, `${covered.length} safe cells are covered again`);
  assert.strictEqual(restored.state.isGameOver, true, "every safe cell is open and the game goes on");
  assert.strictEqual(restored.state.win, true);
});

test("a save with no flood pending is unchanged", () => {
  const played = boot(4);
  const cells = cellsOf(played.state);
  played.api.dig("0,0");
  // Let the wave finish, then save.
  for (const cell of cells) if (cell._pendingReveal) { cell.revealed = true; cell._pendingReveal = false; }
  played.state.floodPending = 0;
  const saved = played.api.exportRunState();
  assert.strictEqual(saved.revealed.length, cells.filter((cell) => cell.revealed).length);
  assert.strictEqual(saved.cleared, played.state.clearedSafe | 0);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log("All passed");
