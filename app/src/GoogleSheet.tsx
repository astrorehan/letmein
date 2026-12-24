import { type Home, type Login, nonceFor, practiceLogin } from "letmein-client";
import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react";
import { Info, Mask, Person } from "./icons.tsx";
import { reason } from "./lib/errors.ts";
import { signInWithGoogle } from "./lib/google.ts";
import { network } from "./lib/network.ts";
import { Action, GoogleButton, Problem, Sheet } from "./ui.tsx";

interface Question {
  realm: Home["realm"];
  /** The account's name, so the practice Google knows who its owner is. */
  name: string;
  /** What the login approves, for the person to read. */
  what: string;
  /** The login will be written to Stellar, with the Google account's ID number in it. */
  public?: boolean;
}

type AskGoogle = (question: Question) => Login;

const Context = createContext<AskGoogle>(() => () => Promise.reject(new Error("no sheet")));

/** Gives a function that turns "what should be approved" into a Google login for exactly that. */
export const useGoogle = () => useContext(Context);

/** Where Google lets people change their password, which signs everybody else out. */
export const GOOGLE_PASSWORD = "https://myaccount.google.com/signinoptions/password";

/** In the practice Google, an account's owner is simply whoever has this ID. */
export const practiceOwner = (name: string) => `practice/${name}`;

/** Google's window. Nobody tells us when it is closed without an answer, so it can always be opened again. */
export function useGoogleWindow() {
  const attempt = useRef<AbortController>(undefined);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<string>();
  useEffect(() => () => attempt.current?.abort(), []);

  /** Call it from a click, or the browser won't open the window. */
  function signIn(nonce: string, use: (token: string) => void | Promise<void>) {
    attempt.current?.abort();
    attempt.current = new AbortController();
    setProblem(undefined);
    setWaiting(true);
    signInWithGoogle(network.google.clientId, nonce, attempt.current.signal)
      .then(use)
      .catch((error) => setProblem(reason(error)))
      .finally(() => setWaiting(false));
  }
  return { waiting, problem, signIn };
}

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
      {asked && <Ask {...asked} />}
    </Context>
  );
}

function Ask({ realm, name, what, public: written, action, resolve, reject }: Asked) {
  const google = useGoogleWindow();
  const practice = (sub: string) => practiceLogin(sub, action).then(resolve, reject);

  return (
    <Sheet kicker="Your login approves only this" title={what} onClose={() => reject(new Error("Cancelled."))}>
      {realm === "google" ? (
        <GoogleButton className="wide" onClick={() => google.signIn(nonceFor(action), resolve)} autoFocus>
          {google.waiting ? "Open Google again" : "Continue with Google"}
        </GoogleButton>
      ) : (
        <div className="stack">
          <Action
            type="button"
            className="wide"
            icon={<Person size={22} />}
            onClick={() => practice(practiceOwner(name))}
            autoFocus
          >
            Sign in as {name}
          </Action>
          <Action
            type="button"
            className="wide"
            kind="quiet"
            icon={<Mask size={22} />}
            onClick={() => practice("practice/somebody-else")}
          >
            Sign in as somebody else
          </Action>
        </div>
      )}
      {google.waiting && <p className="hint">Waiting for you in Google's window.</p>}
      {google.problem && <Problem>{google.problem}</Problem>}
      <p className="note">
        <Info size={20} />
        <span>
          {realm === "practice"
            ? "A practice login, for trying things out. Anyone can sign in as anyone."
            : written
              ? "This login goes on Stellar for good, with your Google account's ID number in it. Your name and email don't."
              : "This login stays in this browser. Google tells LetMeIn your account's ID number and nothing else."}
        </span>
      </p>
    </Sheet>
  );
}
