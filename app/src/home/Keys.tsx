import type { Home, PhoneRule } from "letmein-stellar";
import type { ReactNode } from "react";
import { External, Fingerprint, GoogleMark, KeyL, Mask, Person, PhoneIcon } from "../icons.tsx";
import { EMBEDDED, nextPhone } from "../lib/device.ts";
import { inXlm, xlm } from "../lib/money.ts";
import { inWords } from "../lib/time.ts";
import { KeyTag } from "../lock/Key.tsx";
import type { Cuts } from "../lock/geometry.ts";
import { Action, Tray } from "../ui.tsx";

interface Props {
  home: Home;
  cuts: Cuts;
  /** This phone's key is not a passkey, but one that its browser keeps. */
  practice: boolean;
  allowance?: { left: bigint; limit: bigint };
  /** The other phones that can open the account. */
  others: PhoneRule[];
  /** Rules in the account that LetMeIn didn't make. */
  strange: number[];
  step?: string;
  onLockOut(rule: number): void;
}

/** Every key that opens this account, and how far it opens it. */
export function Keys({ home, cuts, practice, allowance, others, strange, step, onLockOut }: Props) {
  const google = home.realm === "google";
  return (
    <Tray icon={<KeyL size={28} />} title="Your keys">
      <ul className="keys">
        <KeyRow
          tag={
            <KeyTag icon={practice ? <Person size={20} /> : <Fingerprint size={20} />} cuts={cuts} tone="rose">
              {practice ? "Practice" : "Passkey"}
            </KeyTag>
          }
          title="This phone"
          text="Opens everything"
        />
        {others.map(({ id }) => (
          <KeyRow
            key={id}
            tag={
              <KeyTag icon={<PhoneIcon size={20} />} cuts={cuts} tone="rose">
                Passkey
              </KeyTag>
            }
            title="Another phone"
            text="Opens everything"
          >
            <Action type="button" kind="quiet" className="small" step={step && "Locking"} onClick={() => onLockOut(id)}>
              Lock it out
            </Action>
          </KeyRow>
        ))}
        {strange.map((id) => (
          <KeyRow
            key={id}
            tag={
              <KeyTag icon={<Mask size={20} />} cuts={cuts} tone="ghost">
                Unknown
              </KeyTag>
            }
            title="A strange key"
            text="LetMeIn didn't make it"
          >
            <Action type="button" kind="danger" className="small" step={step && "Removing"} onClick={() => onLockOut(id)}>
              Remove it
            </Action>
          </KeyRow>
        ))}
        <KeyRow
          tag={
            <KeyTag icon={google ? <GoogleMark size={18} /> : <Person size={20} />} cuts={cuts} tone="white">
              {google ? "Google" : "Practice"}
            </KeyTag>
          }
          title={allowance ? `${xlm(allowance.limit)} a day` : <span className="skeleton" aria-hidden="true">10&nbsp;XLM a day</span>}
          text={
            <>
              {allowance && allowance.left < allowance.limit && `${inXlm(allowance.left)} left today. `}
              Lets a new phone in after {inWords(home.wait).replace("about ", "")}
            </>
          }
        />
      </ul>
      {!EMBEDDED && (
        <a className="button quiet wide lose" href={nextPhone(home.name)} target="_blank" rel="noreferrer">
          <PhoneIcon size={20} />
          Pretend this phone is lost
          <External size={18} />
        </a>
      )}
    </Tray>
  );
}

interface RowProps {
  tag: ReactNode;
  title: ReactNode;
  text: ReactNode;
  children?: ReactNode;
}

function KeyRow({ tag, title, text, children }: RowProps) {
  return (
    <li className="key-row">
      {tag}
      <span className="row-text">
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
      {children}
    </li>
  );
}
