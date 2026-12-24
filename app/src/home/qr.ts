import { encodeQR } from "qr";

/** The width of the three corners a camera looks for. */
export const CORNER = 7;
/** How thick a pin is, if a dot is 1 wide. */
const THICK = 0.84;

/** The code's dots, row by row. The encoder insists on an empty border, which goes off again. */
export const dotsOf = (text: string) =>
  encodeQR(text, "raw", { ecc: "medium", border: 1 })
    .slice(1, -1)
    .map((row) => row.slice(1, -1));

/** One path with a pill for every run of dark dots in a column, without the three corners. */
export function pinsOf(dots: boolean[][]) {
  const size = dots.length;
  const inCorner = (x: number, y: number) =>
    (x < CORNER && (y < CORNER || y >= size - CORNER)) || (x >= size - CORNER && y < CORNER);
  const r = THICK / 2;
  let pins = "";
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      if (!dots[y][x] || inCorner(x, y)) continue;
      const top = y;
      while (y + 1 < size && dots[y + 1][x] && !inCorner(x, y + 1)) y++;
      const length = y - top + 1 - THICK;
      pins += `M${(x + 0.5 - r).toFixed(2)} ${(top + 0.5).toFixed(2)}a${r} ${r} 0 0 1 ${THICK} 0v${length.toFixed(2)}`;
      pins += `a${r} ${r} 0 0 1 ${-THICK} 0z`;
    }
  }
  return { size, pins };
}
