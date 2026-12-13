import { useEffect, useState } from "react";
import {
  Camera,
  HeartHandshake,
  LayoutDashboard,
  Scale,
  Scissors,
  UserCheck,
  LogOut,
} from "lucide-react";
import HiblaLogo from "./HiblaLogo";
import { Button, Divider, ModalDialog, SelectInput, StatusBanner, TextInput, Toast } from "./ui";
import { validateProfileCode } from "../utils/validators";

export const NAV_ITEMS = [
  { id: "overview", label: "Overview", mobileLabel: "Overview", icon: LayoutDashboard },
  { id: "scan", label: "4-angle scan", mobileLabel: "Scan", icon: Camera },
  { id: "styles", label: "Style studio", mobileLabel: "Styles", icon: Scissors },
  { id: "donation", label: "Donation & growth", mobileLabel: "Donation", icon: HeartHandshake },
  { id: "visits", label: "Waste log", mobileLabel: "Waste", icon: Scale },
];

export default function AppShell({
  activeTab,
  onSelectTab,
  profile,
  isDemo,
  onUpdateProfile,
  onSignOut,
  onCheckApiHealth,
  toastMessage,
  onDismissToast,
  children,
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState("");
  const [sexDraft, setSexDraft] = useState("female");
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);
  const [codeError, setCodeError] = useState(null);
  const [healthText, setHealthText] = useState(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  function openProfileModal() {
    setCodeDraft(profile?.anonymized_code || "");
    setSexDraft(profile?.sex || "female");
    setProfileMsg(null);
    setCodeError(null);
    setHealthText(null);
    setProfileOpen(true);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    const errText = validateProfileCode(codeDraft);
    setCodeError(errText);
    if (errText) {
      e.currentTarget.querySelector('[name="anonymized_code"]')?.focus();
      return;
    }
    setSaving(true);
    setProfileMsg(null);
    try {
      await onUpdateProfile({
        anonymized_code: codeDraft.trim() || null,
        sex: sexDraft,
      });
      setProfileMsg({ tone: "success", text: "Profile updated." });
    } catch (err) {
      setProfileMsg({ tone: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function handlePingApi() {
    setHealthText("Checking API health…");
    try {
      const res = await onCheckApiHealth();
      setHealthText(`API reachable (${res.status}, ${res.environment}).`);
    } catch (err) {
      setHealthText(err.message);
    }
  }

  const subjectBadge = profile?.anonymized_code || (isDemo ? "preview_subject" : "Set code");
  const sexLabel = profile?.sex ? profile.sex[0].toUpperCase() + profile.sex.slice(1) : "Unset";

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Mobile Top Header */}
      <header className="mobile-topbar">
        <HiblaLogo />
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={openProfileModal}
          aria-label="Account and participant profile settings"
        >
          <UserCheck size={16} aria-hidden="true" />
          <span>{subjectBadge}</span>
        </button>
      </header>

      {isDemo ? (
        <div className="preview-strip">
          <span>Local preview · Sample data</span>
          <button type="button" className="preview-strip-btn" onClick={onSignOut}>
            Sign in
          </button>
        </div>
      ) : null}

      {/* Desktop Sidebar Rail */}
      <aside className="desktop-sidebar">
        <div>
          <HiblaLogo />
          <nav aria-label="Primary">
            <ul className="sidebar-nav-list">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="sidebar-nav-btn"
                      aria-current={active ? "page" : undefined}
                      onClick={() => onSelectTab(item.id)}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="stack-xs">
            <span className="preview-chip">
              {isDemo ? "Local Preview" : "Authenticated"}
            </span>
            <strong className="text-sm">
              {subjectBadge} · {sexLabel}
            </strong>
          </div>
          <Button
            variant="outline"
            size="sm"
            fullWidth
            className="sidebar-footer-btn"
            onClick={openProfileModal}
          >
            <UserCheck size={18} aria-hidden="true" />
            <span>Profile &amp; settings</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            className="sidebar-footer-btn"
            onClick={onSignOut}
          >
            <LogOut size={18} aria-hidden="true" />
            <span>{isDemo ? "Exit preview" : "Sign out"}</span>
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main id="main-content" className="app-main">
        <div className="main-inner">{children}</div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="bottom-nav-btn"
              aria-current={active ? "page" : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <Icon size={19} aria-hidden="true" />
              <span className="bottom-nav-label">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-blocking Confirmation Toast */}
      <Toast message={toastMessage} onDismiss={onDismissToast} />

      {/* Profile & Settings Dialog / Mobile Bottom Sheet */}
      <ModalDialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Subject profile & connection"
      >
        <form className="form-stack" noValidate onSubmit={handleSaveProfile}>
          {profileMsg ? (
            <StatusBanner tone={profileMsg.tone}>{profileMsg.text}</StatusBanner>
          ) : null}

          <TextInput
            name="anonymized_code"
            label="Anonymized subject code"
            hint="Use a neutral identifier (for example subject_f01 or subject_m01) instead of personal names."
            error={codeError}
            value={codeDraft}
            onChange={(e) => {
              setCodeDraft(e.target.value);
              if (codeError) setCodeError(null);
            }}
            minLength={2}
            maxLength={64}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
          />

          <SelectInput
            name="sex"
            label="Subject hair baseline category"
            value={sexDraft}
            onChange={(e) => setSexDraft(e.target.value)}
            options={[
              { value: "female", label: "Female" },
              { value: "male", label: "Male" },
            ]}
          />

          <div className="row-between">
            <Button type="button" variant="outline" size="sm" onClick={handlePingApi}>
              Check API health
            </Button>
            <Button type="submit" loading={saving}>
              Save profile
            </Button>
          </div>

          {healthText ? (
            <p className="text-xs text-secondary">{healthText}</p>
          ) : null}

          <Divider />

          <Button type="button" variant="ghost" fullWidth onClick={onSignOut}>
            <LogOut size={16} aria-hidden="true" />
            <span>{isDemo ? "Exit preview" : "Sign out"}</span>
          </Button>
        </form>
      </ModalDialog>
    </div>
  );
}
