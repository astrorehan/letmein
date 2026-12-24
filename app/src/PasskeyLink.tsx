import { useEffect, useState } from "react";
import { Fingerprint } from "./icons.tsx";
import { app } from "./lib/chain.ts";
import { useWork } from "./lib/errors.ts";
import { tell } from "./lib/story.ts";
import { hasPasskeys, usePasskey } from "./lib/webauthn.ts";
import { Problem } from "./ui.tsx";
import type { Phone } from "./Wallet.tsx";

/** The way in for a passkey that is already on this phone, because a password manager brought it along. */
export function PasskeyLink({ phone, children = "I have a passkey here" }: { phone: Phone; children?: string }) {
  const { step, error, run } = useWork();

  const signIn = () =>
    run("Looking for your account", async () => {
      const proof = await usePasskey();
      const homes = await app.findAll(proof.name);
      const mine = homes.filter((home) => proof.knows(home.identity));
      if (homes.length && !mine.length) {
        throw new Error(`Somebody else has the spare key of ${proof.name}. Don't use that account.`);
      }
      for (const home of mine) {
        for (const { id, key } of (await app.rules(home)).phones) {
          if (!(await proof.madeBy(key))) continue;
          phone.save({ key: { home, passkey: { id: proof.id, key }, rule: id } });
          tell("came-in", home.name);
          location.hash = "#/home";
          return;
        }
      }
      throw new Error("That passkey does not open an account here.");
    });

  return (
    <div className="passkey-link">
      <button type="button" className="link" onClick={signIn} disabled={!!step}>
        <Fingerprint size={20} />
        {step ?? children}
      </button>
      {error && <Problem>{error}</Problem>}
    </div>
  );
}

interface PracticeProps {
  phone: Phone;
  /** The account the key is for. */
  name: string;
  /** What went wrong, if anything did. */
  error?: string;
  disabled?: boolean;
  onUse(): void;
}

/** The way on in a browser without passkeys. Everyone else only sees it when making a passkey didn't work. */
export function PracticeKeyLink({ phone, name, error, disabled, onUse }: PracticeProps) {
  const failed = !!error && phone.memory.unused?.name !== name;
  const [without, setWithout] = useState(false);
  useEffect(() => {
    hasPasskeys().then((has) => setWithout(!has), console.warn);
  }, []);
  if (!failed && !without) return null;
  return (
    <p className="hint powers">
      {failed ? "Or " : "No passkeys here? "}
      <button type="button" className="link" onClick={onUse} disabled={disabled}>
        {failed ? "use" : "Use"} a practice key
      </button>
      , which stays in this browser.
    </p>
  );
}
