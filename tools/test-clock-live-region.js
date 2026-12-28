#!/usr/bin/env node
/**
 * File Purpose: The game clock is not a live region on any page.
 * Inputs: every tracked HTML page that holds #stats-time. Outputs: exit 0 on
 *   pass, 1 on fail.
 *
 * The clock's text changes once a second. Inside aria-live="polite" a screen
 * reader is told the time on every tick, ahead of the line that says a mine
 * went off. One-line events have their own regions (#sphere-announce, the end
 * banner); the readout stays readable on demand and is never announced.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const SKIP = new Set([".git", "node_modules", "build", "app"]);

function pages(dir, found) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) pages(file, found);
    else if (entry.name.endsWith(".html")) found.push(file);
  }
  return found;
}

/** The aria-live value in force at `at`, read from the open elements around it. */
function liveAt(html, at) {
  const open = [];
  const tag = /<(\/)?([a-zA-Z][\w-]*)([^>]*)>/g;
  const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
  let match;
  while ((match = tag.exec(html)) && match.index < at) {
    const [, closing, name, attrs] = match;
    if (closing) {
      const from = open.map((el) => el.name).lastIndexOf(name.toLowerCase());
      if (from >= 0) open.length = from;
    } else if (!VOID.test(name) && !attrs.endsWith("/")) {
      const live = /aria-live\s*=\s*"([^"]*)"/.exec(attrs);
      const status = /role\s*=\s*"(status|alert|log)"/.test(attrs);
      open.push({ name: name.toLowerCase(), live: live ? live[1] : status ? "polite" : null });
    }
  }
  for (let i = open.length - 1; i >= 0; i--) if (open[i].live) return open[i].live;
  return "off";
}

let checked = 0;
let failures = 0;
for (const file of pages(root, [])) {
  // Inlined scripts are text, not markup: leave them out of the tag walk.
  const html = fs.readFileSync(file, "utf8").replace(/<script\b[\s\S]*?<\/script>/gi, "");
  const at = html.indexOf('id="stats-time"');
  if (at < 0) continue;
  checked++;
  const live = liveAt(html, at);
  if (live !== "off") {
    failures++;
    console.error(`  ${path.relative(root, file)}: the clock sits in aria-live="${live}"`);
  }
}

if (!checked) {
  console.error("no page holds #stats-time; this test checks nothing");
  process.exit(1);
}
if (failures) {
  console.error(`${failures} of ${checked} pages announce the clock`);
  process.exit(1);
}
console.log(`Clock live region: ${checked} pages — OK`);
