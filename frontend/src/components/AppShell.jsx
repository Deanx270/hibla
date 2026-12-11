import { useState } from "react";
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
import { Button, ModalDialog, SelectInput, StatusBanner, TextInput } from "./ui";

export const NAV_ITEMS = [
  { id: "overview", label: "Overview", mobileLabel: "Overview", icon: LayoutDashboard },
  { id: "scan", label: "4-Angle Scan", mobileLabel: "Scan", icon: Camera },
  { id: "styles", label: "Styles & 3D", mobileLabel: "Styles", icon: Scissors },
  { id: "donation", label: "Donation & Growth", mobileLabel: "Donation", icon: HeartHandshake },
  { id: "visits", label: "Waste Log", mobileLabel: "Waste", icon: Scale },
];

export default function AppShell({
  activeTab,
  onSelectTab,
  profile,
  isDemo,
  onUpdateProfile,
  onSignOut,
  onCheckApiHealth,
  children,
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState("");
  const [sexDraft, setSexDraft] = useState("female");
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);
  const [healthText, setHealthText] = useState(null);

  function openProfileModal() {
    setCodeDraft(profile?.anonymized_code || "");
    setSexDraft(profile?.sex || "female");
    setProfileMsg(null);
    setHealthText(null);
    setProfileOpen(true);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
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

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Mobile Top Header */}
      <header className="mobile-topbar">
        <HiblaLogo size={26} />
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

      {/* Desktop Sidebar Rail */}
      <aside className="desktop-sidebar">
        <div>
          <HiblaLogo size={30} />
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
          <div className="stack-sm">
            <span style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-muted)" }}>
              {isDemo ? "Local Preview Mode" : "Signed-in Subject"}
            </span>
            <strong style={{ fontSize: "var(--text-sm)" }}>
              {subjectBadge} · {profile?.sex || "sex unset"}
            </strong>
          </div>
          <Button variant="outline" size="sm" fullWidth onClick={openProfileModal}>
            <UserCheck size={16} aria-hidden="true" />
            <span>Profile &amp; API</span>
          </Button>
          <Button variant="ghost" size="sm" fullWidth onClick={onSignOut}>
            <LogOut size={16} aria-hidden="true" />
            <span>{isDemo ? "Exit Preview" : "Sign out"}</span>
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main id="main-content" className="app-main">
        <div className="main-inner">
          {isDemo ? (
            <StatusBanner
              tone="info"
              action={
                <Button variant="outline" size="sm" onClick={onSignOut}>
                  Sign in with account
                </Button>
              }
            >
              <strong>Local Preview Mode:</strong> Changes stay in browser memory. Sign in with
              Supabase credentials to store private scans and measurements in PostgreSQL.
            </StatusBanner>
          ) : null}
          {children}
        </div>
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

      {/* Profile & Settings Dialog */}
      <ModalDialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Subject profile & connection"
      >
        <form className="form-stack" onSubmit={handleSaveProfile}>
          {profileMsg ? (
            <StatusBanner tone={profileMsg.tone}>{profileMsg.text}</StatusBanner>
          ) : null}

          <TextInput
            name="anonymized_code"
            label="Anonymized subject code"
            hint="Use a neutral identifier (for example subject_f01 or subject_m01) instead of personal names."
            value={codeDraft}
            onChange={(e) => setCodeDraft(e.target.value)}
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

          <div className="row-wrap" style={{ justifyContent: "space-between" }}>
            <Button type="button" variant="outline" size="sm" onClick={handlePingApi}>
              Check API health
            </Button>
            <Button type="submit" loading={saving}>
              Save profile
            </Button>
          </div>

          {healthText ? (
            <p style={{ fontSize: "var(--text-xs)", color: "var(--color-ink-secondary)" }}>
              {healthText}
            </p>
          ) : null}

          <hr style={{ border: 0, borderTop: "1px solid var(--color-border-hairline)", inlineSize: "100%" }} />

          <Button type="button" variant="ghost" fullWidth onClick={onSignOut}>
            <LogOut size={16} aria-hidden="true" />
            <span>{isDemo ? "Exit Preview Mode" : "Sign out"}</span>
          </Button>
        </form>
      </ModalDialog>
    </div>
  );
}
