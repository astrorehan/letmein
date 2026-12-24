import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/lock.css";
import "./styles/site.css";
import "./styles/wallet.css";
import { App } from "./App.tsx";
import { handOverLogin } from "./lib/google.ts";

const root = createRoot(document.getElementById("root")!);
if (handOverLogin()) root.render(<p className="handed-over">Signed in. You can close this window.</p>);
else
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
