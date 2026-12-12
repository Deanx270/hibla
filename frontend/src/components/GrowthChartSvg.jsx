const dateLabel = new Intl.DateTimeFormat("en", {
  month: "short", day: "numeric", timeZone: "UTC",
});

export default function GrowthChartSvg({ measurements, targetCm }) {
  if (!measurements.length) return null;

  const width = 420;
  const height = 210;
  const padL = 44;
  const padR = 30;
  const padT = 22;
  const padB = 34;

  const lengths = measurements.map((m) => Number(m.length_cm));
  const allVals = targetCm ? [...lengths, targetCm] : lengths;
  const minVal = Math.max(0, Math.floor(Math.min(...allVals) - 3));
  const maxVal = Math.ceil(Math.max(...allVals) + 3);
  const span = Math.max(1, maxVal - minVal);

  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (idx) =>
    measurements.length === 1
      ? padL + plotW / 2
      : padL + (idx / (measurements.length - 1)) * plotW;
  const toY = (cm) => padT + plotH - ((cm - minVal) / span) * plotH;

  const polylinePts = measurements
    .map((m, idx) => `${toX(idx).toFixed(1)},${toY(Number(m.length_cm)).toFixed(1)}`)
    .join(" ");

  const targetY = targetCm ? toY(targetCm) : null;

  return (
    <figure className="growth-figure">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Dry hair length by measurement"
        className="growth-svg"
      >
        {[minVal, Math.round((minVal + maxVal) / 2), maxVal].map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--color-border-hairline)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="14"
                fill="var(--color-ink-secondary)"
                fontFamily="var(--font-sans)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {targetY !== null ? (
          <g>
            <line
              x1={padL}
              y1={targetY}
              x2={width - padR}
              y2={targetY}
              stroke="var(--color-secondary)"
              strokeWidth="1.75"
              strokeDasharray="6 4"
            />
            <text
              x={width - padR}
              y={Math.max(14, targetY - 6)}
              textAnchor="end"
              fontSize="14"
              fontWeight="600"
              fill="var(--color-secondary)"
            >
              Target {targetCm.toFixed(1)} cm
            </text>
          </g>
        ) : null}

        {measurements.length > 1 ? (
          <polyline
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            points={polylinePts}
          />
        ) : null}

        {measurements.map((m, idx) => {
          const cx = toX(idx);
          const cy = toY(Number(m.length_cm));
          return (
            <g key={m.id || idx}>
              <title>{m.visit_date} · {m.length_cm} cm</title>
              <circle
                cx={cx}
                cy={cy}
                r="5"
                fill="var(--color-primary)"
                stroke="var(--color-surface)"
                strokeWidth="2"
              />
              <text
                visibility={measurements.length <= 5 || idx === 0 || idx === measurements.length - 1 ? "visible" : "hidden"}
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fontSize="14"
                fill="var(--color-ink-secondary)"
                fontFamily="var(--font-sans)"
              >
                {dateLabel.format(new Date(m.visit_date))}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-muted">
        Dry hair length in centimeters, by measurement date.
        {targetCm ? " The dashed line shows your donation target." : null}
      </figcaption>
    </figure>
  );
}
