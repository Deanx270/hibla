export default function HiblaLogo({ size = 28 }) {
  return (
    <span className="hibla-logo">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="14" fill="#EFE9DF" />
        <path
          d="M21 50C17 37 20 20 32 14C44 8 51 18 46 31C42 41 31 44 26 52"
          stroke="#1E1916"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M15 39C18 26 28 19 39 20C47 21 51 28 48 37C45 45 36 50 28 50"
          stroke="#9C4426"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      <span className="hibla-wordmark">hibla</span>
    </span>
  );
}
