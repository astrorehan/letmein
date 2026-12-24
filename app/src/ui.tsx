import { type ReactNode, useEffect, useRef, useState } from "react";
import { reason } from "./lib/errors.ts";
import { txUrl } from "./lib/chain.ts";

/** Keeps track of one thing being done: what is happening now, and what went wrong. */
export function useTask() {
  const [step, setStep] = useState<string>();
  const [error, setError] = useState<string>();
  async function run(first: string, work: (say: (step: string) => void) => Promise<void>) {
    setError(undefined);
    setStep(first);
    try {
      await work(setStep);
    } catch (e) {
      console.warn(e);
      setError(reason(e).text);
    } finally {
      setStep(undefined);
    }
  }
  return { step, error, busy: step !== undefined, run };
}

/** Asks again every `ms`, and at once when `key` changes. Keeps the last answer when a question fails. */
export function usePoll<T>(ask: () => Promise<T>, ms: number, key: unknown) {
  const [answer, setAnswer] = useState<T>();
  const question = useRef(ask);
  question.current = ask;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const again = async () => {
      try {
        const next = await question.current();
        if (!gone) setAnswer(next);
      } catch (e) {
        console.warn(e);
      }
      if (!gone) timer = setTimeout(again, ms);
    };
    again();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [ms, key]);
  return answer;
}

export function Problem({ children }: { children?: ReactNode }) {
  return (
    <p className="problem" role="alert">
      {children}
    </p>
  );
}

export function Receipt({ text, hash }: { text: string; hash: string }) {
  return (
    <p className="receipt" role="status">
      {text}{" "}
      <a href={txUrl(hash)} target="_blank" rel="noreferrer">
        See it on Stellar
      </a>
    </p>
  );
}

/** A button that says what it is doing while it does it. */
export function Action({
  children,
  step,
  quiet,
  ...rest
}: { step?: string; quiet?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="submit" {...rest} className={quiet ? "button quiet" : "button"} disabled={rest.disabled || !!step}>
      {step ? <span className="working">{step}</span> : children}
    </button>
  );
}

interface ChoiceProps<T> {
  name: string;
  label: string;
  value: T;
  options: [T, string][];
  onChange(value: NoInfer<T>): void;
}

export function Choice<T extends string | number>({ name, label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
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
