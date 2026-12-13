export default function HiblaLogo() {
  return (
    <span className="hibla-logo">
      <svg
        width="0.82em"
        height="0.82em"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
      >
        {[0, 6, 12].map(offset => (
          <path key={offset} transform={`translate(${offset} 0)`}
            d="M16 3C16 14 4 16 4 29" stroke="currentColor"
            strokeWidth="2.6" strokeLinecap="round" />
        ))}
      </svg>
      <span className="hibla-wordmark">hibla</span>
    </span>
  );
}
