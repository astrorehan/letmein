import type { ReactNode } from "react";

type Props = { size?: number };

/** Line icons drawn for LetMeIn, on a 24 point grid. They take the colour of the text around them. */
const line = (children: ReactNode) =>
  function Icon({ size = 20 }: Props) {
    return (
      <svg
        className="icon"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    );
  };

/** Marks that belong to someone: shown as their owners draw them. */
const solid = (path: string) =>
  function Brand({ size = 20 }: Props) {
    return (
      <svg className="icon" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d={path} />
      </svg>
    );
  };

export const Send = line(<path d="M7 17 17 7M8.5 7H17v8.5" />);
export const Receive = line(<path d="M17 7 7 17M15.5 17H7V8.5" />);
export const Plus = line(<path d="M12 5v14M5 12h14" />);
export const Check = line(<path d="m5 12.7 4.3 4.3L19 7.3" />);
export const Close = line(<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />);
export const Arrow = line(<path d="M5 12h14M13 6l6 6-6 6" />);
export const Down = line(<path d="m6 9.5 6 6 6-6" />);
export const Copy = line(
  <>
    <rect x="9" y="9" width="11" height="11" rx="3.5" />
    <path d="M15 9V7.5A3.5 3.5 0 0 0 11.5 4h-4A3.5 3.5 0 0 0 4 7.5v4A3.5 3.5 0 0 0 7.5 15H9" />
  </>,
);
export const External = line(<path d="M8 6.5h9.5V16M17.5 6.5 6.5 17.5" />);
export const Shield = line(
  <>
    <path d="M12 3 5 5.8v5.7c0 4.4 2.9 8.2 7 9.5 4.1-1.3 7-5.1 7-9.5V5.8z" />
    <path d="m9 12 2.2 2.2L15.5 10" />
  </>,
);
export const PhoneIcon = line(
  <>
    <rect x="6.5" y="2.5" width="11" height="19" rx="3.5" />
    <path d="M10.8 18.3h2.4" />
  </>,
);
export const Fingerprint = line(
  <>
    <path d="M7.5 18.5c1-1.7 1.5-3.9 1.5-6.5a3 3 0 0 1 6 0c0 1.4-.1 2.7-.3 4" />
    <path d="M12 12c0 3.4-.7 6.3-2.2 8.6M17.6 19c.5-2 .9-4.4.9-7a6.5 6.5 0 0 0-10.8-4.9" />
    <path d="M5.6 9.9A6.5 6.5 0 0 0 5.5 12c0 2-.3 3.6-1 5" />
  </>,
);
export const Face = line(
  <>
    <path d="M4 8.5V8a4 4 0 0 1 4-4h.5M15.5 4h.5a4 4 0 0 1 4 4v.5M20 15.5v.5a4 4 0 0 1-4 4h-.5M8.5 20H8a4 4 0 0 1-4-4v-.5" />
    <path d="M9 9.5v.5M15 9.5v.5M9 14.5c.8.8 1.9 1.2 3 1.2s2.2-.4 3-1.2" />
  </>,
);
export const Tap = line(
  <>
    <path d="M9.5 13V7.7a1.7 1.7 0 0 1 3.4 0V12l3.8.9a2.3 2.3 0 0 1 1.8 2.5l-.3 2.6a3.5 3.5 0 0 1-3.5 3.1h-2.4a3.5 3.5 0 0 1-2.7-1.3L6.9 16.5a1.6 1.6 0 0 1 2.4-2z" />
    <path d="M6.5 9.3a5 5 0 1 1 9.3.4" />
  </>,
);
export const Sign = line(
  <>
    <path d="M4 20h16" />
    <path d="M5.5 16.5 6.3 13 14.8 4.5a2 2 0 0 1 2.8 2.8L9 15.7z" />
  </>,
);
export const Person = line(
  <>
    <circle cx="12" cy="8" r="3.8" />
    <path d="M5 20c.5-3.7 3.3-5.8 7-5.8s6.5 2.1 7 5.8" />
  </>,
);
export const WalletIcon = line(
  <>
    <path d="M17 7V5.6a2 2 0 0 0-2.5-1.9L6 5.8a3 3 0 0 0-2.3 2.9V16A3.5 3.5 0 0 0 7.2 19.5h9.6a3.5 3.5 0 0 0 3.5-3.5v-5.5A3.5 3.5 0 0 0 16.8 7H6.5" />
    <path d="M20.3 11h-3.6a2.2 2.2 0 0 0 0 4.4h3.6" />
  </>,
);
export const Clock = line(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.3V12l3 2.2" />
  </>,
);
export const Hourglass = line(
  <path d="M7 3.5h10M7 20.5h10M8 3.5c0 4.6 8 4.4 8 8.5s-8 3.9-8 8.5M16 3.5c0 4.6-8 4.4-8 8.5s8 3.9 8 8.5" />,
);
export const Alert = line(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V13M12 16.3v.01" />
  </>,
);
export const Info = line(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11.3v5M12 7.8v.01" />
  </>,
);
export const Mask = line(
  <>
    <path d="M12 8c1.8-1.3 4-2 6.3-2 1.7 0 2.7 1 2.7 2.8 0 5-2.3 8.7-5.2 8.7-1.7 0-2.5-1.7-3.8-1.7s-2.1 1.7-3.8 1.7C5.3 17.5 3 13.8 3 8.8 3 7 4 6 5.7 6 8 6 10.2 6.7 12 8z" />
    <path d="M6.8 11c1 .1 1.9.6 2.5 1.4M17.2 11c-1 .1-1.9.6-2.5 1.4" />
  </>,
);
export const Play = solid("M8 5.3c0-1 1.1-1.7 2-1.1l9.3 6.5c.8.6.8 1.9 0 2.5L10 19.8c-.9.6-2-.1-2-1.1z");

/** The L from LetMeIn's name, as an icon in one colour. */
export const KeyL = solid(
  "M6.4 11.1A5 5 0 1 1 10.3 11.1V17.2H12V15.7a1.4 1.4 0 0 1 2.8 0V17.2H16.5a2 2 0 0 1 0 4H8.4a2 2 0 0 1-2-2zM6.7 6.7a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0z",
);

export const Github = solid(
  "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
);
export const Stellar = solid(
  "M12.003 1.716c-1.37 0-2.7.27-3.948.78A10.18 10.18 0 0 0 2.66 7.901a10.136 10.136 0 0 0-.797 3.954c0 .258.01.516.027.775a1.942 1.942 0 0 1-1.055 1.88L0 14.934v1.902l2.463-1.26.072-.032v.005l.77-.39.758-.385.066-.039 14.807-7.56 1.666-.847 3.392-1.732V2.694L17.792 5.86 3.744 13.025l-.104.055-.017-.115a8.286 8.286 0 0 1-.071-1.105c0-2.255.88-4.377 2.474-5.977a8.462 8.462 0 0 1 2.71-1.82 8.513 8.513 0 0 1 3.2-.654h.067a8.41 8.41 0 0 1 4.09 1.055l1.628-.83.126-.066a10.11 10.11 0 0 0-5.845-1.853zM24 7.143 5.047 16.808l-1.666.847L0 19.382v1.902l3.282-1.671 2.91-1.485 14.058-7.153.105-.055.016.115c.05.369.072.743.072 1.11 0 2.255-.88 4.383-2.475 5.978a8.461 8.461 0 0 1-2.71 1.82 8.305 8.305 0 0 1-3.2.654h-.06c-1.441 0-2.86-.369-4.102-1.061l-.066.033-1.683.857c.594.418 1.232.776 1.903 1.062a10.11 10.11 0 0 0 3.947.797 10.09 10.09 0 0 0 7.17-2.975 10.136 10.136 0 0 0 2.969-7.18c0-.259-.005-.523-.027-.781a1.942 1.942 0 0 1 1.055-1.88L24 9.044z",
);

/** Google's own mark, as its sign-in guidelines ask for. */
export function GoogleMark({ size = 20 }: Props) {
  return (
    <svg className="icon" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
