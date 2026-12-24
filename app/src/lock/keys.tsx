import {
  Clock,
  Face,
  Fingerprint,
  GoogleMark,
  Hourglass,
  KeyL,
  Mask,
  Person,
  PhoneIcon,
  Send,
  Shield,
  Sign,
  Tap,
} from "../icons.tsx";
import type { Check, TriedKey } from "./Lock.tsx";

const size = 28;

/** What `google-verifier` checks in a login, in the order it does. See contracts/google-verifier/src/lib.rs. */
export const GOOGLE_CHECKS: Check[] = [
  { icon: <GoogleMark size={size} />, label: ["Signed", "by Google"] },
  { icon: <KeyL size={size} />, label: ["Made for", "LetMeIn"] },
  { icon: <Clock size={size} />, label: ["Not", "expired"] },
  { icon: <Send size={size} />, label: ["For this", "payment"] },
  { icon: <Person size={size} />, label: ["By your", "account"] },
];
export const GOOGLE_PINS = [2, 0, 3, 1, 4];

/** What the account and OpenZeppelin's passkey verifier check, in the order they do. */
export const PASSKEY_CHECKS: Check[] = [
  { icon: <PhoneIcon size={size} />, label: ["A phone", "you added"] },
  { icon: <Send size={size} />, label: ["For this", "payment"] },
  { icon: <Tap size={size} />, label: ["You", "touched it"] },
  { icon: <Face size={size} />, label: ["Face, finger", "or PIN"] },
  { icon: <Sign size={size} />, label: ["Signed by", "the phone"] },
];
export const PASSKEY_PINS = [3, 1, 4, 0, 2];

/** What OpenZeppelin's recovery policy checks before it lets a new phone in, in the order it does. */
export const WAIT_CHECKS: Check[] = [
  { icon: <PhoneIcon size={size} />, label: ["Only adds", "a phone"] },
  { icon: <GoogleMark size={size} />, label: ["Asked for", "with Google"] },
  { icon: <Shield size={size} />, label: ["Nobody", "said no"] },
  { icon: <Clock size={size} />, label: ["Not", "expired"] },
  { icon: <Hourglass size={size} />, label: ["The wait", "is over"] },
];
export const WAIT_PINS = [1, 3, 0, 2, 4];

export const PASSKEY: TriedKey = {
  id: "passkey",
  name: "Passkey",
  icon: <Fingerprint size={size} />,
  tone: "rose",
  cuts: PASSKEY_PINS,
};
export const GOOGLE: TriedKey = {
  id: "google",
  name: "Google",
  icon: <GoogleMark size={size} />,
  tone: "white",
  cuts: GOOGLE_PINS,
};
/** Right in everything, except that Google never signed it. */
export const FORGED: TriedKey = {
  id: "forged",
  name: "Forged",
  icon: <Mask size={size} />,
  tone: "ghost",
  cuts: [0, 0, 3, 1, 4],
};
