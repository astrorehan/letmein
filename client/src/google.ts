import { hash } from "@stellar/stellar-sdk";
import practiceKey from "./practice-key.json" with { type: "json" };
import { base64url, concat, fromBase64url, utf8 } from "./network.ts";

export interface LoginToken {
  /** Google's number for the account. */
  sub: string;
  nonce: string;
  kid: string;
}

/** Reads a login token without checking it. The contract does the checking. */
export function readLogin(token: string): LoginToken {
  const [header, content] = token.split(".").map((part) => new TextDecoder().decode(fromBase64url(part)));
  return { kid: JSON.parse(header).kid, sub: JSON.parse(content).sub, nonce: JSON.parse(content).nonce };
}

/** The hash an account knows a person by. The same as the verifier's `identity`, computed here so `sub` stays here. */
export function identityOf(clientId: string, sub: string) {
  const parts = [clientId, sub].map(utf8).flatMap((part) => [new Uint8Array([0, 0, 0, part.length]), part]);
  return hash(concat(utf8("letmein/google/v1"), ...parts));
}

export const nonceFor = (action: Uint8Array) => base64url(action);

/**
 * The practice Google signs in anyone as anyone, because its private key is right here for everybody to use. It exists
 * so that people can try LetMeIn without making their Google account ID public. Accounts opened with it are toys.
 */
export const PRACTICE_KEY: JsonWebKey = practiceKey;
export const PRACTICE_KID = "practice-everyone-has-this-key";
export const PRACTICE_CLIENT_ID = "letmein-practice";

/** A login token signed with any key. The site also uses it to show that forged tokens don't work. */
export async function signToken(key: JsonWebKey, header: object, content: object) {
  const part = (o: object) => base64url(utf8(JSON.stringify(o)));
  const signed = `${part(header)}.${part(content)}`;
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const imported = await crypto.subtle.importKey("jwk", key, algorithm, false, ["sign"]);
  const signature = await crypto.subtle.sign(algorithm.name, imported, utf8(signed) as BufferSource);
  return `${signed}.${base64url(new Uint8Array(signature))}`;
}

export function tokenContent(clientId: string, sub: string, action: Uint8Array) {
  const now = Math.floor(Date.now() / 1000);
  const content = { iss: "https://accounts.google.com", azp: clientId, aud: clientId, sub };
  return { ...content, nonce: nonceFor(action), iat: now, exp: now + 3600 };
}

export const practiceLogin = (sub: string, action: Uint8Array) =>
  signToken(
    PRACTICE_KEY,
    { alg: "RS256", kid: PRACTICE_KID, typ: "JWT" },
    tokenContent(PRACTICE_CLIENT_ID, sub, action),
  );
