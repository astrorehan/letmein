import { useEffect, useRef, useState } from "react";
import { Activity } from "../home/Activity.tsx";
import { Alarm } from "../home/Alarm.tsx";
import { Keys } from "../home/Keys.tsx";
import { Receive } from "../home/Receive.tsx";
import { GOOGLE_PASSWORD } from "../GoogleSheet.tsx";
import { Fingerprint, GoogleMark, Plus, Receive as ReceiveIcon, Send, Shield } from "../icons.tsx";
import { app, playMoney } from "../lib/chain.ts";
import type { Key } from "../lib/device.ts";
import { useWork } from "../lib/errors.ts";
import { useDiary, useRequests } from "../lib/follow.ts";
import { inXlm, xlm } from "../lib/money.ts";
import { txUrl } from "../lib/network.ts";
import { tell } from "../lib/story.ts";
import { phoneWith } from "../lib/webauthn.ts";
import { WholeKey } from "../lock/Key.tsx";
import { cutsOf } from "../lock/geometry.ts";
import { PASSKEY } from "../lock/keys.tsx";
import { PayForm } from "../PayForm.tsx";
import { Action, Out, Problem, Receipt, Sheet, Tray, reducedMotion, usePoll } from "../ui.tsx";
import type { Phone } from "../Wallet.tsx";

interface Props {
  phone: Phone;
  open: Key;
  /** This phone just got the account back, so an old phone may still be out there. */
  back: boolean;
}

export function Home({ phone, open: { home, passkey, rule }, back }: Props) {
  const [changes, setChanges] = useState(0);
  const refresh = () => setChanges((n) => n + 1);
  const [sheet, setSheet] = useState<"pay" | "receive">();
  const [receipt, setReceipt] = useState<{ text: string; hash: string }>();
  const guard = useWork();
  const gift = useWork();
  /** Someone asked with the owner's Google login, and the owner said no. */
  const [leaked, setLeaked] = useState(false);

  const asked = useRequests(home, changes);
  const { diary, looking, older } = useDiary(home, asked?.ledger);
  // Whenever something happened, the rest is asked again at once.
  const seen = usePoll(
    async () => {
      const [balance, rules, allowance] = await Promise.all([
        app.balance(home.account),
        app.rules(home),
        app.allowance(home),
      ]);
      return { balance, allowance, ...rules };
    },
    60_000,
    `${changes} ${diary?.items[0]?.id}`,
  );

  const approve = app.withPhone(home, rule, phoneWith(passkey));
  const lockedOut = !!seen && !seen.phones.some((p) => p.id === rule);
  const others = seen?.phones.filter((p) => p.id !== rule) ?? [];
  const soonest = asked?.waiting.length ? Math.min(...asked.waiting.map((r) => r.readyAt)) : undefined;

  const alarmed = soonest !== undefined;
  useEffect(() => {
    if (!alarmed) return;
    tell("alarm");
    // It is at the top of the page, and nothing may lie on it.
    setSheet(undefined);
    scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  }, [alarmed]);
  useEffect(() => {
    if (lockedOut) tell("was-locked-out");
  }, [lockedOut]);

  // The receipt belongs to what was just done, not to what comes next.
  const shown = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(shown.current), []);
  function done(text: string, hash: string) {
    setReceipt({ text, hash });
    clearTimeout(shown.current);
    shown.current = setTimeout(() => setReceipt(undefined), 12_000);
    refresh();
  }

  const sayNo = () =>
    guard.run("Waiting for your passkey", async () => {
      const { hash } = await app.cancel(home, approve);
      done("You said no. They stay out.", hash);
      setLeaked(home.realm === "google");
      tell("said-no");
    });
  const lockOut = (id: number) =>
    guard.run("Waiting for your passkey", async () => {
      const { hash } = await app.removeRule(home, id, approve);
      done(seen?.strange.includes(id) ? "That key is gone." : "The other phone is locked out.", hash);
      tell("locked-out");
      if (back) location.hash = "#/home";
    });
  /** Its passkey is as good as a new one, once the account lets it in again. */
  function comeBack() {
    phone.save({ unused: { name: home.name, identity: home.identity, passkey } });
    location.hash = `#/lost/${home.name}`;
  }
  const moreMoney = () =>
    gift.run("Adding", async () => {
      const { hash } = await playMoney(home);
      done("100\u00a0XLM of play money came in.", hash);
    });

  if (lockedOut) return <LockedOut phone={phone} name={home.name} onReturn={comeBack} />;

  const cuts = cutsOf(home.name);
  return (
    <main className="room home">
      <div className="home-top">
        {soonest !== undefined && (
          <Alarm readyAt={soonest} ledger={asked?.ledger} step={guard.step} onNo={sayNo} />
        )}
        {back && others.length > 0 && !alarmed && (
          <Tray icon={<Shield size={28} />} title="You're back in" className="welcome">
            <p>If someone else could have your old phone, lock it out now.</p>
            <div className="actions">
              <Action type="button" signs="passkey" step={guard.step} onClick={() => lockOut(others[0].id)}>
                Lock the old phone out
              </Action>
              <a className="button quiet" href="#/home">
                I still have it
              </a>
            </div>
          </Tray>
        )}
        {receipt && <Receipt text={receipt.text} href={txUrl(receipt.hash)} />}
        {leaked && !alarmed && (
          <Tray icon={<GoogleMark size={26} />} title="Wasn't that you?" className="welcome">
            <p>Then someone has your Google login and can ask again. Change its password now.</p>
            <div className="actions">
              <Out href={GOOGLE_PASSWORD} className="button">
                Change it at Google
              </Out>
              <button type="button" className="button quiet" onClick={() => setLeaked(false)}>
                It was me
              </button>
            </div>
          </Tray>
        )}
        {(guard.error ?? gift.error) && <Problem>{guard.error ?? gift.error}</Problem>}
      </div>

      <div className="home-main">
        <Tray icon={<Fingerprint size={30} />} title={home.name} tone="lacquer" cuts={cuts} className="key-card">
          <div className="key-card-money">
            <h1 className="balance money">
              {seen ? inXlm(seen.balance, 2) : <span className="skeleton">100</span>} <small>XLM</small>
            </h1>
            <button type="button" className="chip" onClick={moreMoney} disabled={gift.busy}>
              <Plus size={18} />
              {gift.step ?? "Play money"}
            </button>
          </div>
        </Tray>
        <div className="actions home-actions">
          <button type="button" className="button" onClick={() => setSheet("pay")}>
            <Send size={22} />
            Pay
          </button>
          <button type="button" className="button quiet" onClick={() => setSheet("receive")}>
            <ReceiveIcon size={22} />
            Receive
          </button>
        </div>
        <Keys
          home={home}
          cuts={cuts}
          practice={!!passkey.secret}
          allowance={seen?.allowance}
          others={others}
          strange={seen?.strange ?? []}
          step={guard.step}
          onLockOut={lockOut}
        />
      </div>
      <Activity home={home} diary={diary} looking={looking} onOlder={older} />

      {sheet === "pay" && (
        <Sheet title="Pay" onClose={() => setSheet(undefined)}>
          <PayForm
            home={home}
            signs="passkey"
            approve={() => approve}
            most={seen && { value: seen.balance, text: `You have ${xlm(seen.balance)}.` }}
            onPaid={() => {
              refresh();
              tell("paid");
            }}
          />
        </Sheet>
      )}
      {sheet === "receive" && <Receive home={home} onClose={() => setSheet(undefined)} />}
    </main>
  );
}

function LockedOut({ phone, name, onReturn }: { phone: Phone; name: string; onReturn(): void }) {
  function forget() {
    phone.save({});
    location.hash = "#/";
  }
  return (
    <main className="room single">
      <Tray icon={<Fingerprint size={28} />} title={name}>
        <WholeKey {...PASSKEY} cuts={cutsOf(name)} broken />
        <h1>This phone was locked out</h1>
        <p className="lead">Another phone has the account now, and removed this one.</p>
        <div className="stack">
          <button type="button" className="button wide" onClick={onReturn}>
            Get it back
          </button>
          <button type="button" className="button quiet wide" onClick={forget}>
            Forget this account
          </button>
        </div>
      </Tray>
    </main>
  );
}
