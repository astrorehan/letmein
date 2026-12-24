import { type Passkey, createPasskey, practicePasskey } from "letmein-stellar/browser";
import { same } from "letmein-stellar/bytes";
import { useEffect, useState } from "react";
import type { Shelf } from "./App.tsx";
import { GoogleProvider } from "./GoogleSheet.tsx";
import { warmUp } from "./lib/chain.ts";
import { type Memory, phoneName } from "./lib/device.ts";
import { reason } from "./lib/errors.ts";
import { Home } from "./screens/Home.tsx";
import { Lost } from "./screens/Lost.tsx";
import { Open } from "./screens/Open.tsx";
import { PayLink } from "./screens/PayLink.tsx";
import { Start } from "./screens/Start.tsx";
import { Vault } from "./screens/Vault.tsx";
import { Footer } from "./Top.tsx";

export interface Phone {
  memory: Memory;
  save(memory: Memory): void;
  /**
   * A passkey for the account with this name and spare key. If an earlier try stopped halfway, its passkey is used
   * again. Otherwise people would collect passkeys that open nothing, and pick a wrong one later. With `practice` it is
   * a key that only this browser knows.
   */
  passkeyFor(name: string, identity: Uint8Array, practice?: boolean): Promise<Passkey>;
}

export default function Wallet({ page, detail, memory, save }: { page: string; detail: string[] } & Shelf) {
  const [offline, setOffline] = useState<string>();
  useEffect(() => {
    warmUp().then(
      () => setOffline(undefined),
      (e) => setOffline(reason(e)),
    );
  }, []);

  const phone: Phone = {
    memory,
    save,
    async passkeyFor(name, identity, practice) {
      const { unused } = memory;
      if (unused?.name === name && same(unused.identity, identity)) return unused.passkey;
      const label = [name, phoneName()].filter(Boolean).join(", ");
      const passkey = practice
        ? await practicePasskey()
        : await createPasskey(name, identity, { app: "LetMeIn", label });
      save({ ...memory, unused: { name, identity, passkey } });
      return passkey;
    },
  };

  const [name, amount] = detail;
  const screen =
    page === "open" ? (
      <Open phone={phone} next={name === "pay" ? `#/${detail.join("/")}` : "#/home"} />
    ) : page === "lost" ? (
      <Lost phone={phone} name={name || undefined} key={name} />
    ) : page === "break-in" ? (
      <Vault first={name} />
    ) : page === "pay" ? (
      <PayLink phone={phone} name={name} amount={amount} key={`${name} ${amount}`} />
    ) : page === "home" && memory.key ? (
      <Home phone={phone} open={memory.key} back={name === "back"} key={memory.key.home.account + memory.key.rule} />
    ) : (
      <Start phone={phone} />
    );

  return (
    <GoogleProvider>
      {offline && (
        <p className="banner no" role="alert">
          Can't reach Stellar's test network. {offline}
        </p>
      )}
      {screen}
      <Footer />
    </GoogleProvider>
  );
}
