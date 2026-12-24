import { base64url, fromBase64url } from "./bytes.ts";

/** What a Google login token says. */
export interface LoginToken {
  /** Google's number for the account. */
  sub: string;
  nonce: string;
  /** The name of the key Google signed it with. */
  kid: string;
}

/** Reads a login token without checking it. The contract does the checking. */
export function readLogin(token: string): LoginToken {
  const [header, content] = token.split(".").map((part) => new TextDecoder().decode(fromBase64url(part)));
  return { kid: JSON.parse(header).kid, sub: JSON.parse(content).sub, nonce: JSON.parse(content).nonce };
}

/** What has to be a login's `nonce`, so that it approves this action and nothing else. */
export const nonceFor = (action: Uint8Array) => base64url(action);
