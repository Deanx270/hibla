import GrowthChartSvg from "../components/GrowthChartSvg";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Ruler } from "lucide-react";
import { formatGrowthMode } from "../utils/formatters";
import {
  focusFirstInvalidField,
  hasErrors,
  validateDateIso,
  validateNonEmptyText,
  validateNumberRange,
} from "../utils/validators";
import {
  useSectionFocus,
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

export default function DonationPage({ api, latestScan, onNotify, section }) {
  const [measurements, setMeasurements] = useState([]);
  const [loadingMeas, setLoadingMeas] = useState(true);

  useSectionFocus(section, loadingMeas);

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
  const [measFieldErrors, setMeasFieldErrors] = useState({});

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
  const [assessFieldErrors, setAssessFieldErrors] = useState({});
  const [assessment, setAssessment] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.listMeasurements(500).catch(() => []),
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
    const formEl = e.currentTarget;
    const errors = {
      visit_date: validateDateIso(visitDate, "Measurement date"),
      length_cm: validateNumberRange(lengthCm, { label: "Dry length (cm)", min: 0.5, max: 150 }),
      trim_removed_cm: validateNumberRange(trimRemovedCm, {
        label: "Trim removed (cm)",
        min: 0,
        max: 120,
        required: false,
      }),
      condition_notes: validateNonEmptyText(condNotes, {
        label: "Observed condition notes",
        minLength: 1,
        maxLength: 255,
      }),
    };
    setMeasFieldErrors(errors);
    if (hasErrors(errors)) {
      focusFirstInvalidField(formEl, errors);
      return;
    }

    setSavingMeas(true);
    setMeasError(null);
    try {
      const saved = await api.createMeasurement({
        visit_date: visitDate,
        length_cm: Number(lengthCm),
        calibration_method: calibMethod,
        condition_notes: condNotes.trim(),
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
    const formEl = e.currentTarget;
    const errors = {
      target_length_inches:
        mode === "donation" && organization === "custom"
          ? validateNumberRange(customInches, {
              label: "Custom target (inches)",
              min: 4,
              max: 36,
            })
          : null,
      assess_length_cm: validateNumberRange(assessLengthCm, {
        label: "Length to evaluate (cm)",
        min: 0.5,
        max: 150,
        required: false,
      }),
      planned_trim_cm_per_quarter: validateNumberRange(plannedTrimQuarter, {
        label: "Quarterly trim (cm)",
        min: 0,
        max: 30,
        required: false,
      }),
      assess_condition_notes: validateNonEmptyText(assessCondition, {
        label: "Hair condition summary",
        minLength: 1,
        maxLength: 255,
      }),
    };
    setAssessFieldErrors(errors);
    if (hasErrors(errors)) {
      focusFirstInvalidField(formEl, errors);
      return;
    }

    setAssessing(true);
    setAssessError(null);
    try {
      const result = await api.assessDonation({
        mode,
        organization: mode === "donation" ? organization : null,
        target_length_inches:
          mode === "donation" && organization === "custom" ? Number(customInches) : null,
        current_length_cm: assessLengthCm ? Number(assessLengthCm) : null,
        condition_notes: assessCondition.trim(),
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

          <form className="form-stack" noValidate onSubmit={handleAddMeasurement}>
            <h3 id="measurement-heading" tabIndex={-1} className="text-lg">Log new measurement</h3>
            {measError ? <StatusBanner tone="error">{measError}</StatusBanner> : null}

            <div className="form-grid form-grid-2">
              <TextInput
                name="visit_date"
                type="date"
                label="Measurement date"
                error={measFieldErrors.visit_date}
                value={visitDate}
                onChange={(e) => {
                  setVisitDate(e.target.value);
                  if (measFieldErrors.visit_date) setMeasFieldErrors((p) => ({ ...p, visit_date: null }));
                }}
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
                hint={lengthCm && !measFieldErrors.length_cm ? `= ${(Number(lengthCm) / 2.54).toFixed(2)} inches` : undefined}
                error={measFieldErrors.length_cm}
                value={lengthCm}
                onChange={(e) => {
                  setLengthCm(e.target.value);
                  if (measFieldErrors.length_cm) setMeasFieldErrors((p) => ({ ...p, length_cm: null }));
                }}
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
                error={measFieldErrors.trim_removed_cm}
                value={trimRemovedCm}
                onChange={(e) => {
                  setTrimRemovedCm(e.target.value);
                  if (measFieldErrors.trim_removed_cm) setMeasFieldErrors((p) => ({ ...p, trim_removed_cm: null }));
                }}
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
              error={measFieldErrors.condition_notes}
              value={condNotes}
              onChange={(e) => {
                setCondNotes(e.target.value);
                if (measFieldErrors.condition_notes) setMeasFieldErrors((p) => ({ ...p, condition_notes: null }));
              }}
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
          <h2 id="assess-heading" tabIndex={-1} className="section-heading mb-0">
            Donation & selling options
          </h2>

          {assessError ? <StatusBanner tone="error">{assessError}</StatusBanner> : null}

          <form className="form-stack" noValidate onSubmit={handleAssess}>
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
                    error={assessFieldErrors.target_length_inches}
                    value={customInches}
                    onChange={(e) => {
                      setCustomInches(e.target.value);
                      if (assessFieldErrors.target_length_inches) {
                        setAssessFieldErrors((p) => ({ ...p, target_length_inches: null }));
                      }
                    }}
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
                error={assessFieldErrors.assess_length_cm}
                value={assessLengthCm}
                onChange={(e) => {
                  setAssessLengthCm(e.target.value);
                  if (assessFieldErrors.assess_length_cm) {
                    setAssessFieldErrors((p) => ({ ...p, assess_length_cm: null }));
                  }
                }}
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
                error={assessFieldErrors.planned_trim_cm_per_quarter}
                value={plannedTrimQuarter}
                onChange={(e) => {
                  setPlannedTrimQuarter(e.target.value);
                  if (assessFieldErrors.planned_trim_cm_per_quarter) {
                    setAssessFieldErrors((p) => ({ ...p, planned_trim_cm_per_quarter: null }));
                  }
                }}
              />
            </div>

            <TextInput
              name="assess_condition_notes"
              label="Hair condition summary"
              hint="E.g. healthy, minor split ends, bleached, severe split ends"
              error={assessFieldErrors.assess_condition_notes}
              value={assessCondition}
              onChange={(e) => {
                setAssessCondition(e.target.value);
                if (assessFieldErrors.assess_condition_notes) {
                  setAssessFieldErrors((p) => ({ ...p, assess_condition_notes: null }));
                }
              }}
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
