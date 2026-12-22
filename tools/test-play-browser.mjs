#!/usr/bin/env node
// Three play contracts in a real browser:
//   1. Classic (bounded.html): after a mine hit, Undo stands in the toolbar
//      beside Play again and puts the board back as it was before the dig. A
//      win offers no Undo.
//   2. Sphere (index.html): a first visit on a phone starts on Small; a saved
//      size always wins; desktops and tablets keep Medium.
//   3. Sphere, web and app page (build/app, so run export-collection.py --app
//      first): on a 320px phone New sphere stands clear of its neighbors, and
//      Undo right after it brings the old sphere back.
//   4. Classic and Infinite: the same for Reset, New board and a size change,
//      which share the flat engine (core.js).
// CHROME_PATH picks the browser; HEXSWEEPER_SKIP_BROWSER=1 skips the file
// where Chrome is not installed. PORT pins the local server (default: any).

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, extname, join, normalize } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const chromePath = process.env.CHROME_PATH || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium", "/usr/bin/chromium-browser",
].find(existsSync);
if (process.env.HEXSWEEPER_SKIP_BROWSER === "1") {
  console.log("play contracts (browser): skipped");
  process.exit(0);
}
if (!chromePath) throw new Error("Chrome is unavailable; set CHROME_PATH to an installed browser");

const delay = (ms) => new Promise((done) => setTimeout(done, ms));
async function waitFor(fn, message, timeout = 10000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await delay(50);
  }
  throw new Error(`${message}${last ? `: ${last.message}` : ""}`);
}

const mime = { ".css": "text/css", ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const file = normalize(join(root, pathname.replace(/^\/+/, "") || "index.html"));
    if (!file.startsWith(`${root}/`)) throw new Error("outside root");
    const data = await readFile(file);
    response.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    response.end(data);
  } catch (_) {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((done) => server.listen(Number(process.env.PORT) || 0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(join(tmpdir(), "hexsweeper-play-"));
const chrome = spawn(chromePath, [
  "--headless=new",
  "--no-first-run",
  "--no-default-browser-check",
  "--remote-debugging-port=0",
  `--user-data-dir=${profile}`,
  "about:blank",
], { stdio: "ignore" });

let socket;
try {
  // On a fresh CI runner the first start has taken over 30 s while Chrome is read from a cold disk.
  const debugPort = await waitFor(async () => Number((await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n", 1)[0]) || 0, "Chrome did not expose DevTools", 120000);
  const target = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((t) => t.type === "page" && t.webSocketDebuggerUrl), "Chrome did not create a page");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener("open", done, { once: true });
    socket.addEventListener("error", fail, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const { done, fail } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) fail(new Error(msg.error.message));
    else done(msg.result);
  });
  const send = (method, params = {}) => new Promise((done, fail) => {
    const id = ++nextId;
    pending.set(id, { done, fail });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const open = async (path, ready) => {
    await send("Page.navigate", { url: base + path });
    await waitFor(() => evaluate(`document.readyState === "complete" && (${ready})`), `${path} did not load`);
  };
  // A phone is a small, touch-only screen: hover none, pointer coarse.
  const device = async ({ width, height, touch }) => {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: !!touch });
    await send("Emulation.setTouchEmulationEnabled", touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  };
  await send("Runtime.enable");
  await send("Page.enable");
  // Seeded deals, so every run plays the same boards (mulberry32).
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
    let a = 20261117;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })()` });

  // ---- 1. Classic: Undo after a mine hit -----------------------------------
  await device({ width: 412, height: 860, touch: false });
  await open("/bounded.html?size=easy", "(typeof classicGame === \"object\" && !!classicGame)");
  await evaluate(`localStorage.clear(); localStorage.setItem("hexsweeper-effects-v1", "reduced")`);
  await open("/bounded.html?size=easy", "(typeof classicGame === \"object\" && !!classicGame) && document.body.dataset.controlFrame === 'hex-classic'");
  const settled = () => waitFor(() => evaluate("classicGame.state.floodPending === 0"), "flood never settled");
  const openKeys = `[...classicGame.state.map.values()].filter((c) => c.revealed).map((c) => c.q + "," + c.r).sort().join(" ")`;
  const visible = (id) => `(() => { const n = document.getElementById(${JSON.stringify(id)}); return !!n && !n.hidden && n.getClientRects().length > 0; })()`;

  // Every point of the board takes a real click: nothing invisible (the closed
  // menu's readouts and close button once did) sits over the canvas.
  const covered = await evaluate(`(() => {
    const canvas = classicGame.state.canvas, rect = canvas.getBoundingClientRect(), out = new Set();
    for (let y = rect.top + 1; y < Math.min(rect.bottom, innerHeight); y += 3) for (let x = rect.left + 1; x < Math.min(rect.right, innerWidth); x += 3) {
      const el = document.elementFromPoint(x, y);
      if (!el || el === canvas) continue;
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        const css = getComputedStyle(n);
        if (css.opacity === "0" || css.visibility === "hidden") { out.add(el.id || n.id || el.tagName); break; }
      }
    }
    return [...out].join(", ");
  })()`);
  expect(!covered, `Classic: invisible elements catch clicks over the board (${covered})`);
  expect(await evaluate(`document.getElementById("undo-btn").hidden`), "Classic: Undo shows before any loss");
  expect(await evaluate("classicGame.canUndo() === false"), "Classic: a fresh board claims an undo");
  await evaluate(`classicGame.dig("0,0")`);
  await settled();
  expect(await evaluate("classicGame.canUndo() === false"), "Classic: the first (always safe) dig left an undo");
  // A second safe dig, so the snapshot holds a real board.
  await evaluate(`(() => { const c = [...classicGame.state.map.values()].find((c) => !c.revealed && !c.isMine && !c.flagged); classicGame.dig(c); })()`);
  await settled();
  // Flag one mine: the loss must not take the flag back.
  const flagKey = await evaluate(`(() => { const c = [...classicGame.state.map.values()].filter((c) => c.isMine && !c.revealed)[0]; classicGame.toggleFlag(c); return c.q + "," + c.r; })()`);
  const before = await evaluate(openKeys);
  const beforeTime = await evaluate("classicGame.state.timeElapsed");
  const mineKey = await evaluate(`(() => { const c = [...classicGame.state.map.values()].find((c) => c.isMine && !c.flagged && !c.revealed); classicGame.dig(c); return c.q + "," + c.r; })()`);
  await waitFor(() => evaluate("classicGame.state.isGameOver"), "Classic: digging a mine did not end the board");
  expect(await evaluate("classicGame.state.win === false"), "Classic: a mine hit counted as a win");
  expect(await evaluate(`document.getElementById("end-note").textContent.startsWith("Mine hit")`), "Classic: the end line does not say Mine hit");
  expect(await evaluate(visible("again-btn")), "Classic: Play again is not shown after a loss");
  expect(await evaluate(visible("undo-btn")), "Classic: Undo is not shown after a loss");
  expect(await evaluate(`!!document.getElementById("undo-btn").closest(".control-toolbar .control-actions")`), "Classic: Undo is not in the toolbar's action group");
  expect(await evaluate(`document.getElementById("undo-btn").getAttribute("aria-label") === "Undo last move"`), "Classic: Undo is not named like Sphere's (Undo last move)");
  expect(await evaluate("localStorage.getItem('hexsweeper-classic-run-v1') === null"), "Classic: a lost run is still saved");

  await evaluate(`document.getElementById("undo-btn").click()`);
  await delay(250);
  expect(await evaluate("classicGame.state.isGameOver === false"), "Classic: Undo left the board over");
  expect(await evaluate(openKeys) === before, "Classic: Undo did not restore the open cells from before the dig");
  expect(await evaluate(`!classicGame.state.map.get(${JSON.stringify(mineKey)}).revealed`), "Classic: the mine that went off is still open");
  expect(await evaluate(`classicGame.state.map.get(${JSON.stringify(flagKey)}).flagged`), "Classic: Undo dropped a flag placed before the loss");
  expect(await evaluate("classicGame.state.detonator === null"), "Classic: Undo kept the detonator");
  expect((await evaluate("classicGame.state.timeElapsed")) >= beforeTime, "Classic: Undo moved the clock backwards past the dig");
  expect(await evaluate(`document.getElementById("undo-btn").hidden && document.getElementById("again-btn").hidden`), "Classic: end controls stay up after Undo");
  expect(await evaluate("classicGame.canUndo() === false"), "Classic: Undo is more than one step");
  expect(await evaluate(`document.activeElement && document.activeElement.id === "gameCanvas"`), "Classic: focus is not on the board after Undo");
  await waitFor(() => evaluate("JSON.parse(localStorage.getItem('hexsweeper-classic-run-v1') || 'null')?.over === false"), "Classic: the run is not saved again after Undo").catch((e) => failures.push(e.message));
  expect(await evaluate("classicGame.undo() === false"), "Classic: a second undo did something");

  // The board plays on: clear it and the win offers no Undo.
  for (let guard = 0; guard < 200; guard++) {
    const left = await evaluate(`(() => { const c = [...classicGame.state.map.values()].find((c) => !c.revealed && !c.isMine && !c._pendingReveal); if (!c || classicGame.state.isGameOver) return 0; if (c.flagged) classicGame.toggleFlag(c); classicGame.dig(c); return 1; })()`);
    await settled();
    if (!left) break;
  }
  await waitFor(() => evaluate("classicGame.state.isGameOver && classicGame.state.win === true"), "Classic: clearing the board did not win").catch((e) => failures.push(e.message));
  expect(await evaluate(visible("again-btn")), "Classic: Play again is not shown after a win");
  expect(await evaluate(`document.getElementById("undo-btn").hidden`), "Classic: a win offers Undo");

  // A chord that opens a mine is one undo step too. Flag a safe neighbor of
  // a number so the count is "satisfied" wrongly, then click the number.
  // Not every opening shows a 1 beside a mine and a safe hex; deal again
  // until one does.
  let chordKey = null;
  for (let deal = 0; deal < 20 && !chordKey; deal++) {
    await evaluate(`document.getElementById("again-btn").click()`);
    await waitFor(() => evaluate("classicGame.state.isFirstClick && !classicGame.state.isGameOver"), "Classic: Play again did not deal a fresh board");
    await evaluate(`classicGame.dig("0,0")`);
    await settled();
    chordKey = await evaluate(`(() => {
      const g = classicGame;
      for (const c of g.state.map.values()) {
        if (!c.revealed || c.neighborMines !== 1) continue;
        const ns = g.getNeighbors(c.q, c.r).filter((n) => !n.revealed);
        const safe = ns.find((n) => !n.isMine);
        if (!safe || !ns.some((n) => n.isMine)) continue;
        g.toggleFlag(safe);
        return c.q + "," + c.r;
      }
      return null;
    })()`);
  }
  expect(!!chordKey, "Classic: no number to chord in 20 deals");
  if (chordKey) {
    // Find the number on screen through the board's own hover hit test.
    const spot = await evaluate(`(() => {
      const canvas = classicGame.state.canvas, rect = canvas.getBoundingClientRect();
      for (let y = 2; y < rect.height; y += 4) for (let x = 2; x < rect.width; x += 4) {
        canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: rect.left + x, clientY: rect.top + y, bubbles: true }));
        if (classicGame.state.hoveredKey === ${JSON.stringify(chordKey)}) return { x: rect.left + x, y: rect.top + y };
      }
      return null;
    })()`);
    expect(!!spot, "Classic: the chord number is not on screen");
    if (spot) {
      const beforeChord = await evaluate(openKeys);
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x: spot.x, y: spot.y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
      }
      await waitFor(() => evaluate("classicGame.state.isGameOver && classicGame.state.win === false"), "Classic: the chord onto a mine did not end the board").catch(async (e) => {
        const why = await evaluate(`JSON.stringify((() => {
          const s = classicGame.state, c = s.map.get(${JSON.stringify(chordKey)}), canvas = s.canvas, r = canvas.getBoundingClientRect();
          const el = document.elementFromPoint(${spot.x}, ${spot.y});
          return { spot: ${JSON.stringify(spot)}, el: el ? (el.id || el.className || el.tagName) : null, rect: [r.left, r.top, r.width, r.height], canvas: [canvas.width, canvas.height], view: [innerWidth, innerHeight, devicePixelRatio, scrollX, scrollY],
            over: s.isGameOver, win: s.win, first: s.isFirstClick, hovered: s.hoveredKey, cell: c && { revealed: c.revealed, n: c.neighborMines, flags: classicGame.getNeighbors(c.q, c.r).filter((n) => n.flagged).length },
            opened: [...s.map.values()].filter((x) => x.revealed).length, opened0: ${JSON.stringify(beforeChord.split(" ").length)}, ua: navigator.userAgent };
        })())`).catch((err) => err.message);
        failures.push(`${e.message} (${why})`);
      });
      expect(await evaluate(visible("undo-btn")), "Classic: a chord onto a mine offers no Undo");
      await evaluate(`document.getElementById("undo-btn").click()`);
      await delay(250);
      expect(await evaluate("classicGame.state.isGameOver === false"), "Classic: Undo after a chord left the board over");
      expect(await evaluate(openKeys) === beforeChord, "Classic: Undo after a chord did not restore the board");
    }
  }

  // ---- 2. Sphere: first-visit size ------------------------------------------
  const sphereSize = async (viewport, saved) => {
    await device(viewport);
    await open("/index.html", "!!window.HEXSWEEPER_SPHERE_GAME");
    await evaluate(`localStorage.clear()${saved ? `; localStorage.setItem("hexsweeper-sphere-size-v2", ${JSON.stringify(saved)})` : ""}`);
    await open("/index.html", "!!window.HEXSWEEPER_SPHERE_GAME");
    const got = await evaluate("({ size: HEXSWEEPER_SPHERE_GAME.getState().difficulty, faces: HEXSWEEPER_SPHERE_GAME.getState().cells.length, saved: localStorage.getItem('hexsweeper-sphere-size-v2') })");
    return got;
  };
  const phone = { width: 412, height: 860, touch: true };
  let got = await sphereSize(phone);
  expect(got.size === "easy", `Sphere: a first visit on a phone starts on ${got.size}, want easy (Small)`);
  expect(got.faces === 362, `Sphere: phone first visit has ${got.faces} faces, want 362`);
  expect(got.saved === null, "Sphere: the phone default was written as a saved choice");
  got = await sphereSize({ width: 860, height: 412, touch: true });
  expect(got.size === "easy", `Sphere: a landscape phone starts on ${got.size}, want easy`);
  got = await sphereSize(phone, "medium");
  expect(got.size === "medium", `Sphere: a saved Medium on a phone became ${got.size}`);
  got = await sphereSize(phone, "hard");
  expect(got.size === "hard", `Sphere: a saved Large on a phone became ${got.size}`);
  got = await sphereSize({ width: 1280, height: 800, touch: false });
  expect(got.size === "medium", `Sphere: desktop first visit starts on ${got.size}, want medium`);
  got = await sphereSize({ width: 412, height: 860, touch: false });
  expect(got.size === "medium", `Sphere: a narrow desktop window starts on ${got.size}, want medium`);
  got = await sphereSize({ width: 820, height: 1180, touch: true });
  expect(got.size === "medium", `Sphere: a tablet first visit starts on ${got.size}, want medium`);

  // ---- 3. Sphere: a mistaken Reset on a small phone (issue #67) --------------
  // The web page, and the sealed app page, which keeps Undo, New sphere and
  // Flag in one row; both on the narrowest phone, with real taps.
  const board = `JSON.stringify((() => { const s = HEXSWEEPER_SPHERE_GAME.getState(); return [s.difficulty, s.timeElapsed, s.flagsPlaced, s.cells.map((c) => (c.isMine ? 1 : 0) + (c.revealed ? 2 : 0) + (c.flagged ? 4 : 0)).join("")]; })())`;
  const box = (id) => evaluate(`(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
  const tap = async (id) => {
    const { x, y } = await box(id);
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await delay(120);
  };
  // Clear space between two buttons, whichever way they are laid out.
  const apart = (a, b) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
  for (const path of ["/index.html", "/build/app/index.html"]) {
    await device({ width: 320, height: 568, touch: true });
    await open(path, "!!window.HEXSWEEPER_SPHERE_GAME && !!document.getElementById('qc-reset')");
    await evaluate("localStorage.clear(); sessionStorage.clear()");
    await open(`${path}?fresh=1`, "!!window.HEXSWEEPER_SPHERE_GAME && !!document.getElementById('qc-reset')");
    await delay(300);
    const [undo, reset, flag, help] = await Promise.all(["qc-undo", "qc-reset", "qc-flag", "qc-help"].map(box));
    expect([undo, reset, flag, help].every((b) => b.w >= 48 && b.h >= 48 && b.left >= 0 && b.right <= 320), `${path}: a button is under 48px or off a 320px screen`);
    expect(apart(undo, reset) >= 16, `${path}: New sphere is ${apart(undo, reset)}px from Undo, want 16 or more`);
    expect(apart(reset, flag) >= 16, `${path}: New sphere is ${apart(reset, flag)}px from Flag, want 16 or more`);
    expect(apart(flag, help) >= 16, `${path}: Flag is ${apart(flag, help)}px from Help, want 16 or more`);

    await evaluate(`(() => { const g = HEXSWEEPER_SPHERE_GAME, s = g.getState(); g.digAt(0); g.flagAt(s.cells.findIndex((c) => c.isMine)); g.digAt(s.cells.findIndex((c) => !c.isMine && !c.revealed)); g.pauseTimer(); s.timeElapsed = 42; })()`);
    const played = await evaluate(board);
    await tap("qc-reset");
    expect(await evaluate("!HEXSWEEPER_SPHERE_GAME.getState().cells.some((c) => c.revealed || c.flagged)"), `${path}: New sphere did not deal a blank sphere`);
    await waitFor(() => evaluate(`document.getElementById("qc-undo").getAttribute("aria-disabled") === "false"`), `${path}: Undo is off after New sphere`).catch((e) => failures.push(e.message));
    await tap("qc-undo");
    expect(await evaluate(board) === played, `${path}: Undo did not bring the old sphere back`);
    expect(await evaluate("!!localStorage.getItem('hexsweeper-sphere-run-v2')"), `${path}: the restored sphere is not saved`);
  }

  // ---- 4. Classic and Infinite: a mistaken Reset (the flat engine, core.js) --
  const flat = (game) => ({
    // What a player would call "my board", in one string.
    board: `JSON.stringify((() => { const s = ${game}.state, on = (t) => [...s.map.values()].filter(t).map((c) => c.q + "," + c.r).sort(); return { size: s.currentDifficulty, first: s.isFirstClick, over: s.isGameOver, time: s.timeElapsed, cleared: s.clearedSafe, flagsPlaced: s.flagsPlaced, open: on((c) => c.revealed), flags: on((c) => c.flagged), zoom: +s.viewZoom.toFixed(3), cam: [Math.round(s.camTX), Math.round(s.camTY)] }; })())`,
    mines: `(() => [...${game}.state.map.values()].filter((c) => c.isMine).map((c) => c.q + "," + c.r))()`,
    settled: () => waitFor(() => evaluate(`${game}.state.floodPending === 0`), "flood never settled"),
    // The first dig if the board needs one, two more on numbers, a flag, 42 seconds.
    play: `(() => { const g = ${game}; if (g.state.isFirstClick) g.dig("0,0"); const all = () => [...g.state.map.values()].filter((c) => !c.revealed && !c.flagged); for (let i = 0; i < 2; i++) g.dig(all().filter((c) => !c.isMine && c.neighborMines > 0).sort((a, b) => a.ring - b.ring)[0]); g.toggleFlag(all().filter((c) => c.isMine).sort((a, b) => a.ring - b.ring)[0]); g.state.timeElapsed = 42; })()`,
    lose: `(() => { const g = ${game}; g.dig([...g.state.map.values()].filter((c) => c.isMine && !c.flagged && !c.revealed).sort((a, b) => a.ring - b.ring)[0]); })()`,
  });
  const shown = (id) => evaluate(visible(id));

  await device({ width: 320, height: 568, touch: true });
  const classicReady = "(typeof classicGame === 'object' && !!classicGame) && document.body.dataset.controlFrame === 'hex-classic'";
  await open("/bounded.html?size=easy", classicReady);
  await evaluate(`localStorage.clear(); localStorage.setItem("hexsweeper-effects-v1", "reduced")`);
  await open("/bounded.html?size=easy", classicReady);
  const classic = flat("classicGame");
  await tap("reset-btn");
  expect(!(await shown("undo-btn")), "Classic: Reset on an untouched board offers Undo");
  await evaluate(classic.play);
  await classic.settled();
  const classicPlayed = await evaluate(classic.board);
  const classicMines = JSON.stringify(await evaluate(classic.mines));
  await tap("reset-btn");
  expect(await evaluate("classicGame.state.isFirstClick && classicGame.state.clearedSafe === 0"), "Classic: Reset did not deal a fresh board");
  expect(await shown("undo-btn"), "Classic: Undo is not offered right after Reset");
  expect(await evaluate(`document.getElementById("undo-btn").getAttribute("aria-label") === "Bring back the last board"`), "Classic: after Reset, Undo does not say it brings the board back");
  const [classicUndoBox, classicResetBox] = await Promise.all(["undo-btn", "reset-btn"].map(box));
  expect(classicUndoBox.w >= 48 && classicUndoBox.h >= 48, "Classic: Undo is under 48px");
  expect(apart(classicUndoBox, classicResetBox) >= 16, "Classic: Undo is under 16px from Reset");
  await tap("undo-btn");
  expect(await evaluate(classic.board) === classicPlayed, "Classic: Undo after Reset did not bring the board back");
  expect(JSON.stringify(await evaluate(classic.mines)) === classicMines, "Classic: Undo after Reset moved the mines");
  expect(!(await shown("undo-btn")), "Classic: Undo stays after bringing the board back");
  expect(await evaluate(`document.activeElement?.id === "gameCanvas" && document.getElementById("end-note").textContent === "Last board restored"`), "Classic: focus or the spoken line is wrong after the board returns");
  await waitFor(() => evaluate("JSON.parse(localStorage.getItem('hexsweeper-classic-run-v1') || 'null')?.time >= 42"), "Classic: the restored board is not saved").catch((e) => failures.push(e.message));

  // A size change, and a second one on top of it.
  const classicAgainPlayed = await evaluate(classic.board);
  await evaluate(`document.querySelector('.diff-option[data-val="hard"]').click()`);
  await evaluate(`document.querySelector('.diff-option[data-val="medium"]').click()`);
  expect(await evaluate("classicGame.state.currentDifficulty === 'medium'"), "Classic: the size did not change");
  await tap("undo-btn");
  expect(JSON.parse(await evaluate(classic.board)).open.join() === JSON.parse(classicAgainPlayed).open.join(), "Classic: Undo after a size change did not bring the board back");
  expect(await evaluate("classicGame.state.currentDifficulty === 'easy' && document.querySelector('.diff-option.active').dataset.val === 'easy'"), "Classic: the old size did not come back");

  // Play again instead of Undo after a mine: the lost board returns, with its own Undo.
  const beforeLoss = JSON.parse(await evaluate(classic.board));
  await evaluate(classic.lose);
  await waitFor(() => evaluate("classicGame.state.isGameOver"), "Classic: digging a mine did not end the board");
  await tap("again-btn");
  expect(await shown("undo-btn"), "Classic: Play again after a loss offers no way back");
  await tap("undo-btn");
  expect(await evaluate(`classicGame.state.isGameOver && !!classicGame.state.detonator && document.getElementById("end-note").textContent.startsWith("Mine hit")`), "Classic: the lost board did not come back lost");
  expect(await shown("undo-btn") && await evaluate(`document.getElementById("undo-btn").getAttribute("aria-label") === "Undo last move"`), "Classic: the lost board came back without its Undo");
  await tap("undo-btn");
  expect(JSON.parse(await evaluate(classic.board)).open.join() === beforeLoss.open.join(), "Classic: the losing move was not taken back");

  // The second dig on the new board lets the old one go.
  await tap("reset-btn");
  await evaluate(`classicGame.dig("0,0")`);
  await classic.settled();
  expect(await shown("undo-btn"), "Classic: one dig on the new board already lost the old one");
  await evaluate(`(() => { const g = classicGame; g.dig([...g.state.map.values()].find((c) => !c.revealed && !c.isMine)); })()`);
  await classic.settled();
  expect(!(await shown("undo-btn")), "Classic: the old board is still offered after two digs");

  // A board saved before this change (the same shape) resumes, then survives a Reset.
  // (Set from another page: leaving Classic writes its live board.)
  await open("/privacy.html", "true");
  await evaluate(`localStorage.setItem("hexsweeper-classic-run-v1", ${JSON.stringify(JSON.stringify({ v: 1, endless: false, difficulty: "easy", density: 0.15, radius: 5, first: false, over: false, win: null, endReason: null, finish: null, cleared: 1, flags: 1, mineCount: 2, time: 9, cam: [0, 0], zoom: 1, mines: ["1,0", "3,-1"], revealed: ["0,0"], flagged: ["1,0"], torn: [], kind: "classic", savedAt: 1 }))})`);
  await open("/bounded.html?size=easy&resume=1", classicReady);
  const resumed = JSON.parse(await evaluate(classic.board));
  expect(resumed.open.join() === "0,0" && resumed.flags.join() === "1,0" && resumed.time >= 9, "Classic: a save from before did not load");
  await tap("reset-btn");
  await tap("undo-btn");
  expect(JSON.parse(await evaluate(classic.board)).open.join() === "0,0", "Classic: a resumed save did not survive Reset");

  const infiniteReady = "(typeof HEXSWEEPER_TEST_GAME === 'object' && !!HEXSWEEPER_TEST_GAME) && document.body.dataset.controlFrame === 'hex-infinite'";
  // The page keeps its game to itself; hand the test the API that boot returns.
  const spy = await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { let real; Object.defineProperty(window, "Hexsweeper", { configurable: true, get: () => real, set: (v) => { const boot = v.boot; v.boot = (...a) => (window.HEXSWEEPER_TEST_GAME = boot(...a)); real = v; } }); })()` });
  await open("/infinite.html", infiniteReady);
  await evaluate(`localStorage.clear(); localStorage.setItem("hexsweeper-effects-v1", "reduced")`);
  await open("/infinite.html?fresh=1", infiniteReady);
  const infinite = flat("HEXSWEEPER_TEST_GAME");
  await infinite.settled();
  expect(!(await shown("undo-btn")), "Infinite: a first visit offers Undo");
  await tap("reset-btn");
  await infinite.settled();
  expect(!(await shown("undo-btn")), "Infinite: New board on an untouched board offers Undo");
  await evaluate(infinite.play);
  await infinite.settled();
  await evaluate("HEXSWEEPER_TEST_GAME.setCamera(60, -40); HEXSWEEPER_TEST_GAME.setZoom(1.3, null, { persist: false })");
  await delay(200);
  await evaluate("HEXSWEEPER_TEST_GAME.state.timeElapsed = 42");
  const infinitePlayed = await evaluate(infinite.board);
  const infiniteMines = await evaluate(infinite.mines);
  await tap("reset-btn");
  expect(await evaluate(infinite.board) !== infinitePlayed, "Infinite: New board did not deal a new board");
  expect(await shown("undo-btn"), "Infinite: Undo is not offered right after New board");
  const [infUndo, infFlag, infReset] = await Promise.all(["undo-btn", "flag-btn", "reset-btn"].map(box));
  expect(infUndo.w >= 48 && infUndo.h >= 48 && infUndo.right <= infFlag.left && apart(infUndo, infReset) >= 16, "Infinite: Undo is under 48px, after Flag, or beside New board");
  // One dig on the new board, and Undo at once, while its flood still rolls.
  await evaluate(`localStorage.setItem("hexsweeper-effects-v1", "full"); HEXSWEEPER_TEST_GAME.dig("0,0")`);
  expect(await shown("undo-btn"), "Infinite: one dig on the new board already lost the old one");
  await tap("undo-btn");
  await infinite.settled();
  const back = JSON.parse(await evaluate(infinite.board)), was = JSON.parse(infinitePlayed);
  back.time = was.time = 0;
  expect(JSON.stringify(back) === JSON.stringify(was), `Infinite: Undo after New board did not bring the board back (${Object.keys(was).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(back[k])).join(", ")})`);
  const minesBack = new Set(await evaluate(infinite.mines));
  expect(infiniteMines.every((k) => minesBack.has(k)), "Infinite: Undo after New board moved the mines");
  expect(!(await shown("undo-btn")), "Infinite: Undo stays after bringing the board back");
  expect(await evaluate("Object.keys(localStorage).some((k) => { try { return JSON.parse(localStorage.getItem(k))?.time >= 42; } catch (_) { return false; } })"), "Infinite: the restored board is not saved");
  // A second New board keeps the first run; the player's second dig lets it go.
  await evaluate(`localStorage.setItem("hexsweeper-effects-v1", "reduced")`);
  await tap("reset-btn");
  await tap("reset-btn");
  await infinite.settled();
  expect(await shown("undo-btn"), "Infinite: a second New board lost the run worth keeping");
  await evaluate(infinite.play);
  await infinite.settled();
  expect(!(await shown("undo-btn")), "Infinite: the old board is still offered after two digs");
  await evaluate(infinite.lose);
  await waitFor(() => evaluate("HEXSWEEPER_TEST_GAME.state.isGameOver"), "Infinite: digging a mine did not end the board");
  await tap("reset-btn");
  await infinite.settled();
  expect(!(await shown("undo-btn")), "Infinite: New board after a loss offers the lost board");
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: spy.identifier });
} finally {
  try { socket?.close(); } catch (_) {}
  chrome.kill();
  server.close();
  await delay(200);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

if (failures.length) {
  console.error(`play contracts (browser) failed (${failures.length})`);
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log("play contracts (browser): ok");
