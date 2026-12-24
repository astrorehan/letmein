import { Logo } from "./brand.tsx";
import { Fingerprint, Github, PhoneIcon } from "./icons.tsx";
import { EMBEDDED, type Memory, phoneName } from "./lib/device.ts";

export const CODE = "https://github.com/astrorehan/letmein";

/** Pages that begin with the lock on red lacquer, right up to the top of the window. */
const ON_LACQUER = ["", "break-in", "demo"];

/** The bar at the top of every page. Inside the two-phone story it only says which phone this is. */
export function Top({ page, memory }: { page: string; memory: Memory }) {
  const phone = phoneName();
  const name = memory.key?.home.name;
  if (EMBEDDED) {
    return (
      <header className="top top-phone">
        <span className="logo">
          <Logo height={20} />
        </span>
        <span className="chip">
          <PhoneIcon size={16} />
          {phone}
        </span>
      </header>
    );
  }
  const here = (route: string) => (page === route ? ("page" as const) : undefined);
  const lacquer = ON_LACQUER.includes(page);
  return (
    <header className={lacquer ? "top on-lacquer" : "top"}>
      <a href="#/" className="logo">
        <Logo height={26} />
      </a>
      {phone && <span className="chip">{phone}</span>}
      <nav aria-label="Main" className={phone && "wide-only"}>
        <a href="#/demo" className="wide-only" aria-current={here("demo")}>
          The story
        </a>
        <a href="#/break-in" aria-current={here("break-in")}>
          Break in
        </a>
        <a href={CODE} aria-label="Code on GitHub">
          <Github size={20} />
        </a>
      </nav>
      {name ? (
        <a href="#/home" className={`button me ${lacquer ? "light" : "quiet"}`} aria-current={here("home")}>
          <Fingerprint size={20} />
          <span>{name}</span>
        </a>
      ) : (
        page !== "open" && (
          <a href="#/open" className={`button wide-only ${lacquer ? "light" : ""}`}>
            Open an account
          </a>
        )
      )}
    </header>
  );
}

export function Footer({ into }: { into?: { href: string; text: string } }) {
  if (EMBEDDED) return null;
  return (
    <footer className={into ? "foot lacquer" : "foot"}>
      <div className="wrap">
        {into && (
          <div className="foot-last">
            <h2>Get a spare key before you need one.</h2>
            <a className="button light" href={into.href}>
              {into.text}
            </a>
          </div>
        )}
        <div className="foot-line">
          <Logo height={20} />
          <nav aria-label="More">
            <a href="#/demo">The story</a>
            <a href="#/break-in">Break in</a>
            <a href={CODE}>Code</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <p>
            Stellar testnet, play money, not audited. Made for{" "}
            <a href="https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail">Stellar Hacks: Full Orbit</a>.
          </p>
        </div>
      </div>
    </footer>
  );
}
