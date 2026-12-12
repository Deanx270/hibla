import { useEffect, useState } from "react";
import { CheckCircle2, Clock, HeartHandshake, Ruler } from "lucide-react";
import { formatGrowthMode } from "../utils/formatters";
import {
  Button,
  Divider,
  EmptyState,
  ListRowSkeleton,
  PageHeader,
  RadioGroup,
  SelectInput,
  StatusBanner,
  TextInput,
} from "../components/ui";

function GrowthChartSvg({ measurements, targetCm }) {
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
        aria-label="Longitudinal hair length chart over time"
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
                fontFamily="var(--font-mono)"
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
                fontFamily="var(--font-mono)"
              >
                {m.visit_date.slice(5)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="text-xs text-muted">
        Dry hair length in centimeters.
        {targetCm ? " The dashed line shows your donation target." : null}
      </figcaption>
    </figure>
  );
}

export default function DonationPage({ api, latestScan, onNotify }) {
  const [measurements, setMeasurements] = useState([]);
  const [loadingMeas, setLoadingMeas] = useState(true);

  // Measurement form state
  const [visitDate, setVisitDate] = useState(new Date().toISOString().slice(0, 10));
  const [lengthCm, setLengthCm] = useState(
    latestScan?.measured_length_cm ? String(latestScan.measured_length_cm) : "32.5"
  );
  const [calibMethod, setCalibMethod] = useState("both");
  const [condNotes, setCondNotes] = useState("healthy");
  const [trimRemovedCm, setTrimRemovedCm] = useState("0");
  const [savingMeas, setSavingMeas] = useState(false);
  const [measError, setMeasError] = useState(null);

  // Donation assessment form state
  const [mode, setMode] = useState("donation");
  const [organization, setOrganization] = useState("hair_for_hope_ph");
  const [customInches, setCustomInches] = useState("12");
  const [assessLengthCm, setAssessLengthCm] = useState("");
  const [assessCondition, setAssessCondition] = useState("healthy");
  const [plannedTrimQuarter, setPlannedTrimQuarter] = useState("0");
  const [consentAck, setConsentAck] = useState(true);
  const [savePlan, setSavePlan] = useState(true);
  const [assessing, setAssessing] = useState(false);
  const [assessError, setAssessError] = useState(null);
  const [assessment, setAssessment] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.listMeasurements().catch(() => []),
      api.getDonationPlan().catch(() => null),
    ])
      .then(([measRows, plan]) => {
        if (!active) return;
        setMeasurements(measRows);
        if (measRows.length) {
          setAssessLengthCm(String(measRows[measRows.length - 1].length_cm));
        } else if (latestScan?.measured_length_cm) {
          setAssessLengthCm(String(latestScan.measured_length_cm));
        }
        if (plan) {
          setMode(plan.mode || "donation");
          if (plan.organization) setOrganization(plan.organization);
          if (plan.target_length_inches) setCustomInches(String(plan.target_length_inches));
          setConsentAck(Boolean(plan.consent_acknowledged));
        }
      })
      .finally(() => {
        if (active) setLoadingMeas(false);
      });
    return () => {
      active = false;
    };
  }, [api, latestScan?.measured_length_cm]);

  async function handleAddMeasurement(e) {
    e.preventDefault();
    setSavingMeas(true);
    setMeasError(null);
    try {
      const saved = await api.createMeasurement({
        visit_date: visitDate,
        length_cm: Number(lengthCm),
        calibration_method: calibMethod,
        condition_notes: condNotes.trim() || "healthy",
        trim_removed_cm: Number(trimRemovedCm || 0),
      });
      const updated = [...measurements, saved].sort((a, b) =>
        a.visit_date.localeCompare(b.visit_date)
      );
      setMeasurements(updated);
      setAssessLengthCm(String(saved.length_cm));
      if (onNotify) {
        onNotify(`Logged ${saved.length_cm} cm (${saved.length_inches} in) on ${saved.visit_date}.`);
      }
    } catch (err) {
      setMeasError(err.message);
    } finally {
      setSavingMeas(false);
    }
  }

  async function handleAssess(e) {
    e.preventDefault();
    setAssessing(true);
    setAssessError(null);
    try {
      const result = await api.assessDonation({
        mode,
        organization: mode === "donation" ? organization : null,
        target_length_inches:
          mode === "donation" && organization === "custom" ? Number(customInches) : null,
        current_length_cm: assessLengthCm ? Number(assessLengthCm) : null,
        condition_notes: assessCondition.trim() || "healthy",
        planned_trim_cm_per_quarter: Number(plannedTrimQuarter || 0),
        consent_acknowledged: consentAck,
        save_plan: savePlan,
      });
      setAssessment(result);
      if (result.plan_saved && onNotify) {
        onNotify("Readiness assessment computed and plan saved.");
      }
    } catch (err) {
      setAssessError(err.message);
    } finally {
      setAssessing(false);
    }
  }

  const activeTargetInches =
    mode !== "donation"
      ? null
      : organization === "strand_up_for_cancer"
      ? 10
      : organization === "custom"
      ? Number(customInches || 12)
      : 14;
  const activeTargetCm = activeTargetInches ? activeTargetInches * 2.54 : null;

  return (
    <div className="stack-md">
      <PageHeader
        title="Donation & growth"
        subtitle="Log your dry hair length every 2–4 weeks to see when you could donate."
      />

      <div className="split-workspace">
        {/* Longitudinal Measurements & Chart */}
        <section className="surface-panel stack-md" aria-labelledby="growth-heading">
          <h2 id="growth-heading" className="section-heading mb-0">
            Growth history
          </h2>

          {loadingMeas ? (
            <ListRowSkeleton rows={3} />
          ) : measurements.length === 0 ? (
            <EmptyState
              icon={Ruler}
              title="No measurements logged yet"
              description="Record your baseline centimeter measurement below to start calculating personal growth timing."
            />
          ) : (
            <>
              <GrowthChartSvg measurements={measurements} targetCm={activeTargetCm} />
              <ul className="measurement-list hairline-list" aria-label="Measurements">
                {measurements.map((m) => (
                  <li key={m.id} className="hairline-list-item">
                    <div className="stack-xs">
                      <time className="text-sm" dateTime={m.visit_date}>{m.visit_date}</time>
                      <span className="text-xs text-muted">
                        {m.trim_removed_cm} cm trimmed{m.condition_notes && " · "}{m.condition_notes}
                      </span>
                    </div>
                    <strong className="text-sm">{m.length_cm} cm ({m.length_inches} in)</strong>
                  </li>
                ))}
              </ul>
              <div
                className="table-scroll measurements"
                tabIndex={0}
                role="region"
                aria-label="Longitudinal hair measurements table"
              >
                <table className="data-table">
                  <caption>Measurements</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col" className="cell-num">Length</th>
                      <th scope="col" className="cell-num">Trimmed</th>
                      <th scope="col">Condition</th>
                    </tr>
                  </thead>
                  <tbody>
                    {measurements.map((m) => (
                      <tr key={m.id}>
                        <td className="cell-date">{m.visit_date}</td>
                        <td className="cell-num">
                          {m.length_cm} cm ({m.length_inches} in)
                        </td>
                        <td className="cell-num">{m.trim_removed_cm} cm</td>
                        <td>{m.condition_notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <Divider />

          <form className="form-stack" onSubmit={handleAddMeasurement}>
            <h3 className="text-lg">Log new measurement</h3>
            {measError ? <StatusBanner tone="error">{measError}</StatusBanner> : null}

            <div className="form-grid form-grid-2">
              <TextInput
                name="visit_date"
                type="date"
                label="Measurement date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                required
              />
              <TextInput
                name="length_cm"
                type="number"
                step="0.1"
                min="0.5"
                max="150"
                inputMode="decimal"
                label="Dry length (cm)"
                hint={lengthCm ? `= ${(Number(lengthCm) / 2.54).toFixed(2)} inches` : undefined}
                value={lengthCm}
                onChange={(e) => setLengthCm(e.target.value)}
                required
              />
            </div>

            <div className="form-grid form-grid-2">
              <TextInput
                name="trim_removed_cm"
                type="number"
                step="0.1"
                min="0"
                max="120"
                inputMode="decimal"
                label="Trim removed (cm)"
                hint="Since previous check"
                value={trimRemovedCm}
                onChange={(e) => setTrimRemovedCm(e.target.value)}
              />
              <SelectInput
                name="calibration_method"
                label="Calibration method"
                value={calibMethod}
                onChange={(e) => setCalibMethod(e.target.value)}
                options={[
                  { value: "both", label: "Tape + reference card" },
                  { value: "tape_measure", label: "Tape measure" },
                  { value: "reference_card", label: "Reference card" },
                ]}
              />
            </div>

            <TextInput
              name="condition_notes"
              label="Observed condition notes"
              value={condNotes}
              onChange={(e) => setCondNotes(e.target.value)}
              maxLength={255}
              required
            />

            <Button type="submit" variant="secondary" loading={savingMeas}>
              Add measurement
            </Button>
          </form>
        </section>

        {/* Donation / Selling Assessor */}
        <section className="surface-panel stack-md" aria-labelledby="assess-heading">
          <h2 id="assess-heading" className="section-heading mb-0">
            Donation & selling options
          </h2>

          {assessError ? <StatusBanner tone="error">{assessError}</StatusBanner> : null}

          <form className="form-stack" onSubmit={handleAssess}>
            <RadioGroup
              legend="Goal option"
              name="donation_mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: "donation", label: "Hair donation" },
                { value: "selling", label: "Selling report" },
                { value: "none", label: "Pause tracking" },
              ]}
            />

            {mode === "donation" ? (
              <div className={organization === "custom" ? "form-grid form-grid-2" : "form-stack"}>
                <SelectInput
                  name="organization"
                  label="Receiving program"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  options={[
                    { value: "hair_for_hope_ph", label: "Hair for Hope PH (14+ in)" },
                    { value: "strand_up_for_cancer", label: "Strand Up for Cancer (10+ in)" },
                    { value: "custom", label: "Custom minimum length" },
                  ]}
                />

                {organization === "custom" ? (
                  <TextInput
                    name="target_length_inches"
                    type="number"
                    step="0.5"
                    min="4"
                    max="36"
                    label="Custom target (inches)"
                    value={customInches}
                    onChange={(e) => setCustomInches(e.target.value)}
                    required
                  />
                ) : null}
              </div>
            ) : null}

            <div className="form-grid form-grid-2">
              <TextInput
                name="assess_length_cm"
                type="number"
                step="0.1"
                min="0.5"
                max="150"
                inputMode="decimal"
                label="Length to evaluate (cm)"
                hint="Defaults to your latest measurement"
                value={assessLengthCm}
                onChange={(e) => setAssessLengthCm(e.target.value)}
              />
              <TextInput
                name="planned_trim_cm_per_quarter"
                type="number"
                step="0.5"
                min="0"
                max="30"
                inputMode="decimal"
                label="Quarterly trim (cm)"
                hint="Planned maintenance trim"
                value={plannedTrimQuarter}
                onChange={(e) => setPlannedTrimQuarter(e.target.value)}
              />
            </div>

            <TextInput
              name="assess_condition_notes"
              label="Hair condition summary"
              hint="E.g. healthy, minor split ends, bleached, severe split ends"
              value={assessCondition}
              onChange={(e) => setAssessCondition(e.target.value)}
              required
            />

            <div className="checkbox-group">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={consentAck}
                  onChange={(e) => setConsentAck(e.target.checked)}
                />
                <span>
                  Acknowledge maintenance check-in reminders (informational only; organization confirms
                  final eligibility).
                </span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={savePlan}
                  onChange={(e) => setSavePlan(e.target.checked)}
                />
                <span>Save this plan to my profile summary.</span>
              </label>
            </div>

            <Button type="submit" loading={assessing}>
              <HeartHandshake size={17} aria-hidden="true" />
              <span>Run readiness assessment</span>
            </Button>
          </form>

          {assessment ? (
            <div className="result-block" aria-live="polite">
              <div className="row-between">
                <strong className="text-lg">
                  {assessment.mode === "selling"
                    ? "Hair Selling Report"
                    : assessment.program_name || "Assessment Result"}
                </strong>
                {assessment.mode === "donation" ? (
                  <span
                    className={`badge ${
                      assessment.is_eligible ? "badge--success" : "badge--warning"
                    }`}
                  >
                    {assessment.is_eligible ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <Clock size={14} aria-hidden="true" />
                    )}
                    <span>
                      {assessment.is_eligible
                        ? "Eligible now"
                        : `${assessment.predicted_months_remaining ?? "—"} mo remaining`}
                    </span>
                  </span>
                ) : null}
              </div>

              <div className="metric-strip">
                <div className="metric-cell">
                  <span className="metric-label">Current length</span>
                  <span className="metric-value">{assessment.current_length_inches} in</span>
                  <span className="metric-hint">{assessment.current_length_cm} cm</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Growth rate</span>
                  <span className="metric-value">
                    {assessment.estimated_growth_rate_cm_per_month}
                  </span>
                  <span className="metric-hint">
                    cm/mo · {formatGrowthMode(assessment.estimation_mode)}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Net after trims</span>
                  <span className="metric-value">{assessment.net_growth_rate_cm_per_month}</span>
                  <span className="metric-hint">cm/month</span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">Target ready date</span>
                  <span className="metric-value text-base">
                    {assessment.estimated_ready_date || "N/A"}
                  </span>
                  <span className="metric-hint">Next check: {assessment.next_checkin_date}</span>
                </div>
              </div>

              {assessment.wig_impact_note ? (
                <p className="text-sm text-secondary">{assessment.wig_impact_note}</p>
              ) : null}

              {assessment.selling_report ? (
                <>
                  <Divider />
                  <div className="stack-xs">
                    <strong>Selling readiness summary</strong>
                    <span className="text-sm">
                      Grade: <strong>{assessment.selling_report.condition_grade}</strong> · Recommended
                      clean-end trim:{" "}
                      <span className="mono">
                        {assessment.selling_report.recommended_trim_for_clean_ends_cm} cm
                      </span>{" "}
                      · Estimated sellable length:{" "}
                      <span className="mono">
                        {assessment.selling_report.estimated_sellable_length_inches} in
                      </span>
                    </span>
                  </div>
                </>
              ) : null}

              <Divider />

              <ul className="list-bulleted">
                {assessment.guidance_notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>

              <p className="text-xs text-muted">{assessment.disclaimer}</p>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
