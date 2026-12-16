import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";

/**
 * Links from the earlier server-rendered version (`/dues`, `/transactions?new=1`, `/assistant`)
 * and old home-screen shortcuts keep working: they are folded into the hash route the static
 * app uses, which needs no rewrite rules on any host.
 */
(function adoptLegacyPath() {
  const known = ["transactions", "dues", "wallets", "shopping", "budget", "reports", "categories", "settings", "assistant"];
  const { pathname, search, hash } = window.location;
  const m = pathname.match(/^(.*\/)([a-z]+)\/?$/);
  if (hash || !m || !known.includes(m[2])) return;
  const target = m[2] === "assistant" ? "/?munshi=1" : `/${m[2]}${search}`;
  window.history.replaceState(null, "", `${m[1]}#${target}`);
})();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
