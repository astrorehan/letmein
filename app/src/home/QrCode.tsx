import { useMemo } from "react";
import { CORNER, dotsOf, pinsOf } from "./qr.ts";

/** Room around the code that a camera needs to find it. */
const QUIET = 3;

/** A QR code with pins for dots: what touches from top to bottom becomes one pill. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, pins } = useMemo(() => pinsOf(dotsOf(text)), [text]);
  return (
    <svg
      className="qr"
      viewBox={`${-QUIET} ${-QUIET} ${size + 2 * QUIET} ${size + 2 * QUIET}`}
      role="img"
      aria-label={label}
    >
      {[
        [0, 0],
        [size - CORNER, 0],
        [0, size - CORNER],
      ].map(([x, y]) => (
        <g key={`${x} ${y}`}>
          <rect x={x + 0.5} y={y + 0.5} width="6" height="6" rx="2.1" fill="none" stroke="currentColor" />
          <rect x={x + 2} y={y + 2} width="3" height="3" rx="1.1" fill="currentColor" />
        </g>
      ))}
      <path d={pins} fill="currentColor" />
    </svg>
  );
}
