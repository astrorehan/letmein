import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/lock.css";
import "./styles/site.css";
import "./styles/wallet.css";
import { returnFromGoogle } from "letmein-stellar/browser";
import { App } from "./App.tsx";

const root = createRoot(document.getElementById("root")!);
if (returnFromGoogle()) root.render(<p className="handed-over">Signed in. You can close this window.</p>);
else
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
