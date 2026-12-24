import { type CSSProperties, type ReactNode, useId } from "react";
import { useNarrow } from "../ui.tsx";
import { BLADE, CHAMBERS, type Cuts, bladePath } from "./geometry.ts";
import { Blade, HOLE, Head, type HeadProps } from "./parts.tsx";

/** What the edge of a key that nobody has cut yet looks like. */
const BLANK = -0.5;

/** A blade with only the first `done` cuts made. The next one may be halfway. */
const cutSoFar = (cuts: Cuts, done: number): number[] =>
  cuts.map((cut, i) => BLANK + (cut - BLANK) * Math.min(1, Math.max(0, done - i)));

interface KeyProps extends HeadProps {
  cuts: Cuts;
  /** How many cuts are made. While there are more to make, a wheel is working on the next one. */
  done?: number;
  /** Nobody is cutting it yet. The cuts are only marked on it. */
  marked?: boolean;
  /** Snapped in two. */
  broken?: boolean;
}

const isCutting = ({ cuts, done = cuts.length, marked }: KeyProps) => !marked && done < cuts.length;

/** A whole key, lying on its side. */
export function WholeKey(key: KeyProps) {
  const top = isCutting(key) ? 104 : 178;
  return (
    <svg className="whole-key" viewBox={`-306 ${top} 862 ${key.broken ? 188 : 330 - top}`} aria-hidden="true">
      <KeyParts {...key} />
    </svg>
  );
}

function KeyParts(key: KeyProps) {
  const { cuts, done = cuts.length, marked, broken, icon, name, tone } = key;
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const cutting = isCutting(key);
  const blade = <Blade cuts={cutSoFar(cuts, marked ? 0 : done)} />;
  return (
    <>
      {broken ? (
        <>
          <clipPath id={`${id}a`}>
            <path d={`M-20 100H${BREAK + 16}${FRACTURE}V360H-20z`} />
          </clipPath>
          <clipPath id={`${id}b`}>
            <path d={`M${BREAK + 16} 100${FRACTURE}V360H600V100z`} />
          </clipPath>
          <g clipPath={`url(#${id}a)`}>{blade}</g>
          <g className="key-broken">
            <g clipPath={`url(#${id}b)`}>{blade}</g>
          </g>
        </>
      ) : (
        blade
      )}
      {(marked || cutting) && <path className="blade-mark" d={bladePath(cuts).edge} />}
      {cutting && (
        <g className="cutter" style={{ transform: `translateX(${CHAMBERS[Math.floor(done)]}px)` }}>
          <Wheel />
        </g>
      )}
      <Head icon={icon} name={name} tone={tone} />
    </>
  );
}

const RING = { x: 40, y: 270, r: 158 };
const SCALE = 0.85;
/** From the hole in a key to its tip. */
const REACH = (BLADE.length - HOLE.x) * SCALE;

/** Keys on a ring, one or two of them, spread out so that each can be read. */
export function KeyRing({ keys }: Pick<BenchProps, "keys">) {
  const narrow = useNarrow();
  const spread = keys.length < 2 ? [0] : narrow ? [-31, 31] : [-46, 46];
  const height = keys.length < 2 ? 340 : narrow ? 390 : 560;
  const width = Math.round(onRing(spread[0])[0] + REACH) + 40;
  return (
    <svg className="key-ring" viewBox={`0 ${RING.y - height / 2} ${width} ${height}`} aria-hidden="true">
      <Wire />
      {keys.map(({ id, ...key }, i) => {
        const [x, y] = onRing(spread[i]);
        const turned = spread[i] / (narrow ? 9 : 5);
        return (
          <g key={id}>
            <g transform={`translate(${x} ${y}) rotate(${turned}) scale(${SCALE}) translate(${-HOLE.x} ${-HOLE.y})`}>
              <KeyParts {...key} />
            </g>
            <Wire from={spread[i]} to={spread[i] < 0 ? spread[i] - 50 : spread[i] + 50} />
          </g>
        );
      })}
    </svg>
  );
}

interface BenchProps {
  /** The account's name, which decides the shape of its keys. */
  name: string;
  opened?: boolean;
  keys: (KeyProps & { id: string })[];
}

/** The workbench: the name of an account, and the keys that are being made for it. */
export function Bench({ name, opened, keys }: BenchProps) {
  return (
    <div className="bench lacquer" data-opened={opened || undefined}>
      <p className="bench-name" data-empty={!name || undefined} style={{ "--letters": name.length } as CSSProperties}>
        {name || "ada"}
      </p>
      <KeyRing keys={keys} />
    </div>
  );
}

const onRing = (degrees: number) => {
  const a = (degrees / 180) * Math.PI;
  return [RING.x + Math.cos(a) * RING.r, RING.y + Math.sin(a) * RING.r].map((v) => +v.toFixed(1));
};

/** The ring, or the part of it that comes out of a key's hole and lies on top of its head. */
function Wire({ from, to }: { from?: number; to?: number }) {
  const { x, y, r } = RING;
  const whole = `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`;
  const part = (further = 0) => {
    const sweep = to! > from! ? 1 : 0;
    return `M${onRing(from!).join(" ")}A${r} ${r} 0 0 ${sweep} ${onRing(to! + (sweep ? further : -further)).join(" ")}`;
  };
  return (
    <>
      <path className="ring" d={from === undefined ? whole : part()} />
      {/* The light on it goes on past the end of the part, or the end would show on the ring below. */}
      <path className="ring-shine" d={from === undefined ? whole : part(8)} />
    </>
  );
}

const BREAK = 246;
const FRACTURE = "l-22 90 26 24-24 34 18 28";

/** The wheel of a key-cutting machine. */
function Wheel() {
  const teeth = 18;
  const point = (i: number, r: number) => {
    const a = (i / teeth) * Math.PI * 2;
    return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  };
  const rim = Array.from({ length: teeth }, (_, i) => `${point(i, 44)}L${point(i + 0.55, 37)}`).join("L");
  return (
    <g transform={`translate(0 ${BLADE.top - 32})`}>
      <g className="wheel">
        <path d={`M${rim}z`} fill="url(#steel)" />
        <circle r="24" fill="#5d626d" />
        <circle r="8" fill="#e8ebf0" />
        <path d="M-17 0h34M0-17v34" stroke="#e8ebf0" strokeWidth="3" strokeOpacity=".45" />
      </g>
    </g>
  );
}

interface TagProps {
  icon: ReactNode;
  children: ReactNode;
  cuts: Cuts;
  tone: "white" | "rose" | "ghost";
}

/** A key in a list: a pill with a blade behind it. */
export function KeyTag({ icon, children, cuts, tone }: TagProps) {
  return (
    <span className="key-tag">
      <span className={`key-tag-head key-tag-${tone}`}>
        {icon}
        {children}
      </span>
      <svg className="key-tag-blade" viewBox={`-14 ${BLADE.top - 3} 556 104`} aria-hidden="true">
        <Blade cuts={cuts} />
      </svg>
    </span>
  );
}
