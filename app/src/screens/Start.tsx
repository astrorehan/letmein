import { PasskeyLink } from "../PasskeyLink.tsx";
import { wayIn } from "../lib/device.ts";
import { Lock } from "../lock/Lock.tsx";
import { PASSKEY, PASSKEY_CHECKS, PASSKEY_PINS } from "../lock/keys.tsx";
import type { Phone } from "../Wallet.tsx";

/** Where a phone starts: inside the two-phone story, or at an address that leads nowhere. */
export function Start({ phone }: { phone: Phone }) {
  const into = wayIn(phone.memory);
  return (
    <main className="room bench-room start">
      <div className="bench lacquer">
        <Lock tried={PASSKEY} checks={PASSKEY_CHECKS} pins={PASSKEY_PINS} answer={YES} close />
      </div>
      <h1>Lose your phone, not your money.</h1>
      <div className="stack">
        <a className="button wide" href={into.href}>
          {into.text}
        </a>
        <a className="button quiet wide" href="#/lost">
          I lost my phone
        </a>
        {!phone.memory.key && <PasskeyLink phone={phone} />}
      </div>
    </main>
  );
}

const YES = { ok: true } as const;
