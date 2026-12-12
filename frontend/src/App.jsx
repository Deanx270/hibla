import { useCallback, useEffect, useMemo, useState } from "react";
import { isSupabaseConfigured, supabase } from "./services/supabase";
import { createApiClient } from "./services/api";
import { createDemoClient } from "./services/demoData";
import AppShell from "./components/AppShell";
import AuthPage from "./pages/AuthPage";
import OverviewPage from "./pages/OverviewPage";
import ScanPage from "./pages/ScanPage";
import StylesPage from "./pages/StylesPage";
import DonationPage from "./pages/DonationPage";
import VisitsPage from "./pages/VisitsPage";
import { SkeletonBlock } from "./components/ui";

export default function App() {
  const [authState, setAuthState] = useState("loading"); // loading | auth | demo | ready
  const [session, setSession] = useState(null);
  const [section, setSection] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [profile, setProfile] = useState(null);
  const [latestScan, setLatestScan] = useState(null);
  const [prefillVisit, setPrefillVisit] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  const demoClient = useMemo(() => createDemoClient(), []);

  const getAccessToken = useCallback(async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || session?.access_token || null;
  }, [session?.access_token]);

  const liveClient = useMemo(
    () => createApiClient(getAccessToken),
    [getAccessToken]
  );

  const activeApi = authState === "demo" ? demoClient : liveClient;

  useEffect(() => {
    if (!supabase) {
      setAuthState("auth");
      return undefined;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data?.session) {
        setSession(data.session);
        setAuthState("ready");
      } else {
        setAuthState("auth");
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setAuthState((prev) => {
        if (nextSession) return "ready";
        return prev === "demo" ? "demo" : "auth";
      });
    });

    return () => {
      mounted = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (authState !== "ready" && authState !== "demo") return undefined;

    let active = true;
    Promise.all([
      activeApi.getProfile().catch(() => null),
      activeApi.listScans(1).catch(() => []),
    ]).then(([prof, scans]) => {
      if (!active) return;
      if (prof) setProfile(prof);
      if (Array.isArray(scans) && scans.length > 0) setLatestScan(scans[0]);
    });

    return () => {
      active = false;
    };
  }, [authState, activeApi]);

  async function handleSignIn(email, password) {
    if (!supabase) throw new Error("Supabase is not configured.");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    setSession(data.session);
    setAuthState("ready");
  }

  async function handleSignUp(email, password) {
    if (!supabase) throw new Error("Supabase is not configured.");
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    if (data.session) {
      setSession(data.session);
      setAuthState("ready");
      return { needsEmailVerification: false };
    }
    return { needsEmailVerification: true };
  }

  async function handleSignOut() {
    if (authState === "demo") {
      setProfile(null);
      setLatestScan(null);
      setToastMessage(null);
      setAuthState("auth");
      setActiveTab("overview");
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setLatestScan(null);
    setToastMessage(null);
    setAuthState("auth");
    setActiveTab("overview");
  }

  async function handleUpdateProfile(payload) {
    const updated = await activeApi.updateProfile(payload);
    setProfile(updated);
    setToastMessage("Profile updated.");
    return updated;
  }

  if (authState === "loading") {
    return (
      <main className="app-main">
        <div className="main-inner loading-shell">
          <SkeletonBlock rows={4} />
        </div>
      </main>
    );
  }

  if (authState === "auth") {
    return (
      <AuthPage
        supabaseConfigured={isSupabaseConfigured}
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
        onEnterDemo={() => {
          setAuthState("demo");
          setActiveTab("overview");
        }}
      />
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setSection(null);
        setActiveTab(tab);
      }}
      profile={profile}
      isDemo={authState === "demo"}
      onUpdateProfile={handleUpdateProfile}
      onSignOut={handleSignOut}
      onCheckApiHealth={() => activeApi.checkHealth()}
      toastMessage={toastMessage}
      onDismissToast={() => setToastMessage(null)}
    >
      {activeTab === "overview" ? (
        <OverviewPage
          api={activeApi}
          profile={profile}
          onNavigate={(tab, headingId) => {
            setSection(headingId || null);
            setActiveTab(tab);
          }}
        />
      ) : null}

      {activeTab === "scan" ? (
        <ScanPage
          api={activeApi}
          onScanSaved={(scan) => setLatestScan(scan)}
          onGoToStyles={() => setActiveTab("styles")}
          onNotify={setToastMessage}
        />
      ) : null}

      {activeTab === "styles" ? (
        <StylesPage
          api={activeApi}
          profile={profile}
          latestScan={latestScan}
          onPrefillWasteVisit={(prefill) => {
            setSection(null);
            setPrefillVisit(prefill);
            setActiveTab("visits");
          }}
        />
      ) : null}

      {activeTab === "donation" ? (
        <DonationPage
          section={section}
          api={activeApi}
          latestScan={latestScan}
          onNotify={setToastMessage}
        />
      ) : null}

      {activeTab === "visits" ? (
        <VisitsPage
          section={section}
          api={activeApi}
          profile={profile}
          prefillVisit={prefillVisit}
          onClearPrefill={() => setPrefillVisit(null)}
          onNotify={setToastMessage}
        />
      ) : null}
    </AppShell>
  );
}
