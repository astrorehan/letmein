import { type Home, type Login, nonceFor, practiceLogin } from "letmein-client";
import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react";
import { network } from "./lib/chain.ts";
import { reason } from "./lib/errors.ts";
import { signInWithGoogle } from "./lib/google.ts";
import { Problem } from "./ui.tsx";

interface Question {
  realm: Home["realm"];
  /** The account's name, so the practice Google knows who its owner is. */
  name: string;
  /** What the login approves, for the person to read. */
  what: string;
}

type AskGoogle = (question: Question) => Login;

const Context = createContext<AskGoogle>(() => () => Promise.reject(new Error("no sheet")));

/** Gives a function that turns "what should be approved" into a Google login for exactly that. */
export const useGoogle = () => useContext(Context);

/** In the practice Google, an account's owner is simply whoever has this ID. */
export const practiceOwner = (name: string) => `practice/${name}`;

interface Asked extends Question {
  action: Uint8Array;
  resolve(token: string): void;
  reject(error: Error): void;
}

export function GoogleProvider({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<Asked>();
  const ask: AskGoogle = (question) => (action) =>
    new Promise<string>((resolve, reject) => setAsked({ ...question, action, resolve, reject })).finally(() =>
      setAsked(undefined),
    );
  return (
    <Context value={ask}>
      {children}
      {asked && <Sheet {...asked} />}
    </Context>
  );
}

function Sheet({ realm, name, what, action, resolve, reject }: Asked) {
  const dialog = useRef<HTMLDialogElement>(null);
  const attempt = useRef<AbortController>(undefined);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    dialog.current?.showModal();
    return () => attempt.current?.abort();
  }, []);

  function withGoogle() {
    attempt.current?.abort();
    attempt.current = new AbortController();
    setProblem(undefined);
    setWaiting(true);
    signInWithGoogle(network.google.clientId, nonceFor(action), attempt.current.signal).then(resolve, (error) => {
      setWaiting(false);
      setProblem(reason(error).text);
    });
  }
  const practice = (sub: string) => practiceLogin(sub, action).then(resolve, reject);

  return (
    <dialog
      ref={dialog}
      className="sheet"
      onCancel={() => reject(new Error("Cancelled."))}
      aria-labelledby="sheet-what"
    >
      <p>{realm === "google" ? "Your Google login will approve" : "This practice login will approve"}</p>
      <h2 id="sheet-what">{what}</h2>
      {realm === "google" ? (
        <button type="button" className="button google" onClick={withGoogle} autoFocus>
          <GoogleMark />
          {waiting ? "Open Google again" : "Continue with Google"}
        </button>
      ) : (
        <>
          <button type="button" className="button" onClick={() => practice(practiceOwner(name))} autoFocus>
            Sign in as {name}
          </button>
          <button type="button" className="button quiet" onClick={() => practice("practice/somebody-else")}>
            Sign in as somebody else
          </button>
        </>
      )}
      {waiting && <p className="hint">Waiting for you in Google's window.</p>}
      {problem && <Problem>{problem}</Problem>}
      <button type="button" className="link" onClick={() => reject(new Error("Cancelled."))}>
        Cancel
      </button>
    </dialog>
  );
}

/** Google's own mark, as its sign-in guidelines ask for. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
