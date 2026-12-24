/**
 * The shapes of a key and of the lock it goes into, in the lock's own units. The lock's face is at x = 0 and the key
 * comes from the left. Like in a real lock, each pin rests on the key's blade, and the lock turns only if every pin
 * ends at the same line.
 */

/** How deep a key is cut under each pin: 0 is hardly at all, 4 is the deepest. */
export type Cuts = readonly number[];

const PITCH = 92;
const FIRST = 108;
/** Where the pins are, seen from the lock's face. */
export const CHAMBERS = [0, 1, 2, 3, 4].map((i) => FIRST + i * PITCH);
/** The line all pins have to reach. */
export const SHEAR = 158;
const STEP = 12;
const SHALLOWEST = SHEAR + 48;

export const BLADE = { top: SHALLOWEST - 6, bottom: SHALLOWEST + 92, length: 536 };
export const LOCK = { width: 640, height: 356 };
/** How far a key moves between lying in front of the lock and being all the way in. */
export const TRAVEL = BLADE.length + 24;
/** Where the tip of a pin ends without a key. */
const REST = SHEAR + 100;
const PIN_RADIUS = 17;

/** The cuts that belong to a name or an address. The same text always gives the same key. */
export function cutsOf(text: string): number[] {
  let state = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) state = Math.imul(state ^ byte, 0x01000193) >>> 0;
  const cuts: number[] = [];
  for (let i = 0; i < CHAMBERS.length; i++) {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0;
    state = (state ^ (state >>> 12)) >>> 0;
    // The blade slopes towards its tip, so the last cut can't be a shallow one.
    const least = i === CHAMBERS.length - 1 ? 2 : 0;
    const kinds = 5 - least;
    const cut = state % kinds;
    // Two equal cuts side by side look like one long one.
    cuts.push(least + (least + cut === cuts[i - 1] ? (cut + 2) % kinds : cut));
  }
  return cuts;
}

/** The height of the blade's upper edge, `u` from the shoulder. Down is more, as on a screen. */
function edgeAt(cuts: Cuts, u: number): number {
  let y = BLADE.top;
  cuts.forEach((cut, i) => {
    const away = Math.max(0, Math.abs(u - CHAMBERS[i]) - 10);
    y = Math.max(y, SHALLOWEST + cut * STEP - away * 0.86);
  });
  // The tip slopes, so it can lift the pins on its way in.
  return Math.max(y, BLADE.bottom - 20 - (BLADE.length - u) * 0.95);
}

const fixed = (n: number) => +n.toFixed(1);

/** The blade as SVG paths: its outline, and the cut edge alone for the light on it. */
export function bladePath(cuts: Cuts) {
  const points: [number, number][] = [];
  for (let u = 0; u <= BLADE.length; u += 2) points.push([u, edgeAt(cuts, u)]);
  const corners = points.filter(([, y], i) => {
    const [before, after] = [points[i - 1], points[i + 1]];
    return !before || !after || Math.abs(before[1] - 2 * y + after[1]) > 0.05;
  });
  const line = corners.map(([x, y]) => `L${x} ${fixed(y)}`).join("");
  const { length, bottom, top } = BLADE;
  return {
    outline: `M-14 ${top}${line}Q${length + 6} ${bottom - 14} ${length - 6} ${bottom - 6}L${length - 22} ${bottom}H-14Z`,
    edge: `M0 ${fixed(points[0][1])}${line}`,
  };
}

/** Where a pin's round tip comes to rest, `u` from the shoulder of a key with these cuts. */
export function tipAt(cuts: Cuts, u: number): number {
  let y = REST;
  for (let d = 1 - PIN_RADIUS; d < PIN_RADIUS; d += 2) {
    const at = u + d;
    if (at < 0 || at > BLADE.length) continue;
    y = Math.min(y, edgeAt(cuts, at) + PIN_RADIUS - Math.sqrt(PIN_RADIUS ** 2 - d ** 2));
  }
  return y;
}

/** The pin that ends exactly at the line on a key cut this deep. */
export const pinLength = (cut: number) => SHALLOWEST - SHEAR + cut * STEP;

/** A line through `points` with its corners rounded off. */
function softLine(points: [number, number][], round: number): string {
  let path = "";
  points.forEach(([x, y], i) => {
    const [before, after] = [points[i - 1], points[i + 1]];
    if (!before || !after) {
      path += `L${fixed(x)} ${fixed(y)}`;
      return;
    }
    const towards = ([a, b]: [number, number]) => {
      const length = Math.hypot(a - x, b - y) || 1;
      const part = Math.min(round, length / 2) / length;
      return `${fixed(x + (a - x) * part)} ${fixed(y + (b - y) * part)}`;
    };
    path += `L${towards(before)}Q${fixed(x)} ${fixed(y)} ${towards(after)}`;
  });
  return path;
}

/** The lower end of a card, cut like a key. It covers everything above the cuts. */
export function cutEdge(cuts: Cuts, width: number, height: number): string {
  // Room at both ends and between two deep cuts, because a corner without room can't be rounded.
  const margin = width * 0.03;
  const pitch = (width - 2 * margin) / cuts.length;
  const flat = pitch * 0.15;
  const steepest = pitch / 2 - flat - 4;
  const points: [number, number][] = [[0, height]];
  cuts.forEach((cut, i) => {
    const middle = margin + pitch * (i + 0.5);
    const deep = height * (0.28 + 0.16 * cut);
    const slope = Math.min(steepest, deep * 1.15);
    points.push(
      [middle - flat - slope, height],
      [middle - flat, height - deep],
      [middle + flat, height - deep],
      [middle + flat + slope, height],
    );
  });
  points.push([width, height]);
  return `M0 0${softLine(points, 7)}V0z`;
}

/** The same end as a mask for CSS, which may stretch it to any width. */
export function cutMask(cuts: Cuts): string {
  const [width, height] = [600, 40];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">` +
    `<path d="${cutEdge(cuts, width, height)}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
