import type { Home } from "letmein-stellar";
import { useState } from "react";
import { Send } from "../icons.tsx";
import { fromXlm } from "../lib/money.ts";
import { CopyButton, Field, Sheet } from "../ui.tsx";
import { QrCode } from "./QrCode.tsx";

/** A link that opens the payment, filled in. Whoever scans or follows it needs nothing else. */
const payLink = (name: string, amount?: string) =>
  `${location.origin}${import.meta.env.BASE_URL}#/pay/${name}${amount ? `/${amount}` : ""}`;

export function Receive({ home, onClose }: { home: Home; onClose(): void }) {
  const [value, setValue] = useState("");
  const amount = fromXlm(value) ? value.trim() : undefined;
  const link = payLink(home.name, amount);
  return (
    <Sheet title="Receive" onClose={onClose}>
      <div className="receive">
        <QrCode text={link} label={`Pay ${home.name}`} />
        <p className="receive-name">
          <strong>{home.name}</strong>
          <span>{amount ? `${amount}\u00a0XLM` : "Any amount"}</span>
        </p>
      </div>
      <Field
        label="Ask for an amount"
        className="amount"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(",", "."))}
        placeholder="0"
        inputMode="decimal"
        unit="XLM"
      />
      <div className="actions even">
        {"share" in navigator && (
          <button
            type="button"
            className="button"
            onClick={() => navigator.share({ title: `Pay ${home.name}`, url: link }).catch(() => {})}
          >
            <Send size={20} />
            Share
          </button>
        )}
        <CopyButton text={link} label="Copy link" />
        <CopyButton text={home.account} label="Copy address" />
      </div>
    </Sheet>
  );
}
