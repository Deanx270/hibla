import GrowthChartSvg from "../components/GrowthChartSvg";
import { useEffect, useState } from "react";
import { ArrowRight, Camera, HeartHandshake, Scale, Scissors } from "lucide-react";
import {
  Button,
  MetricStrip,
  MetricStripSkeleton,
  PageHeader,
  StatusBanner,
} from "../components/ui";
import {
  formatModelName,
  formatOrganization,
} from "../utils/formatters";

export default function OverviewPage({ api, profile, onNavigate }) {
  const [history, setHistory] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.listMeasurements(500).then(
      (rows) => { if (active) setHistory(rows); },
      () => { if (active) setHistory(false); }
    );
    api
      .getAnalyticsSummary()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const missingProfile = !profile?.anonymized_code || !profile?.sex;

  const kpiItems = summary
    ? [
        {
          label: "Latest length",
          value: summary.latest_length_cm != null ? `${summary.latest_length_cm} cm` : "—",
          hint: summary.measurement_count ? `${summary.measurement_count} measurement${summary.measurement_count === 1 ? "" : "s"}` : "No measurements yet",
        },
        {
          label: "Monthly growth",
          value: `${summary.estimated_growth_rate_cm_per_month} cm`,
          hint: summary.growth_estimation_mode === "personalized_empirical_bayes" ? "Personal estimate" : "Baseline estimate",
        },
        {
          label: "Clippings weighed",
          value: `${summary.total_weighed_clippings_g} g`,
          hint: `${summary.weighed_visit_count} of ${summary.real_visit_count} visits weighed`,
        },
        {
          label: "Donation status",
          value:
            summary.donation_is_eligible === true
              ? "Eligible now"
              : summary.donation_months_remaining != null
              ? `${summary.donation_months_remaining} mo`
              : "Not set",
          hint: summary.donation_organization
            ? formatOrganization(summary.donation_organization)
            : "Set goal in Donation",
        },
      ]
    : [];

  const pending = summary ? summary.real_visit_count - summary.weighed_visit_count : 0;
  const workflowSteps = [
    {
      tab: "visits", icon: Scale, section: pending ? "visits-history-heading" : null,
      title: pending ? "Record dry weight" : "Log a haircut",
      detail: pending ? `${pending} visit${pending === 1 ? "" : "s"} awaiting weight` : "Estimate and weigh clippings",
    },
    {
      tab: "styles", icon: Scissors, title: "Preview styles in 3D",
      detail: summary?.scan_count ? "Use your latest scan" : "Choose your hair profile",
    },
    {
      tab: "donation", icon: HeartHandshake, section: "assess-heading",
      title: summary?.donation_organization ? "Review donation plan" : "Set a donation goal",
      detail: summary?.donation_organization ? formatOrganization(summary.donation_organization) : "Choose a program and target length",
    },
  ];

  const bench = summary?.ml_benchmark;

  return (
    <div className="stack-md overview">
      <PageHeader
        title="Overview"
        actions={
          <Button onClick={() => onNavigate("scan")}>
            <Camera size={17} aria-hidden="true" />
            <span>New 4-angle scan</span>
          </Button>
        }
      />

      {missingProfile ? (
        <StatusBanner tone="warning">
          Set an anonymized subject code (e.g. <span className="mono">subject_f01</span>) and
          baseline sex via the Profile button before collecting study visits.
        </StatusBanner>
      ) : null}

      {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}

      {loading ? <MetricStripSkeleton /> : summary && <MetricStrip items={kpiItems} />}

      <div className="split-workspace">
        <section className="stack-sm" aria-labelledby="length-heading">
          <div className="row-between">
            <h2 id="length-heading" className="section-heading mb-0">Length history</h2>
            <Button variant="outline" size="sm" onClick={() => onNavigate("donation", "measurement-heading")}>
              Log measurement
            </Button>
          </div>
          {history === null ? (
            <p role="status">Loading measurements…</p>
          ) : history === false ? (
            <StatusBanner tone="error">Couldn’t load length history.</StatusBanner>
          ) : history.length ? (
            <GrowthChartSvg measurements={history} />
          ) : (
            <p className="section-lead">Log your first dry hair measurement to start tracking growth.</p>
          )}
        </section>
        <section aria-labelledby="workflow-heading">
          <h2 id="workflow-heading" className="section-heading">Next steps</h2>
          <div className="quick-actions">
            {workflowSteps.map(({ tab, icon: Icon, title, detail, section }) => (
              <button key={tab} onClick={() => onNavigate(tab, section)}>
                <Icon size={20} aria-hidden="true" />
                <span>
                  <strong>{title}</strong>
                  <span className="text-sm text-secondary">{detail}</span>
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      </div>

      {summary?.mean_abs_error_g != null && (
        <p className="text-sm text-secondary">
          Your clipping weight predictions differ from measured weights by <strong>{summary.mean_abs_error_g} g</strong> on average (mean absolute error).
        </p>
      )}

      {/* Module 1 Cross-Validation Benchmark */}
      {bench ? (
        <details className="benchmark">
          <summary>
            Waste prediction benchmark
          </summary>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="XGBoost clipping waste benchmark metrics"
          >
            <table className="data-table">
              <caption>
                SDG 12 · Model performance on training data using five-fold cross-validation
              </caption>
              <thead>
                <tr>
                  <th scope="col">Selected model</th>
                  <th scope="col">Version</th>
                  <th scope="col" className="cell-num">Overall MAE</th>
                  <th scope="col" className="cell-num">Overall R²</th>
                  <th scope="col" className="cell-num">Male MAE</th>
                  <th scope="col" className="cell-num">Female MAE</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>{formatModelName(bench.selected_model)}</strong>
                  </td>
                  <td className="mono">{bench.model_version}</td>
                  <td className="cell-num">{bench.overall_mae_g} g</td>
                  <td className="cell-num">{bench.overall_r2}</td>
                  <td className="cell-num">{bench.male_mae_g} g</td>
                  <td className="cell-num">{bench.female_mae_g} g</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
