# Security & Privacy Policy (`hibla`)

This repository is **public**. Every contributor must treat all code, documentation, commit messages, and sample fixtures as publicly readable by anyone on the internet.

## 1. Zero-Secrets Policy
- **Never commit secrets:** API keys, database connection strings, JWT signing secrets, Supabase service-role keys, OAuth tokens, passwords, or `.env` files must never enter Git history.
- **Environment variables only:** All credentials and environment-specific URLs must be read from environment variables at runtime (`.env` locally, host secret managers in production on Cloudflare Pages, Cloudflare Workers, Render, and Supabase).
- **Safe templates:** `.env.example` contains variable names and non-sensitive local defaults only (`http://localhost:8000`, `http://localhost:5173`, `development`). Never paste real project URLs, project refs, or tokens into `.env.example`.
- **`.gitignore` enforcement:** `.env`, `.env.*` (except `!.env.example`), `*.pem`, `*.key`, `*.p12`, `*serviceAccount*.json`, `*credentials*.json`, `secrets/`, local SQLite databases, and large model artifacts are excluded by `.gitignore`.

## 2. Participant Privacy & Anonymization
- **No raw photos or PII in Git:** Multi-angle photos (`front`, `back`, `left`, `right`), close-up hair-end photos, real names, emails, or identifiable participant metadata must **never** be committed to the repository.
- **Local vs. cloud storage:** Raw research photos stay strictly in local gitignored `data/raw/` during offline experiments or inside **private Supabase Storage buckets** accessed exclusively via short-lived, authenticated signed URLs.
- **Anonymized subject IDs:** All notebooks, schemas, evaluations, and documentation must reference participants solely by anonymized identifiers (`subject_m01`, `subject_f01`).

## 3. Application Access Controls
- **Authentication required:** User profiles, photo uploads, longitudinal length logs, haircut clipping records, donation/selling reports, consent records, and management/evaluation analytics sit behind authenticated routes (Supabase Auth / JWT verification).
- **Least-privilege separation:** Only public anon keys (`VITE_SUPABASE_ANON_KEY`) are exposed to browser clients under strict Row Level Security (RLS); `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_JWT_SECRET` stay strictly server-side on FastAPI.
- **Keep-alive endpoint hygiene:** Any database keep-alive endpoint (`/health/db`) returns minimal status metadata (`{"status": "ok"}`) and validates `HEALTH_PING_TOKEN` via header rather than exposing sensitive query details or credentials in URLs.

## 4. Pre-Commit Verification Checklist
Before staging and pushing any commit:
1. Run `git status` and verify no `.env*` (other than `.env.example`), `data/raw/`, `uploads/`, `.sqlite`/`.db`, or private key files appear as untracked/staged.
2. Inspect `git diff --cached` line by line for accidental tokens, local machine paths, emails, or participant identifiers.
3. Optionally run `gitleaks detect --staged` (or `gitleaks protect --staged`) if `gitleaks` is installed locally before pushing.
4. If a secret is ever committed, **revoke and rotate the credential immediately** and rewrite/purge history before assuming the repo is safe.
