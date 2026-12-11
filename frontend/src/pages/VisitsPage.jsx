import { useEffect, useState } from "react";
import { CheckCircle2, Scale, Sparkles } from "lucide-react";
import {
  Button,
  EmptyState,
  PageHeader,
  SelectInput,
  SkeletonBlock,
  StatusBanner,
  TextInput,
} from "../components/ui";

export default function VisitsPage({ api, profile, prefillVisit, onClearPrefill }) {
  const [preCutLengthCm, setPreCutLengthCm] = useState("32.5");
  const [densityLevel, setDensityLevel] = useState("medium");
  const [hairTexture, setHairTexture] = useState("wavy");
  const [cutType, setCutType] = useState("layered");
  const [lengthRemovedCm, setLengthRemovedCm] = useState("6.5");
  const [wetOrDry, setWetOrDry] = useState("dry");
  const [actualWeightG, setActualWeightG] = useState("");
  const [notes, setNotes] = useState("");

  const [estimate, setEstimate] = useState(null);
  const [estimating, setEstimating] = useState(false);
  const [savingVisit, setSavingVisit] = useState(false);
  const [banner, setBanner] = useState(null);

  const [visits, setVisits] = useState([]);
  const [loadingVisits, setLoadingVisits] = useState(true);
  const [weightDrafts, setWeightDrafts] = useState({});
  const [updatingId, setUpdatingId] = useState(null);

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

  async function handleEstimate() {
    setEstimating(true);
    setBanner(null);
    try {
      const res = await api.predictWaste({
        sex: profile?.sex || "female",
        pre_cut_length_cm: Number(preCutLengthCm),
        hair_density_level: densityLevel,
        hair_texture: hairTexture,
        cut_type: cutType,
        length_removed_cm: Number(lengthRemovedCm),
        wet_or_dry: wetOrDry,
        use_history_calibration: true,
      });
      setEstimate(res);
    } catch (err) {
      setBanner({ tone: "error", text: err.message });
    } finally {
      setEstimating(false);
    }
  }

  async function handleCreateVisit(e) {
    e.preventDefault();
    setSavingVisit(true);
    setBanner(null);
    try {
      const saved = await api.createVisit({
        is_synthetic: false,
        pre_cut_length_cm: Number(preCutLengthCm),
        hair_density_level: densityLevel,
        hair_texture: hairTexture,
        chosen_cut_type: cutType,
        length_removed_cm: Number(lengthRemovedCm),
        wet_or_dry: wetOrDry,
        predicted_weight_g: estimate ? estimate.predicted_weight_g : null,
        actual_weight_g: actualWeightG ? Number(actualWeightG) : null,
        notes: notes.trim() || null,
      });
      setVisits((prev) => [saved, ...prev]);
      setActualWeightG("");
      setNotes("");
      if (onClearPrefill) onClearPrefill();
      setBanner({
        tone: "success",
        text: `Visit logged (predicted clipping weight: ${saved.predicted_weight_g} g).`,
      });
    } catch (err) {
      setBanner({ tone: "error", text: err.message });
    } finally {
      setSavingVisit(false);
    }
  }

  async function handleRecordActualWeight(visitId) {
    const rawVal = weightDrafts[visitId];
    if (rawVal === undefined || rawVal === "") return;
    setUpdatingId(visitId);
    setBanner(null);
    try {
      const updated = await api.updateVisitActualWeight(visitId, {
        actual_weight_g: Number(rawVal),
      });
      setVisits((prev) => prev.map((v) => (v.id === visitId ? updated : v)));
      setBanner({
        tone: "success",
        text: `Recorded actual dry weight (${updated.actual_weight_g} g). Future predictions now calibrate with this visit.`,
      });
    } catch (err) {
      setBanner({ tone: "error", text: err.message });
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="stack-md">
      <PageHeader
        title="Haircut Visits & Clipping Waste Logger"
        subtitle="Estimate expected dry hair clipping mass before a haircut, then record actual weighed clippings (in grams) after air-drying to calibrate future SDG 12 waste predictions."
      />

      {banner ? <StatusBanner tone={banner.tone}>{banner.text}</StatusBanner> : null}

      {/* Pre-Cut Estimator & Visit Form */}
      <section className="surface-panel stack-md" aria-labelledby="waste-form-heading">
        <div className="row-between">
          <h2 id="waste-form-heading" className="section-heading" style={{ marginBottom: 0 }}>
            1. Estimate &amp; log haircut visit
          </h2>
          {prefillVisit ? (
            <span className="badge badge--primary">Pre-filled from 3D Styles</span>
          ) : null}
        </div>

        <form className="form-stack" onSubmit={handleCreateVisit}>
          <div className="form-grid form-grid-3">
            <TextInput
              name="pre_cut_length_cm"
              type="number"
              step="0.5"
              min="1"
              max="150"
              inputMode="decimal"
              label="Pre-cut hair length (cm)"
              value={preCutLengthCm}
              onChange={(e) => setPreCutLengthCm(e.target.value)}
              required
            />
            <TextInput
              name="length_removed_cm"
              type="number"
              step="0.2"
              min="0.2"
              max="120"
              inputMode="decimal"
              label="Planned length removed (cm)"
              value={lengthRemovedCm}
              onChange={(e) => setLengthRemovedCm(e.target.value)}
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
              inputMode="decimal"
              label="Actual weighed clippings (grams, optional)"
              hint="Leave blank pre-cut and record after weighing dry hair."
              value={actualWeightG}
              onChange={(e) => setActualWeightG(e.target.value)}
            />
            <TextInput
              name="notes"
              label="Visit notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
            />
          </div>

          <div className="row-wrap">
            <Button type="button" variant="outline" loading={estimating} onClick={handleEstimate}>
              <Sparkles size={17} aria-hidden="true" />
              <span>Estimate clippings (g)</span>
            </Button>
            <Button type="submit" loading={savingVisit}>
              <Scale size={17} aria-hidden="true" />
              <span>Log haircut visit</span>
            </Button>
          </div>
        </form>

        {estimate ? (
          <div className="surface-subtle stack-sm" aria-live="polite">
            <div className="row-between">
              <strong>Module 1 Pre-Cut Prediction</strong>
              <span className="badge badge--primary mono">{estimate.model_version}</span>
            </div>
            <div className="row-wrap" style={{ gap: "var(--space-6)" }}>
              <div>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
                  Predicted mass
                </span>
                <div className="mono" style={{ fontSize: "var(--text-2xl)", fontWeight: 600 }}>
                  {estimate.predicted_weight_g} g
                </div>
              </div>
              <div>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
                  Expected range
                </span>
                <div className="mono" style={{ fontSize: "var(--text-lg)" }}>
                  {estimate.expected_range_min_g} – {estimate.expected_range_max_g} g
                </div>
              </div>
              <div>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
                  History calibration
                </span>
                <div style={{ fontSize: "var(--text-sm)" }}>
                  {estimate.history_calibrated
                    ? `Active (${estimate.calibration_factor}x across ${estimate.history_sample_count} weighed visits)`
                    : `Unadjusted baseline (${estimate.history_sample_count} prior weighed visits)`}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Visit History & Post-Cut Weight Recording */}
      <section className="surface-panel stack-md" aria-labelledby="visits-history-heading">
        <h2 id="visits-history-heading" className="section-heading">
          2. Recorded haircut visits &amp; post-cut weighing
        </h2>

        {loadingVisits ? (
          <SkeletonBlock rows={4} />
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
                  <div className="stack-sm">
                    <div className="row-wrap">
                      <strong>
                        {v.chosen_cut_type.replaceAll("_", " ")} · {v.length_removed_cm} cm removed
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
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
                      {new Date(v.visit_date).toLocaleDateString()} · Pre-cut {v.pre_cut_length_cm}{" "}
                      cm · {v.hair_density_level} {v.hair_texture} ({v.wet_or_dry.replaceAll("_", " ")})
                    </span>
                    <div className="row-wrap" style={{ fontSize: "var(--text-sm)" }}>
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
                        <span style={{ color: "var(--color-ink-secondary)" }}>
                          Delta: <span className="mono">{Number(delta) >= 0 ? `+${delta}` : delta} g</span>
                        </span>
                      ) : null}
                    </div>
                    {v.notes ? (
                      <p style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-secondary)" }}>
                        {v.notes}
                      </p>
                    ) : null}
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
                        className="input-control"
                        style={{ inlineSize: 112 }}
                        value={weightDrafts[v.id] ?? ""}
                        onChange={(e) =>
                          setWeightDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))
                        }
                      />
                      <Button
                        size="sm"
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
