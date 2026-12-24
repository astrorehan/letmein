import { useEffect, useState } from "react";
import { GoogleProvider } from "./GoogleSheet.tsx";
import { warmUp } from "./lib/chain.ts";
import { type Memory, PHONE, type Passkey, recall, remember } from "./lib/device.ts";
import { reason } from "./lib/errors.ts";
import { createPasskey } from "./lib/webauthn.ts";
import { Home } from "./screens/Home.tsx";
import { Lost } from "./screens/Lost.tsx";
import { Open } from "./screens/Open.tsx";
import { Vault } from "./screens/Vault.tsx";
import { Welcome } from "./screens/Welcome.tsx";
import { Problem } from "./ui.tsx";

export interface Phone {
  memory: Memory;
  save(memory: Memory): void;
  /**
   * A passkey for an account this phone wants to use. If an earlier try stopped halfway, its passkey is used again.
   * Otherwise people would collect passkeys that open nothing, and pick a wrong one later.
   */
  passkeyFor(name: string): Promise<Passkey>;
}

const route = () => location.hash.replace(/^#\//, "").split("/");

export function App() {
  const [[page, detail], setRoute] = useState(route);
  const [memory, setMemory] = useState(recall);
  const [offline, setOffline] = useState<string>();

  useEffect(() => {
    const follow = () => {
      setRoute(route());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", follow);
    warmUp().catch((e) => setOffline(reason(e).text));
    return () => removeEventListener("hashchange", follow);
  }, []);

  const save = (next: Memory) => {
    remember(next);
    setMemory(next);
  };
  const phone: Phone = {
    memory,
    save,
    async passkeyFor(name) {
      if (memory.unused?.name === name) return memory.unused.passkey;
      const passkey = await createPasskey(name);
      save({ ...memory, unused: { name, passkey } });
      return passkey;
    },
  };

  return (
    <GoogleProvider>
      <header className="top">
        <a href="#/" className="logo">
          <img src={`${import.meta.env.BASE_URL}door.svg`} alt="" width="28" height="28" />
          LetMeIn
        </a>
        {PHONE > 1 && <span className="tag">Phone {PHONE}</span>}
        <nav>
          <a href="#/break-in">Break in</a>
          <a href="https://github.com/astrorehan/letmein">Code</a>
        </nav>
      </header>
      {offline && <Problem>Can't reach Stellar's test network. {offline}</Problem>}
      <main>
        {page === "open" ? (
          <Open phone={phone} />
        ) : page === "lost" ? (
          <Lost phone={phone} name={detail} />
        ) : page === "break-in" ? (
          <Vault />
        ) : page === "home" && memory.key ? (
          <Home phone={phone} open={memory.key} />
        ) : (
          <Welcome phone={phone} />
        )}
      </main>
    </GoogleProvider>
  );
}
