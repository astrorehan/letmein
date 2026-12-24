import type { ReactNode } from "react";

/** Shut, open on the chain (a Google login and its daily limit), or open. */
export type DoorState = "shut" | "chain" | "open";

interface Props {
  state: DoorState;
  /** On the door's plate. */
  plate?: string;
  /** Behind the door. Seen only when it is open. */
  children?: ReactNode;
  /** Goes up each time someone is refused. The door shakes. */
  refusals?: number;
  small?: boolean;
}

export function Door({ state, plate, children, refusals = 0, small }: Props) {
  return (
    <div className={`door door-${state}${small ? " door-small" : ""}`} aria-hidden={small}>
      <div className="door-shake" key={refusals} data-refused={refusals > 0 || undefined}>
        <div className="door-frame">
          <div className="door-room">
            <div className="door-inside">{children}</div>
          </div>
          <div className="door-leaf">
            <i className="panel" />
            <i className="panel" />
            {plate && <span className="plate">{plate}</span>}
            <i className="peephole" />
            <i className="slot" />
            <i className="panel panel-low" />
            <i className="panel panel-low" />
            <i className="knob" />
          </div>
          <svg className="chain-links" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
            <path d="M2 5 Q 50 34 98 5" />
          </svg>
        </div>
      </div>
      <div className="door-light" />
      <div className="mat">
        <span>LetMeIn</span>
      </div>
    </div>
  );
}
