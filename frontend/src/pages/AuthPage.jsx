import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import HiblaLogo from "../components/HiblaLogo";
import { Button, StatusBanner, TextInput } from "../components/ui";

export default function AuthPage({
  supabaseConfigured,
  onSignIn,
  onSignUp,
  onEnterDemo,
}) {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!supabaseConfigured) {
      setBanner({
        tone: "warning",
        text: "Supabase environment variables are not configured in this build. Use Local Preview below.",
      });
      return;
    }

    setLoading(true);
    setBanner(null);
    try {
      if (mode === "signin") {
        await onSignIn(email.trim(), password);
      } else {
        const result = await onSignUp(email.trim(), password);
        if (result?.needsEmailVerification) {
          setBanner({
            tone: "info",
            text: "Account created. Check your inbox to confirm your email address, then sign in.",
          });
          setMode("signin");
        }
      }
    } catch (err) {
      setBanner({ tone: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-screen">
      <section className="auth-intro" aria-label="About hibla">
        <div>
          <HiblaLogo size={34} />
          <h1 className="auth-hero-title">
            Hair clipping waste prediction, growth tracking, and concern-first 3D styling.
          </h1>
          <p
            style={{
              marginTop: "var(--space-4)",
              color: "var(--color-ink-secondary)",
              maxWidth: "52ch",
            }}
          >
            Built around UN SDG 12 for measurable salon waste reduction and cancer wig donation
            planning. Scan 4 angles in-browser, compare 3D styles, monitor centimeters per month,
            and weigh real dry clippings.
          </p>
        </div>

        <ul className="hairline-list" aria-label="Core modules">
          <li className="hairline-list-item">
            <strong>4-Angle Browser Vision</strong>
            <span style={{ color: "var(--color-ink-muted)", fontSize: "var(--text-sm)" }}>
              MediaPipe segmentation + MobileNetV2 concern checks
            </span>
          </li>
          <li className="hairline-list-item">
            <strong>Interactive 3D Style Ranking</strong>
            <span style={{ color: "var(--color-ink-muted)", fontSize: "var(--text-sm)" }}>
              Three.js templates ranked by hair condition first
            </span>
          </li>
          <li className="hairline-list-item">
            <strong>Donation Readiness &amp; Growth</strong>
            <span style={{ color: "var(--color-ink-muted)", fontSize: "var(--text-sm)" }}>
              Hair for Hope PH (14+ in, 9 bundles = 1 wig) &amp; Strand Up
            </span>
          </li>
          <li className="hairline-list-item">
            <strong>Clipping Waste Prediction</strong>
            <span style={{ color: "var(--color-ink-muted)", fontSize: "var(--text-sm)" }}>
              Physics-grounded XGBoost regression + personal calibration
            </span>
          </li>
        </ul>
      </section>

      <main className="auth-form-pane">
        <div className="auth-card form-stack">
          <div className="stack-sm">
            <h2 style={{ fontSize: "var(--text-2xl)" }}>
              {mode === "signin" ? "Sign in to hibla" : "Create participant account"}
            </h2>
            <p style={{ color: "var(--color-ink-secondary)", fontSize: "var(--text-sm)" }}>
              {mode === "signin"
                ? "Private scans and measurements are isolated to your account."
                : "Register to store multi-angle scans, growth logs, and weighed visits."}
            </p>
          </div>

          {banner ? <StatusBanner tone={banner.tone}>{banner.text}</StatusBanner> : null}

          <form className="form-stack" onSubmit={handleSubmit}>
            <TextInput
              name="email"
              type="email"
              label="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete={mode === "signin" ? "username" : "email"}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              required
            />

            <div className="field">
              <label className="field-label" htmlFor="auth-password">
                Password <span aria-hidden="true">*</span>
              </label>
              <span id="pwd-hint" className="field-hint">
                Minimum 8 characters.
              </span>
              <div className="password-wrap">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  className="input-control"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  aria-describedby="pwd-hint"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  enterKeyHint="done"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" fullWidth loading={loading}>
              {mode === "signin" ? "Sign in" : "Create account"}
            </Button>
          </form>

          <div className="row-between">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setMode((prev) => (prev === "signin" ? "signup" : "signin"));
                setBanner(null);
              }}
            >
              {mode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
            </button>
          </div>

          <hr
            style={{
              border: 0,
              borderTop: "1px solid var(--color-border-hairline)",
              inlineSize: "100%",
              margin: 0,
            }}
          />

          <div className="stack-sm">
            <Button type="button" variant="outline" fullWidth onClick={onEnterDemo}>
              Explore Local Preview
            </Button>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
              Runs locally with sample subject records so you can inspect the 4-angle scan flow,
              Three.js 3D viewer, and waste predictions immediately.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
