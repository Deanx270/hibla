# hibla

**hibla** (formal research title: **Hibla**) is an AI-based hair analysis, concern-aware haircut recommendation, 3D style visualization, hair donation readiness prediction, and hair clipping waste estimation platform built as a software-only Progressive Web App (PWA).

- **Institution & Course:** Technological University of the Philippines – Taguig (TUP-Taguig), BSIT 3rd Year — Group 9 (System Integration and Architecture 2, Prof. Pops V. Madriaga)
- **Sustainability Alignment:** UN SDG 12 (*Responsible Consumption and Production*)
- **System Footprint:** 100% software-only (smartphone/webcam + browser + cloud APIs; no custom hardware)

> **Candidate Research Titles (Group Poll Active)**
> 1. *Hibla: Hair Clipping Waste and Growth-Based Donation Readiness Prediction Using Multi-Angle Vision and Ensemble Regression*
> 2. *Hibla: Machine Learning for Hair Clipping Waste and Donation Readiness Prediction With 3D Style Recommendation*

---

## Core System Modules

1. **Module 1 — Hair Clipping Waste Prediction**
   - Tabular regression (**Random Forest**, **XGBoost**, and a **Linear/Ridge** baseline) predicting expected clipping waste in **grams** per haircut from pre-cut hair length, density/thickness, texture, cut type, planned removal length, and client haircut history.
   - Records expected vs. actual weighed clippings after salon/trim visits to track diverted organic waste and prediction error.
2. **Module 2 — Donation Readiness, Selling Report & Growth Timing Prediction**
   - Evaluates initial length and condition compatibility against partner donation rules (**Hair for Hope Philippines**: 14+ inches, 9 quality-passed bundles = 1 cancer wig; **Strand Up for Cancer**: 10+ inches; or custom thresholds) and optionally generates a hair length and condition report for hair selling.
   - Estimates **months remaining** to reach the target donation length via a personalized longitudinal growth-rate estimator initialized with clinical priors (~1.2–1.4 cm/month) and updated across follow-up visits.
3. **Module 3 — Multi-Angle Hair Concern & Attribute Detection**
   - Uses 4-angle client photos (`front`, `back`, `left`, `right`) plus reference-card / tape-measure length confirmation and an optional close-up hair-ends photo.
   - Runs **MediaPipe** (`@mediapipe/tasks-vision`: hair segmentation + face landmarks) and an INT8-quantized **MobileNetV2** CNN via `onnxruntime-web` directly in the browser to extract hair mask/color, face shape, hair type, and visible hair/scalp condition scores.
4. **Module 4 — Concern-Aware Style Ranking & 3D Visualization**
   - Ranks haircut recommendations by how effectively each cut addresses detected concerns and long-term maintenance goals alongside face shape, current length, and optional donation intent.
   - Renders an interactive **Three.js** 3D viewer pairing offline **Hunyuan3D-2mv / SF3D** client head scans (`.glb`) with modular, Draco-compressed 3D haircut `.glb` templates auto-tinted to the client's detected hair color.

---

## 100% Free Deployment Stack

| Layer | Technology | Hosting / Runtime (Free Tier) |
| :--- | :--- | :--- |
| **Frontend & Mobile PWA** | Vite + React + Three.js (`GLTFLoader`) | **Cloudflare Pages** (free HTTPS, unlimited static bandwidth) |
| **In-Browser Vision ML** | `@mediapipe/tasks-vision` + `onnxruntime-web` (INT8 MobileNetV2) | Runs on client device GPU/WASM (0 MB backend server RAM) |
| **Backend API & Tabular ML** | Python FastAPI + RF/XGBoost (`.joblib`) + Growth & Ranker services | **Render Free Tier** (512 MB RAM, 750 free hrs/mo, single service) |
| **Database, Auth & Storage** | PostgreSQL, Email/Password Auth, Private Image & `.glb` Buckets | **Supabase Free Tier** (500 MB DB, 1 GB private object storage) |
| **Keep-Alive Automation** | **Cloudflare Workers Cron Triggers** *(primary; commercial use allowed, 100k req/day, 3 cron triggers)* | Pings Render `/health` every 10 min and Supabase DB `/health/db` twice weekly *(alternatives: `cron-job.org` or UptimeRobot for non-commercial student demos)* |
| **Training & 3D Scan Gen** | Python ML + `Hunyuan3D-2mv` / `SF3D` | **Google Colab Free T4** (16 GB VRAM) |

---

## Repository Structure

```text
<repo-root>/
├── README.md                     # Project overview, deployment stack, and roadmap
├── SECURITY.md                   # Public-repo zero-secrets & participant privacy rules
├── .gitignore                    # Blocks .env*, secrets, raw photos, DBs, model binaries
├── .env.example                  # Placeholder environment variable keys only
├── docs/
│   ├── architecture.md           # Full 4-module design, data flow, DB schema & keep-alive
│   ├── data-collection-guide.md  # 2-subject (1M, 1F) protocol & physics synthetic spec
│   └── evaluation-plan.md        # Male/female benchmarks (Kaggle, HF, real subjects)
├── data/
│   ├── schemas/                  # JSON schemas & anonymized synthetic CSV fixture
│   └── raw/                      # GITIGNORED — never commit real volunteer photos
├── frontend/                     # Vite + React + Three.js PWA
├── backend/                      # FastAPI API, auth, business logic, tabular inference
├── ml/                           # Colab training notebooks, scripts, exported artifacts
└── infra/
    └── keepalive-worker/         # Cloudflare Worker cron keep-alive script
```

---

## Security & Public-Repo Notice

This is a **public repository**. Real participant photos, personal information, database files, `.env` files, and API credentials must **never** be committed. See [`SECURITY.md`](SECURITY.md) for the mandatory pre-commit checklist and anonymization rules (`subject_m01`, `subject_f01`).

---

## Build Roadmap (One-Term Schedule)

- **Phase 0 (Week 1):** Repo scaffolding, security controls, architecture & evaluation docs, and Day-1 data collection start (`subject_m01`, `subject_f01`).
- **Phase 1 (Weeks 2–3):** FastAPI skeleton, Supabase Auth/Postgres/Private Storage schema, and scan/visit logging endpoints.
- **Phase 2 (Weeks 4–5):** Module 1 (Waste Regression RF/XGBoost + Ridge baseline) & Module 2 (Donation rules + Growth timing estimator).
- **Phase 3 (Weeks 6–7):** Module 3 (Browser MediaPipe + Colab-trained INT8 MobileNetV2 ONNX) & Kaggle/Hugging Face male-vs-female benchmarking.
- **Phase 4 (Weeks 8–9):** Module 4 (Concern-aware style ranker + Three.js viewer + Colab Hunyuan3D-2mv/SF3D `.glb` pipeline).
- **Phase 5 (Weeks 10–12):** SDG 12 & growth analytics dashboard, longitudinal evaluation on both subjects, keep-alive deployment, and final security audit.
