import { useEffect, useRef, useState } from "react";
import { Arrow, Check, PhoneIcon } from "./icons.tsx";
import { type Memory, forget, recall, stored } from "./lib/device.ts";
import { STEPS, type Which, after } from "./lib/steps.ts";
import { isTold } from "./lib/story.ts";

const PROGRESS = "letmein/story";
/** Where the story was when the visitor left, unless the phones have forgotten about it. */
const reached = () => (recall("old").key || recall("new").key ? Number(stored(PROGRESS)) || 0 : 0);

/** Where each phone was when the visitor left. A new one that did nothing yet is there for the old one's account. */
function places(): Record<Which, string> {
  const place = ({ key, request }: Memory, about?: string) => {
    const name = request?.home.name ?? about;
    return key ? "#/home" : name ? `#/lost/${name}` : "";
  };
  const old = recall("old");
  return { old: place(old), new: place(recall("new"), old.key?.home.name) };
}

/** The whole story on one page: two phones that each have their own memory and passkeys, and what to do next. */
export function Demo() {
  const [at, setAt] = useState(reached);
  const [round, setRound] = useState(0);
  const [start, setStart] = useState(places);
  const [shown, setShown] = useState<Which>(STEPS[at]?.phone ?? "new");
  const frames = { old: useRef<HTMLIFrameElement>(null), new: useRef<HTMLIFrameElement>(null) };
  const step = STEPS[at];

  useEffect(() => {
    const listen = ({ data, origin }: MessageEvent) => {
      if (origin !== location.origin || !isTold(data)) return;
      const { phone, moment } = data.letmein;
      setAt((now) => after(now, phone, moment));
    };
    addEventListener("message", listen);
    return () => removeEventListener("message", listen);
  }, []);

  useEffect(() => {
    stored(PROGRESS, String(at));
    if (!step) return;
    setShown(step.phone);
    // The new phone is about this account. Nobody should have to type its name again.
    const { key } = recall("old");
    const other = frames.new.current?.contentWindow;
    if (step.until === "paid-with-google" && key && other) other.location.hash = `#/lost/${key.home.name}`;
  }, [at]);

  function startOver() {
    forget("old");
    forget("new");
    setAt(0);
    setStart(places);
    setRound((n) => n + 1);
  }

  return (
    <div className="hero lacquer demo">
      <main className="wrap demo-grid">
        <div className="demo-words">
          <h1>Lose a phone</h1>
          <ol className="demo-steps">
            {STEPS.map(({ text, hint }, i) => (
              <li key={text} data-state={i < at ? "done" : i === at ? "now" : undefined} aria-current={i === at ? "step" : undefined}>
                <span className="demo-cap" aria-hidden="true">
                  {i < at ? <Check size={18} /> : i + 1}
                </span>
                <span className="demo-text">
                  <strong>{text}</strong>
                  {i === at && <small>{hint}</small>}
                </span>
              </li>
            ))}
          </ol>
          {!step && (
            <div className="demo-end" role="status">
              <p className="lead">That was all of it, on Stellar's test network. No server helped.</p>
              <a className="button light" href="#/break-in">
                Now try to break in <Arrow size={20} />
              </a>
            </div>
          )}
          {at > 0 && (
            <button type="button" className="link" onClick={startOver}>
              Start over
            </button>
          )}
        </div>
        <div className="demo-phones" data-shown={shown}>
          <div className="demo-tabs" role="tablist" aria-label="Phones">
            {(["old", "new"] as const).map((name, i, all) => (
              <button
                type="button"
                role="tab"
                key={name}
                aria-selected={shown === name}
                onClick={() => setShown(name)}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                  event.preventDefault();
                  const next = (i + (event.key === "ArrowRight" ? 1 : -1) + all.length) % all.length;
                  setShown(all[next]);
                  event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
                }}
              >
                <PhoneIcon size={20} />
                {name === "old" ? "Old phone" : "New phone"}
              </button>
            ))}
          </div>
          {(["old", "new"] as const).map((name) => (
            <iframe
              key={`${name} ${round}`}
              ref={frames[name]}
              className="demo-phone"
              data-phone={name}
              data-now={!step || step.phone === name || undefined}
              title={name === "old" ? "Your old phone" : "Your new phone"}
              src={`${import.meta.env.BASE_URL}?phone=${name}&embed=1${start[name]}`}
            />
          ))}
        </div>
      </main>
    </div>
  );
}
