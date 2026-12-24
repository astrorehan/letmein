import type { Phone } from "./App.tsx";
import { app } from "./lib/chain.ts";
import { usePasskey } from "./lib/webauthn.ts";
import { Problem, useTask } from "./ui.tsx";

/** The way in for a passkey that is already on this phone, because a password manager brought it along. */
export function PasskeyLink({ phone }: { phone: Phone }) {
  const { step, error, run } = useTask();

  const signIn = () =>
    run("Looking for your account", async () => {
      const proof = await usePasskey();
      const home = await app.find(proof.name);
      for (const rule of home ? await app.phones(home) : []) {
        if (!(await proof.madeBy(rule.key))) continue;
        phone.save({ key: { home: home!, passkey: { id: proof.id, key: rule.key }, rule: rule.id } });
        location.hash = "#/home";
        return;
      }
      throw new Error("That passkey does not open an account here.");
    });

  return (
    <>
      <button type="button" className="link" onClick={signIn} disabled={!!step}>
        {step ?? "I have a passkey here"}
      </button>
      {error && <Problem>{error}</Problem>}
    </>
  );
}
