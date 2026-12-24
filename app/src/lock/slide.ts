import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../ui.tsx";

/**
 * Moves one number the way a hand moves a key: it can be held, thrown and turned around at any moment, and it always
 * goes on from where it is, as fast as it was going.
 */
export class Slide {
  at: number;
  #speed = 0;
  #goal: number;
  #held = false;
  #frame = 0;
  #last = 0;
  #draw: (at: number) => void;
  #settled: (at: number) => void;

  constructor(start: number, draw: (at: number) => void, settled: (at: number) => void) {
    this.at = start;
    this.#goal = start;
    this.#draw = draw;
    this.#settled = settled;
  }

  to(goal: number, speed = this.#speed) {
    this.#held = false;
    this.#goal = goal;
    this.#speed = speed;
    this.#start();
  }

  /** The hand has it. It goes exactly where the hand goes. */
  hold(at: number) {
    this.#held = true;
    this.#speed = 0;
    this.at = at;
    this.#draw(at);
  }

  jump(at: number) {
    this.stop();
    this.at = at;
    this.#goal = at;
    this.#speed = 0;
    this.#draw(at);
    this.#settled(at);
  }

  stop() {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  #start() {
    if (this.#frame) return;
    this.#last = performance.now();
    this.#frame = requestAnimationFrame(this.#step);
  }

  #step = (now: number) => {
    this.#frame = 0;
    if (this.#held) return;
    // A slow frame is cut into short steps, or the spring would overshoot.
    let left = Math.min(0.064, (now - this.#last) / 1000);
    this.#last = now;
    while (left > 0) {
      const dt = Math.min(left, 0.008);
      // Critically damped: it arrives without swinging back.
      const pull = STIFFNESS * (this.#goal - this.at) - 2 * Math.sqrt(STIFFNESS) * this.#speed;
      this.#speed += pull * dt;
      this.at += this.#speed * dt;
      left -= dt;
    }
    if (Math.abs(this.#goal - this.at) < 0.0008 && Math.abs(this.#speed) < 0.01) {
      this.at = this.#goal;
      this.#speed = 0;
      this.#draw(this.at);
      this.#settled(this.at);
      return;
    }
    this.#draw(this.at);
    this.#frame = requestAnimationFrame(this.#step);
  };
}

/** Arrives in a little under half a second. */
const STIFFNESS = 90;

/** Follows a list of numbers. Each one glides to its new place from wherever it is. */
export function useGlide(goal: readonly number[]): readonly number[] {
  const [at, setAt] = useState(goal);
  const now = useRef(goal);
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const step = (time: number) => {
      const part = reducedMotion() ? 1 : 1 - Math.exp((last - time) / 70);
      last = time;
      now.current = goal.map((to, i) => {
        const from = now.current[i] ?? to;
        return Math.abs(to - from) < 0.01 ? to : from + (to - from) * part;
      });
      setAt(now.current);
      if (now.current.some((v, i) => v !== goal[i])) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [goal.join()]);
  return at;
}
