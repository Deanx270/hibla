# Evaluation & Benchmarking Plan (`hibla`)

This document specifies how each of `hibla`'s four modules is evaluated for our BSIT 3rd-year thesis proposal and final defense, explicitly separating **public benchmark comparisons (male vs. female splits)** from **real-world validation on our two subjects (`subject_m01`, `subject_f01`)**.

---

## 1. Module 1 — Hair Clipping Waste Prediction

- **Models Compared:**
  - `hibla` **XGBoost Regressor**
  - `hibla` **Random Forest Regressor**
  - **Linear / Ridge Regression** (simple interpretable baseline)
  - **Published Literature Heuristic** (fixed ~15–50 g/cut salon average)
- **Datasets & Splits:**
  - *Training / Internal Benchmark:* 5-fold cross-validation on the physics-grounded synthetic dataset (`500–1,000` records; `is_synthetic = true`), stratified across `cut_type` and `sex` (`male` vs. `female`).
  - *Real-World Holdout Validation:* Untouched weighed haircuts/trims from `subject_m01` (male) and `subject_f01` (female) (`is_synthetic = false`). Real rows are **never** leaked into synthetic training.
- **Metrics:**
  - Mean Absolute Error (**MAE**, grams)
  - Root Mean Squared Error (**RMSE**, grams)
  - Coefficient of Determination (**$R^2$**) on cross-validation
  - Per-cut absolute error (`|predicted_weight_g - actual_weight_g|`) reported individually for `subject_m01` and `subject_f01`.

---

## 2. Module 2 — Donation Timing & Longitudinal Growth Prediction

- **Scope & Targets:**
  - Eligibility decision accuracy against documented partner criteria:
    - **Hair for Hope Philippines:** `>= 14.0 inches` (tracking progress toward 9 quality-passed bundles = 1 cancer wig)
    - **Strand Up for Cancer:** `>= 10.0 inches`
    - **Hair Selling Report:** accurate length (cm/in) and condition summary formatting
  - Months-to-target forecasting via personalized linear/Ridge growth slope initialized at the Asian scalp hair prior ($1.2\text{–}1.4\text{ cm/month}$).
- **Datasets & Splits:**
  - *Real Longitudinal Tracking:* Biweekly tape measurements for `subject_m01` and `subject_f01` across the semester (`>= 6` timepoints per subject). Use earlier visits (e.g., Weeks 0–6) to forecast later visits (Weeks 8–12).
  - *Synthetic Edge-Case Unit Tests:* Simulated scenarios (slow growth `0.9 cm/mo`, fast growth `1.5 cm/mo`, intermediate trim removal `-2.5 cm`) to verify edge-case robustness without claiming them as real human data.
- **Metrics:**
  - Length forecast **MAE (cm)** at +4 and +8 week horizons
  - Estimated **months-remaining stability** across consecutive visits
  - 100% deterministic unit-test pass rate on eligibility threshold boundaries (`9.9"` vs `10.0"`, `13.9"` vs `14.0"`).

---

## 3. Module 3 — Hair Concern & Attribute Detection (Male vs. Female Comparison)

### Verified Public Datasets & Baselines
We benchmark our lightweight client-side vision pipeline (**MediaPipe + INT8 MobileNetV2 ONNX**) against established **Kaggle datasets** and **Hugging Face pretrained models**, disaggregated across **Male** and **Female** evaluation subsets as well as our two subjects' 4-angle scans:

| Subtask | Public Dataset (Kaggle / HF) | Baseline Model Compared Against | Metrics |
| :--- | :--- | :--- | :--- |
| **Hair Type / Texture** | Kaggle *Hair Type Dataset / Hair Type Classification* (Straight, Wavy, Curly, Kinky) | Hugging Face `dima806/hair_type_image_detection` (ViT) vs. `hibla` MobileNetV2 (FP32 & INT8 ONNX) | Accuracy, Macro-F1, Inference Latency (ms), Model Size (MB) |
| **Face Shape** | Kaggle *Face Shape Dataset* (Heart, Oblong, Round, Square, Oval) | Hugging Face `fahd9999/face_shape_classification` (EfficientNetB4) & `manii576/face-shape-classifier` (MobileNetV2) vs. `hibla` MediaPipe Face Landmarker heuristic/classifier | Accuracy, Macro-F1 (Male vs. Female splits) |
| **Hair Segmentation** | Kaggle *Hair Detection & Segmentation Dataset* / HF `UniqueData/hair-detection-and-segmentation` | Hugging Face `AlgomCorp/hair-segmentation-unet` / `winston1214/scalpvision_hair_segmentation` vs. MediaPipe `hair_segmenter.tflite` | IoU (Intersection over Union), Dice Score, Client FPS |
| **Hair / Scalp Concerns** | Kaggle *Hair Diseases* & *Hair and Scalp Disease Dataset* (plus *Hair Loss in Men Segmentation Dataset* for male-pattern checks) | Fine-tuned MobileNetV2 (FP32 vs. INT8 quantized ONNX export) + case-study validation on `subject_m01` & `subject_f01` | Accuracy, Macro-F1, Precision/Recall per class |

### Honest Scope Note on Split Ends
Dedicated, publicly labeled **split-ends-only** image datasets are scarce on Kaggle/Hugging Face, and full-head 4-angle photos rarely capture single-strand tip splitting reliably. Therefore:
1. Automated CNN concern training uses **real public Kaggle hair/scalp condition classes** (never AI-generated fake split-end images).
2. Split-end detection is handled cleanly through a **structured client self-check + exploratory close-up hair-ends view**, while reserving a dedicated labeled close-up split-ends dataset for future Capstone expansion.

---

## 4. Module 4 — Concern-Aware Style Ranking & 3D Visualization

- **Style Ranking Verification:**
  - Deterministic scenario checks matching our three core user workflows:
    - *Scenario 1 (Long Hair + Visible Split Ends):* Verifies that cuts removing damaged ends rank higher than purely cosmetic length-preserving cuts.
    - *Scenario 2 (Healthy Long Hair + Optional Donation/Selling):* Verifies length-preserving cuts and accurate donation/selling reports rank cleanly.
    - *Scenario 3 (Growing Hair for Cancer Donation):* Verifies aggressive length-reducing cuts are penalized unless severe damage requires intervention.
- **3D Viewer & Mobile PWA Checks:**
  - **Hunyuan3D-2mv / SF3D** `.glb` asset generation verified on Google Colab free-tier T4 (16 GB VRAM) without OOM.
  - All modular haircut `.glb` templates Draco-compressed to **< 2 MB each**.
  - Mobile browser smoke tests (Android Chrome & iOS Safari): measure 3D render frame rate (target $\ge 30\text{ FPS}$), MediaPipe + ONNX cold/warm inference time (target $< 500\text{ ms}$ per scan), and end-to-end API response time after Render warm-up.
