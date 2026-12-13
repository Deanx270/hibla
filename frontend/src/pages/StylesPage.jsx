import { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronUp, Scissors } from "lucide-react";
import HaircutViewer3D from "../viewer/HaircutViewer3D";
import { DEFAULT_HAIR_HEX } from "../styles/theme";
import { formatConcern, formatCutType } from "../utils/formatters";
import { validateNumberRange } from "../utils/validators";
import {
  Button,
  EmptyState,
  ListRowSkeleton,
  PageHeader,
  RadioGroup,
  SelectInput,
  StatusBanner,
  TextInput,
} from "../components/ui";

function derivePrimaryConcern(scan) {
  const scores = scan?.concern_scores_json;
  if (!scores || typeof scores !== "object") return "minor_split_ends";
  let bestKey = "healthy";
  let bestVal = -1;
  for (const [key, val] of Object.entries(scores)) {
    if (typeof val === "number" && val > bestVal) {
      bestVal = val;
      bestKey = key;
    }
  }
  return bestKey;
}

export default function StylesPage({
  api,
  profile,
  latestScan,
  onPrefillWasteVisit,
}) {
  const [sex, setSex] = useState(profile?.sex || "female");
  const [currentLengthCm, setCurrentLengthCm] = useState(
    latestScan?.measured_length_cm ? String(latestScan.measured_length_cm) : "32.5"
  );
  const [hairTexture, setHairTexture] = useState(
    latestScan?.detected_hair_type || "wavy"
  );
  const [hairDensity, setHairDensity] = useState("medium");
  const [faceShape, setFaceShape] = useState(
    latestScan?.detected_face_shape || "Oval"
  );
  const [primaryConcern, setPrimaryConcern] = useState(() =>
    derivePrimaryConcern(latestScan)
  );
  const [lengthPreference, setLengthPreference] = useState("moderate");
  const [maintenancePreference, setMaintenancePreference] = useState("low");
  const [donationGoal, setDonationGoal] = useState("growing_to_donate");
  const [hairColorHex, setHairColorHex] = useState(
    latestScan?.detected_hair_color_hex || DEFAULT_HAIR_HEX
  );
  const [showProfileDetails, setShowProfileDetails] = useState(false);

  const [recommendations, setRecommendations] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lengthError, setLengthError] = useState(null);

  useEffect(() => {
    if (profile?.sex) {
      setSex(profile.sex);
    }
  }, [profile?.sex]);

  useEffect(() => {
    if (latestScan) {
      if (latestScan.measured_length_cm) {
        setCurrentLengthCm(String(latestScan.measured_length_cm));
      }
      if (latestScan.detected_hair_type) {
        setHairTexture(latestScan.detected_hair_type);
      }
      if (latestScan.detected_face_shape) {
        setFaceShape(latestScan.detected_face_shape);
      }
      if (latestScan.detected_hair_color_hex) {
        setHairColorHex(latestScan.detected_hair_color_hex);
      }
      setPrimaryConcern(derivePrimaryConcern(latestScan));
    }
  }, [latestScan]);

  async function runRanking(overrides = {}) {
    const rawLen = overrides.currentLengthCm ?? currentLengthCm;
    const lenErr = validateNumberRange(rawLen, {
      label: "Current length (cm)",
      min: 2,
      max: 150,
    });
    setLengthError(lenErr);
    if (lenErr) {
      return false;
    }

    setLoading(true);
    setError(null);
    try {
      const payload = {
        sex: overrides.sex ?? sex,
        current_length_cm: Number(rawLen),
        hair_texture: overrides.hairTexture ?? hairTexture,
        hair_density_level: overrides.hairDensity ?? hairDensity,
        face_shape: overrides.faceShape ?? faceShape,
        primary_concern: overrides.primaryConcern ?? primaryConcern,
        length_preference: overrides.lengthPreference ?? lengthPreference,
        maintenance_preference: overrides.maintenancePreference ?? maintenancePreference,
        donation_goal: overrides.donationGoal ?? donationGoal,
        top_k: 5,
      };
      const res = await api.rankRecommendations(payload);
      setRecommendations(res.recommendations || []);
      if (res.recommendations?.length) {
        setSelectedTemplate(res.recommendations[0]);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runRanking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const ok = await runRanking();
    if (!ok) {
      formEl.querySelector('[name="current_length_cm"]')?.focus();
    }
  }

  const activeItem =
    selectedTemplate ||
    recommendations[0] || {
      template_id: sex === "male" ? "clean_low_taper" : "long_layered_trim",
      name: sex === "male" ? "Clean Low Taper" : "Long Layered Trim",
    };

  return (
    <div className="stack-md">
      <PageHeader
        title="Style studio"
        subtitle="Compare cuts in 3D. Hair condition carries the most weight, followed by fit, upkeep, and donation readiness."
      />

      {/* Compact Primary Filter Bar with Progressive Disclosure */}
      <section className="surface-panel stack-md" aria-labelledby="rec-form-heading">
        <div className="row-between">
          <h2 id="rec-form-heading" className="section-heading mb-0">
            Recommendation criteria
          </h2>
          <span className="text-xs text-muted">
            {hairTexture} · {hairDensity} density · {faceShape} face · {formatConcern(primaryConcern)}
          </span>
        </div>

        <form className="form-stack" noValidate onSubmit={handleSubmit}>
          <div className="form-grid form-grid-2">
            <RadioGroup
              legend="Baseline category"
              name="rec_sex"
              value={sex}
              onChange={setSex}
              options={[
                { value: "female", label: "Female" },
                { value: "male", label: "Male" },
              ]}
            />

            <TextInput
              name="current_length_cm"
              type="number"
              step="0.5"
              min="2"
              max="150"
              inputMode="decimal"
              label="Current length (cm)"
              error={lengthError}
              value={currentLengthCm}
              onChange={(e) => {
                setCurrentLengthCm(e.target.value);
                if (lengthError) setLengthError(null);
              }}
              required
            />

            <SelectInput
              name="primary_concern"
              label="Primary hair concern"
              value={primaryConcern}
              onChange={(e) => setPrimaryConcern(e.target.value)}
              options={[
                { value: "healthy", label: "Healthy / Minimal concerns" },
                { value: "dry", label: "Dryness" },
                { value: "minor_split_ends", label: "Minor split ends" },
                { value: "severe_split_ends", label: "Severe split ends" },
                { value: "scalp_concern", label: "Scalp airflow concern" },
              ]}
            />

            <SelectInput
              name="donation_goal"
              label="Donation or selling goal"
              value={donationGoal}
              onChange={(e) => setDonationGoal(e.target.value)}
              options={[
                { value: "none", label: "No donation goal" },
                { value: "growing_to_donate", label: "Growing toward donation" },
                { value: "ready_to_donate", label: "Ready to cut & donate" },
                { value: "selling", label: "Maintaining for hair selling" },
              ]}
            />
          </div>

          <div className="row-between">
            <button
              type="button"
              className="disclosure-toggle"
              aria-expanded={showProfileDetails}
              aria-controls="fine-tune-fields"
              onClick={() => setShowProfileDetails((prev) => !prev)}
            >
              {showProfileDetails ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
              <span>Fine-tune hair profile &amp; upkeep</span>
            </button>

            <Button type="submit" loading={loading}>
              <span>Update ranking</span>
            </Button>
          </div>

          {showProfileDetails ? (
            <div id="fine-tune-fields" className="form-grid form-grid-3">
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
                name="hair_density_level"
                label="Density"
                value={hairDensity}
                onChange={(e) => setHairDensity(e.target.value)}
                options={[
                  { value: "low", label: "Low density" },
                  { value: "medium", label: "Medium density" },
                  { value: "high", label: "High density" },
                ]}
              />

              <SelectInput
                name="face_shape"
                label="Face shape"
                value={faceShape}
                onChange={(e) => setFaceShape(e.target.value)}
                options={[
                  { value: "Oval", label: "Oval" },
                  { value: "Round", label: "Round" },
                  { value: "Square", label: "Square" },
                  { value: "Heart", label: "Heart" },
                  { value: "Oblong", label: "Oblong" },
                ]}
              />

              <SelectInput
                name="length_preference"
                label="Length preference"
                value={lengthPreference}
                onChange={(e) => setLengthPreference(e.target.value)}
                options={[
                  { value: "preserve", label: "Preserve length" },
                  { value: "moderate", label: "Balanced trim" },
                  { value: "short_reset", label: "Short reset" },
                ]}
              />

              <SelectInput
                name="maintenance_preference"
                label="Maintenance tolerance"
                value={maintenancePreference}
                onChange={(e) => setMaintenancePreference(e.target.value)}
                options={[
                  { value: "low", label: "Low maintenance" },
                  { value: "medium", label: "Medium upkeep" },
                  { value: "high", label: "High upkeep" },
                ]}
              />
            </div>
          ) : null}
        </form>
      </section>

      {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}

      <div className="split-workspace">
        {/* Ranked List */}
        <section className="stack-md" aria-labelledby="ranked-heading">
          <div className="pane-header">
            <h2 id="ranked-heading" className="section-heading mb-0">
              Ranked recommendations
            </h2>
          </div>

          {loading ? (
            <div className="surface-panel">
              <ListRowSkeleton rows={4} />
            </div>
          ) : recommendations.length === 0 ? (
            <EmptyState
              icon={Scissors}
              title="No recommendations loaded"
              description="Submit your hair preferences above to compute ranked 3D templates and expected clipping mass."
            />
          ) : (
            <ol className="list-plain">
              {recommendations.map((item) => {
                const isSelected = activeItem?.template_id === item.template_id;
                const scorePct = Math.round(item.total_score * 100);
                return (
                  <li
                    key={item.template_id}
                    className={`rec-item ${isSelected ? "rec-item--active" : ""}`}
                  >
                    <div className="row-between">
                      <div className="row-wrap">
                        <span className="badge badge--primary">#{item.rank}</span>
                        <h3 className="text-lg">{item.name}</h3>
                      </div>
                      <span className="mono font-semibold">{scorePct}% fit</span>
                    </div>

                    <p className="text-sm text-secondary">{item.reason}</p>

                    <div className="row-wrap text-xs">
                      <span className="badge badge--neutral">{formatCutType(item.cut_type)}</span>
                      <span className="badge badge--neutral mono">
                        ~{item.estimated_removal_cm} cm removed
                      </span>
                      <span className="badge badge--warning mono">
                        ~{item.estimated_clipping_weight_g} g est. waste
                      </span>
                    </div>

                    <div className="score-grid">
                      {[
                        ["Concern (40%)", item.score_breakdown.concern_resolution],
                        ["Face & texture (25%)", item.score_breakdown.face_and_texture],
                        ["Upkeep fit (20%)", item.score_breakdown.maintenance_and_preference],
                        ["Donation alignment (15%)", item.score_breakdown.donation_alignment],
                      ].map(([label, val]) => (
                        <div key={label} className="stack-xs">
                          <div className="row-between text-xs text-muted">
                            <span>{label}</span>
                            <span className="mono">{Math.round(val * 100)}%</span>
                          </div>
                          <div className="score-bar-track">
                            <div
                              className="score-bar-fill"
                              style={{ inlineSize: `${Math.round(val * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <p className="text-xs text-muted">{item.maintenance_note}</p>

                    <div className="row-wrap">
                      <Button
                        size="sm"
                        variant={isSelected ? "secondary" : "outline"}
                        onClick={() => {
                          setSelectedTemplate(item);
                          if (window.matchMedia("(max-width: 1099px)").matches) {
                            const viewer = document.getElementById("viewer-heading");
                            viewer?.focus({ preventScroll: true });
                            viewer?.scrollIntoView({ block: "start" });
                          }
                        }}
                      >
                        {isSelected ? (
                          <>
                            <Check size={15} aria-hidden="true" />
                            <span>View selected style</span>
                          </>
                        ) : (
                          <span>Preview in 3D</span>
                        )}
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          onPrefillWasteVisit({
                            pre_cut_length_cm: Number(currentLengthCm) || 30,
                            hair_density_level: hairDensity,
                            hair_texture: hairTexture,
                            chosen_cut_type: item.cut_type,
                            length_removed_cm: item.estimated_removal_cm,
                            notes: `Selected ${item.name} (#${item.rank} recommendation)`,
                          })
                        }
                      >
                        <span>Pre-fill waste log</span>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Interactive Three.js 3D Viewer */}
        <aside className="sticky-pane stack-md" aria-labelledby="viewer-heading">
          <div className="pane-header">
            <h2 id="viewer-heading" tabIndex={-1} className="section-heading mb-0">
              3D preview
            </h2>
          </div>

          <HaircutViewer3D
            templateId={activeItem.template_id}
            hairTexture={hairTexture}
            faceShape={faceShape}
            currentLengthCm={Number(currentLengthCm)}
            estimatedRemovalCm={activeItem.estimated_removal_cm}
            templateName={activeItem.name}
            hairColorHex={hairColorHex}
            onHairColorChange={setHairColorHex}
          />
        </aside>
      </div>
    </div>
  );
}
