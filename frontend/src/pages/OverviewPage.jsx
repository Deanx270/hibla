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
          label: "Total weighed clippings",
          value: `${summary.total_weighed_clippings_g} g`,
          hint: `${summary.weighed_visit_count} of ${summary.real_visit_count} visits weighed`,
        },
        {
          label: "Observed waste MAE",
          value: summary.mean_abs_error_g != null ? `${summary.mean_abs_error_g} g` : "Pending",
          hint: "Real cut validation error",
        },
        {
          label: "Growth rate estimate",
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
    {
      tab: "scan",
      icon: Camera,
      title: "1. Capture 4-angle dry hair scan",
      detail:
        "Run on-device MediaPipe segmentation and face proportion checks before saving encrypted scans.",
      cta: "Open Scan",
    },
    {
      tab: "styles",
      icon: Scissors,
      title: "2. Inspect concern-first 3D recommendations",
      detail:
        "Compare ranked haircuts in Three.js tinted to your detected shade, complete with gram estimates.",
      cta: "Open Styles & 3D",
    },
    {
      tab: "donation",
      icon: HeartHandshake,
      title: "3. Monitor longitudinal growth & donation readiness",
      detail:
        "Track biweekly centimeter gains toward Hair for Hope PH (14+ in, 9 bundles = 1 wig) or Strand Up (10+ in).",
      cta: "Open Donation",
    },
    {
      tab: "visits",
      icon: Scale,
      title: "4. Weigh dry clippings after haircuts",
      detail:
        "Compare XGBoost pre-cut predictions against pocket-scale grams to support SDG 12 waste audits.",
      cta: "Open Waste Log",
    },
  ];

  const bench = summary?.ml_benchmark;

  return (
    <div className="stack-md">
      <PageHeader
        title="Overview & SDG 12 Waste Analytics"
        subtitle="Unified summary of hair scans, empirical-Bayes growth timing, cancer wig donation readiness, and clipping waste regression benchmarks."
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

      {loading ? <MetricStripSkeleton /> : <MetricStrip items={kpiItems} />}

      {/* Four Modules Workflow */}
      <section className="surface-panel stack-md" aria-labelledby="workflow-heading">
        <div>
          <h2 id="workflow-heading" className="section-heading">
            Four modules, one workflow
          </h2>
          <p className="section-lead mb-0">
            Follow the end-to-end process from multi-angle scanning to verified dry clipping weight.
          </p>
        </div>

        <ul className="hairline-list">
          {workflowSteps.map((step) => {
            const Icon = step.icon;
            return (
              <li key={step.tab} className="hairline-list-item">
                <div className="workflow-row-lead">
                  <Icon
                    size={20}
                    aria-hidden="true"
                    className="workflow-row-icon"
                  />
                  <div className="stack-xs">
                    <strong>{step.title}</strong>
                    <span className="text-sm text-secondary">{step.detail}</span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="workflow-action-btn"
                  onClick={() => onNavigate(step.tab)}
                >
                  <span>{step.cta}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Module 1 Cross-Validation Benchmark */}
      {bench ? (
        <section className="stack-sm" aria-labelledby="bench-heading">
          <h2 id="bench-heading" className="section-heading mb-0">
            Module 1 Offline Cross-Validation Benchmark
          </h2>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="XGBoost clipping waste benchmark metrics"
          >
            <table className="data-table">
              <caption>
                Physics-grounded training benchmark (5-fold StratifiedKFold) — SDG 12 clipping
                waste regression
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
