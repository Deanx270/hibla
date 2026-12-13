import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Trash2 } from "lucide-react";
import { uploadToPrivateSignedUrl } from "../services/supabase";
import PhotoRuler from "../components/PhotoRuler";
import { checkPhotoQuality, measurePhoto, RULER_CM } from "../services/photoCalibration";
import { analyzeFrontPhoto } from "../services/visionMediaPipe";
import { classifyHairConcerns } from "../services/visionOnnx";
import { DEFAULT_HAIR_HEX } from "../styles/theme";
import { formatCalibration, formatTexture } from "../utils/formatters";
import {
  focusFirstInvalidField,
  hasErrors,
  validateHexColor,
  validateNumberRange,
} from "../utils/validators";
import {
  Button,
  EmptyState,
  ListRowSkeleton,
  PageHeader,
  SelectInput,
  StatusBanner,
  TextInput,
} from "../components/ui";

const SCAN_SLOTS = [
  { key: "front", label: "Front", hint: "Face-forward dry hair, good indoor light.", required: true },
  { key: "back", label: "Back", hint: `Hold a ${RULER_CM} cm ruler at shoulder level.`, required: true },
  { key: "left", label: "Left profile", hint: "Ear-to-shoulder profile view.", required: true },
  { key: "right", label: "Right profile", hint: "Opposite profile view.", required: true },
  {
    key: "closeup_ends",
    label: "Ends close-up",
    hint: "Optional ends check over contrasting paper.",
    required: false,
  },
];

function AngleGuide({ angle }) {
  const profile = angle === "left" || angle === "right";
  const hair = "var(--color-primary-tint)";
  const paper = "var(--color-surface)";
  return (
    <svg className="angle-guide" viewBox="0 0 100 100" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="50" cy="50" r="49" fill="var(--color-surface-stage)" stroke="none" />
      {profile ? (
        <g transform={angle === "right" ? "translate(100 0) scale(-1 1)" : undefined}>
          <path fill={paper} d="M34 34C30 40 33 42 30 47L26 53Q25 55 31 56C30 59 33 59 32 62Q32 68 40 66L44 65C45 76 31 73 25 82M44 65Q48 64 51 60M61 61Q60 73 76 79" />
          <path fill={hair} d="M31 40C28 27 39 16 52 17C69 18 75 31 73 49C72 60 75 68 78 72Q63 77 54 69C51 63 58 54 52 47C45 43 43 36 42 31Q39 38 31 40Z" />
          <path d="M37 46q2 1 4 0M31 59h4M50 49c3-8 10-3 6 3q-2 4-5 4M48 25c2 10 17 12 16 29q-1 10 4 14M58 25q11 7 11 22" />
        </g>
      ) : angle === "closeup_ends" ? (
        <g>
          <path d="M28 22C40 48 17 53 25 73M37 19C49 48 25 58 36 79M47 22C59 48 39 54 45 69L41 79M45 69L51 76M57 20C72 49 50 59 62 81M67 24Q83 47 71 70" />
          <path d="M28 41L22 49M62 60L68 67" />
        </g>
      ) : (
        <g>
          <path fill={paper} d="M17 81Q20 75 36 72L43 64H57L64 72Q80 75 83 81" />
          <path fill={hair} d="M23 71C30 58 22 39 31 26C40 12 60 12 69 26C78 39 70 58 77 71Q50 82 23 71Z" />
          {angle === "front" ? (
            <>
              <path fill={paper} d="M43 58Q44 69 38 73Q50 83 62 73Q56 69 57 58M33 40Q47 36 50 26Q53 36 67 40C66 69 34 69 33 40Z" />
              <path d="M39 44q2 2 5 0M56 44q3 2 5 0M47 54q3 2 6 0M32 51q0 10-2 14M68 51q0 10 2 14" />
            </>
          ) : (
            <>
              <path d="M46 23C31 30 39 55 32 68M49 31C43 42 49 52 42 68M55 23C70 32 61 51 68 68M55 33Q60 48 57 68M51 48V70" />
              <rect x="21" y="66" width="58" height="16" rx="2" fill={paper} />
              {Array.from({ length: RULER_CM + 1 }, (_, tick) => (
                <path key={tick} strokeWidth="1" d={`M${24 + tick * 52 / RULER_CM} 66v${tick % 5 ? 3 : 6}`} />
              ))}
              <text x="50" y="80" textAnchor="middle" stroke="none" fill="currentColor" fontSize="10" fontWeight="700">{RULER_CM} cm</text>
            </>
          )}
        </g>
      )}
    </svg>
  );
}

function getFileExtension(file) {
  const parts = file.name.toLowerCase().split(".");
  const ext = parts.length > 1 ? parts.pop() : "jpg";
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return ext;
  return "jpg";
}

export default function ScanPage({ api, onScanSaved, onGoToStyles, onNotify }) {
  const [files, setFiles] = useState({});
  const [previews, setPreviews] = useState({});
  const [warnings, setWarnings] = useState({});
  const urls = useRef(new Map());
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [analysisBanner, setAnalysisBanner] = useState(null);
  const [saveBanner, setSaveBanner] = useState(null);
  const [maskPreviewUrl, setMaskPreviewUrl] = useState(null);

  const [hairColorHex, setHairColorHex] = useState(DEFAULT_HAIR_HEX);
  const [faceShape, setFaceShape] = useState("Oval");
  const [hairType, setHairType] = useState("wavy");
  const [primaryConcern, setPrimaryConcern] = useState("healthy");
  const [concernScores, setConcernScores] = useState({});
  const [manualLength, setManualLength] = useState("32.5");
  const [manualMethod, setManualMethod] = useState("both");
  const [backPhoto, setBackPhoto] = useState(null);
  const [rulerOpen, setRulerOpen] = useState(false);
  const [points, setPoints] = useState([]);
  const { lengthCm } = measurePhoto(points);
  const measuredLengthCm = lengthCm ?? manualLength;
  const calibrationMethod = lengthCm ? "tape_measure" : manualMethod;

  const [scans, setScans] = useState([]);
  const [loadingScans, setLoadingScans] = useState(true);
  const [fieldErrors, setFieldErrors] = useState({});
  const colorInputRef = useRef(null);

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

  useEffect(() => {
    const activeUrls = urls.current;
    return () => activeUrls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function clearPreview(slotKey) {
    if (slotKey === "back") {
      setBackPhoto(null);
      setPoints([]);
      setRulerOpen(false);
    }
    const previous = urls.current.get(slotKey);
    if (previous) URL.revokeObjectURL(previous);
    urls.current.delete(slotKey);
    setWarnings((prev) => ({ ...prev, [slotKey]: [] }));
    setSaveBanner(null);
  }

  function inspectPhoto(key, image) {
    if (urls.current.get(key) !== image.src) return;
    if (key === "back" && image.naturalWidth) setBackPhoto(image);
    let messages;
    try {
      messages = image.naturalWidth ? checkPhotoQuality(image) : ["Unable to read this photo. Try another file."];
    } catch {
      messages = ["Photo quality check unavailable. Review the image before saving."];
    }
    setWarnings((prev) => ({ ...prev, [key]: messages }));
  }

  function handleSelectFile(slotKey, file) {
    if (!file) return;
    clearPreview(slotKey);
    const url = URL.createObjectURL(file);
    urls.current.set(slotKey, url);
    setFiles((prev) => ({ ...prev, [slotKey]: file }));
    setPreviews((prev) => ({ ...prev, [slotKey]: url }));
  }

  function handleClearSlot(slotKey) {
    clearPreview(slotKey);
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
    const formEl = e.currentTarget;
    const errors = {
      measured_length_cm: validateNumberRange(measuredLengthCm, {
        label: "Measured dry length (cm)",
        min: 0.5,
        max: 150,
      }),
      detected_hair_color_hex: validateHexColor(hairColorHex),
    };
    setFieldErrors(errors);
    if (hasErrors(errors)) {
      focusFirstInvalidField(formEl, errors);
      return;
    }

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
      if (onNotify) {
        onNotify("4-angle hair scan saved.");
      }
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
        title="4-angle hair scan"
        subtitle={`Photograph dry hair in even lighting. Keep the ${RULER_CM} cm ruler as close to the hair as possible in the back view.`}
      />

      {/* Capture Grid */}
      <section className="surface-panel stack-md" aria-labelledby="capture-heading">
        <div className="row-between">
          <div>
            <h2 id="capture-heading" className="section-heading">
              Scan photos
            </h2>
            <p className="section-lead mb-0">
              {attachedCount} of 5 photos added · The close-up is optional.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={handleRunVision}
            loading={analyzing}
            disabled={attachedCount === 0}
          >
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
                <div className="stack-xs">
                  <div className="row-between">
                    <strong className="text-sm">{slot.label}</strong>
                    {url ? (
                      <CheckCircle2
                        size={16}
                        color="var(--color-secondary)"
                        aria-label="Photo attached"
                      />
                    ) : null}
                  </div>
                  <span className="text-xs text-muted">{slot.hint}</span>
                </div>

                {url ? (
                  <img
                    key={url}
                    src={url}
                    onLoad={(e) => inspectPhoto(slot.key, e.currentTarget)}
                    onError={(e) => inspectPhoto(slot.key, e.currentTarget)}
                    alt={`${slot.label} dry hair preview`}
                    className="capture-thumb"
                  />
                ) : <AngleGuide angle={slot.key} />}

                {slot.key === "back" && backPhoto && (
                  <Button size="sm" variant="secondary" aria-haspopup="dialog"
                    onClick={() => setRulerOpen(true)}>
                    <span>Measure with {RULER_CM} cm ruler</span>
                  </Button>
                )}

                <div className="row-wrap">
                  <label htmlFor={inputId} className="btn btn-outline btn-sm capture-upload-btn">
                    {url && <Camera size={15} aria-hidden="true" />}
                    <span>{url ? "Replace" : "Add photo"}</span>
                  </label>
                  <input
                    aria-label={slot.label + " photo"}
                    id={inputId}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="visually-hidden"
                    onChange={(e) => {
                      handleSelectFile(slot.key, e.target.files?.[0]);
                      e.target.value = "";
                    }}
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

        {rulerOpen && backPhoto && (
          <PhotoRuler
            photo={backPhoto}
            points={points}
            onChange={(next) => {
              setPoints(next);
              setSaveBanner(null);
            }}
            onClose={() => setRulerOpen(false)}
          />
        )}

        {SCAN_SLOTS.some(({ key }) => warnings[key]?.length) && (
          <StatusBanner tone="warning">
            <strong>Photo quality</strong>
            {SCAN_SLOTS.map(({ key, label }) => warnings[key]?.length ? (
              <p key={key} className="text-sm mb-0">
                <strong>{label}</strong> · {warnings[key].join(" ")}
              </p>
            ) : null)}
            <span className="text-xs">You can still save this scan.</span>
          </StatusBanner>
        )}

        {analyzing ? (
          <div className="stack-xs">
            <label htmlFor="vision-progress" className="text-xs">
              Running MediaPipe hair segmentation and ONNX concern check…
            </label>
            <progress id="vision-progress" className="vision-progress" />
          </div>
        ) : null}

        {analysisBanner ? (
          <StatusBanner tone={analysisBanner.tone}>{analysisBanner.text}</StatusBanner>
        ) : null}

        {maskPreviewUrl ? (
          <div className="surface-subtle row-wrap">
            <img
              src={maskPreviewUrl}
              alt="Hair segmentation mask overlay preview"
              className="capture-mask-thumb"
            />
            <div className="stack-xs text-measure">
              <strong className="text-sm">Hair segmentation mask generated</strong>
              <p className="text-xs text-secondary">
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
        <h2 id="verify-heading" className="section-heading mb-0">
          Review measurements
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

        <form className="form-stack" noValidate onSubmit={handleSaveScan}>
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
                measuredLengthCm && !fieldErrors.measured_length_cm
                  ? `Approx. ${(Number(measuredLengthCm) / 2.54).toFixed(2)} in`
                  : "Enter ruler-calibrated length (0.5–150 cm)"
              }
              error={fieldErrors.measured_length_cm}
              value={measuredLengthCm}
              onChange={(e) => {
                setManualLength(e.target.value);
                setManualMethod(calibrationMethod);
                setPoints([]);
                if (fieldErrors.measured_length_cm) {
                  setFieldErrors((prev) => ({ ...prev, measured_length_cm: null }));
                }
              }}
              required
            />

            <SelectInput
              name="calibration_method"
              label="Calibration method"
              value={calibrationMethod}
              onChange={(e) => {
                setManualMethod(e.target.value);
                setManualLength(measuredLengthCm);
                setPoints([]);
              }}
              options={[
                { value: "both", label: "Tape + reference card" },
                { value: "tape_measure", label: "Tape measure / ruler" },
                { value: "reference_card", label: "Standard card scale" },
              ]}
            />

            <div className="field">
              <label className="field-label" htmlFor="hair-color-input">
                Detected hair color
              </label>
              <div
                className="color-field-box"
                onClick={(e) => {
                  if (e.target !== colorInputRef.current) {
                    colorInputRef.current?.click();
                  }
                }}
              >
                <span className="color-field-value">
                  <input
                    ref={colorInputRef}
                    id="hair-color-input"
                    name="detected_hair_color_hex"
                    type="color"
                    className="color-picker-input"
                    value={hairColorHex}
                    onChange={(e) => setHairColorHex(e.target.value.toUpperCase())}
                  />
                  <span className="mono text-sm">{hairColorHex}</span>
                </span>
                <span className="text-xs text-muted">Pick color</span>
              </div>
              <span className="field-hint">Tints the 3D hair preview</span>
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
              Go to style studio
            </Button>
          </div>
        </form>
      </section>

      {/* Saved Scans History */}
      <section className="surface-panel stack-md" aria-labelledby="history-heading">
        <h2 id="history-heading" className="section-heading mb-0">
          Recent hair scans
        </h2>
        {loadingScans ? (
          <ListRowSkeleton rows={2} />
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
                <div className="stack-xs">
                  <div className="row-wrap">
                    <span
                      className="swatch-dot"
                      style={{
                        backgroundColor: scan.detected_hair_color_hex || DEFAULT_HAIR_HEX,
                      }}
                      aria-hidden="true"
                    />
                    <strong>
                      {scan.measured_length_cm != null
                        ? `${scan.measured_length_cm} cm`
                        : "Unmeasured"}{" "}
                      · {formatTexture(scan.detected_hair_type)}
                    </strong>
                    <span className="badge badge--neutral">
                      {scan.detected_face_shape || "Oval"} face
                    </span>
                  </div>
                  <span className="text-xs text-muted">
                    {new Date(scan.created_at).toLocaleDateString()} ·{" "}
                    {Object.keys(scan.image_paths_json || {}).length} angle image(s) · calibration:{" "}
                    {formatCalibration(scan.calibration_method)}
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
