/** The metals and the glass that keys and locks are drawn with. Drawn once per page, used by every key on it. */
export function Metals() {
  return (
    <svg width="0" height="0" className="hidden" aria-hidden="true">
      <defs>
        <linearGradient id="brass">
          <stop offset="0" stopColor="#6e430c" />
          <stop offset=".16" stopColor="#c98a2b" />
          <stop offset=".34" stopColor="#ffe9b0" />
          <stop offset=".5" stopColor="#f0bd5a" />
          <stop offset=".78" stopColor="#b57420" />
          <stop offset="1" stopColor="#6b3f0a" />
        </linearGradient>
        <linearGradient id="steel">
          <stop offset="0" stopColor="#4c505b" />
          <stop offset=".16" stopColor="#a3a8b4" />
          <stop offset=".34" stopColor="#fff" />
          <stop offset=".52" stopColor="#ced2da" />
          <stop offset=".8" stopColor="#858b98" />
          <stop offset="1" stopColor="#474b56" />
        </linearGradient>
        <linearGradient id="nickel" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".3" stopColor="#e3e6ec" />
          <stop offset=".56" stopColor="#c3c8d2" />
          <stop offset=".6" stopColor="#a7adba" />
          <stop offset=".86" stopColor="#d3d7de" />
          <stop offset="1" stopColor="#8f95a3" />
        </linearGradient>
        <linearGradient id="nickel-dark" x2="0" y2="1">
          <stop offset="0" stopColor="#dfe2e9" />
          <stop offset=".3" stopColor="#c9ced8" />
          <stop offset=".56" stopColor="#aab0bd" />
          <stop offset=".6" stopColor="#8d94a3" />
          <stop offset=".86" stopColor="#c1c6d0" />
          <stop offset="1" stopColor="#7d8493" />
        </linearGradient>
        <linearGradient id="glass" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".6" />
          <stop offset=".22" stopColor="#fff" stopOpacity=".24" />
          <stop offset=".62" stopColor="#fff" stopOpacity=".15" />
          <stop offset="1" stopColor="#fff" stopOpacity=".38" />
        </linearGradient>
        <linearGradient id="rim" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".4" stopColor="#fff" stopOpacity=".35" />
          <stop offset="1" stopColor="#fff" stopOpacity=".8" />
        </linearGradient>
        <linearGradient id="bore">
          <stop offset="0" stopColor="#3a0616" stopOpacity=".36" />
          <stop offset=".3" stopColor="#3a0616" stopOpacity=".12" />
          <stop offset=".8" stopColor="#3a0616" stopOpacity=".1" />
          <stop offset="1" stopColor="#fff" stopOpacity=".35" />
        </linearGradient>
        <linearGradient id="keyway" x2="0" y2="1">
          <stop offset="0" stopColor="#3a0616" stopOpacity=".42" />
          <stop offset=".5" stopColor="#3a0616" stopOpacity=".22" />
          <stop offset="1" stopColor="#3a0616" stopOpacity=".12" />
        </linearGradient>
        <linearGradient id="gloss">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".2" stopColor="#fff" stopOpacity=".95" />
          <stop offset=".7" stopColor="#fff" stopOpacity=".5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="head-white" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#eceef2" />
        </linearGradient>
        <linearGradient id="head-rose" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe3e8" />
          <stop offset="1" stopColor="#f0b1bf" />
        </linearGradient>
        <radialGradient id="lamp">
          <stop offset="0" stopColor="#ffe3a3" stopOpacity=".8" />
          <stop offset=".3" stopColor="#ffc08f" stopOpacity=".42" />
          <stop offset=".62" stopColor="#ff9a8f" stopOpacity=".12" />
          <stop offset="1" stopColor="#ff8f8f" stopOpacity="0" />
        </radialGradient>
        <filter id="far" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="22" />
        </filter>
        <filter id="near" x="-10%" y="-300%" width="120%" height="700%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
    </svg>
  );
}
