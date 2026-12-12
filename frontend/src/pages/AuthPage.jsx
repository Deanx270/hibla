import { useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import HiblaLogo from "../components/HiblaLogo";
import { Button, Divider, StatusBanner, TextInput } from "../components/ui";

export default function AuthPage({
  supabaseConfigured,
  onSignIn,
  onSignUp,
  onEnterDemo,
}) {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState(null);
  const [passwordError, setPasswordError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState(null);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  function validateInputs() {
    const trimmedEmail = email.trim();
    let firstInvalid = null;

    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setEmailError("Enter a valid email address.");
      firstInvalid = emailInputRef.current;
    } else {
      setEmailError(null);
    }

    if (!password || password.length < 8) {
      setPasswordError("Password must contain at least 8 characters.");
      if (!firstInvalid) firstInvalid = passwordInputRef.current;
    } else {
      setPasswordError(null);
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return false;
    }
    return true;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!supabaseConfigured) {
      setBanner({
        tone: "warning",
        text: "Supabase environment variables are not configured in this build. Use Local Preview below.",
      });
      return;
    }

    if (!validateInputs()) {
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
          <p className="auth-lead">
            Built around UN SDG 12 for measurable salon waste reduction and cancer wig donation
            planning. Scan 4 angles in-browser, compare 3D styles, monitor centimeters per month,
            and weigh real dry clippings.
          </p>
        </div>

        <ul className="hairline-list" aria-label="Core modules">
          <li className="hairline-list-item">
            <strong>4-Angle Browser Vision</strong>
            <span className="text-muted text-sm">
              MediaPipe segmentation + MobileNetV2 concern checks
            </span>
          </li>
          <li className="hairline-list-item">
            <strong>Interactive 3D Style Ranking</strong>
            <span className="text-muted text-sm">
              Three.js templates ranked by hair condition first
            </span>
          </li>
          <li className="hairline-list-item">
            <strong>Donation Readiness &amp; Growth</strong>
            <span className="text-muted text-sm">
              Hair for Hope PH (14+ in, 9 bundles = 1 wig) &amp; Strand Up
            </span>
          </li>
          <li className="hairline-list-item">
            <strong>Clipping Waste Prediction</strong>
            <span className="text-muted text-sm">
              Physics-grounded XGBoost regression + personal calibration
            </span>
          </li>
        </ul>
      </section>

      <main className="auth-form-pane">
        <div className="auth-card form-stack">
          <div className="stack-xs">
            <h2 className="text-2xl">
              {mode === "signin" ? "Sign in to hibla" : "Create participant account"}
            </h2>
            <p className="text-secondary text-sm">
              {mode === "signin"
                ? "Private scans and measurements are isolated to your account."
                : "Register to store multi-angle scans, growth logs, and weighed visits."}
            </p>
          </div>

          {banner ? <StatusBanner tone={banner.tone}>{banner.text}</StatusBanner> : null}

          <form className="form-stack" noValidate onSubmit={handleSubmit}>
            <TextInput
              ref={emailInputRef}
              name="email"
              type="email"
              label="Email address"
              value={email}
              error={emailError}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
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
                  ref={passwordInputRef}
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  className="input-control"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  minLength={8}
                  aria-describedby={passwordError ? "pwd-hint pwd-error" : "pwd-hint"}
                  aria-invalid={passwordError ? "true" : undefined}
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
              {passwordError ? (
                <span id="pwd-error" className="field-error" role="alert">
                  {passwordError}
                </span>
              ) : null}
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
                setEmailError(null);
                setPasswordError(null);
              }}
            >
              {mode === "signin" ? "Need an account? Sign up" : "Already have an account? Sign in"}
            </button>
          </div>

          <Divider />

          <div className="stack-xs">
            <Button type="button" variant="outline" fullWidth onClick={onEnterDemo}>
              Explore Local Preview
            </Button>
            <p className="text-xs text-muted">
              Runs locally with sample subject records so you can inspect the 4-angle scan flow,
              Three.js 3D viewer, and waste predictions immediately.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
