import { Component, type ReactNode, Suspense, lazy, useEffect, useState } from "react";
import { Demo } from "./Demo.tsx";
import { Landing } from "./Landing.tsx";
import { EMBEDDED, type Memory, isMemory, leftBehind, letGo, recall, remember } from "./lib/device.ts";
import { Metals } from "./lock/Metals.tsx";
import { Top } from "./Top.tsx";

/** Everything that talks to Stellar. The front page draws without it, and loads it in the background. */
const Wallet = lazy(() => import("./Wallet.tsx"));

/** `#/lost/ada` is ["lost", "ada"]. */
const route = () =>
  location.hash
    .replace(/^#\/?/, "")
    .split("/")
    .map((part) => decodeURIComponent(part));

export interface Shelf {
  memory: Memory;
  save(memory: Memory): void;
}

export function App() {
  const [[page = "", ...rest], setRoute] = useState(route);
  const [memory, setMemory] = useState(recall);

  useEffect(() => {
    const follow = () => {
      setRoute(route());
      window.scrollTo(0, 0);
    };
    // The same phone in another tab may have changed what it remembers.
    const sync = (event: StorageEvent) => {
      if (isMemory(event.key)) setMemory(recall());
    };
    addEventListener("hashchange", follow);
    addEventListener("storage", sync);
    const idle = setTimeout(() => import("./Wallet.tsx"), 2500);
    return () => {
      removeEventListener("hashchange", follow);
      removeEventListener("storage", sync);
      clearTimeout(idle);
    };
  }, []);

  useEffect(() => {
    document.title = TITLES[page] ?? "LetMeIn: lose your phone, not your money";
  }, [page]);

  const save = (next: Memory) => {
    remember(next);
    setMemory(next);
  };

  const front = page === "" && !EMBEDDED;
  return (
    <>
      <Metals />
      <Top page={page} memory={memory} />
      <Net key={page}>
        {front ? (
          <Landing memory={memory} />
        ) : page === "demo" && !EMBEDDED ? (
          <Demo />
        ) : (
          <Suspense fallback={<Waiting />}>
            <Wallet page={page} detail={rest} memory={memory} save={save} />
          </Suspense>
        )}
      </Net>
      {!EMBEDDED && <Moved />}
    </>
  );
}

/** For people who opened an account before the site moved to new contracts. */
function Moved() {
  const [name, setName] = useState(leftBehind);
  if (!name) return null;
  function close() {
    letGo();
    setName(undefined);
  }
  return (
    <aside className="notice">
      <p>
        We moved to new test contracts, and <b className="whole-name">{name}</b> stayed behind with its play money.
        Please open a new account.
      </p>
      <button type="button" className="button quiet small" onClick={close}>
        OK
      </button>
    </aside>
  );
}

const TITLES: Record<string, string> = {
  demo: "Lose a phone · LetMeIn",
  open: "Open an account · LetMeIn",
  home: "Your account · LetMeIn",
  lost: "Get back in · LetMeIn",
  "break-in": "Break in · LetMeIn",
  pay: "Pay · LetMeIn",
};

function Waiting() {
  return (
    <main className="room" aria-busy="true">
      <p className="hint loading-note">Loading</p>
    </main>
  );
}

/** Catches what a page trips over: a mistake of ours, or a new version of the site that replaced the files of the old. */
class Net extends Component<{ children: ReactNode }, { fell: boolean }> {
  state = { fell: false };
  static getDerivedStateFromError = () => ({ fell: true });

  render() {
    if (!this.state.fell) return this.props.children;
    return (
      <main className="room single loading-note">
        <h1>That didn't work</h1>
        <p className="lead">Your account and your money are on Stellar, not on this page.</p>
        <button type="button" className="button" onClick={() => location.reload()}>
          Load the page again
        </button>
      </main>
    );
  }
}
