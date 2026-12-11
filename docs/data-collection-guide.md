# Data Collection & Synthetic Modeling Guide (`hibla`)

This guide defines the standardized protocol for collecting real longitudinal and haircut-weight data from the project's **two primary subjects (`subject_m01` and `subject_f01`)**, along with the physics-grounded synthetic dataset rules for Module 1.

The initial evaluation is designed to operate independently using these two longitudinal subjects without requiring an external salon partner; broader multi-salon cohort collection is scoped for future expansion.

---

## 1. Subjects & Privacy Rules

| Anonymized ID | Profile | Role in Study | Storage Location |
| :--- | :--- | :--- | :--- |
| `subject_m01` | Male group member | Longitudinal growth + haircut clipping validation | Local gitignored `data/raw/subject_m01/` & private Supabase bucket |
| `subject_f01` | Female group member | Longitudinal growth + donation readiness + clipping/trim validation | Local gitignored `data/raw/subject_f01/` & private Supabase bucket |

- **Strict Anonymization:** Never store real names, student numbers, or identifiable facial photos inside this public GitHub repository. All CSVs, notebooks, and reports must reference `subject_m01` and `subject_f01` only.
- **No Raw Images in Git:** Store captured photos strictly under `data/raw/` (excluded by `.gitignore`) or in authenticated private Supabase Storage buckets.

---

## 2. Standardized 4-Angle Photo Capture SOP (Biweekly / Per Visit)

Capture photos every **2 weeks** and immediately **before and after** any trim or haircut:

1. **Angles Required (4 + 1 optional):**
   - `front`: Facing straight at the camera, hair combed down naturally.
   - `back`: Direct rear view showing full silhouette and end length.
   - `left`: 90-degree left profile.
   - `right`: 90-degree right profile.
   - `closeup_ends` *(optional)*: Close-up of hair tips spread lightly over plain contrasting paper (white paper for dark hair, dark card for light hair) to support exploratory split-end inspection.
2. **Environment & Framing:**
   - Stand ~1.0–1.5 meters from a **plain, solid neutral wall** in bright, even indoor or diffused daylight (avoid harsh overhead shadows or backlighting).
   - Keep hair **dry and untied** (no clips, headbands, or damp clumps).
3. **Scale Reference for Pixel-to-Inch Calibration:**
   - Hold a **standard reference card** (e.g., blank ISO/ID-sized card, 8.56 cm × 5.40 cm, or a short metric ruler) flat at shoulder/collarbone plane in at least the `front` and `back` frames so pixel distance can be converted to centimeters/inches.

---

## 3. Biweekly Longitudinal Tape-Measurement SOP (Module 2)

Every **2 weeks** (alongside the 4-angle photo scan), record ground-truth measurements in centimeters and inches (`1 inch = 2.54 cm`):

1. **Zones Measured:**
   - **Crown-to-tip length (`cm`):** From crown/parting down along the longest back layer.
   - **Nape-to-tip length (`cm`):** From hairline at the back of the neck to the longest strand tip.
   - **Side/temple length (`cm`):** Particularly useful for shorter male cuts (`subject_m01`) where crown/side fades differ.
2. **Fields Logged:**
   - `measurement_id`, `subject_id`, `visit_date`, `length_cm`, `length_inches`, `calibration_method` (`tape_measure` | `reference_card` | `both`), `condition_notes` (`healthy` | `dry` | `minor_split_ends` | `severe_split_ends` | `scalp_concern`), `trim_removed_cm`, `target_program`, `target_length_inches`, `predicted_months_remaining`.
   - Schema definition: `data/schemas/longitudinal_growth_schema.json`.

---

## 4. Dry Clipping Weighing SOP (Module 1 Ground Truth)

Whenever either subject receives a trim or haircut:

1. **Pre-Cut Log:** Record `pre_cut_length_cm`, `hair_density_level` (`low` | `medium` | `high` — optionally measured via ponytail circumference at nape in cm for longer hair), `hair_texture` (`straight` | `wavy` | `curly` | `kinky`), `cut_type` (`trim` | `layered` | `bob` | `fade` | `taper` | `full_cut`), and `length_removed_cm`.
2. **Pre-Cut Model Inference:** Run `hibla` Module 1 to record `predicted_weight_g` **before** cutting.
3. **Collection & Weighing:**
   - Ensure the haircut is performed **dry** (or allow clippings to air-dry completely before weighing, since water weight inflates mass).
   - Sweep clippings cleanly onto a tared sheet of paper on a **digital kitchen/gram scale** (0.1 g or 1 g resolution), excluding non-hair debris.
   - Record `actual_weight_g` and mark `is_synthetic = false`.
   - Schema definition: `data/schemas/haircut_waste_schema.json`.

---

## 5. Physics-Grounded Synthetic Dataset Spec (Module 1 Training)

Because 2 real subjects over one semester produce too few haircut events to train Random Forest or XGBoost directly without overfitting, Module 1 is trained on **500–1,000 physics-grounded simulated haircut records** (`is_synthetic = true`) and evaluated separately against untouched real weighed haircuts (`is_synthetic = false`).

**Important Rule:** Never ask an LLM to invent arbitrary numbers, and never mix real validation rows into synthetic training folds.

### Physical Estimation Model
Model clipped hair mass $M_{\text{dry}}$ (grams) from published trichology constants:
- **Keratin density ($\rho$):** $\approx 1.32\text{ g/cm}^3$ (literature range $1.30\text{–}1.35\text{ g/cm}^3$)
- **Asian hair fiber diameter ($d$):** $70\text{–}100\,\mu\text{m}$ ($0.007\text{–}0.010\text{ cm}$), cross-sectional area $A = \pi (d/2)^2$
- **Scalp follicle density ($n_f$):** $150\text{–}180\text{ hairs/cm}^2$ over effective cuttable scalp area $S_{\text{cut}}$ (modulated by `hair_density_level` and `cut_type` coverage fraction $f_{\text{cut}}$)
- **Removed length ($\Delta L$):** `length_removed_cm` (adjusted for layering/fade taper factor $\kappa_{\text{cut}}$)

$$M_{\text{dry}} = \rho \cdot (n_f \cdot S_{\text{cut}} \cdot f_{\text{cut}}) \cdot \pi \left(\frac{d}{2}\right)^2 \cdot (\Delta L \cdot \kappa_{\text{cut}}) + \varepsilon$$

- **Sanity Bounds:** Calibrate simulated cut distributions against published salon waste literature averages (**~15–50 g per typical haircut**, lower for light trims of 3–10 g, higher for major donation chops of 60–150+ g).
- **Realistic Variance:** Inject bounded stochastic variance ($\varepsilon$) across fiber diameter, scalp density, and cut taper so tree ensembles learn realistic uncertainty rather than a deterministic formula.
