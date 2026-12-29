import type { Home, Requests } from "letmein-stellar";
import { useEffect, useRef, useState } from "react";
import { useLive } from "../ui.tsx";
import { app, stellar } from "./chain.ts";
import { stored } from "./device.ts";
import { type Diary, merge, read, write } from "./diary.ts";

/** How many ledgers one look back covers, about five and a half hours. */
const LOOK_BACK = 4_000;
/** After a longer break than this, about 17 hours, it starts again from today. */
const LONGEST_GAP = 12_000;
const LOOKS_AT_FIRST = 3;
const ENOUGH = 8;
/** The network forgets its oldest ledgers while we ask about them. */
const MARGIN = 100;

const place = (home: Home) => `letmein/diary/${home.account}`;

/** Follows an account as the network moves on to `ledger`, and looks further back when asked to. */
export function useDiary(home: Home, ledger?: number) {
  const [diary, setDiary] = useState(() => read(stored(place(home))));
  const [looking, setLooking] = useState(false);
  const latest = useRef(diary);
  const queue = useRef(Promise.resolve());
  const first = useRef<Promise<number>>(undefined);

  function update(next: Diary) {
    latest.current = next;
    setDiary(next);
    stored(place(home), write(next));
  }

  /** The oldest ledger worth looking at: when the account was opened, or as far back as the network remembers. */
  async function firstLedger() {
    first.current ??= Promise.all([app.openedAt(home), stellar.server.getHealth()]).then(([opened, health]) =>
      Math.max(opened ?? 0, health.oldestLedger + MARGIN),
    );
    first.current.catch(() => {
      first.current = undefined;
    });
    return first.current;
  }

  async function lookBack(looks: number) {
    const start = await firstLedger();
    for (let found = 0; looks > 0 && found < ENOUGH; looks--) {
      const now = latest.current!;
      const from = Math.max(start, now.from - LOOK_BACK);
      const { happened } = from < now.from ? await app.history(home, from, now.from) : { happened: [] };
      found += happened.length;
      update({ ...now, items: merge(now.items, happened), from: Math.min(from, now.from), complete: from <= start });
      if (from <= start) return;
    }
  }

  async function catchUp(to: number) {
    const now = latest.current;
    if (now && to - now.to <= LONGEST_GAP) {
      if (to <= now.to) return;
      const { happened } = await app.history(home, now.to, to);
      update({ ...now, items: merge(now.items, happened), to });
      return;
    }
    update({ items: [], from: to, to, complete: false });
    await lookBack(LOOKS_AT_FIRST);
  }

  /** One thing at a time, so no answer overwrites another. */
  function next(work: () => Promise<void>, shown: boolean) {
    queue.current = queue.current
      .then(() => {
        if (shown) setLooking(true);
        return work();
      })
      .catch(console.warn)
      .finally(() => setLooking(false));
  }

  useEffect(() => {
    if (ledger !== undefined) next(() => catchUp(ledger + 1), !latest.current);
  }, [ledger]);

  return { diary, looking, older: () => next(() => lookBack(LOOKS_AT_FIRST), true) };
}

/** Phones that are asking for the account now. This is the alarm, so it never waits for anything else. */
export function useRequests(home: Home, changes: number) {
  const last = useRef<Requests>(undefined);
  return useLive(
    async () => {
      last.current = await app.requests(home, last.current);
      return last.current;
    },
    5000,
    `${home.account} ${changes}`,
  );
}
