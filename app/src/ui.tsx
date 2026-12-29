import {
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Alert, Check, Close, Copy, External, Fingerprint, GoogleMark } from "./icons.tsx";
import { LEDGER_SECONDS } from "./lib/time.ts";
import { type Cuts, cutMask } from "./lock/geometry.ts";

/** Keeps track of one thing being done: what is happening now, and what went wrong. */
export function useTask(explain: (error: unknown) => string = (e) => (e instanceof Error ? e.message : String(e))) {
  const [step, setStep] = useState<string>();
  const [error, setError] = useState<string>();
  async function run(first: string, work: (say: (step: string) => void) => Promise<void>) {
    setError(undefined);
    setStep(first);
    try {
      await work(setStep);
    } catch (e) {
      console.warn(e);
      setError(explain(e));
    } finally {
      setStep(undefined);
    }
  }
  return { step, error, busy: step !== undefined, run, clear: () => setError(undefined) };
}

export interface Live<T> {
  data?: T;
  error?: unknown;
  loading: boolean;
  retry(): void;
}

/**
 * Asks again every `ms`, and at once when `key` changes. How long to wait may depend on the last answer. Keeps that
 * answer when a question fails, and surfaces the error so the page never goes quiet silently. A page nobody is looking
 * at asks four times less often, and catches up as soon as it is seen again.
 */
export function useLive<T>(ask: () => Promise<T>, ms: number | ((answer?: T) => number), key: unknown): Live<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ ask, ms });
  latest.current = { ask, ms };
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    let asking = false;
    let last: T | undefined;
    setLoading(true);
    const again = async () => {
      clearTimeout(timer);
      asking = true;
      try {
        last = await latest.current.ask();
        if (!gone) {
          setData(last);
          setError(undefined);
        }
      } catch (e) {
        console.warn(e);
        if (!gone) setError(e);
      }
      asking = false;
      if (!gone) setLoading(false);
      const { ms } = latest.current;
      const pause = typeof ms === "number" ? ms : ms(last);
      if (!gone) timer = setTimeout(again, document.hidden ? pause * 4 : pause);
    };
    const seen = () => {
      if (!document.hidden && !asking) again();
    };
    document.addEventListener("visibilitychange", seen);
    again();
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [key, attempt]);
  return { data, error, loading, retry: () => setAttempt((n) => n + 1) };
}

/** Same as `useLive`, when only the last good answer is needed. */
export const usePoll = <T,>(ask: () => Promise<T>, ms: number | ((answer?: T) => number), key: unknown) =>
  useLive(ask, ms, key).data;

/**
 * Looks something up once the person stops typing. The answer always belongs to the question as it is now, and there is
 * none while `question` is undefined.
 */
export function useLookup<T>(question: string | undefined, look: (question: string) => Promise<T>, ms = 400) {
  const [found, setFound] = useState<{ question: string; answer?: T; failed?: boolean }>();
  const looker = useRef(look);
  looker.current = look;
  useEffect(() => {
    if (question === undefined) return;
    let gone = false;
    const timer = setTimeout(() => {
      looker.current(question).then(
        (answer) => !gone && setFound({ question, answer }),
        () => !gone && setFound({ question, failed: true }),
      );
    }, ms);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [question, ms]);
  const current = question !== undefined && found?.question === question ? found : undefined;
  return { answer: current?.answer, failed: !!current?.failed, looking: question !== undefined && !current };
}

/** The time, again every `ms`. For clocks that count down. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

/** The seconds until ledger `until`, if the network is at `ledger` now. */
export function useCountdown(until: number | undefined, ledger: number | undefined) {
  const now = useNow();
  const [end, setEnd] = useState<number>();
  useEffect(() => {
    if (until === undefined || ledger === undefined) return setEnd(undefined);
    const next = Date.now() + (until - ledger) * LEDGER_SECONDS * 1000;
    // Ledgers don't close exactly on time. A clock that jumps back and forth is worse than one a little off.
    setEnd((before) => (before !== undefined && Math.abs(next - before) < 6000 && until > ledger ? before : next));
  }, [until, ledger]);
  return end === undefined ? undefined : Math.max(0, (end - now) / 1000);
}

function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );
}

/** A phone's width, where the lock is drawn closer up. */
export const useNarrow = () => useMedia("(max-width: 760px)");
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Problem({ children }: { children?: ReactNode }) {
  return (
    <p className="problem" role="alert">
      <Alert size={20} />
      <span>{children}</span>
    </p>
  );
}

export function Receipt({ text, href }: { text: string; href: string }) {
  return (
    <p className="receipt" role="status">
      <Check size={20} />
      <span>{text}</span>
      <Out href={href}>On Stellar</Out>
    </p>
  );
}

/** The key a button will ask for, so people know what comes next. */
type Signer = "passkey" | "google";

export interface ActionProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** What it is doing now. The button waits until that is over. */
  step?: string;
  kind?: "quiet" | "danger" | "light" | "clear" | "google";
  signs?: Signer;
  icon?: ReactNode;
}

/** A button that shows which key it needs, and says what it is doing while it does it. */
export function Action({ children, step, kind, signs, icon, className, ...rest }: ActionProps) {
  const mark = signs === "passkey" ? <Fingerprint size={22} /> : signs === "google" ? <GoogleMark size={20} /> : icon;
  return (
    <button
      type="submit"
      {...rest}
      className={["button", kind, className].filter(Boolean).join(" ")}
      disabled={rest.disabled || !!step}
      aria-busy={!!step || undefined}
    >
      {step ? (
        <span className="working">{step}</span>
      ) : (
        <>
          {mark}
          {children}
        </>
      )}
    </button>
  );
}

/** Google's button, the way Google wants it to look. */
export function GoogleButton({ children = "Continue with Google", ...rest }: ActionProps) {
  return (
    <Action type="button" {...rest} kind="google" signs="google">
      {children}
    </Action>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: ReactNode;
  icon?: ReactNode;
  unit?: ReactNode;
  status?: ReactNode;
  tone?: "ok" | "no";
}

export function Field({ label, icon, unit, status, tone, className, ...input }: FieldProps) {
  const id = useId();
  const typed = useRef<HTMLInputElement>(null);
  return (
    <div className={["field", className].filter(Boolean).join(" ")}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {/* The whole pill is the field, not only the text in it. */}
      <span className="input" data-tone={tone} onClick={() => typed.current?.focus()}>
        {icon}
        <input
          id={id}
          ref={typed}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={status === undefined ? undefined : `${id}-status`}
          {...input}
        />
        {unit && <span className="unit">{unit}</span>}
      </span>
      {status !== undefined && (
        <span className="status" id={`${id}-status`} data-tone={tone} aria-live="polite">
          {status}
        </span>
      )}
    </div>
  );
}

interface ChoiceProps<T> {
  name: string;
  label: ReactNode;
  value: T;
  options: [T, ReactNode][];
  onChange(value: NoInfer<T>): void;
}

/** A few short choices in one pill. */
export function Segments<T extends string | number>({ name, label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="segments">
      <legend>{label}</legend>
      <div className="segments-row">
        {options.map(([option, text]) => (
          <label key={option}>
            <input type="radio" name={name} checked={option === value} onChange={() => onChange(option)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface TrayProps {
  icon: ReactNode;
  title?: ReactNode;
  /** At the right end of the title. */
  side?: ReactNode;
  tone?: "lacquer" | "alarm";
  /** Cuts the lower edge like this key. */
  cuts?: Cuts;
  className?: string;
  children?: ReactNode;
  role?: string;
}

/** The surface things lie on. Its icon sits in a dent in the upper edge, like the caps on the lock. */
export function Tray({ icon, title, side, tone, cuts, className, children, role }: TrayProps) {
  return (
    <section
      className={["tray", tone && `tray-${tone}`, cuts && "tray-cut", className].filter(Boolean).join(" ")}
      style={cuts && ({ "--cut": cutMask(cuts) } as CSSProperties)}
      role={role}
    >
      <span className="tray-cap">{icon}</span>
      <div className="tray-body">
        <header className="tray-head">
          {title && <h2>{title}</h2>}
          {side}
        </header>
        {children}
      </div>
    </section>
  );
}

/** A dialog that opens as soon as it is drawn. Escape, the close button and a click outside all call `onClose`. */
export function Sheet({
  title,
  kicker,
  onClose,
  children,
}: {
  title: ReactNode;
  kicker?: ReactNode;
  onClose(): void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const shown = dialog.current;
    shown?.showModal();
    return () => shown?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="sheet-body">
        <div className="sheet-top">
          <div>
            {kicker && <p className="kicker">{kicker}</p>}
            <h2 id="sheet-title">{title}</h2>
          </div>
          <button type="button" className="round" onClick={onClose} aria-label="Close">
            <Close size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Copies `text`, and says so for a moment. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button
      type="button"
      className="button quiet small"
      data-done={done || undefined}
      onClick={() => navigator.clipboard?.writeText(text).then(() => setDone(true), console.warn)}
    >
      {done ? <Check size={17} /> : <Copy size={17} />}
      {done ? "Copied" : label}
    </button>
  );
}

/** A link that opens somewhere else, and shows it. */
export function Out({ href, children, className = "link" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
      <External size={16} />
    </a>
  );
}
