/**
 * The name, drawn letter by letter: the L is a key, the I is a pin from a lock, and the n is a doorway. The I has its
 * bars at the top and the bottom, so nobody reads "Mein".
 */
const E =
  "M17.57 70.6A19.6 19.6 0 0 0 49.06 79.29A8.3 8.3 0 0 1 59.95 91.82A36.2 36.2 0 1 1 72.4 64.5V65.1a5.5 5.5 0 0 1-5.5 5.5zM18.01 57.2H54.39A19.6 19.6 0 0 0 18.01 57.2z";
const LETTERS: [number, string][] = [
  [
    0,
    "M14 44.17A23 23 0 1 1 32 44.17V82H41V72.25a6.25 6.25 0 0 1 12.5 0V82H62a9 9 0 0 1 0 18H23a9 9 0 0 1-9-9zM14.8 23a8.2 8.2 0 1 0 16.4 0a8.2 8.2 0 1 0-16.4 0z",
  ],
  [77, E],
  [
    157.4,
    "M11.5 17a9 9 0 0 1 18 0V29H35a8 8 0 0 1 0 16H29.5V71a11 11 0 0 0 11 11H38a9 9 0 0 1 0 18H39.5A28 28 0 0 1 11.5 72V45H8a8 8 0 0 1 0-16H11.5z",
  ],
  [
    210.9,
    "M9 0H11.16c3.2 0 6.1 1.5 7.9 4.1L41 31.5L62.94 4.1C64.74 1.5 67.64 0 70.84 0H73a9 9 0 0 1 9 9V91a9 9 0 0 1-18 0V34.5L47.4 59.8a7.8 7.8 0 0 1-12.8 0L18 34.5V91a9 9 0 0 1-18 0V9a9 9 0 0 1 9-9z",
  ],
  [303.4, E],
  [448.8, "M0 60A31 31 0 0 1 62 60V91a9 9 0 0 1-18 0V60a13 13 0 0 0-26 0V91a9 9 0 0 1-18 0z"],
];
const PIN =
  "M8.5 0H43.5a8.5 8.5 0 0 1 0 17H43a8 8 0 0 0-8 8V75a8 8 0 0 0 8 8H43.5a8.5 8.5 0 0 1 0 17H8.5a8.5 8.5 0 0 1 0-17H9a8 8 0 0 0 8-8V25a8 8 0 0 0-8-8H8.5a8.5 8.5 0 0 1 0-17z";

export function Logo({ height = 24 }: { height?: number }) {
  return (
    <svg className="wordmark" height={height} viewBox="0 -1 511 102" role="img" aria-label="LetMeIn" fill="currentColor">
      {LETTERS.map(([x, letter]) => (
        <path key={x} transform={`translate(${x})`} fillRule="evenodd" d={letter} />
      ))}
      <path className="wordmark-pin" transform="translate(385.8)" d={PIN} />
    </svg>
  );
}
