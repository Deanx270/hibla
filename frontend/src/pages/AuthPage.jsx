import { useRef, useState } from "react";
import { Eye, EyeOff, ArrowRight, Mail, LockKeyhole, Compass } from "lucide-react";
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
        text: "Accounts are unavailable in this build. Explore the local preview below.",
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
        <HiblaLogo size={41} />
        <div className="auth-copy">
          <h1>Every strand<br /><em>has a story.</em></h1>
          <p>Track your hair growth, try styles in 3D, and plan your next donation.</p>
        </div>
      </section>

      <main className="auth-form-pane">
        <div className="auth-card form-stack">
          <div className="stack-xs">
            <h2 className="text-2xl">
              {mode === "signin" ? "Welcome back" : "Create an account"}
            </h2>
            <p className="text-secondary text-sm">
              {mode === "signin"
                ? "Sign in to your hibla account."
                : "Save your scans, measurements, and haircut history."}
            </p>
          </div>

          {banner ? <StatusBanner tone={banner.tone}>{banner.text}</StatusBanner> : null}

          <form className="form-stack" noValidate onSubmit={handleSubmit}>
            <div className="auth-email">
              <Mail className="input-icon" size={18} aria-hidden="true" />
              <TextInput
                ref={emailInputRef}
                name="email"
                type="email"
                label="Email address"
                placeholder="you@example.com"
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
            </div>

            <div className="field">
              <label className="field-label" htmlFor="auth-password">
                Password
              </label>
              <div className="password-wrap">
                <LockKeyhole className="input-icon" size={18} aria-hidden="true" />
                <input
                  placeholder={mode === "signin" ? "Enter your password" : "At least 8 characters"}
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
                  aria-describedby={passwordError ? "pwd-error" : undefined}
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
              {mode === "signin" ? "Sign in" : "Create account"} <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </form>

          <div className="auth-switch">
            {mode === "signin" ? "Don’t have an account?" : "Already have an account?"}
            <button
              type="button"
              onClick={() => {
                setMode((prev) => (prev === "signin" ? "signup" : "signin"));
                setBanner(null);
                setEmailError(null);
                setPasswordError(null);
              }}
            >
              {mode === "signin" ? "Sign up" : "Sign in"}
            </button>
          </div>

          <div className="auth-divider">or</div>
          <Button variant="outline" fullWidth onClick={onEnterDemo}>
            <Compass size={19} aria-hidden="true" /> Explore local preview
          </Button>
          <p className="preview-note">Try hibla with sample data. No account needed.</p>
        </div>
      </main>
    </div>
  );
}
