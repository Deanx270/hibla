import { useEffect, useState } from "react";
import { CheckCircle2, Scale } from "lucide-react";
import { formatCutType, formatWeighingState } from "../utils/formatters";
import {
  focusFirstInvalidField,
  hasErrors,
  validateHaircutRemoval,
  validateNonEmptyText,
  validateNumberRange,
} from "../utils/validators";
import {
  useSectionFocus,
  Button,
  EmptyState,
  ListRowSkeleton,
  MetricStrip,
  PageHeader,
  SelectInput,
  StatusBanner,
  TextInput,
} from "../components/ui";

export default function VisitsPage({
  section,
  api,
  profile,
  prefillVisit,
  onClearPrefill,
  onNotify,
}) {
  const [preCutLengthCm, setPreCutLengthCm] = useState("32.5");
  const [densityLevel, setDensityLevel] = useState("medium");
  const [hairTexture, setHairTexture] = useState("wavy");
  const [cutType, setCutType] = useState("layered");
  const [lengthRemovedCm, setLengthRemovedCm] = useState("6.5");
  const [wetOrDry, setWetOrDry] = useState("dry");
  const [actualWeightG, setActualWeightG] = useState("");
  const [notes, setNotes] = useState("");

  const [prediction, setPrediction] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [estimating, setEstimating] = useState(false);
  const [savingVisit, setSavingVisit] = useState(false);
  const [banner, setBanner] = useState(null);

  const [visits, setVisits] = useState([]);
  const [loadingVisits, setLoadingVisits] = useState(true);
  useSectionFocus(section, loadingVisits);
  const [weightDrafts, setWeightDrafts] = useState({});
  const [updatingId, setUpdatingId] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (prefillVisit) {
      if (prefillVisit.pre_cut_length_cm) setPreCutLengthCm(String(prefillVisit.pre_cut_length_cm));
      if (prefillVisit.hair_density_level) setDensityLevel(prefillVisit.hair_density_level);
      if (prefillVisit.hair_texture) setHairTexture(prefillVisit.hair_texture);
      if (prefillVisit.chosen_cut_type) setCutType(prefillVisit.chosen_cut_type);
      if (prefillVisit.length_removed_cm) setLengthRemovedCm(String(prefillVisit.length_removed_cm));
      if (prefillVisit.notes) setNotes(prefillVisit.notes);
    }
  }, [prefillVisit]);

  useEffect(() => {
    let active = true;
    api
      .listVisits()
      .then((rows) => {
        if (active) setVisits(rows);
      })
      .catch(() => {
        if (active) setVisits([]);
      })
      .finally(() => {
        if (active) setLoadingVisits(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const haircut = {
    pre_cut_length_cm: Number(preCutLengthCm),
    hair_density_level: densityLevel,
    hair_texture: hairTexture,
    length_removed_cm: Number(lengthRemovedCm),
    wet_or_dry: wetOrDry,
  };
  const inputs = {
    ...haircut,
    sex: profile?.sex || "female",
    cut_type: cutType,
    use_history_calibration: true,
  };

  // Match the request snapshot, including the history used for calibration.
  // Editing notes, entering a weight or hiding the result keeps it valid.
  const inputKey = JSON.stringify(inputs);
  const estimate = prediction?.key === inputKey && prediction.history === visits
    ? prediction.result
    : null;
  const visible = !!estimate && expanded;

  function validateVisitFields(includeActualWeight = false) {
    const errors = {
      pre_cut_length_cm: validateNumberRange(preCutLengthCm, {
        label: "Pre-cut hair length (cm)",
        min: 1,
        max: 150,
      }),
      length_removed_cm:
        validateNumberRange(lengthRemovedCm, {
          label: "Planned length removed (cm)",
          min: 0.2,
          max: 120,
        }) || validateHaircutRemoval(preCutLengthCm, lengthRemovedCm),
      notes: includeActualWeight
        ? validateNonEmptyText(notes, { label: "Visit notes", required: false, maxLength: 500 })
        : null,
      actual_weight_g: includeActualWeight
        ? validateNumberRange(actualWeightG, {
            label: "Actual clippings (g)",
            min: 0,
            max: 2000,
            required: false,
          })
        : null,
    };
    setFieldErrors(errors);
    return errors;
  }

  async function handleEstimate() {
    if (estimate) {
      setExpanded(!expanded);
      return;
    }
    const errors = validateVisitFields(false);
    if (hasErrors(errors)) {
      const formEl = document
        .querySelector("#waste-form-heading")
        ?.closest("section")
        ?.querySelector("form");
      focusFirstInvalidField(formEl, errors);
      return;
    }
    setEstimating(true);
    setBanner(null);
    try {
      const result = await api.predictWaste(inputs);
      setPrediction({ key: inputKey, history: visits, result });
      setExpanded(true);
    } catch (err) {
      setBanner({ tone: "error", text: err.message });
    } finally {
      setEstimating(false);
    }
  }

  async function handleCreateVisit(e) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const errors = validateVisitFields(true);
    if (hasErrors(errors)) {
      focusFirstInvalidField(formEl, errors);
      return;
    }
    setSavingVisit(true);
    setBanner(null);
    try {
      const saved = await api.createVisit({
        is_synthetic: false,
        ...haircut,
        chosen_cut_type: cutType,
        predicted_weight_g: estimate ? estimate.predicted_weight_g : null,
        actual_weight_g: actualWeightG ? Number(actualWeightG) : null,
        notes: notes.trim() || null,
      });
      setVisits((prev) => [saved, ...prev]);
      setActualWeightG("");
      setNotes("");
      setFieldErrors({});
      if (onClearPrefill) onClearPrefill();
      if (onNotify) {
        onNotify(`Visit logged (predicted clipping mass: ${saved.predicted_weight_g} g).`);
      }
    } catch (err) {
      setBanner({ tone: "error", text: err.message });
    } finally {
      setSavingVisit(false);
    }
  }

  async function handleRecordActualWeight(visitId) {
    const rawVal = weightDrafts[visitId];
    const weightError = validateNumberRange(rawVal, {
      label: "Actual dry weight (g)",
      min: 0,
      max: 2000,
    });
    if (weightError) {
      setBanner({ tone: "error", text: weightError });
      document.getElementById(`weight-input-${visitId}`)?.focus();
      return;
    }
    setUpdatingId(visitId);
    setBanner(null);
    try {
      const updated = await api.updateVisitActualWeight(visitId, {
        actual_weight_g: Number(rawVal),
      });
      setVisits((prev) => prev.map((v) => (v.id === visitId ? updated : v)));
      if (onNotify) {
        onNotify(
          `Saved ${updated.actual_weight_g} g dry weight. Future predictions calibrate with this visit.`
        );
      }
    } catch (err) {
      setBanner({ tone: "error", text: err.message });
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="stack-md">
      <PageHeader
        title="Waste log"
        subtitle="Estimate clipping weight before a cut, then weigh the dry clippings to improve future estimates."
      />

      {banner ? <StatusBanner tone={banner.tone}>{banner.text}</StatusBanner> : null}

      {/* Pre-Cut Estimator & Visit Form */}
      <section className="surface-panel stack-md" aria-labelledby="waste-form-heading">
        <div className="row-between">
          <h2 id="waste-form-heading" className="section-heading mb-0">
            New haircut
          </h2>
          {prefillVisit ? (
            <span className="badge badge--primary">Pre-filled from 3D Styles</span>
          ) : null}
        </div>

        <form className="form-stack" noValidate onSubmit={handleCreateVisit}>
          <div className="form-grid form-grid-3">
            <TextInput
              name="pre_cut_length_cm"
              type="number"
              step="0.5"
              min="1"
              max="150"
              inputMode="decimal"
              label="Pre-cut hair length (cm)"
              error={fieldErrors.pre_cut_length_cm}
              value={preCutLengthCm}
              onChange={(e) => {
                setPreCutLengthCm(e.target.value);
                if (fieldErrors.pre_cut_length_cm || fieldErrors.length_removed_cm) {
                  setFieldErrors((p) => ({
                    ...p,
                    pre_cut_length_cm: null,
                    length_removed_cm: null,
                  }));
                }
              }}
              required
            />
            <TextInput
              name="length_removed_cm"
              type="number"
              step="0.1"
              min="0.2"
              max="120"
              inputMode="decimal"
              label="Planned length removed (cm)"
              error={fieldErrors.length_removed_cm}
              value={lengthRemovedCm}
              onChange={(e) => {
                setLengthRemovedCm(e.target.value);
                if (fieldErrors.length_removed_cm) {
                  setFieldErrors((p) => ({ ...p, length_removed_cm: null }));
                }
              }}
              required
            />
            <SelectInput
              name="chosen_cut_type"
              label="Cut type"
              value={cutType}
              onChange={(e) => setCutType(e.target.value)}
              options={[
                { value: "trim", label: "Maintenance trim" },
                { value: "layered", label: "Layered cut" },
                { value: "bob", label: "Bob / Blunt reset" },
                { value: "taper", label: "Clean taper" },
                { value: "fade", label: "Crop / Fade" },
                { value: "full_cut", label: "Full / Donation cut" },
              ]}
            />
          </div>

          <div className="form-grid form-grid-3">
            <SelectInput
              name="hair_density_level"
              label="Hair density"
              value={densityLevel}
              onChange={(e) => setDensityLevel(e.target.value)}
              options={[
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
              ]}
            />
            <SelectInput
              name="hair_texture"
              label="Hair texture"
              value={hairTexture}
              onChange={(e) => setHairTexture(e.target.value)}
              options={[
                { value: "straight", label: "Straight" },
                { value: "wavy", label: "Wavy" },
                { value: "curly", label: "Curly" },
                { value: "kinky", label: "Kinky" },
              ]}
            />
            <SelectInput
              name="wet_or_dry"
              label="Clipping weighing state"
              value={wetOrDry}
              onChange={(e) => setWetOrDry(e.target.value)}
              options={[
                { value: "dry", label: "Cut & weighed dry" },
                { value: "air_dried_post_cut", label: "Air-dried after cut" },
              ]}
            />
          </div>

          <div className="form-grid form-grid-2">
            <TextInput
              name="actual_weight_g"
              type="number"
              step="0.1"
              min="0"
              max="2000"
              inputMode="decimal"
              label="Actual clippings (g, optional)"
              hint="Leave blank pre-cut and record after weighing dry hair."
              error={fieldErrors.actual_weight_g}
              value={actualWeightG}
              onChange={(e) => {
                setActualWeightG(e.target.value);
                if (fieldErrors.actual_weight_g) {
                  setFieldErrors((p) => ({ ...p, actual_weight_g: null }));
                }
              }}
            />
            <TextInput
              name="notes"
              label="Visit notes (optional)"
              value={notes}
              error={fieldErrors.notes}
              onChange={(e) => {
                setNotes(e.target.value);
                if (fieldErrors.notes) setFieldErrors(prev => ({ ...prev, notes: null }));
              }}
              maxLength={500}
            />
          </div>

          <div className="row-wrap">
            <Button
              variant="outline"
              loading={estimating}
              onClick={handleEstimate}
              aria-expanded={visible}
              aria-controls="clipping-estimate"
            >
              <span className="estimate-label">
                <span aria-hidden={!!estimate}>
                  Estimate clippings (g)
                </span>
                {estimate && (
                  <span>
                    {visible ? "Hide estimate" : "Show estimate"}
                  </span>
                )}
              </span>
            </Button>
            <Button type="submit" loading={savingVisit}>
              <span>Log haircut visit</span>
            </Button>
          </div>
        </form>

        <div id="clipping-estimate" hidden={!visible} aria-live="polite">
          {visible && (
            <div className="result-block">
              <div className="row-between">
                <strong>Clipping estimate</strong>
                <span className="badge badge--primary mono">{estimate.model_version}</span>
              </div>
              <MetricStrip items={[
                { label: "Predicted weight", value: `${estimate.predicted_weight_g} g` },
                {
                  label: "Expected range",
                  value: `${estimate.expected_range_min_g}–${estimate.expected_range_max_g} g`,
                },
                {
                  label: "History calibration",
                  value: estimate.history_calibrated ? `${estimate.calibration_factor}×` : "Unadjusted",
                  hint: `${estimate.history_sample_count} weighed visit${estimate.history_sample_count === 1 ? "" : "s"}`,
                },
              ]} />
            </div>
          )}
        </div>
      </section>

      {/* Visit History & Post-Cut Weight Recording */}
      <section className="surface-panel stack-md" aria-labelledby="visits-history-heading">
        <h2 id="visits-history-heading" tabIndex={-1} className="section-heading mb-0">
          Visit history &amp; weights
        </h2>

        {loadingVisits ? (
          <ListRowSkeleton rows={3} />
        ) : visits.length === 0 ? (
          <EmptyState
            icon={Scale}
            title="No haircut visits logged yet"
            description="Log your first haircut or maintenance trim above, then enter the weighed dry clippings in grams."
          />
        ) : (
          <ul className="hairline-list">
            {visits.map((v) => {
              const hasActual = v.actual_weight_g !== null && v.actual_weight_g !== undefined;
              const delta =
                hasActual && v.predicted_weight_g != null
                  ? (v.actual_weight_g - v.predicted_weight_g).toFixed(2)
                  : null;
              return (
                <li key={v.id} className="hairline-list-item">
                  <div className="stack-xs">
                    <div className="row-wrap">
                      <strong>
                        {formatCutType(v.chosen_cut_type)} · {v.length_removed_cm} cm removed
                      </strong>
                      {hasActual ? (
                        <span className="badge badge--success">
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>Weighed</span>
                        </span>
                      ) : (
                        <span className="badge badge--warning">Awaiting dry weight</span>
                      )}
                    </div>
                    <span className="text-xs text-muted">
                      {new Date(v.visit_date).toLocaleDateString()} · Pre-cut {v.pre_cut_length_cm}{" "}
                      cm · {v.hair_density_level} {v.hair_texture} ({formatWeighingState(v.wet_or_dry)})
                    </span>
                    <div className="row-wrap text-sm">
                      <span>
                        Predicted:{" "}
                        <strong className="mono">{v.predicted_weight_g ?? "—"} g</strong>
                      </span>
                      <span>
                        Actual:{" "}
                        <strong className="mono">
                          {hasActual ? `${v.actual_weight_g} g` : "Pending"}
                        </strong>
                      </span>
                      {delta !== null ? (
                        <span className="text-secondary">
                          Delta: <span className="mono">{Number(delta) >= 0 ? `+${delta}` : delta} g</span>
                        </span>
                      ) : null}
                    </div>
                    {v.notes ? <p className="text-xs text-secondary">{v.notes}</p> : null}
                  </div>

                  {!hasActual ? (
                    <div className="row-wrap">
                      <label className="visually-hidden" htmlFor={`weight-input-${v.id}`}>
                        Actual dry weight in grams
                      </label>
                      <input
                        id={`weight-input-${v.id}`}
                        type="number"
                        step="0.1"
                        min="0"
                        inputMode="decimal"
                        placeholder="Dry g"
                        className="input-control weight-inline-input"
                        value={weightDrafts[v.id] ?? ""}
                        onChange={(e) =>
                          setWeightDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))
                        }
                      />
                      <Button
                        variant="secondary"
                        loading={updatingId === v.id}
                        onClick={() => handleRecordActualWeight(v.id)}
                      >
                        Save grams
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
