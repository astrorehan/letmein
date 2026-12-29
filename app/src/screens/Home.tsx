import { type Passkey, type SignedIn, createPasskey, phoneWith, practicePasskey } from "letmein-stellar/browser";
import { useEffect, useRef, useState } from "react";
import { Activity } from "../home/Activity.tsx";
import { Alarm } from "../home/Alarm.tsx";
import { Keys, type SpareKeyState } from "../home/Keys.tsx";
import { Receive } from "../home/Receive.tsx";
import { GOOGLE_PASSWORD } from "../GoogleSheet.tsx";
import { Fingerprint, GoogleMark, Plus, Receive as ReceiveIcon, Send, Shield } from "../icons.tsx";
import { app, playMoney, warmUp } from "../lib/chain.ts";
import { phoneName } from "../lib/device.ts";
import { reason, useWork } from "../lib/errors.ts";
import { useDiary, useRequests } from "../lib/follow.ts";
import { inXlm, xlm } from "../lib/money.ts";
import { txUrl } from "../lib/network.ts";
import { tell } from "../lib/story.ts";
import { inWords } from "../lib/time.ts";
import { WholeKey } from "../lock/Key.tsx";
import { cutsOf } from "../lock/geometry.ts";
import { PASSKEY } from "../lock/keys.tsx";
import { PracticeKeyLink } from "../PasskeyLink.tsx";
import { PayForm } from "../PayForm.tsx";
import { Action, Out, Problem, Receipt, Sheet, Tray, reducedMotion, useLive } from "../ui.tsx";
import type { Phone } from "../Wallet.tsx";

interface Props {
  phone: Phone;
  open: SignedIn;
  /** This phone just got the account back, so an old phone may still be out there. */
  back: boolean;
}

type HomeSheet = "pay" | "receive" | "spare" | "add-key" | "sign-out";

export function Home({ phone, open: { home, passkey, rule }, back }: Props) {
  const [changes, setChanges] = useState(0);
  const refresh = () => setChanges((n) => n + 1);
  const [sheet, setSheet] = useState<HomeSheet>();
  const [receipt, setReceipt] = useState<{ text: string; hash: string }>();
  const guard = useWork();
  const gift = useWork();
  /** Someone asked with the owner's Google login, and the owner said no. */
  const [leaked, setLeaked] = useState(false);

  const askedLive = useRequests(home, changes);
  const asked = askedLive.data;
  const { diary, looking, older } = useDiary(home, asked?.ledger);
  // Whenever something happened, the rest is asked again at once.
  const seenLive = useLive(
    async () => {
      const [balance, rules, allowance, spareKey] = await Promise.all([
        app.balance(home.account),
        app.rules(home),
        app.allowance(home),
        app.spareKeyRules(home),
      ]);
      return { balance, allowance, spareKey, ...rules };
    },
    60_000,
    `${changes} ${diary?.items[0]?.id}`,
  );
  const seen = seenLive.data;

  const approve = app.withPhone(home, rule, phoneWith(passkey));
  const lockedOut = !!seen && !seen.phones.some((p) => p.id === rule);
  const others = seen?.phones.filter((p) => p.id !== rule) ?? [];
  const soonest = asked?.waiting.length ? Math.min(...asked.waiting.map((r) => r.readyAt)) : undefined;
  const spareActive = !!seen && (seen.spareKey.dailyLimit !== undefined || seen.spareKey.recovery !== undefined);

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
  const lockOut = (id: number, label?: string) =>
    guard.run("Waiting for your passkey", async () => {
      const { hash } = await app.removeRule(home, id, approve);
      done(label ?? (seen?.strange.includes(id) ? "That key is gone." : "The other phone is locked out."), hash);
      if (!label) tell("locked-out");
      if (!label && back && others.length <= 1) location.hash = "#/home";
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
  const pollError = askedLive.error ?? seenLive.error;
  return (
    <main className="room home">
      <div className="home-top">
        {soonest !== undefined && (
          <Alarm readyAt={soonest} ledger={asked?.ledger} step={guard.step} onNo={sayNo} />
        )}
        {pollError !== undefined && (
          <div className="home-warn">
            <Problem>
              {askedLive.error
                ? `Could not check Stellar for recovery requests. ${reason(askedLive.error)}`
                : `Could not refresh account details. ${reason(seenLive.error)}`}
            </Problem>
            <button
              type="button"
              className="button quiet small"
              onClick={() => {
                askedLive.retry();
                seenLive.retry();
              }}
            >
              Try again
            </button>
          </div>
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
            <p>
              Then someone has your Google login. Change its password now, or turn off the Google spare key so they
              cannot spend your daily limit either.
            </p>
            <div className="actions">
              <Out href={GOOGLE_PASSWORD} className="button">
                Change it at Google
              </Out>
              {spareActive && (
                <button type="button" className="button danger" onClick={() => setSheet("spare")}>
                  Turn off Google key
                </button>
              )}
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
              {seen ? inXlm(seen.balance, 2) : <span className="skeleton" aria-hidden="true">100</span>} <small>XLM</small>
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
          spareKey={seen?.spareKey}
          others={others}
          strange={seen?.strange ?? []}
          step={guard.step}
          onLockOut={(id) => lockOut(id)}
          onAddPasskey={() => setSheet("add-key")}
          onManageSpare={() => setSheet("spare")}
          onSignOut={() => setSheet("sign-out")}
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
      {sheet === "spare" && seen && (
        <SpareSheet
          home={home}
          spareKey={seen.spareKey}
          limit={seen.allowance.limit}
          onlyOnePhone={others.length === 0}
          step={guard.step}
          error={guard.error}
          onStopLimit={() =>
            seen.spareKey.dailyLimit !== undefined &&
            lockOut(seen.spareKey.dailyLimit, "Daily spare-key spending turned off.")
          }
          onStopRecovery={() =>
            seen.spareKey.recovery !== undefined && lockOut(seen.spareKey.recovery, "Spare-key recovery turned off.")
          }
          onClose={() => {
            guard.clear();
            setSheet(undefined);
          }}
        />
      )}
      {sheet === "add-key" && (
        <AddKeySheet
          phone={phone}
          home={home}
          approve={approve}
          onAdded={(hash) => {
            done("Backup passkey added.", hash);
            setSheet(undefined);
          }}
          onClose={() => setSheet(undefined)}
        />
      )}
      {sheet === "sign-out" && (
        <SignOutSheet
          name={home.name}
          practice={!!passkey.secret}
          onConfirm={() => {
            phone.save({});
            location.hash = "#/";
          }}
          onClose={() => setSheet(undefined)}
        />
      )}
    </main>
  );
}

function SpareSheet({
  home,
  spareKey,
  limit,
  onlyOnePhone,
  step,
  error,
  onStopLimit,
  onStopRecovery,
  onClose,
}: {
  home: SignedIn["home"];
  spareKey: SpareKeyState;
  limit: bigint;
  onlyOnePhone: boolean;
  step?: string;
  error?: string;
  onStopLimit(): void;
  onStopRecovery(): void;
  onClose(): void;
}) {
  const kind = home.realm === "google" ? "Google" : "practice";
  const wait = inWords(home.wait).replace("about ", "");
  return (
    <Sheet title="Spare key" onClose={onClose}>
      <p>
        If your {kind} account was stolen, turn off its rules here. Each rule takes one passkey confirmation and stops
        working right away.
      </p>
      <div className="stack">
        <div className="spare-row">
          <div>
            <strong>Daily spending</strong>
            <p className="hint">{spareKey.dailyLimit !== undefined ? `${xlm(limit)} a day` : "Turned off"}</p>
          </div>
          {spareKey.dailyLimit !== undefined && (
            <Action type="button" kind="danger" className="small" signs="passkey" step={step} onClick={onStopLimit}>
              Turn off
            </Action>
          )}
        </div>
        <div className="spare-row">
          <div>
            <strong>Account recovery</strong>
            <p className="hint">{spareKey.recovery !== undefined ? `New phone waits ${wait}` : "Turned off"}</p>
          </div>
          {spareKey.recovery !== undefined && (
            <Action type="button" kind="danger" className="small" signs="passkey" step={step} onClick={onStopRecovery}>
              Turn off
            </Action>
          )}
        </div>
      </div>
      {onlyOnePhone && spareKey.recovery !== undefined && (
        <p className="hint">
          You only have one passkey on this account. Add a backup passkey before turning off recovery, or losing this
          phone will lose the account.
        </p>
      )}
      {error && <Problem>{error}</Problem>}
    </Sheet>
  );
}

function AddKeySheet({
  phone,
  home,
  approve,
  onAdded,
  onClose,
}: {
  phone: Phone;
  home: SignedIn["home"];
  approve: ReturnType<typeof app.withPhone>;
  onAdded(hash: string): void;
  onClose(): void;
}) {
  const [backup, setBackup] = useState<Passkey>();
  const task = useWork();

  const make = (practice = false) =>
    task.run(practice ? "Making a practice key" : "Waiting for the new passkey", async () => {
      const label = [home.name, phoneName(), "backup"].filter(Boolean).join(", ");
      const next = practice
        ? await practicePasskey()
        : await createPasskey(home.name, home.identity, { app: "LetMeIn", label });
      setBackup(next);
    });

  const saveOnChain = () =>
    backup &&
    task.run("Waiting for this phone's passkey", async () => {
      await warmUp();
      const { hash } = await app.addPhone(home, backup.key, approve);
      onAdded(hash);
    });

  return (
    <Sheet title="Add a passkey" onClose={onClose}>
      {!backup ? (
        <>
          <p>
            Save a second passkey on a security key or another password manager, so you have a spare without using
            Google. Save it as a new passkey — do not replace this phone's passkey.
          </p>
          <Action type="button" className="wide" signs="passkey" step={task.step} onClick={() => make()}>
            Create backup passkey
          </Action>
          {task.error && <Problem>{task.error}</Problem>}
          {!task.step && <PracticeKeyLink phone={phone} name={home.name} error={task.error} onUse={() => make(true)} />}
        </>
      ) : (
        <>
          <p>Your backup passkey is ready. Approve it with this phone's passkey to add it to {home.name}.</p>
          <Action type="button" className="wide" signs="passkey" step={task.step} onClick={saveOnChain}>
            Approve with this phone
          </Action>
          {task.error && <Problem>{task.error}</Problem>}
        </>
      )}
    </Sheet>
  );
}

function SignOutSheet({
  name,
  practice,
  onConfirm,
  onClose,
}: {
  name: string;
  practice: boolean;
  onConfirm(): void;
  onClose(): void;
}) {
  return (
    <Sheet title={`Sign out of ${name}?`} onClose={onClose}>
      <p>
        {practice
          ? "This account uses a practice key kept only in this browser. Signing out deletes that key permanently."
          : "This forgets the account on this browser. Your passkey stays in your phone or password manager, so you can sign back in any time."}
      </p>
      <div className="actions">
        <button type="button" className={`button ${practice ? "danger" : ""}`} onClick={onConfirm}>
          {practice ? "Sign out anyway" : "Sign out"}
        </button>
        <button type="button" className="button quiet" onClick={onClose}>
          Stay signed in
        </button>
      </div>
    </Sheet>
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
