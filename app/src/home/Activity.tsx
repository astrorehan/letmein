import { DAILY_LIMIT_RULE, type Happening, type Home, RECOVERY_RULE } from "letmein-stellar";
import { type ReactNode, useState } from "react";
import { Clock, Close, GoogleMark, KeyL, Person, PhoneIcon, Receive, Send, Shield } from "../icons.tsx";
import { nameOf } from "../lib/chain.ts";
import type { Diary } from "../lib/diary.ts";
import { inXlm } from "../lib/money.ts";
import { contractUrl, txUrl } from "../lib/network.ts";
import { ago } from "../lib/time.ts";
import { Out, Tray, useNow } from "../ui.tsx";

interface Props {
  home: Home;
  diary?: Diary;
  looking: boolean;
  onOlder(): void;
}

/** How many things a busy account shows at first. Looking further back doubles it. */
const SHORT = 8;

export function Activity({ home, diary, looking, onOlder }: Props) {
  const now = useNow(20_000);
  const [most, setMost] = useState(SHORT);
  const items = diary?.items ?? [];
  const waiting = looking || !diary;

  function further() {
    setMost(most * 2);
    if (items.length < most * 2 && !diary?.complete) onOlder();
  }
  return (
    <Tray icon={<Clock size={28} />} title="Activity" className="activity">
      <ul className="rows">
        {items.slice(0, most).map((item) => (
          <li key={item.id}>
            <Row item={item} home={home} now={now} />
          </li>
        ))}
        {!waiting && items.length === 0 && <li className="row-none">Nothing lately.</li>}
        {waiting && items.length < most && (
          <li className="row" aria-label="Looking">
            <span className="disc" />
            <span className="row-text">
              <strong>
                <span className="skeleton" aria-hidden="true">Paid someone</span>
              </strong>
              <small>
                <span className="skeleton" aria-hidden="true">a while ago</span>
              </small>
            </span>
          </li>
        )}
      </ul>
      <div className="activity-end">
        {(items.length > most || (!waiting && !diary.complete)) && (
          <button type="button" className="link" onClick={further}>
            Look further back
          </button>
        )}
        <Out href={contractUrl(home.account)}>On Stellar</Out>
      </div>
    </Tray>
  );
}

type Tone = "ok" | "no" | "wine" | "brass" | undefined;

/** What happened, in the account owner's words. */
function describe(item: Happening, home: Home): { icon: ReactNode; tone?: Tone; title: string; how?: string; sum?: string } {
  switch (item.kind) {
    case "paid": {
      const spare = home.realm === "google" ? <GoogleMark size={20} /> : <Person size={22} />;
      return {
        icon: item.google ? spare : <Send size={22} />,
        title: nameOf(item.to),
        how: item.google ? (home.realm === "google" ? "With Google" : "With the practice login") : undefined,
        sum: `−${inXlm(item.amount)}`,
      };
    }
    case "got":
      return {
        icon: <Receive size={22} />,
        tone: "ok",
        title: item.from === home.account ? "Yourself" : nameOf(item.from),
        sum: `+${inXlm(item.amount)}`,
      };
    case "asked":
      return { icon: <PhoneIcon size={22} />, tone: "brass", title: "A phone asked to come in" };
    case "said-no":
      return { icon: <Close size={22} />, tone: "no", title: "You said no" };
    case "phone-added":
      return { icon: <PhoneIcon size={22} />, tone: "ok", title: "A new phone came in" };
    case "phone-removed": {
      const recovery = home.rules?.recovery ?? RECOVERY_RULE;
      const dailyLimit = home.rules?.dailyLimit ?? DAILY_LIMIT_RULE;
      const title =
        item.rule === recovery
          ? "Spare-key recovery turned off"
          : item.rule === dailyLimit
            ? "Daily spare-key spending turned off"
            : "A phone was locked out";
      return { icon: <Shield size={22} />, title };
    }
    case "opened":
      return { icon: <KeyL size={22} />, tone: "wine", title: "Account opened" };
  }
}

function Row({ item, home, now }: { item: Happening; home: Home; now: number }) {
  const { icon, tone, title, how, sum } = describe(item, home);
  return (
    <a className="row" href={txUrl(item.tx)} target="_blank" rel="noreferrer">
      <span className="disc" data-tone={tone}>
        {icon}
      </span>
      <span className="row-text">
        <strong>{title}</strong>
        <small>{[how, ago(item.at, now)].filter(Boolean).join(", ")}</small>
      </span>
      {sum && (
        <span className="row-end money" data-tone={tone}>
          {sum}
        </span>
      )}
    </a>
  );
}
