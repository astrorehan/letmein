import type { Home, PhoneRule } from "letmein-stellar";
import type { ReactNode } from "react";
import { External, Fingerprint, GoogleMark, KeyL, Mask, Person, PhoneIcon, Plus } from "../icons.tsx";
import { EMBEDDED, nextPhone } from "../lib/device.ts";
import { inXlm, xlm } from "../lib/money.ts";
import { inWords } from "../lib/time.ts";
import { KeyTag } from "../lock/Key.tsx";
import type { Cuts } from "../lock/geometry.ts";
import { Action, Tray } from "../ui.tsx";

export interface SpareKeyState {
  recovery?: number;
  dailyLimit?: number;
}

interface Props {
  home: Home;
  cuts: Cuts;
  /** This phone's key is not a passkey, but one that its browser keeps. */
  practice: boolean;
  allowance?: { left: bigint; limit: bigint };
  spareKey?: SpareKeyState;
  /** The other phones that can open the account. */
  others: PhoneRule[];
  /** Rules in the account that LetMeIn didn't make. */
  strange: number[];
  step?: string;
  onLockOut(rule: number): void;
  onAddPasskey(): void;
  onManageSpare(): void;
  onSignOut(): void;
}

/** Every key that opens this account, and how far it opens it. */
export function Keys({
  home,
  cuts,
  practice,
  allowance,
  spareKey,
  others,
  strange,
  step,
  onLockOut,
  onAddPasskey,
  onManageSpare,
  onSignOut,
}: Props) {
  const google = home.realm === "google";
  const wait = inWords(home.wait).replace("about ", "");
  const limitOn = !spareKey || spareKey.dailyLimit !== undefined;
  const recoveryOn = !spareKey || spareKey.recovery !== undefined;
  const spareOff = !!spareKey && !limitOn && !recoveryOn;

  const spareTitle = spareOff ? (
    "Turned off"
  ) : !limitOn ? (
    "Daily spending off"
  ) : allowance ? (
    `${xlm(allowance.limit)} a day`
  ) : (
    <span className="skeleton" aria-hidden="true">
      10&nbsp;XLM a day
    </span>
  );

  const spareText = spareOff ? (
    "Only your passkeys can open this account."
  ) : (
    <>
      {limitOn && allowance && allowance.left < allowance.limit && `${inXlm(allowance.left)} left today. `}
      {recoveryOn ? `Lets a new phone in after ${wait}` : "Recovery turned off"}
    </>
  );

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
            <KeyTag
              icon={google ? <GoogleMark size={18} /> : <Person size={20} />}
              cuts={cuts}
              tone={spareOff ? "ghost" : "white"}
            >
              {google ? "Google" : "Practice"}
            </KeyTag>
          }
          title={spareTitle}
          text={spareText}
        >
          {spareKey && !spareOff && (
            <button type="button" className="button quiet small" onClick={onManageSpare} disabled={!!step}>
              Manage
            </button>
          )}
        </KeyRow>
      </ul>
      <div className="actions keys-actions">
        <button type="button" className="button quiet small" onClick={onAddPasskey} disabled={!!step}>
          <Plus size={18} />
          Add a passkey
        </button>
        {!EMBEDDED && (
          <button type="button" className="button quiet small" onClick={onSignOut} disabled={!!step}>
            Sign out
          </button>
        )}
      </div>
      {!EMBEDDED && (
        <a className="link subtle keys-demo" href={nextPhone(home.name)} target="_blank" rel="noreferrer">
          <PhoneIcon size={18} />
          Pretend this phone is lost
          <External size={16} />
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
