/**
 * Domain-authentic plain-language formatters replacing raw enum strings across views.
 */

const ORGANIZATION_LABELS = {
  hair_for_hope_ph: "Hair for Hope PH",
  strand_up_for_cancer: "Strand Up for Cancer",
  custom: "Custom program",
};

const GROWTH_MODE_LABELS = {
  personalized_empirical_bayes: "Personalized empirical Bayes",
  clinical_prior: "Clinical baseline prior",
};

const MODEL_LABELS = {
  xgboost: "XGBoost",
  random_forest: "Random Forest",
  ridge: "Ridge Regression",
};

const CUT_TYPE_LABELS = {
  trim: "Maintenance trim",
  layered: "Layered cut",
  bob: "Bob / Blunt reset",
  fade: "Crop fade",
  taper: "Clean taper",
  full_cut: "Full / Donation cut",
};

const CONCERN_LABELS = {
  healthy: "Healthy",
  dry: "Dryness",
  minor_split_ends: "Minor split ends",
  severe_split_ends: "Severe split ends",
  scalp_concern: "Scalp airflow",
};

const CALIBRATION_LABELS = {
  both: "Tape + reference card",
  tape_measure: "Tape measure",
  reference_card: "Reference card",
};

const WEIGHING_LABELS = {
  dry: "Dry",
  air_dried_post_cut: "Air-dried post-cut",
};

const TEXTURE_LABELS = {
  straight: "Straight",
  wavy: "Wavy",
  curly: "Curly",
  kinky: "Kinky / Coily",
};

function titleFallback(value) {
  if (!value) return "Not set";
  return String(value)
    .replaceAll("_", " ")
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

export function formatOrganization(org) {
  if (!org) return "Not set";
  return ORGANIZATION_LABELS[org] || titleFallback(org);
}

export function formatGrowthMode(mode) {
  if (!mode) return "Clinical baseline prior";
  return GROWTH_MODE_LABELS[mode] || titleFallback(mode);
}

export function formatModelName(name) {
  if (!name) return "XGBoost";
  return MODEL_LABELS[String(name).toLowerCase()] || titleFallback(name);
}

export function formatCutType(type) {
  if (!type) return "Cut";
  return CUT_TYPE_LABELS[type] || titleFallback(type);
}

export function formatConcern(concern) {
  if (!concern) return "Healthy";
  return CONCERN_LABELS[concern] || titleFallback(concern);
}

export function formatCalibration(method) {
  if (!method) return "Manual";
  return CALIBRATION_LABELS[method] || titleFallback(method);
}

export function formatWeighingState(state) {
  if (!state) return "Dry";
  return WEIGHING_LABELS[state] || titleFallback(state);
}

export function formatTexture(texture) {
  if (!texture) return "Unknown texture";
  return TEXTURE_LABELS[texture] || titleFallback(texture);
}
