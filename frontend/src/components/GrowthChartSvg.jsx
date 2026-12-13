import { useEffect, useRef, useState } from "react";

const day = 86400000;
const format = (options) => new Intl.DateTimeFormat("en", { timeZone: "UTC", ...options });
const monthDay = format({ month: "short", day: "numeric" });
const monthYear = format({ month: "short", year: "numeric" });
const fullDate = format({ month: "short", day: "numeric", year: "numeric" });

// Trend of recorded lengths (including trims), independent of the eligibility
// assessment. Bound the horizon so a distant goal cannot flatten the history.
function projection(rows, goal) {
  const last = rows.at(-1);
  if (!goal || goal <= last.cm) return null;
  const recent = rows.slice(-6);
  const elapsed = last.time - recent[0].time;
  if (elapsed < 14 * day) return null;
  const meanTime = recent.reduce((sum, r) => sum + r.time, 0) / recent.length;
  const meanCm = recent.reduce((sum, r) => sum + r.cm, 0) / recent.length;
  let covariance = 0, variance = 0;
  for (const row of recent) {
    covariance += (row.time - meanTime) * (row.cm - meanCm);
    variance += (row.time - meanTime) ** 2;
  }
  const rate = covariance / variance;
  if (!(rate > 0) || recent[0].cm >= last.cm) return null;
  const duration = Math.min((goal - last.cm) / rate, 1.5 * (last.time - rows[0].time), 365 * day);
  return { time: last.time + duration, cm: last.cm + duration * rate };
}

export default function GrowthChartSvg({ measurements, plan, targetCm }) {
  const figure = useRef(null);
  const [width, setWidth] = useState(420);
  useEffect(() => {
    if (!figure.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(figure.current);
    return () => observer.disconnect();
  }, [measurements.length]);

  const rows = measurements.map(m => ({ time: Date.parse(m.visit_date), cm: Number(m.length_cm) }))
    .filter(r => Number.isFinite(r.time) && Number.isFinite(r.cm)).sort((a, b) => a.time - b.time);
  if (!rows.length) return null;
  const target = targetCm ?? (plan?.mode === "donation" ? plan.target_length_inches * 2.54 : null);
  const goal = Number.isFinite(target) && target > 0 ? target : null;
  const last = rows.at(-1);
  const forecast = projection(rows, goal);
  const start = rows[0].time;
  const end = forecast?.time ?? last.time;
  const lengths = rows.map(r => r.cm);
  if (goal) lengths.push(goal);
  const low = Math.min(...lengths), high = Math.max(...lengths);
  const step = Math.max(1, Math.ceil((high - low) / 4));
  const min = Math.max(0, Math.floor(low / step) * step - step);
  const max = Math.ceil(high / step) * step + step;
  const left = 38, right = width - 18, top = 20, bottom = width < 400 ? 165 : 195;
  const x = time => left + (right - left) * (end === start ? .5 : (time - start) / (end - start));
  const y = cm => bottom - (bottom - top) * (cm - min) / (max - min);
  const dates = end - start > 300 * day ? monthYear : monthDay;
  const monthly = dates === monthYear;
  const intervals = Math.max(1, Math.min(
    Math.floor((right - left) / (monthly ? 100 : 76)),
    Math.floor((end - start) / (monthly ? 31 * day : day))
  ));
  const ticks = end === start ? [start] :
    Array.from({ length: intervals + 1 }, (_, i) => start + (end - start) * i / intervals);
  const point = r => x(r.time) + "," + y(r.cm);

  return (
    <figure className="growth-figure" ref={figure}>
      <figcaption className="text-sm">
        <strong>{last.cm} cm · {fullDate.format(last.time)}</strong>
        {goal && <span>Target {Number(goal.toFixed(1))} cm</span>}
      </figcaption>
      <svg viewBox={`0 0 ${width} ${bottom + 35}`} role="img" className="growth-svg"
        aria-label="Dry hair length in centimeters by date">
        {Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => {
          const tick = min + step * i;
          return (
            <g key={tick}>
              <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--color-border-hairline)" />
              <text x={left - 8} y={y(tick) + 4} textAnchor="end" fill="currentColor">{tick}</text>
            </g>
          );
        })}
        {ticks.map((time, i) => (
          <text key={time} x={x(time)} y={bottom + 23} fill="currentColor"
            textAnchor={ticks.length === 1 ? "middle" : i === 0 ? "start" : i === intervals ? "end" : "middle"}>
            {dates.format(time)}
          </text>
        ))}
        {goal && (
          <line x1={left} x2={right} y1={y(goal)} y2={y(goal)}
            stroke="var(--color-secondary)" strokeWidth="1.5" strokeDasharray="3 4" />
        )}
        {forecast && (
          <g stroke="var(--color-secondary)" strokeWidth="2">
            <line x1={x(last.time)} x2={x(forecast.time)} y1={y(last.cm)} y2={y(forecast.cm)} strokeDasharray="7 5" />
            <circle cx={x(forecast.time)} cy={y(forecast.cm)} r="4" fill="var(--color-surface)" />
          </g>
        )}
        <polyline points={rows.map(point).join(" ")} fill="none" stroke="var(--color-primary)" strokeWidth="2.25" strokeLinejoin="round" />
        {rows.map((row, i) => (
          <circle key={i} cx={x(row.time)} cy={y(row.cm)} r={row === last ? 5 : rows.length > 20 ? 2 : 3.5}
            fill="var(--color-primary)" stroke="var(--color-surface)" strokeWidth={rows.length > 20 && row !== last ? 0 : 1.5}>
            <title>{fullDate.format(row.time)} · {row.cm} cm</title>
          </circle>
        ))}
      </svg>
      <p className="text-xs text-muted mb-0">
        {forecast
          ? `Dashed estimate · ${forecast.cm.toFixed(1)} cm by ${fullDate.format(forecast.time)} if your recent pace continues.`
          : goal && last.cm >= goal ? "You’ve reached your target length."
          : goal ? `${(goal - last.cm).toFixed(1)} cm to your target. The dotted line marks your goal.`
          : "Dry hair length in centimeters by check-in date."}
      </p>
    </figure>
  );
}
