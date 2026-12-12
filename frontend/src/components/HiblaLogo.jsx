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
        {[0, 4, 8, 12].map(offset => (
          <path key={offset} transform={`translate(${offset} 0)`}
            d="M16 2C16 14 4 13 4 30" stroke="currentColor"
            strokeWidth="2.1" strokeLinecap="round" />
        ))}
      </svg>
      <span className="hibla-wordmark">hibla</span>
    </span>
  );
}
