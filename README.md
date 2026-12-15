# hibla

> **Hibla: Machine Learning for Hair Clipping Waste and Donation Readiness Prediction With 3D Style Recommendation**

**hibla** is an AI-based hair analysis, concern-aware haircut recommendation, 3D style visualization, hair donation readiness prediction, and hair clipping waste estimation platform built as a software-only Progressive Web App (PWA).

- **Sustainability Alignment:** UN SDG 12 (*Responsible Consumption and Production*)
- **System Footprint:** 100% software-only (smartphone/webcam + browser + cloud APIs; no custom hardware)

---

## Quick Start

See [`docs/startup-guide.md`](docs/startup-guide.md) for cross-platform environment setup, one-time install commands, and terminal instructions to run the FastAPI backend (`localhost:8000`) and Vite PWA frontend (`localhost:5173`) locally.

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
├── docs/
│   ├── architecture.md           # Full 4-module design, data flow, DB schema & keep-alive
│   ├── data-collection-guide.md  # 2-subject (1M, 1F) protocol & physics synthetic spec
│   ├── deployment-guide.md       # Step-by-step free Render, Cloudflare & keep-alive setup
│   ├── evaluation-plan.md        # Male/female benchmarks (Kaggle, HF, real subjects)
│   ├── startup-guide.md          # Cross-platform local setup & two-terminal dev commands
│   └── supabase-setup.md         # Live Supabase Auth, PostgreSQL & private Storage guide
├── data/
│   ├── schemas/                  # JSON schemas & anonymized synthetic CSV fixture
│   └── raw/                      # GITIGNORED — never commit real volunteer photos
├── frontend/                     # Vite + React + Three.js PWA
├── backend/                      # FastAPI API, auth, business logic, tabular inference
├── ml/                           # Colab training notebooks, scripts, exported artifacts
├── infra/
│   └── keepalive-worker/         # Cloudflare Worker cron keep-alive script & unit tests
├── .github/workflows/ci.yml      # Automated backend, frontend, worker & hygiene CI
└── render.yaml                   # Render Free Tier blueprint for FastAPI API
```

---

## Security & Public-Repo Notice

This is a **public repository**. Real participant photos, personal information, database files, `.env` files, and API credentials must **never** be committed. See [`SECURITY.md`](SECURITY.md) for the mandatory pre-commit checklist and anonymization rules (`subject_m01`, `subject_f01`).

---

## Implementation Roadmap

- [x] **Phase 0:** Repository scaffolding, security controls, architecture & evaluation specs, and longitudinal baseline data setup.
- [x] **Phase 1:** FastAPI core backend, Supabase Auth/PostgreSQL/Private Storage schema, and scan/visit logging endpoints.
- [x] **Phase 2:** Module 1 (Waste Regression RF/XGBoost + Ridge baseline) & Module 2 (Donation eligibility, selling report, and longitudinal growth estimator).
- [x] **Phase 3:** Colab notebooks for INT8 MobileNetV2 ONNX (`03`), Hunyuan3D-2mv/SF3D (`04`), and Kaggle/Hugging Face male-vs-female benchmarking (`05`), plus browser MediaPipe & ONNX pipelines.
- [x] **Phase 4:** Module 4 (Concern-aware style ranker + Three.js 3D viewer) & mobile-first Vite/React PWA frontend.
- [x] **Phase 5 (Tooling Ready):** SDG 12 & growth analytics dashboard, Render + Cloudflare Pages configs, Cloudflare Workers keep-alive automation, GitHub Actions CI, and deployment guide (`docs/deployment-guide.md`).
- [ ] **Remaining Field & Cloud Milestones:** Collect baseline & follow-up photos/weights from `subject_m01` and `subject_f01`, run Colab Notebooks `03`–`05` on real captures, and publish Render + Cloudflare Pages + Workers live.
