import { useEffect, useState } from "react";
import { Camera, CheckCircle2, Sparkles, Trash2 } from "lucide-react";
import { uploadToPrivateSignedUrl } from "../services/supabase";
import { analyzeFrontPhoto } from "../services/visionMediaPipe";
import { classifyHairConcerns } from "../services/visionOnnx";
import {
  Button,
  EmptyState,
  PageHeader,
  SelectInput,
  SkeletonBlock,
  StatusBanner,
  TextInput,
} from "../components/ui";

const SCAN_SLOTS = [
  { key: "front", label: "Front", hint: "Face-forward dry hair, good indoor light.", required: true },
  { key: "back", label: "Back", hint: "Hold 15 cm ruler at shoulder plane.", required: true },
  { key: "left", label: "Left profile", hint: "Ear-to-shoulder profile view.", required: true },
  { key: "right", label: "Right profile", hint: "Opposite profile view.", required: true },
  {
    key: "closeup_ends",
    label: "Ends close-up",
    hint: "Optional ends check over contrasting paper.",
    required: false,
  },
];

function getFileExtension(file) {
  const parts = file.name.toLowerCase().split(".");
  const ext = parts.length > 1 ? parts.pop() : "jpg";
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return ext;
  return "jpg";
}

export default function ScanPage({ api, onScanSaved, onGoToStyles }) {
  const [files, setFiles] = useState({});
  const [previews, setPreviews] = useState({});
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [analysisBanner, setAnalysisBanner] = useState(null);
  const [saveBanner, setSaveBanner] = useState(null);
  const [maskPreviewUrl, setMaskPreviewUrl] = useState(null);

  const [hairColorHex, setHairColorHex] = useState("#2C221E");
  const [faceShape, setFaceShape] = useState("Oval");
  const [hairType, setHairType] = useState("wavy");
  const [primaryConcern, setPrimaryConcern] = useState("healthy");
  const [concernScores, setConcernScores] = useState({});
  const [measuredLengthCm, setMeasuredLengthCm] = useState("32.5");
  const [calibrationMethod, setCalibrationMethod] = useState("both");

  const [scans, setScans] = useState([]);
  const [loadingScans, setLoadingScans] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .listScans()
      .then((rows) => {
        if (active) setScans(rows);
      })
      .catch(() => {
        if (active) setScans([]);
      })
      .finally(() => {
        if (active) setLoadingScans(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  function handleSelectFile(slotKey, file) {
    if (!file) return;
    if (previews[slotKey]) {
      URL.revokeObjectURL(previews[slotKey]);
    }
    const url = URL.createObjectURL(file);
    setFiles((prev) => ({ ...prev, [slotKey]: file }));
    setPreviews((prev) => ({ ...prev, [slotKey]: url }));
    setSaveBanner(null);
  }

  function handleClearSlot(slotKey) {
    if (previews[slotKey]) {
      URL.revokeObjectURL(previews[slotKey]);
    }
    setFiles((prev) => {
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
    setPreviews((prev) => {
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
  }

  async function handleRunVision() {
    const frontUrl = previews.front || Object.values(previews)[0];
    if (!frontUrl) {
      setAnalysisBanner({
        tone: "warning",
        text: "Attach at least a front photo first before running browser vision analysis.",
      });
      return;
    }

    setAnalyzing(true);
    setAnalysisBanner(null);
    try {
      const endsUrl = previews.closeup_ends || frontUrl;
      const [mpResult, onnxResult] = await Promise.all([
        analyzeFrontPhoto(frontUrl),
        classifyHairConcerns(endsUrl),
      ]);

      if (mpResult.hairColorHex) setHairColorHex(mpResult.hairColorHex);
      if (mpResult.faceShape) setFaceShape(mpResult.faceShape);
      if (mpResult.maskPreviewUrl) setMaskPreviewUrl(mpResult.maskPreviewUrl);

      if (onnxResult.concernScores) {
        setConcernScores(onnxResult.concernScores);
      }
      if (onnxResult.topConcern) {
        setPrimaryConcern(onnxResult.topConcern);
      }

      setAnalysisBanner({
        tone: mpResult.mode === "mediapipe" ? "success" : "info",
        text: `${mpResult.note} ${onnxResult.note}`,
      });
    } catch (err) {
      setAnalysisBanner({ tone: "error", text: err.message });
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSaveScan(e) {
    e.preventDefault();
    const attachedEntries = Object.entries(files);
    if (attachedEntries.length === 0 && !api.isDemo) {
      setSaveBanner({
        tone: "warning",
        text: "Attach at least one scan photo before saving a record.",
      });
      return;
    }

    setSaving(true);
    setSaveBanner(null);
    const scanId = crypto.randomUUID();

    try {
      const uploadedPaths = {};

      for (const [angle, file] of attachedEntries) {
        if (api.isDemo) {
          uploadedPaths[angle] = `preview/${scanId}/${angle}.${getFileExtension(file)}`;
        } else {
          const signed = await api.createSignedUpload({
            scan_id: scanId,
            angle,
            file_extension: getFileExtension(file),
          });
          await uploadToPrivateSignedUrl({
            objectPath: signed.object_path,
            token: signed.token,
            signedUrl: signed.signed_url,
            file,
          });
          uploadedPaths[angle] = signed.object_path;
        }
      }

      const scoresPayload =
        Object.keys(concernScores).length > 0
          ? concernScores
          : { [primaryConcern]: 1.0 };

      const saved = await api.createScan({
        id: scanId,
        image_paths_json: uploadedPaths,
        detected_face_shape: faceShape,
        detected_hair_type: hairType,
        detected_hair_color_hex: hairColorHex,
        concern_scores_json: scoresPayload,
        calibration_method: calibrationMethod,
        measured_length_cm: measuredLengthCm ? Number(measuredLengthCm) : null,
      });

      setScans((prev) => [saved, ...prev]);
      onScanSaved(saved);
      setSaveBanner({
        tone: "success",
        text: `Scan saved (${Object.keys(uploadedPaths).length} private angle files). You can proceed directly to 3D style ranking.`,
      });
    } catch (err) {
      setSaveBanner({ tone: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const attachedCount = Object.keys(files).length;

  return (
    <div className="stack-md">
      <PageHeader
        title="4-Angle Hair Scan & Browser Vision"
        subtitle="Capture dry hair from four angles with a 15 cm ruler at the shoulder plane. Hair segmentation and concern checks run inside your browser before uploading to private storage."
      />

      {/* Capture Grid */}
      <section className="surface-panel stack-md" aria-labelledby="capture-heading">
        <div className="row-between">
          <div>
            <h2 id="capture-heading" className="section-heading">
              1. Capture multi-angle photos ({attachedCount}/5 attached)
            </h2>
            <p className="section-lead" style={{ marginBottom: 0 }}>
              Use camera capture on mobile or choose existing dry-hair photos.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={handleRunVision}
            loading={analyzing}
            disabled={attachedCount === 0}
          >
            <Sparkles size={17} aria-hidden="true" />
            <span>Run on-device analysis</span>
          </Button>
        </div>

        <div className="capture-grid">
          {SCAN_SLOTS.map((slot) => {
            const url = previews[slot.key];
            const inputId = `scan-file-${slot.key}`;
            return (
              <div
                key={slot.key}
                className={`capture-slot ${url ? "capture-slot--filled" : ""}`}
              >
                <div className="stack-sm">
                  <div className="row-between">
                    <strong style={{ fontSize: "var(--text-sm)" }}>{slot.label}</strong>
                    {url ? (
                      <CheckCircle2
                        size={16}
                        color="var(--color-secondary)"
                        aria-label="Photo attached"
                      />
                    ) : null}
                  </div>
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
                    {slot.hint}
                  </span>
                </div>

                {url ? (
                  <img
                    src={url}
                    alt={`${slot.label} dry hair preview`}
                    className="capture-thumb"
                  />
                ) : null}

                <div className="row-wrap">
                  <label
                    htmlFor={inputId}
                    className="btn btn-outline btn-sm"
                    style={{ flex: "1 1 auto", cursor: "pointer" }}
                  >
                    <Camera size={15} aria-hidden="true" />
                    <span>{url ? "Replace" : "Add photo"}</span>
                  </label>
                  <input
                    id={inputId}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="visually-hidden"
                    onChange={(e) => handleSelectFile(slot.key, e.target.files?.[0])}
                  />
                  {url ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Remove ${slot.label} photo`}
                      onClick={() => handleClearSlot(slot.key)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {analyzing ? (
          <div className="stack-sm">
            <label htmlFor="vision-progress" style={{ fontSize: "var(--text-xs)" }}>
              Running MediaPipe hair segmentation and ONNX concern check…
            </label>
            <progress id="vision-progress" style={{ inlineSize: "100%" }} />
          </div>
        ) : null}

        {analysisBanner ? (
          <StatusBanner tone={analysisBanner.tone}>{analysisBanner.text}</StatusBanner>
        ) : null}

        {maskPreviewUrl ? (
          <div className="surface-subtle row-wrap" style={{ gap: "var(--space-4)" }}>
            <img
              src={maskPreviewUrl}
              alt="Hair segmentation mask overlay preview"
              style={{
                inlineSize: 96,
                blockSize: 120,
                objectFit: "cover",
                borderRadius: "var(--radius-sm)",
              }}
            />
            <div className="stack-sm">
              <strong style={{ fontSize: "var(--text-sm)" }}>
                Hair segmentation mask generated
              </strong>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-secondary)" }}>
                Detected hair tone <span className="mono">{hairColorHex}</span> and{" "}
                <strong>{faceShape}</strong> face geometry are pre-filled below. Adjust any field
                manually if lighting shifted the reading.
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* Verification & Save Form */}
      <section className="surface-panel stack-md" aria-labelledby="verify-heading">
        <h2 id="verify-heading" className="section-heading">
          2. Verify measurements &amp; save scan
        </h2>

        {saveBanner ? (
          <StatusBanner
            tone={saveBanner.tone}
            action={
              saveBanner.tone === "success" ? (
                <Button size="sm" variant="secondary" onClick={onGoToStyles}>
                  Open 3D Styles
                </Button>
              ) : null
            }
          >
            {saveBanner.text}
          </StatusBanner>
        ) : null}

        <form className="form-stack" onSubmit={handleSaveScan}>
          <div className="form-grid form-grid-3">
            <TextInput
              name="measured_length_cm"
              type="number"
              step="0.1"
              min="0.5"
              max="150"
              inputMode="decimal"
              label="Measured dry length (cm)"
              hint={
                measuredLengthCm
                  ? `Approx. ${(Number(measuredLengthCm) / 2.54).toFixed(2)} in`
                  : "Enter ruler-calibrated length"
              }
              value={measuredLengthCm}
              onChange={(e) => setMeasuredLengthCm(e.target.value)}
              required
            />

            <SelectInput
              name="calibration_method"
              label="Calibration method"
              value={calibrationMethod}
              onChange={(e) => setCalibrationMethod(e.target.value)}
              options={[
                { value: "both", label: "Tape measure + reference card" },
                { value: "tape_measure", label: "Tape measure / ruler" },
                { value: "reference_card", label: "Standard card scale" },
              ]}
            />

            <div className="field">
              <label className="field-label" htmlFor="hair-color-input">
                Detected hair color
              </label>
              <span className="field-hint">Tints the 3D hair preview</span>
              <div className="row-wrap">
                <input
                  id="hair-color-input"
                  name="detected_hair_color_hex"
                  type="color"
                  value={hairColorHex}
                  onChange={(e) => setHairColorHex(e.target.value.toUpperCase())}
                  style={{
                    inlineSize: 52,
                    blockSize: 44,
                    padding: 4,
                    border: "1.5px solid var(--color-input-border)",
                    borderRadius: "var(--input-radius)",
                    background: "var(--color-surface)",
                  }}
                />
                <span className="mono" style={{ fontSize: "var(--text-sm)" }}>
                  {hairColorHex}
                </span>
              </div>
            </div>
          </div>

          <div className="form-grid form-grid-3">
            <SelectInput
              name="detected_face_shape"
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
              name="detected_hair_type"
              label="Hair texture"
              value={hairType}
              onChange={(e) => setHairType(e.target.value)}
              options={[
                { value: "straight", label: "Straight" },
                { value: "wavy", label: "Wavy" },
                { value: "curly", label: "Curly" },
                { value: "kinky", label: "Kinky / Coily" },
              ]}
            />

            <SelectInput
              name="primary_concern"
              label="Observed primary hair concern"
              value={primaryConcern}
              onChange={(e) => setPrimaryConcern(e.target.value)}
              options={[
                { value: "healthy", label: "Healthy / Minimal concerns" },
                { value: "dry", label: "Dryness / Frizz" },
                { value: "minor_split_ends", label: "Minor split ends" },
                { value: "severe_split_ends", label: "Severe split ends / Frays" },
                { value: "scalp_concern", label: "Scalp buildup / Airflow concern" },
              ]}
            />
          </div>

          <div className="row-wrap">
            <Button type="submit" loading={saving}>
              Save scan record
            </Button>
            <Button type="button" variant="outline" onClick={onGoToStyles}>
              Skip to 3D Style Ranking
            </Button>
          </div>
        </form>
      </section>

      {/* Saved Scans History */}
      <section className="surface-panel stack-md" aria-labelledby="history-heading">
        <h2 id="history-heading" className="section-heading">
          Recent hair scans
        </h2>
        {loadingScans ? (
          <SkeletonBlock rows={3} />
        ) : scans.length === 0 ? (
          <EmptyState
            icon={Camera}
            title="No hair scans recorded yet"
            description="Attach 4-angle dry hair photos above to build your baseline scan record."
          />
        ) : (
          <ul className="hairline-list">
            {scans.map((scan) => (
              <li key={scan.id} className="hairline-list-item">
                <div className="stack-sm">
                  <div className="row-wrap">
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: scan.detected_hair_color_hex || "#2C221E" }}
                      aria-hidden="true"
                    />
                    <strong>
                      {scan.measured_length_cm != null ? `${scan.measured_length_cm} cm` : "Unmeasured"} ·{" "}
                      {scan.detected_hair_type || "unknown texture"}
                    </strong>
                    <span className="badge badge--neutral">
                      {scan.detected_face_shape || "Oval"} face
                    </span>
                  </div>
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
                    {new Date(scan.created_at).toLocaleDateString()} ·{" "}
                    {Object.keys(scan.image_paths_json || {}).length} angle image(s) · calibration:{" "}
                    {scan.calibration_method || "manual"}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onScanSaved(scan);
                    onGoToStyles();
                  }}
                >
                  Use in 3D Styles
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
