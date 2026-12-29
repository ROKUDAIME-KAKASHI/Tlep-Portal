export function GridPattern({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={`pointer-events-none absolute inset-0 h-full w-full opacity-25 ${className}`}
      viewBox="0 0 400 500"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <pattern id="rp-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.7" />
        </pattern>
        <radialGradient id="rp-fade" cx="50%" cy="35%" r="68%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="rp-mask">
          <rect width="400" height="500" fill="url(#rp-fade)" />
        </mask>
      </defs>
      <rect width="400" height="500" fill="url(#rp-grid)" mask="url(#rp-mask)" />
      <circle cx="320" cy="100" r="95" fill="none" stroke="rgba(147,197,253,0.28)" strokeWidth="1" />
      <circle cx="320" cy="100" r="150" fill="none" stroke="rgba(147,197,253,0.14)" strokeWidth="1" />
    </svg>
  );
}
