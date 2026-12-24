import type { ReactNode } from "react";
import { BLADE, type Cuts, bladePath } from "./geometry.ts";

/** White for Google, rose for a passkey, dark for a fake, and an outline for a key that isn't made yet. */
export type Tone = "white" | "rose" | "ghost" | "blank";

export interface HeadProps {
  name: string;
  /** Drawn 28 high, and scaled up from there. */
  icon: ReactNode;
  tone: Tone;
}

const HEAD = { width: 268, height: 128, gap: 32 };
const HEAD_Y = (BLADE.top + BLADE.bottom) / 2;
/** Where a ring goes through a key's head. */
export const HOLE = { x: 34 - HEAD.gap - HEAD.width, y: HEAD_Y };

/** The part of a key that goes into the lock. */
export function Blade({ cuts }: { cuts: Cuts }) {
  const { outline, edge } = bladePath(cuts);
  return (
    <>
      <path className="blade" d={outline} />
      <path className="blade-groove" d={`M6 ${BLADE.bottom - 34}H${BLADE.length - 52}`} />
      <path className="blade-groove-light" d={`M6 ${BLADE.bottom - 31}H${BLADE.length - 52}`} />
      <path className="blade-edge" d={edge} />
    </>
  );
}

/** The part of a key that you hold. It is the button people know: a pill with an icon, or only the icon on a `disc`. */
export function Head({ icon, name, tone, disc }: HeadProps & { disc?: boolean }) {
  const width = disc ? HEAD.height : HEAD.width;
  const left = -HEAD.gap - width;
  const top = HEAD_Y - HEAD.height / 2;
  const round = HEAD.height / 2;
  return (
    <g className={`head head-${tone}`}>
      <rect className="collar" x={-HEAD.gap - 3} y={HEAD_Y - 58} width="28" height="116" rx="9" />
      <rect className="head-shadow" x={left} y={top + 10} width={width} height={HEAD.height} rx={round} filter="url(#near)" />
      <rect className="head-face" x={left} y={top} width={width} height={HEAD.height} rx={round} />
      {disc ? (
        <g transform={`translate(${left + 36} ${HEAD_Y - 28}) scale(2)`}>{icon}</g>
      ) : (
        <>
          <circle className="head-hole" cx={HOLE.x} cy={HOLE.y} r="11" />
          <g transform={`translate(${left + 60} ${HEAD_Y - 25}) scale(1.786)`}>{icon}</g>
          <text x={left + 124} y={HEAD_Y + 12}>
            {name}
          </text>
        </>
      )}
    </g>
  );
}
