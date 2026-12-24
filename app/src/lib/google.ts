import { readLogin } from "letmein-client";

const CHANNEL = "letmein/google";
const RETURN_TO = location.origin + import.meta.env.BASE_URL;

interface Answer {
  state: string;
  token?: string;
  error?: string;
}

/**
 * Runs in the window that comes back from Google: passes the answer to the page that asked, and closes. The answer is
 * in the part of the address after `#`, which browsers never send to a server.
 */
export function handOverLogin() {
  const answer = new URLSearchParams(location.hash.slice(1));
  const state = answer.get("state");
  if (!state || !(answer.has("id_token") || answer.has("error"))) return false;
  history.replaceState(null, "", RETURN_TO);
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage({
    state,
    token: answer.get("id_token") ?? undefined,
    error: answer.get("error") ?? undefined,
  } satisfies Answer);
  channel.close();
  window.close();
  return true;
}

/** Opens Google's sign-in in a small window. Call it from a click, or the browser will block it. */
export function signInWithGoogle(clientId: string, nonce: string, signal: AbortSignal): Promise<string> {
  const state = crypto.randomUUID();
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: RETURN_TO,
    response_type: "id_token",
    // Nothing but the account's ID. No name, no email address.
    scope: "openid",
    prompt: "select_account",
    nonce,
    state,
  });
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
  const opened = window.open(url, "letmein-google", "popup,width=480,height=680");
  if (!opened) return Promise.reject(new Error("The browser blocked Google's window. Allow pop-ups and try again."));

  return new Promise((resolve, reject) => {
    const channel = new BroadcastChannel(CHANNEL);
    const stop = () => channel.close();
    signal.addEventListener("abort", stop, { once: true });
    channel.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.state !== state) return;
      stop();
      if (!data.token) return reject(new Error("Google did not sign you in."));
      if (readLogin(data.token).nonce !== nonce) return reject(new Error("Google answered a different request."));
      resolve(data.token);
    };
  });
}
