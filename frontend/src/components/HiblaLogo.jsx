export default function HiblaLogo({ size = 28 }) {
  return (
    <span className="hibla-logo">
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M9.5 27C7.5 19.5 11 10 19.5 6.5C23.5 4.9 26.5 6.8 25.2 10.5C23.8 14.5 15.5 17.5 14 25"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M6.5 21C9.2 13.8 16.2 11 22.8 12.2C26.2 12.8 27 16.4 24.4 20C21.8 23.6 15.8 25.8 11.2 26"
          stroke="var(--color-primary)"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      </svg>
      <span className="hibla-wordmark">hibla</span>
    </span>
  );
}
