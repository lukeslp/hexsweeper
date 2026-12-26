#!/usr/bin/env node
// Android's light motion frames, in a real browser with real touch events
// (issue #53, "Numbers disappear when I touch the screen").
//
// On Android, on a board of 642 faces or more, a device that cannot hold 25
// frames a second while the sphere turns gets "light" moving frames: no
// counts, no depth, no glows. The report was a phone where that started at
// some point in a long game, blanked the board at every touch, and stayed
// that way until the app was restarted.
//
// What this checks, under an Android phone profile:
//   1. a fast device keeps the numbers and the relief while it drags;
//   2. a slow spell puts the drag on light frames (the engine decides this
//      from its own frame timing; nothing here sets its state);
//   3. a finger that only rests on the sphere, as a tap or a hold-to-flag
//      does, sees the full frame from the moment it lands;
//   4. a finger that stops in the middle of a drag gets the full frame back
//      under it, and loses it again only while it moves;
//   5. once the device is fast again the numbers come back to the drag
//      without a reload;
//   6. a device that is still slow goes back to the light frames, and for
//      longer each time it is found slow twice running;
//   7. the resting frame is the full one.
//
// How it measures: the page's canvas calls are counted per painted frame
// (clearRect starts a frame, fillText is a count label, fill is a face or a
// wall of the relief). The device's speed is played through the clock:
// performance.now() and the frame timestamps run on a virtual clock that
// steps FAST_MS or SLOW_MS at every screen refresh (while a finger travels,
// at every refresh after a touch move), so the engine reads 60 or 20 frames
// a second whatever the machine running the test can do, and "later" is a
// jump of that clock. Everything else is the real page: real
// touch events, the real draw path. It shows what the engine decides, not
// how fast any phone is.
//
// Usage:
//   node tools/test-sphere-light-frames-browser.mjs                 # sphere/
//   node tools/test-sphere-light-frames-browser.mjs wheel/index.html
//   HEXSWEEPER_LIGHT_TABLE=1 ...   prints every check, not only the failures

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { existsSync } from "node:fs";

const root = resolve(new URL("..", import.meta.url).pathname);
const pagePath = (process.argv[2] || "sphere/index.html").replace(/^\/+/, "");
const showTable = process.env.HEXSWEEPER_LIGHT_TABLE === "1";
const chromePath = process.env.CHROME_PATH || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((p) => existsSync(p));
// Virtual frame time. The engine's floor is 40 ms a frame (25 a second).
const FAST_MS = 16.7;
const SLOW_MS = 50;
// Longer than any time the engine keeps a board on light frames.
const LATER_MS = 30 * 60 * 1000;
// Moves to drag for: the engine judges 16 frame gaps at a time, so a drag of
// SAMPLE_FRAMES + 4 moves always completes one judgement.
const SAMPLE_FRAMES = 16;
// A busy machine can take seconds per frame; the clock above keeps the
// engine's view steady, so only these real-time limits feel the load.
const STALL_MS = 10 * 60 * 1000;
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; SM-A566B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

const mime = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, message, timeout = 20000) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await delay(80);
  }
  throw new Error(`${message}${lastError ? `: ${lastError.message}` : ""}`);
}

function startServer() {
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const file = normalize(join(root, pathname.replace(/^\/+/, "")));
      if (!file.startsWith(`${root}/`)) throw new Error("outside root");
      const data = await readFile(file);
      response.writeHead(200, {
        "content-type": mime[extname(file)] || "application/octet-stream",
        "cache-control": "no-store",
      });
      response.end(data);
    } catch (_) {
      response.writeHead(404);
      response.end("Not found");
    }
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

function cdp(socket) {
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve: done, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else done(message.result);
  });
  return (method, params = {}) =>
    new Promise((done, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve: done, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
}

// Runs in the page: finds the game, counts what each frame paints, and owns
// the clock. It reads the engine's state only to
// set the board up and to aim the camera; the checks read the canvas calls.
const PAGE_PROBE = String.raw`(() => {
  const game = [window.HEXSWEEPER_SPHERE_GAME, window.sphereGame, window.wheelGame]
    .concat([typeof sphereGame !== "undefined" ? sphereGame : null,
             typeof wheelGame !== "undefined" ? wheelGame : null])
    .find((g) => g && typeof g.getState === "function");
  if (!game) return false;
  const canvas = document.getElementById("gameCanvas") || document.querySelector("canvas");
  const probe = (window.__light = { game, frames: [] });
  let cur = null;
  const P = CanvasRenderingContext2D.prototype;
  const wrap = (name, note) => {
    const real = P[name];
    P[name] = function () {
      if (this.canvas === canvas) note();
      return real.apply(this, arguments);
    };
  };
  // draw() opens every frame with one clearRect of the whole canvas.
  wrap("clearRect", () => { cur = { labels: 0, fills: 0 }; probe.frames.push(cur); });
  wrap("fillText", () => { if (cur) cur.labels++; });
  wrap("fill", () => { if (cur) cur.fills++; });
  // The virtual clock: one step per screen refresh. Callbacks that share a
  // refresh share its timestamp, so they must not each step it. In lockstep
  // (a finger travelling) it steps only on a refresh that follows a touch
  // move, as on a phone, where a moving finger reports before every frame;
  // a busy test machine can otherwise paint several frames between two
  // moves, and the engine rightly reads those as a finger at rest.
  probe.t = performance.now();
  probe.step = 0;
  probe.lockstep = false;
  let moved = false;
  window.addEventListener("touchmove", () => { moved = true; }, { capture: true, passive: true });
  performance.now = () => probe.t;
  const raf = window.requestAnimationFrame.bind(window);
  let refresh = -1;
  window.requestAnimationFrame = (callback) => raf((ts) => {
    if (ts !== refresh) {
      refresh = ts;
      if (!probe.lockstep || moved) probe.t += probe.step;
      moved = false;
    }
    callback(probe.t);
  });
  const st = () => game.getState();
  probe.mark = () => probe.frames.length;
  probe.since = (mark) => {
    const frames = probe.frames.slice(mark);
    return { labels: frames.map((f) => f.labels), fills: frames.map((f) => f.fills) };
  };
  // How long the engine is holding this board on light frames, if it says.
  probe.holdMs = () => {
    const s = st();
    const hold = s.lightMotionHolds && s.lightMotionHolds.get(s.cells.length);
    return hold ? hold.ms : null;
  };
  probe.screen = () => { const s = st(); return { cx: s.centerX, cy: s.centerY, R: s.scale }; };
  probe.setSize = (size) => {
    if (size && st().difficulty !== size) game.setSize(size);
    st().ambientSpin = false;
    return st().cells.length;
  };
  // Both boards need a spread of open faces for the label and relief checks.
  // Only Sphere gets flags. Water Wheel washes submerged flags away after
  // 700 ms, even with no finger down, so a drag can change the count during
  // the next hold. Keep the real water simulation and the strict board check.
  probe.deal = (placeFlags) => {
    const s = st();
    if (typeof game.digAt !== "function") return false;
    game.digAt(0);
    let dug = 0, flagged = 0;
    for (let k = 0; k < s.cells.length; k += 2) {
      const c = s.cells[k];
      if (c.revealed || c.flagged) continue;
      if (c.isMine) { if (placeFlags && flagged < s.mineCount * 0.5) { game.flagAt(k); flagged++; } }
      else if (dug < s.cells.length * 0.3) { game.digAt(k); dug++; }
    }
    return true;
  };
  // Turn an open face to the front, so a touch at the centre lands on a
  // face a tap does nothing to. Prefers one among other open faces.
  probe.faceOpenFront = () => {
    const s = st();
    const open = (i) => s.cells[i].revealed && !s.cells[i].isMine;
    let best = -1, bestScore = -1;
    for (let i = 0; i < s.cells.length; i++) {
      if (!open(i) || s.tiles[i].isPentagon) continue;
      const score = s.tiles[i].neighborIndices.filter(open).length;
      if (score > bestScore) { best = i; bestScore = score; }
    }
    if (best < 0) return null;
    const c = s.tiles[best].centerPoint, len = Math.hypot(c.x, c.y, c.z) || 1;
    s.rotY = s.targetRotY = Math.atan2(-c.x / len, c.z / len);
    s.rotX = s.targetRotX = Math.atan2(c.y / len, Math.hypot(c.x, c.z) / len);
    if ("rotZ" in s) s.rotZ = s.targetRotZ = 0;
    s.projectedCache = null;
    return { index: best, picked: game.pickTile(s.centerX, s.centerY) };
  };
  probe.board = () => {
    const s = st();
    return { open: s.cells.filter((c) => c.revealed).length, flags: s.flagsPlaced, over: s.isGameOver, drawError: !!s.drawErrorReported };
  };
  return true;
})()`;

let server;
let chrome;
let profile;
const failures = [];
const rows = [];
function check(ok, row) {
  rows.push(`${ok ? "ok  " : "FAIL"}  ${row}`);
  if (!ok) failures.push(row);
}

try {
  if (!chromePath) throw new Error("Chrome not found; set CHROME_PATH");
  await stat(join(root, pagePath));
  server = await startServer();
  const port = server.address().port;
  profile = await mkdtemp(join(tmpdir(), "hexsweeper-light-"));
  chrome = spawn(chromePath, [
    "--headless=new",
    // No keychain: on macOS a headless Chrome otherwise asks to store its
    // Safe Storage key and leaves a dialog on the screen.
    "--use-mock-keychain",
    "--password-store=basic",
    "--window-size=390,844",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    `--user-agent=${ANDROID_UA}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ], { stdio: "ignore" });

  const debugPort = await waitFor(async () => {
    const raw = await readFile(join(profile, "DevToolsActivePort"), "utf8");
    return Number(raw.split("\n", 1)[0]) || 0;
  }, "Chrome did not expose DevTools", 120000);
  const target = await waitFor(async () => {
    const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    return pages.find((page) => page.type === "page" && page.webSocketDebuggerUrl);
  }, "Chrome did not create a page target");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, reject) => {
    socket.addEventListener("open", done, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  const send = cdp(socket);
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) {
      const d = result.exceptionDetails;
      throw new Error((d.exception && d.exception.description) || d.text);
    }
    return result.result.value;
  };
  const pageErrors = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") {
      const d = message.params.exceptionDetails;
      pageErrors.push((d.exception && d.exception.description) || d.text);
    }
  });

  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["https://*"] });
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2.625, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Page.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/${pagePath}?welcome=0&fresh=1` });
  await waitFor(() => evaluate(PAGE_PROBE), `no sphere game on ${pagePath}`);
  await waitFor(() => evaluate("__light.game.getState().tiles && __light.game.getState().tiles.length > 0"), "board did not build");
  assertAndroid(await evaluate("/Android/i.test(navigator.userAgent)"));

  // Sphere's Medium is 1,002 faces (the report's board); the Wheel's Hard is.
  const wheel = pagePath.startsWith("wheel/");
  const size = wheel ? "hard" : "medium";
  // The clock runs from here on; a frozen one swallows the Wheel's first tap.
  await evaluate(`__light.step = ${FAST_MS}; void 0`);
  const faces = await evaluate(`__light.setSize(${JSON.stringify(size)})`);
  if (faces < 642) throw new Error(`the board has ${faces} faces; light frames need 642 or more`);
  await delay(300);
  let dealt = (await evaluate(`__light.deal(${!wheel})`)) ? await evaluate("__light.board()") : null;
  // A real tap for the first dig. A loaded machine can stretch a tap into a
  // hold, which flags the face instead, so try the faces beside it too.
  for (let attempt = 0; !(dealt && dealt.open > 0) && attempt < 6; attempt++) {
    const at = await evaluate("__light.screen()");
    await send("Input.synthesizeTapGesture", { x: at.cx + attempt * 16, y: at.cy, duration: 60, tapCount: 1, gestureSourceType: "touch" });
    await delay(400);
    dealt = await evaluate("__light.board()");
  }
  if (!dealt || !(dealt.open > 0)) throw new Error("the first dig did not open the board");
  if (dealt.over) throw new Error("the deal ended the run");
  const touch = (type, points) => send("Input.dispatchTouchEvent", {
    type,
    touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : points.map(([x, y], i) => ({ x, y, id: i + 1 })),
  });
  const twoFrames = () => evaluate("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");
  const device = (ms) => evaluate(`__light.step = ${ms}; void 0`);
  const later = (ms) => evaluate(`__light.t += ${ms}; void 0`);
  const mark = () => evaluate("__light.mark()");
  const since = (from) => evaluate(`__light.since(${from})`);
  const median = (list) => (list.length ? list.slice().sort((a, b) => a - b)[list.length >> 1] : 0);

  // Let the opening's reveal wave finish, then turn an open face to the front.
  await later(2000);
  await twoFrames();
  await delay(300);
  const front = await evaluate("__light.faceOpenFront()");
  if (!front || front.picked !== front.index) throw new Error("could not turn an open face to the front");
  await twoFrames();
  const sc = await evaluate("__light.screen()");
  // Where a travelling finger is at step i: round an ellipse about the
  // centre, at least 0.08 sphere radii a step (about 10 px on the Wheel), so
  // every move is past the engine's 6 px drag threshold.
  const wander = (i) => [sc.cx + Math.cos(i * 0.35) * sc.R * 0.4, sc.cy + Math.sin(i * 0.35) * sc.R * 0.24];
  let step = 0;

  /** Frames painted since `from`, once there are `count` of them. */
  async function frames(from, count, what) {
    return waitFor(async () => {
      const painted = await since(from);
      return painted.labels.length >= count ? painted : null;
    }, `${what}: the page stopped painting frames`, STALL_MS);
  }
  const oneFrame = () => evaluate("new Promise((r) => requestAnimationFrame(() => r()))");
  /**
   * With the finger down, move it `count` times, each move followed by the
   * frame it turns (so the engine sees one frame time pass per move, however
   * many frames the machine paints between moves), or stop once
   * `until(labels)` says so, asked from `least` moves on. Reports what each
   * frame painted while the finger travelled.
   */
  async function turn(count, until, least) {
    await evaluate("__light.lockstep = true; void 0");
    await touch("touchMove", [wander(++step)]);
    await twoFrames();
    const from = await mark();
    const deadline = Date.now() + STALL_MS;
    let painted = { labels: [], fills: [] };
    for (let moves = 1; moves <= count; moves++) {
      if (Date.now() > deadline) throw new Error("drag: the page stopped painting frames");
      await touch("touchMove", [wander(++step)]);
      await oneFrame();
      painted = await since(from);
      if (until && moves >= (least || 0) && until(painted.labels)) break;
    }
    await evaluate("__light.lockstep = false; void 0");
    return painted;
  }
  /** One whole drag: land, turn, lift. */
  async function drag(count, until, least) {
    await touch("touchStart", [wander(step)]);
    const painted = await turn(count, until, least);
    await touch("touchEnd", []);
    await twoFrames();
    return painted;
  }
  const tail = (list, n = 6) => list.slice(-n);
  const stripped = (labels) => labels.length >= 6 && tail(labels).every((n) => n === 0);
  const detailed = (labels) => labels.length >= 6 && labels.every((n) => n > 0);
  const show = (labels) => `last frames painted [${tail(labels).join(", ")}] count labels (${labels.length} frames)`;

  // 1. A fast device drags with the numbers and the relief on, throughout.
  const fast = await drag(SAMPLE_FRAMES + 4);
  check(detailed(fast.labels), `fast device, dragging: ${show(fast.labels)}`);
  const fullFills = median(fast.fills);

  // 2. A slow spell: the engine takes the light frames by its own measure.
  await device(SLOW_MS);
  const slow = await drag(SAMPLE_FRAMES * 5, stripped, SAMPLE_FRAMES);
  await device(FAST_MS);
  check(stripped(slow.labels), `slow device, dragging: ${show(slow.labels)}; expected the light frames (no labels)`);
  const lightFills = median(tail(slow.fills));
  // Sphere batches a light frame into a few compound paths; the Wheel still
  // fills every face and drops only the relief walls, so this is a "fewer",
  // not a ratio.
  check(lightFills < fullFills, `the light frames drop the relief: ${lightFills} fills a frame against ${fullFills} in full`);
  // What a full frame's fills must clear: nearer the full count than the light one.
  const reliefFloor = (fullFills + lightFills) / 2;
  const hold1 = await evaluate("__light.holdMs()");

  // 3. A finger that only rests on the sphere sees the full frame from the
  // moment it lands. The touch lands on an open face and stays down past the
  // hold-to-flag time without moving, then lifts: on an open face neither
  // the hold nor the tap acts.
  const before = await evaluate("__light.board()");
  const restTarget = await evaluate("__light.faceOpenFront()");
  if (!restTarget || restTarget.picked !== restTarget.index) throw new Error("resting touch needs an open face at the centre");
  const restScreen = await evaluate("__light.screen()");
  const restFrom = await mark();
  await touch("touchStart", [[restScreen.cx, restScreen.cy]]);
  await delay(600);
  const resting = await frames(restFrom, 4, "resting finger");
  await touch("touchEnd", []);
  await twoFrames();
  check(resting.labels.every((n) => n > 0),
    `finger resting on the sphere after the slow spell: frames painted [${resting.labels.slice(0, 10).join(", ")}] count labels; the numbers must stay`);
  check(median(resting.fills) > reliefFloor,
    `finger resting on the sphere: ${median(resting.fills)} fills a frame; the relief must stay (over ${Math.round(reliefFloor)})`);
  const after = await evaluate("__light.board()");
  check(after.open === before.open && after.flags === before.flags && !after.over,
    `the resting touch left the board as it was (open ${before.open} → ${after.open}, flags ${before.flags} → ${after.flags})`);

  // 4. A drag that pauses: light while the finger moves (the hold from the
  // slow spell is still on, though the device is fast now), full once it
  // stops with the finger still down, light again when it moves on.
  await touch("touchStart", [wander(step)]);
  const moving = await turn(10);
  check(stripped(moving.labels), `seconds after the slow spell, a moving finger: ${show(moving.labels)}; the light frames still hold`);
  const pauseFrom = await mark();
  const paused = await frames(pauseFrom, 24, "paused drag");
  check(tail(paused.labels, 4).every((n) => n > 0) && median(tail(paused.fills, 4)) > reliefFloor,
    `the finger stops mid-drag: ${show(paused.labels)}; the full frame must come back under it`);
  const movingOn = await turn(10);
  check(stripped(movingOn.labels), `the finger moves on: ${show(movingOn.labels)}; light again while it turns`);
  await touch("touchEnd", []);
  await twoFrames();

  // 5. Later, on a device that is fast again, the drag has its numbers back
  // with no reload, in every frame it paints and through the engine's next
  // sample.
  await later(LATER_MS);
  const healed = await drag(SAMPLE_FRAMES + 4);
  check(detailed(healed.labels), `fast again, ${LATER_MS / 60000} minutes later, dragging: ${show(healed.labels)}; the numbers must come back without a reload`);

  // 6. A device that is still slow goes back to the light frames. Found slow
  // again as soon as that lapses, it is held for longer.
  await device(SLOW_MS);
  const slowAgain = await drag(SAMPLE_FRAMES * 5, stripped, SAMPLE_FRAMES);
  check(stripped(slowAgain.labels), `slow again, dragging: ${show(slowAgain.labels)}; expected the light frames`);
  const hold2 = await evaluate("__light.holdMs()");
  check(hold1 === 60000 && hold2 === hold1, `a slow sample holds the light frames a minute, and a fast one in between starts that over: ${hold1} ms, then ${hold2} ms`);
  if (hold2 > 0) {
    await later(hold2 + 1000);
    const remeasured = await drag(SAMPLE_FRAMES * 5, stripped, SAMPLE_FRAMES);
    check(remeasured.labels[0] > 0 && stripped(remeasured.labels),
      `still slow when the hold lapses: first frame painted ${remeasured.labels[0]} labels, then ${show(remeasured.labels)}; measured in full, then light`);
    await device(FAST_MS);
    await later(hold2 + 1000);
    const longer = await drag(10);
    check(stripped(longer.labels), `${(hold2 + 1000) / 1000} s on, a first hold would be over: ${show(longer.labels)}; the second one is longer`);
    const hold3 = await evaluate("__light.holdMs()");
    check(hold3 === hold2 * 2, `slow twice running doubles the hold: ${hold2} ms, then ${hold3} ms`);
    await later(hold3);
    const lapsed = await drag(SAMPLE_FRAMES + 4);
    check(detailed(lapsed.labels), `after the longer hold (${hold3 / 1000} s) on a fast device: ${show(lapsed.labels)}`);
  }

  // 7. At rest the full frame is back.
  await device(FAST_MS);
  await twoFrames();
  await delay(300);
  const rest = await since((await mark()) - 1);
  check(rest.labels[0] > 0 && rest.fills[0] > reliefFloor, `at rest: the last frame painted ${rest.labels[0]} count labels and ${rest.fills[0]} fills`);
  const end = await evaluate("__light.board()");
  check(!end.drawError, "draw() did not throw");
  check(pageErrors.length === 0, `no uncaught page errors${pageErrors.length ? `: ${pageErrors.slice(0, 2).join(" | ")}` : ""}`);

  if (showTable || failures.length) for (const row of rows) console.log(`  ${row}`);
  if (failures.length) {
    console.error(`\n${failures.length} light-frame check(s) failed on ${pagePath}.`);
    process.exitCode = 1;
  } else {
    console.log(`Light motion frames on ${pagePath}: ${rows.length} checks passed.`);
  }
} catch (error) {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
} finally {
  if (chrome) chrome.kill("SIGTERM");
  if (server) server.close();
  if (profile) {
    await delay(200);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}

function assertAndroid(isAndroid) {
  if (!isAndroid) throw new Error("the page does not see an Android user agent; the light frames are Android only");
}
