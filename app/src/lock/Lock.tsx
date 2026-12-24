import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Close } from "../icons.tsx";
import { reducedMotion, useNarrow } from "../ui.tsx";
import { BLADE, CHAMBERS, type Cuts, LOCK, SHEAR, TRAVEL, pinLength, tipAt } from "./geometry.ts";
import { Blade, Head, type HeadProps } from "./parts.tsx";
import { Slide } from "./slide.ts";

/** One thing the contract checks, and so one pin of the lock. */
export interface Check {
  icon: ReactNode;
  /** One or two short lines. */
  label: string[];
}

export interface TriedKey extends HeadProps {
  id: string;
  cuts: Cuts;
}

interface Props {
  /** The key someone is trying. Without one, the lock is empty. */
  tried?: TriedKey;
  /** The cuts each pin is made for. */
  pins: Cuts;
  checks: Check[];
  /** What the contract said: nothing yet, yes, or the pin where it stopped. */
  answer?: { ok: true } | { ok: false; at: number };
  /** Drawn closer up and without words, as it always is on a phone. */
  close?: boolean;
  /** Called once the pins have shown the answer. */
  onShown?(): void;
}

const DRIVER = 52;

/** The see-through lock. A key slides in, the pins ride over its cuts, and every pin that fits lights its cap. */
export function Lock({ tried, pins, checks, answer, close, onShown }: Props) {
  const narrow = useNarrow() || !!close;
  const [shown, setShown] = useState(tried);
  const [inside, setInside] = useState(false);
  const [lit, setLit] = useState(0);
  const parts = useRef({ blade: null as SVGGElement | null, head: null as SVGGElement | null, pins: [] as PinParts[] });
  const scene = useRef({ cuts: shown?.cuts ?? NO_CUTS, pins, lengths: pins.map(pinLength), next: tried });
  scene.current.cuts = shown?.cuts ?? NO_CUTS;
  scene.current.pins = pins;
  scene.current.next = tried;
  const slide = useRef<Slide>(undefined);
  const hand = useRef<{ from: number; x: number; scale: number; trail: [number, number][] }>(undefined);

  useEffect(() => {
    const motion = new Slide(
      0,
      (at) => draw(parts.current, scene.current, at),
      (at) => {
        const { next } = scene.current;
        if (at === 1) setInside(true);
        else if (at === 0) setShown(next);
      },
    );
    slide.current = motion;
    draw(parts.current, scene.current, 0);
    return () => motion.stop();
  }, []);

  // A different key waits until the old one is out.
  useEffect(() => {
    const motion = slide.current!;
    setInside(false);
    setLit(0);
    if (tried?.id === shown?.id) {
      if (!tried) return;
      if (reducedMotion()) motion.jump(1);
      else motion.to(1);
    } else if (!shown || reducedMotion()) {
      motion.jump(0);
      setShown(tried);
    } else motion.to(0);
  }, [tried?.id, shown?.id]);

  // The pins may be made for other cuts now, and the key may have others.
  useEffect(() => {
    let frame = 0;
    const settle = () => {
      const { lengths, pins } = scene.current;
      let moving = false;
      pins.forEach((cut, i) => {
        const left = pinLength(cut) - lengths[i];
        moving ||= Math.abs(left) > 0.3;
        lengths[i] += Math.abs(left) > 0.3 && !reducedMotion() ? left * 0.18 : left;
      });
      draw(parts.current, scene.current, slide.current!.at);
      if (moving) frame = requestAnimationFrame(settle);
    };
    settle();
    return () => cancelAnimationFrame(frame);
  }, [pins.join(), shown?.id, narrow]);

  const stopsAt = answer && !answer.ok ? answer.at : CHAMBERS.length;
  const told = inside && answer !== undefined;
  useEffect(() => {
    if (!told) return;
    if (lit < Math.min(stopsAt + 1, CHAMBERS.length)) {
      const timer = setTimeout(() => setLit(lit + 1), reducedMotion() ? 0 : lit ? 95 : 160);
      return () => clearTimeout(timer);
    }
    onShown?.();
  }, [told, lit, stopsAt]);

  const done = told && lit >= Math.min(stopsAt + 1, CHAMBERS.length);
  const verdict = !done ? undefined : stopsAt === CHAMBERS.length ? "yes" : "no";
  const capState = (i: number) =>
    i < Math.min(lit, stopsAt) ? "on" : i === stopsAt && lit > stopsAt ? "no" : undefined;

  function grab(event: PointerEvent<SVGGElement>) {
    if (!shown || event.button !== 0) return;
    const box = event.currentTarget.ownerSVGElement!.getScreenCTM()!;
    event.currentTarget.setPointerCapture(event.pointerId);
    hand.current = { from: slide.current!.at, x: event.clientX, scale: box.a, trail: [[event.timeStamp, event.clientX]] };
  }
  function drag(event: PointerEvent<SVGGElement>) {
    const held = hand.current;
    if (!held) return;
    const at = held.from + (event.clientX - held.x) / held.scale / TRAVEL;
    held.trail = [...held.trail.filter(([t]) => event.timeStamp - t < 90), [event.timeStamp, event.clientX]];
    if (inside && at < 0.995) {
      setInside(false);
      setLit(0);
    }
    slide.current!.hold(at > 1 ? 1 : at < 0 ? at * 0.25 : at);
  }
  function release() {
    const held = hand.current;
    if (!held) return;
    hand.current = undefined;
    const [first, last] = [held.trail[0], held.trail[held.trail.length - 1]];
    const speed = last[0] > first[0] ? ((last[1] - first[1]) / (last[0] - first[0])) * 1000 : 0;
    const perSecond = speed / held.scale / TRAVEL;
    // Where the throw would end decides, not where the hand let go. A tap pushes the key home.
    const goes = slide.current!.at + perSecond * 0.25 > 0.42 || Math.abs(last[1] - held.x) < 4;
    slide.current!.to(goes ? 1 : 0.02, perSecond);
  }

  const handle = { onPointerDown: grab, onPointerMove: drag, onPointerUp: release, onPointerCancel: release };
  const { width, height } = LOCK;
  return (
    <svg
      className="lock"
      viewBox={narrow ? "-166 -34 676 410" : `-344 -84 ${width + 344} 456`}
      data-verdict={verdict}
      data-asking={(inside && !answer) || undefined}
      aria-hidden="true"
    >
      <ellipse className="lock-lamp" cx={width / 2} cy={height * 0.58} rx={width * 0.86} ry={height * 1.05} />
      <ellipse className="lock-shadow" cx={width / 2} cy={height + 34} rx={width * 0.46} ry="26" filter="url(#far)" />
      <rect width={width} height={height} rx="104" fill="url(#glass)" />
      {CHAMBERS.map((x) => (
        <rect key={x} className="lock-bore" x={x - 23} y="26" width="46" height="236" rx="23" />
      ))}
      <rect className="lock-plug" x="6" y={SHEAR} width={width - 40} height="180" rx="90" />
      <path
        d={`M0 ${BLADE.top - 4}H${BLADE.length + 24}a51 51 0 0 1 0 ${BLADE.bottom - BLADE.top + 8}H0z`}
        fill="url(#keyway)"
      />
      <path className="lock-line-shade" d={`M26 ${SHEAR}H${width - 40}`} />

      <g className="lock-key" ref={(g) => void (parts.current.blade = g)} {...handle}>
        {shown && <Blade cuts={shown.cuts} />}
      </g>

      {CHAMBERS.map((x, i) => (
        <g key={x} ref={(g) => void (parts.current.pins[i] = partsOf(g))} data-state={capState(i)} className="lock-pin">
          <path className="spring-back" />
          <path d={driverPath(x)} fill="url(#steel)" />
          <path className="spring-front" />
          <path fill="url(#brass)" />
        </g>
      ))}
      <path className="lock-line" pathLength="1" d={`M26 ${SHEAR + 1}H${width - 40}`} />

      <rect className="lock-rim" x="1.5" y="1.5" width={width - 3} height={height - 3} rx="102.5" />
      <rect className="lock-rim-inner" x="11" y="11" width={width - 22} height={height - 22} rx="93" />
      <path className="lock-gloss" d={`M96 17H${width - 150}`} filter="url(#near)" />
      <path className="lock-gloss-low" d={`M112 ${height - 15}H${width - 110}`} filter="url(#near)" />

      <g className="lock-key" ref={(g) => void (parts.current.head = g)} {...handle}>
        {shown && <Head icon={shown.icon} name={shown.name} tone={shown.tone} disc={narrow} />}
      </g>

      {CHAMBERS.map((x, i) => (
        <g key={x} className="cap" data-state={capState(i)}>
          <circle cx={x} cy="4" r="27" />
          <g transform={`translate(${x - 14} -10)`}>{capState(i) === "no" ? <Close size={28} /> : checks[i]?.icon}</g>
          {!narrow && (
            <text x={x} y={checks[i]?.label.length > 1 ? -58 : -40}>
              {checks[i]?.label.map((line, n) => (
                <tspan key={line} x={x} dy={n ? 18 : 0}>
                  {line}
                </tspan>
              ))}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

const NO_CUTS: Cuts = [];

interface PinParts {
  back: SVGPathElement;
  driver: SVGPathElement;
  front: SVGPathElement;
  pin: SVGPathElement;
}
const partsOf = (g: SVGGElement | null): PinParts => {
  const [back, driver, front, pin] = (g?.children ?? []) as unknown as SVGPathElement[];
  return { back, driver, front, pin };
};

/** Puts the key and every pin where they are when the key is `at` of the way in. */
function draw(
  parts: { blade: SVGGElement | null; head: SVGGElement | null; pins: PinParts[] },
  { cuts, lengths }: { cuts: Cuts; lengths: number[] },
  at: number,
) {
  const x = (at - 1) * TRAVEL;
  const move = `translate(${x.toFixed(2)})`;
  parts.blade?.setAttribute("transform", move);
  parts.head?.setAttribute("transform", move);
  CHAMBERS.forEach((chamber, i) => {
    const { back, driver, front, pin } = parts.pins[i] ?? {};
    if (!pin) return;
    // An empty list of cuts means there is no key at all.
    const tip = tipAt(cuts, cuts.length ? chamber - x : -999);
    const top = tip - lengths[i];
    const coil = springPath(chamber, 40, top - DRIVER - 2);
    pin.setAttribute("d", pinPath(chamber, top + 1, lengths[i] - 1));
    driver.setAttribute("transform", `translate(0 ${(top - 1).toFixed(2)})`);
    back.setAttribute("d", coil.back);
    front.setAttribute("d", coil.front);
  });
}

const R = 17;
const n = (v: number) => v.toFixed(1);

function pinPath(x: number, top: number, length: number) {
  const end = top + length;
  return (
    `M${x - R} ${n(top + 5)}a5 5 0 0 1 5-5h${2 * R - 10}a5 5 0 0 1 5 5V${n(end - R * 0.92)}` +
    `C${x + R} ${n(end - R * 0.3)} ${n(x + R * 0.42)} ${n(end)} ${x} ${n(end)}S${x - R} ${n(end - R * 0.3)} ${x - R} ${n(end - R * 0.92)}z`
  );
}
const driverPath = (x: number) =>
  `M${x - R} ${6 - DRIVER}a6 6 0 0 1 6-6h${2 * R - 12}a6 6 0 0 1 6 6V-5a5 5 0 0 1-5 5h-${2 * R - 10}a5 5 0 0 1-5-5z`;

function springPath(x: number, from: number, to: number) {
  const coils = 6;
  const r = 13;
  const pitch = (to - from) / coils;
  let [front, back] = ["", ""];
  for (let i = 0; i < coils; i++) {
    const y = (part: number) => n(from + (i + part) * pitch);
    front += `M${x - r} ${y(0.12)}C${x - 5} ${y(0.62)} ${x + 6} ${y(0.72)} ${x + r} ${y(0.58)}`;
    if (i < coils - 1) back += `M${x + r} ${y(0.58)}C${x + 5} ${y(0.86)} ${x - 6} ${y(1)} ${x - r} ${y(1.12)}`;
  }
  return { front, back };
}
