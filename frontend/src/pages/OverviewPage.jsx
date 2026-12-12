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
  formatGrowthMode,
  formatModelName,
  formatOrganization,
} from "../utils/formatters";

export default function OverviewPage({ api, profile, onNavigate }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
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
          label: "Clippings weighed",
          value: `${summary.total_weighed_clippings_g} g`,
          hint: `${summary.weighed_visit_count} of ${summary.real_visit_count} visits weighed`,
        },
        {
          label: "Mean absolute error",
          value: summary.mean_abs_error_g != null ? `${summary.mean_abs_error_g} g` : "Pending",
          hint: "Predicted vs. weighed",
        },
        {
          label: "Monthly growth",
          value: `${summary.estimated_growth_rate_cm_per_month} cm/mo`,
          hint: formatGrowthMode(summary.growth_estimation_mode),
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

  const workflowSteps = [
    { tab: "scan", icon: Camera, title: "Scan hair", detail: "Add photos from four angles." },
    { tab: "styles", icon: Scissors, title: "Try styles", detail: "Preview a haircut in 3D." },
    { tab: "donation", icon: HeartHandshake, title: "Plan a donation", detail: "Check your length and timeline." },
    { tab: "visits", icon: Scale, title: "Log a haircut", detail: "Estimate and weigh clippings." },
  ];

  const bench = summary?.ml_benchmark;

  return (
    <div className="stack-md overview">
      <div className="overview-cover">
        <PageHeader
          title="Your hair overview"
          subtitle="Track growth, donations, and clipping waste."
          actions={
            <Button onClick={() => onNavigate("scan")}>
              <Camera size={17} aria-hidden="true" />
              <span>New 4-angle scan</span>
            </Button>
          }
        />
      </div>

      {missingProfile ? (
        <StatusBanner tone="warning">
          Set an anonymized subject code (e.g. <span className="mono">subject_f01</span>) and
          baseline sex via the Profile button before collecting study visits.
        </StatusBanner>
      ) : null}

      {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}

      {loading ? <MetricStripSkeleton /> : <MetricStrip items={kpiItems} />}

      <section aria-labelledby="workflow-heading">
        <h2 id="workflow-heading" className="section-heading">Quick actions</h2>
        <div className="quick-actions">
          {workflowSteps.map(({ tab, icon: Icon, title, detail }) => (
            <button key={tab} onClick={() => onNavigate(tab)}>
              <Icon className="action-icon" size={42} aria-hidden="true" />
              <span>
                <strong>{title}</strong>
                <span className="text-sm text-secondary">{detail}</span>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      {/* Module 1 Cross-Validation Benchmark */}
      {bench ? (
        <section className="stack-sm" aria-labelledby="bench-heading">
          <h2 id="bench-heading" className="section-heading mb-0">
            Waste prediction benchmark
          </h2>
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
        </section>
      ) : null}
    </div>
  );
}
