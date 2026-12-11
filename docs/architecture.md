# System Architecture Specification (`hibla`)

> **Research Title:** *Hibla: Machine Learning for Hair Clipping Waste and Donation Readiness Prediction With 3D Style Recommendation*

This document is the authoritative technical architecture for **hibla**.

---

## 1. Architectural Principles & Design Revisions

1. **Client-Side Vision Offload (Fitting Render's 512 MB RAM Free Tier):**
   - Loading PyTorch and MediaPipe inside a 512 MB Render free web service causes Out-Of-Memory (OOM) crashes, and Hugging Face Spaces now gates new custom CPU Docker Spaces behind a paid plan.
   - **Solution:** Run **MediaPipe** (`@mediapipe/tasks-vision`: `hair_segmenter.tflite` ~780 KB + Face Landmarker) and an INT8-quantized **MobileNetV2** CNN (~3.5 MB via `onnxruntime-web`) directly in the user's browser (WebGPU/WASM). The FastAPI backend handles only lightweight tabular ML (`scikit-learn` Random Forest, `xgboost`, linear growth fitting), business rules, auth validation, and PostgreSQL persistence—staying comfortably below ~150 MB RAM.
2. **Mobile Delivery via Progressive Web App (PWA):**
   - A React + Vite PWA runs over HTTPS on **Cloudflare Pages** (unlimited static asset bandwidth for `.glb` meshes, `.onnx` weights, and WASM bundles), installs to Android/iOS home screens, accesses mobile cameras for 4-angle scanning, and avoids app-store review delays and fees.
3. **Replacing `HairNet` & `Neural HDHair` With Hybrid 3D Visualization:**
   - **Why replaced:** `HairNet` (2018) and `Neural HDHair` (CVPR 2022) rely on outdated dependencies (Python 3.8 / PyTorch 1.8.1 / CUDA 11.1), omit parts of their rendering pipeline, output raw strand curves instead of browser-ready `.glb` meshes, and only reconstruct the *existing* hairstyle—unable to preview newly recommended cuts.
   - **Modern Replacement (Colab T4 16 GB VRAM + Three.js):**
     - *Current-Hair 3D Bust Scan:* Offline batch generation in Google Colab T4 using **Hunyuan3D-2mv** (native multi-view `front`, `left`, `back` → textured `.glb`; ~5–6 GB shape-only, ~12–16 GB shape + paint with sequential `torch.cuda.empty_cache()` offloading) or **Stable Fast 3D (`SF3D`) / `SPAR3D`** (~6–7 GB VRAM) as a fast fallback. Exported `.glb` files are stored in private Supabase Storage.
     - *Interactive Haircut Preview:* 8–12 lightweight, Draco-compressed modular 3D haircut `.glb` templates (male & female categories matching the recommender) rendered in Three.js (`GLTFLoader`) and dynamically tinted to the client's dominant hair color sampled from the MediaPipe hair mask.
4. **2-Subject Longitudinal Data + Physics-Grounded Synthetic Training:**
   - Primary real-world validation uses two anonymized longitudinal subjects (`subject_m01` male, `subject_f01` female); broader multi-salon recruitment is planned for future expansion.
   - **No LLM-hallucinated data or fake split-end images** are ever used for training or evaluation. Tabular waste regression augments limited real cuts with a **physics-grounded simulation** derived from published trichology constants ($\rho \approx 1.32\text{ g/cm}^3$ keratin density, $70\text{–}100\,\mu\text{m}$ Asian hair diameter, $150\text{–}180\text{ hairs/cm}^2$ follicle density, and 15–50 g/cut salon waste literature), while reserving real weighed clippings from `subject_m01` and `subject_f01` strictly for untouched ground-truth validation.

---

## 2. Four-Module Architecture

### Module 1 — Hair Clipping Waste Prediction (`backend/app/ml/waste_predictor.py`)
- **Models:** Random Forest Regressor, XGBoost Regressor, and Linear/Ridge Regression baseline trained in `ml/notebooks/01_waste_regression_rf_xgb.ipynb`.
- **Features:** `pre_cut_length_cm`, `hair_density_level`, `hair_texture`, `cut_type`, `length_removed_cm`, `wet_or_dry`, and historical client removal average (when prior visits exist).
- **Target:** Predicted dry hair clipping mass in **grams** (`predicted_weight_g`), logged alongside actual weighed clippings (`actual_weight_g`) after the haircut.

### Module 2 — Donation Readiness, Selling Report & Growth Timing (`backend/app/services/donation_service.py`)
- **Eligibility Engine:**
  - **Hair for Hope Philippines:** `>= 14.0 inches` minimum length, noting **9 quality-passed bundles = 1 cancer wig** and non-damaged condition criteria.
  - **Strand Up for Cancer:** `>= 10.0 inches` minimum length + condition readiness check.
  - **Custom Organization:** User-defined length threshold.
  - **Optional Hair Selling Mode:** Outputs an objective hair length (cm/inches), texture, and visible condition summary report instead of donation routing.
- **Growth Timing Predictor:**
  - Personalized linear/Ridge growth slope $\hat{r}_i$ (cm/month) initialized at the clinical Asian scalp hair prior ($1.3\text{ cm/month}$; published range $1.2\text{–}1.4\text{ cm/month}$) and updated via Bayesian/weighted regression as biweekly measurements accumulate.
  - Accounts for planned maintenance trim intervals (`trim_removed_cm`) when projecting **months remaining** to reach target length.

### Module 3 — Multi-Angle Hair Concern & Attribute Detection (`frontend/src/ml/` + `ml/notebooks/03_hair_concern_mobilenetv2.ipynb`)
- **Browser Vision Pipeline:**
  1. Client uploads or captures 4-angle photos (`front`, `back`, `left`, `right`) [+ optional close-up ends photo].
  2. `@mediapipe/tasks-vision` computes hair segmentation mask (and dominant hair color RGB) plus 2D/3D face landmarks to classify face shape (`Oval`, `Round`, `Square`, `Heart`, `Oblong`).
  3. Scale calibration estimates length in cm/inches using a reference object (standard ID/credit card held at shoulder plane) with mandatory manual tape-measure confirmation override before saving donation eligibility.
  4. `onnxruntime-web` runs INT8-quantized **MobileNetV2** trained on public Kaggle hair/scalp datasets to predict hair type (`Straight`, `Wavy`, `Curly`, `Kinky`) and visible hair/scalp condition indicators, supplemented by a structured split-end self-check + close-up exploratory score.

### Module 4 — Concern-Aware Style Ranking & 3D Viewer (`backend/app/services/recommender.py` + `frontend/src/viewer/`)
- **Transparent Weighted Ranker:** Scores candidate hairstyles across four criteria:
  1. **Concern Resolution Score (highest weight):** Prioritizes cuts that remove visible damage/split ends and match realistic upkeep over purely cosmetic changes.
  2. **Face Shape & Texture Compatibility:** Matches silhouette proportions to MediaPipe face shape and hair texture.
  3. **Length & Maintenance Fit:** Respects minimum retention constraints.
  4. **Donation / Growth Alignment (if opted in):** Penalizes aggressive cuts that delay a donation goal unless strictly required to clear severe damage.
- **Three.js 3D Viewer:** Loads either the client's offline-generated `.glb` bust scan or a clean base head bust with swappable `.glb` haircut templates matching the ranked list, tinted to the MediaPipe hair color.

---

## 3. End-to-End Data Flow

```text
[Mobile / Desktop PWA (Cloudflare Pages)]
  1. User signs in via Supabase Auth (JWT)
  2. Uploads 4-angle photos (+ reference scale / manual length + preferences)
  3. Browser runs MediaPipe (hair mask, color, face shape) + INT8 MobileNetV2 ONNX
  4. Browser uploads photos directly to PRIVATE Supabase Bucket (signed URL)
  5. Browser sends extracted attributes + storage paths + JWT to FastAPI
        │
        ▼
[FastAPI Backend (Render Free Tier — 512 MB RAM)]
  6. Verifies Supabase JWT & validates input payload
  7. Calls Module 4 Ranker -> returns top-N concern-first haircut recommendations + 3D template IDs
  8. Calls Module 2 Donation Service -> eligibility (HFH 14" / SUFC 10" / Selling Report) + months remaining
  9. Calls Module 1 Waste Predictor -> expected clipping weight (g) per recommended cut
 10. Persists Scan, Predictions & Schedule in Supabase PostgreSQL
        │
        ▼
[Post-Haircut Visit Loop & Offline Colab Jobs]
 11. Client/stylist logs chosen cut + actual weighed dry clippings (g) + post-cut length
 12. Analytics endpoint updates SDG 12 waste-diversion KPIs & expected-vs-actual MAE
 13. Offline Colab T4 notebook pulls authorized scan refs -> generates Hunyuan3D-2mv/SF3D .glb -> stores in Supabase
```

---

## 4. Database Schema Overview (Supabase PostgreSQL)

All tables enforce Row Level Security (RLS) keyed to authenticated `user_id`:
- `profiles`: `id (uuid, PK)`, `anonymized_code` (e.g., `subject_m01`, `subject_f01`), `sex`, `created_at`
- `hair_scans`: `id`, `user_id`, `image_paths_json` (private storage keys for front/back/left/right/closeup), `scan_glb_path`, `detected_face_shape`, `detected_hair_type`, `detected_hair_color_hex`, `concern_scores_json`, `calibration_method`, `measured_length_cm`, `created_at`
- `length_measurements`: `id`, `user_id`, `scan_id`, `visit_date`, `length_cm`, `length_inches`, `condition_notes`, `trim_removed_cm`
- `donation_plans`: `id`, `user_id`, `mode` (`donation` | `selling` | `none`), `organization` (`hair_for_hope_ph` | `strand_up_for_cancer` | `custom`), `target_length_inches`, `is_eligible`, `predicted_months_remaining`, `consent_acknowledged`, `updated_at`
- `visits`: `id`, `user_id`, `scan_id`, `chosen_cut_type`, `length_removed_cm`, `predicted_weight_g`, `actual_weight_g`, `visit_date`, `notes`
- `ml_evaluations`: `id`, `module_name`, `model_version`, `dataset_split`, `metrics_json` (`MAE`, `RMSE`, `R2`, `F1`, `IoU`), `evaluated_at`

---

## 5. Free-Tier Keep-Alive Strategy (`infra/keepalive-worker/`)

Render spins down free web services after **15 minutes** of no inbound HTTP traffic (with ~30–60s cold starts), while Supabase pauses free PostgreSQL projects after **7 days** of zero SQL queries.

- **Primary Keep-Alive: Cloudflare Workers Cron Triggers (Free Tier)**
  - Runs on the same Cloudflare account hosting the PWA, explicitly **permits commercial and production use** on the free tier, provides **100,000 requests/day** (10 ms CPU/request), and allows up to **3 Cron Triggers** per Worker.
  - **Schedule 1 (`*/10 * * * *`):** `GET <RENDER_HEALTH_URL>` → lightweight `/health` returning `{"status": "ok"}` (no DB call) to keep the **single** Render web service warm within the 750 free monthly instance hours (a 31-day month = 744 hours).
  - **Schedule 2 (`0 3 * * 1,4`):** `GET <SUPABASE_DB_HEALTH_URL>` with header `X-Health-Token: <HEALTH_PING_TOKEN>` → executes a `SELECT 1` query twice per week to prevent Supabase's 7-day pause.
- **Secondary Alternatives (if preferred):** `cron-job.org` (zero-code, donation-funded, no commercial ban, no SLA; never place tokens in URLs) or UptimeRobot (acceptable strictly for non-commercial student testing due to ToS limits).
- **Graceful UX Fallback:** The PWA shows a friendly *"Waking up API server…"* banner if a stateless Render container restarts mid-session.

---

## 6. Public-Repository Security Controls

- Zero secrets or local host paths in Git; `.env*` and raw data directories blocked by `.gitignore`.
- Private Supabase Storage buckets accessed via short-lived signed URLs; no public directory listing of user hair photos or 3D scans.
- `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_JWT_SECRET` confined strictly to Render environment variables.
- All user data routes and management analytics protected by Supabase JWT authentication.
