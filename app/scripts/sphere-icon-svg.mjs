/**
 * Draws the Hexsweeper app icon source, app/design/icon/app-icon.svg: the
 * game's own sphere as black line work on white paper. By Luke Steuber.
 *
 *   node app/scripts/sphere-icon-svg.mjs [--stroke 0.5]   (from the repository root)
 *
 * The mesh is sphere/hexasphere.js at seven subdivisions (492 cells), seen
 * from the front with a 15.63 degree pitch, which matches the line tile the
 * Minimal index and Minimal Primitives used. Only edges facing the viewer are
 * drawn (each shared edge once), clipped to the rim, plus the rim itself.
 *
 * The canvas is 108 x 108, the Android adaptive-icon layer; the sphere is 60
 * across, inside the 66 dp safe zone. scripts/draw-icons.py renders every icon
 * size from the result. Stroke widths are in canvas units.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const SUBDIVISIONS = 7;
const PITCH = 15.63; // degrees
const CENTER = 54;
const RADIUS = 30;

const args = process.argv.slice(2);
let stroke = 0.5;
if (args.length) {
  stroke = Number(args[1]);
  if (args.length !== 2 || args[0] !== '--stroke' || !(stroke > 0)) {
    console.error('Usage: node app/scripts/sphere-icon-svg.mjs [--stroke <canvas units>]');
    process.exit(1);
  }
}

const root = new URL('../../', import.meta.url);
const context = {};
runInNewContext(readFileSync(new URL('sphere/hexasphere.js', root), 'utf8'), context);
const { tiles } = context.Hexasphere.generateHexasphere(1, SUBDIVISIONS);

const b = PITCH * Math.PI / 180;
const projected = new Map();
function rotate(vertex) {
  if (!projected.has(vertex)) {
    const { x, y, z } = vertex;
    projected.set(vertex, {
      id: projected.size,
      x,
      y: y * Math.cos(b) - z * Math.sin(b),
      z: y * Math.sin(b) + z * Math.cos(b),
    });
  }
  return projected.get(vertex);
}

const n = (v) => Number(v.toFixed(3)).toString();
const point = ({ x, y }) => `${n(CENTER + RADIUS * x)} ${n(CENTER - RADIUS * y)}`;

const seen = new Set();
const segments = [];
for (const { boundary } of tiles) {
  for (let i = 0; i < boundary.length; i++) {
    let start = rotate(boundary[i]);
    let end = rotate(boundary[(i + 1) % boundary.length]);
    if (start.id > end.id) [start, end] = [end, start];
    const key = `${start.id}:${end.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (start.z < 0 && end.z < 0) continue;
    if (start.z < 0 || end.z < 0) { // cut the edge where it crosses the rim
      const t = start.z / (start.z - end.z);
      const cut = { x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y) };
      if (start.z < 0) start = cut; else end = cut;
    }
    segments.push(`M${point(start)}L${point(end)}`);
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="108" height="108">
  <!-- Hexsweeper app icon: the game's sphere in black lines on white paper. By Luke Steuber.
       Written by app/scripts/sphere-icon-svg.mjs; app/scripts/draw-icons.py renders every size from it. -->
  <defs><clipPath id="rim"><circle cx="${CENTER}" cy="${CENTER}" r="${RADIUS}"/></clipPath></defs>
  <rect id="paper" width="108" height="108" fill="#fff"/>
  <g id="ink" fill="none" stroke="#111" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">
    <path clip-path="url(#rim)" d="${segments.join('')}"/>
    <circle cx="${CENTER}" cy="${CENTER}" r="${RADIUS}"/>
  </g>
</svg>
`;
writeFileSync(new URL('app/design/icon/app-icon.svg', root), svg);
console.log(`app/design/icon/app-icon.svg: ${segments.length} edges, stroke ${stroke}`);
