/**
 * Deterministic in-browser preview adapter mirroring every FastAPI endpoint contract
 * so the full workflow can be tested offline without Supabase authentication.
 */

const HAIR_DENSITY_FACTORS = { low: 0.72, medium: 1.0, high: 1.32 };
const CUT_COEFFICIENTS = {
  trim: 0.65,
  layered: 1.15,
  bob: 1.45,
  fade: 1.1,
  taper: 0.9,
  full_cut: 1.65,
};

const CATALOG = [
  {
    template_id: "medium_blunt_reset",
    name: "Medium-Length Blunt Reset",
    sex: "female",
    cut_type: "bob",
    target_removal_cm: 11.0,
    min_pre_length_cm: 22.0,
    damage_clearance: 0.92,
    maintenance_level: "low",
    preserves_length: false,
    best_faces: ["Oval", "Round", "Square", "Heart", "Oblong"],
    best_textures: ["straight", "wavy"],
    is_donation_cut: false,
    maintenance_note: "Clears frayed tips cleanly and keeps a simple, low-upkeep perimeter.",
  },
  {
    template_id: "long_layered_trim",
    name: "Long Layered Trim",
    sex: "female",
    cut_type: "layered",
    target_removal_cm: 6.5,
    min_pre_length_cm: 24.0,
    damage_clearance: 0.72,
    maintenance_level: "medium",
    preserves_length: true,
    best_faces: ["Oval", "Round", "Square", "Heart"],
    best_textures: ["straight", "wavy", "curly"],
    is_donation_cut: false,
    maintenance_note: "Removes damaged outer layers while retaining overall length; trim every 8-10 weeks.",
  },
  {
    template_id: "long_minimal_trim",
    name: "Long Cut With Minimal Trim",
    sex: "female",
    cut_type: "trim",
    target_removal_cm: 2.0,
    min_pre_length_cm: 20.0,
    damage_clearance: 0.35,
    maintenance_level: "low",
    preserves_length: true,
    best_faces: ["Oval", "Heart", "Oblong"],
    best_textures: ["straight", "wavy", "curly", "kinky"],
    is_donation_cut: false,
    maintenance_note: "Preserves maximum length for growth goals while dusting light ends.",
  },
  {
    template_id: "shoulder_lob_textured",
    name: "Textured Shoulder-Length Lob",
    sex: "female",
    cut_type: "bob",
    target_removal_cm: 9.5,
    min_pre_length_cm: 20.0,
    damage_clearance: 0.86,
    maintenance_level: "medium",
    preserves_length: false,
    best_faces: ["Oval", "Round", "Heart", "Square"],
    best_textures: ["wavy", "curly", "straight"],
    is_donation_cut: false,
    maintenance_note: "Balances weight removal and styling versatility with regular end conditioning.",
  },
  {
    template_id: "donation_chop_bob",
    name: "Donation-Length Reset Bob",
    sex: "female",
    cut_type: "full_cut",
    target_removal_cm: 28.0,
    min_pre_length_cm: 34.0,
    damage_clearance: 0.98,
    maintenance_level: "low",
    preserves_length: false,
    best_faces: ["Oval", "Heart", "Square", "Oblong"],
    best_textures: ["straight", "wavy", "curly", "kinky"],
    is_donation_cut: true,
    maintenance_note: "Harvests a full 10-14+ inch donation bundle while leaving a clean, healthy reset cut.",
  },
  {
    template_id: "clean_low_taper",
    name: "Clean Low Taper",
    sex: "male",
    cut_type: "taper",
    target_removal_cm: 3.0,
    min_pre_length_cm: 6.0,
    damage_clearance: 0.68,
    maintenance_level: "low",
    preserves_length: true,
    best_faces: ["Oval", "Round", "Square", "Heart", "Oblong"],
    best_textures: ["straight", "wavy", "curly", "kinky"],
    is_donation_cut: false,
    maintenance_note: "Keeps crown length neat while tidying neckline and sideburns with low upkeep.",
  },
  {
    template_id: "textured_crop_fade",
    name: "Textured Crop Fade",
    sex: "male",
    cut_type: "fade",
    target_removal_cm: 5.0,
    min_pre_length_cm: 7.0,
    damage_clearance: 0.85,
    maintenance_level: "medium",
    preserves_length: false,
    best_faces: ["Oval", "Round", "Square", "Heart"],
    best_textures: ["straight", "wavy", "curly"],
    is_donation_cut: false,
    maintenance_note: "Removes damaged bulk around sides and ends; refresh fade every 3-4 weeks.",
  },
  {
    template_id: "medium_layered_flow",
    name: "Medium Layered Flow Trim",
    sex: "male",
    cut_type: "layered",
    target_removal_cm: 4.5,
    min_pre_length_cm: 14.0,
    damage_clearance: 0.74,
    maintenance_level: "medium",
    preserves_length: true,
    best_faces: ["Oval", "Oblong", "Square", "Heart"],
    best_textures: ["straight", "wavy"],
    is_donation_cut: false,
    maintenance_note: "Balances medium-length movement while clearing dry, uneven tips.",
  },
  {
    template_id: "classic_scissor_trim",
    name: "Classic Scissor Maintenance Trim",
    sex: "male",
    cut_type: "trim",
    target_removal_cm: 2.0,
    min_pre_length_cm: 6.0,
    damage_clearance: 0.45,
    maintenance_level: "low",
    preserves_length: true,
    best_faces: ["Oval", "Heart", "Oblong", "Square"],
    best_textures: ["straight", "wavy", "curly", "kinky"],
    is_donation_cut: false,
    maintenance_note: "Light scissor tidy preserving overall length for growing-out plans.",
  },
  {
    template_id: "buzz_reset_cut",
    name: "Short Reset Buzz / Crop",
    sex: "male",
    cut_type: "full_cut",
    target_removal_cm: 10.0,
    min_pre_length_cm: 12.0,
    damage_clearance: 0.96,
    maintenance_level: "low",
    preserves_length: false,
    best_faces: ["Oval", "Square", "Round"],
    best_textures: ["straight", "wavy", "curly", "kinky"],
    is_donation_cut: false,
    maintenance_note: "Complete damaged-tip and scalp-breathability reset with minimal daily styling.",
  },
];

function estimateWasteLocal(input, visits) {
  const density = HAIR_DENSITY_FACTORS[input.hair_density_level] ?? 1.0;
  const cutCoef = CUT_COEFFICIENTS[input.cut_type] ?? 1.0;
  const wetMult = input.wet_or_dry === "air_dried_post_cut" ? 1.03 : 1.0;
  const sexMult = input.sex === "male" ? 0.78 : 1.0;
  const raw = 1.95 * input.length_removed_cm * density * cutCoef * wetMult * sexMult + 0.14 * input.pre_cut_length_cm;

  const weighed = visits.filter((v) => !v.is_synthetic && v.actual_weight_g != null && v.predicted_weight_g > 0);
  let calibrationFactor = 1.0;
  if (input.use_history_calibration !== false && weighed.length >= 2) {
    const ratio =
      weighed.reduce((acc, v) => acc + v.actual_weight_g / v.predicted_weight_g, 0) / weighed.length;
    calibrationFactor = Math.min(1.35, Math.max(0.75, Number(ratio.toFixed(3))));
  }
  const predicted = Math.max(1.2, Number((raw * calibrationFactor).toFixed(2)));
  const margin = Math.max(2.5, Number((predicted * 0.22).toFixed(2)));
  return {
    predicted_weight_g: predicted,
    expected_range_min_g: Number(Math.max(0.5, predicted - margin).toFixed(2)),
    expected_range_max_g: Number((predicted + margin).toFixed(2)),
    model_version: "local-preview-physics-v1",
    history_calibrated: calibrationFactor !== 1.0,
    history_sample_count: weighed.length,
    calibration_factor: calibrationFactor,
  };
}

function computeGrowthRate(measurements) {
  const prior = 1.3;
  if (measurements.length < 2) {
    return { rate: prior, observed: null, mode: "clinical_prior" };
  }
  const sorted = [...measurements].sort((a, b) => a.visit_date.localeCompare(b.visit_date));
  const start = new Date(sorted[0].visit_date);
  const end = new Date(sorted[sorted.length - 1].visit_date);
  const days = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
  if (days < 14) {
    return { rate: prior, observed: null, mode: "clinical_prior" };
  }
  const totalTrim = sorted.slice(1).reduce((s, m) => s + Number(m.trim_removed_cm || 0), 0);
  const netGain = sorted[sorted.length - 1].length_cm - sorted[0].length_cm + totalTrim;
  const months = days / 30.4375;
  const observed = Math.max(0.4, Math.min(2.4, netGain / months));
  const weight = Math.min(0.85, days / 120);
  const blended = Number(((1 - weight) * prior + weight * observed).toFixed(2));
  return {
    rate: blended,
    observed: Number(observed.toFixed(2)),
    mode: "personalized_empirical_bayes",
  };
}

function assertRange(val, label, min, max, required = true) {
  if (val === undefined || val === null || val === "") {
    if (required) throw new Error(`${label} is required.`);
    return null;
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
  return num;
}

export function createDemoClient() {
  const state = {
    profile: {
      id: "00000000-0000-0000-0000-000000000101",
      anonymized_code: "subject_f01",
      sex: "female",
      created_at: "2026-09-01T08:00:00Z",
    },
    scans: [
      {
        id: "11111111-1111-1111-1111-111111111101",
        user_id: "00000000-0000-0000-0000-000000000101",
        image_paths_json: {
          front: "preview/scan-1/front.jpg",
          back: "preview/scan-1/back.jpg",
          left: "preview/scan-1/left.jpg",
          right: "preview/scan-1/right.jpg",
        },
        scan_glb_path: null,
        detected_face_shape: "Oval",
        detected_hair_type: "wavy",
        detected_hair_color_hex: "#2C221E",
        concern_scores_json: {
          healthy: 0.24,
          dry: 0.31,
          minor_split_ends: 0.45,
          severe_split_ends: 0.08,
          scalp_concern: 0.04,
        },
        calibration_method: "both",
        measured_length_cm: 32.5,
        created_at: "2026-11-18T10:30:00Z",
      },
    ],
    measurements: [
      {
        id: "22222222-2222-2222-2222-222222222201",
        user_id: "00000000-0000-0000-0000-000000000101",
        scan_id: null,
        visit_date: "2026-09-05",
        length_cm: 30.2,
        length_inches: 11.89,
        calibration_method: "tape_measure",
        condition_notes: "minor split ends",
        trim_removed_cm: 0,
        created_at: "2026-09-05T09:00:00Z",
      },
      {
        id: "22222222-2222-2222-2222-222222222202",
        user_id: "00000000-0000-0000-0000-000000000101",
        scan_id: null,
        visit_date: "2026-10-03",
        length_cm: 31.4,
        length_inches: 12.36,
        calibration_method: "both",
        condition_notes: "healthy mid-lengths, light dry ends",
        trim_removed_cm: 0,
        created_at: "2026-10-03T09:00:00Z",
      },
      {
        id: "22222222-2222-2222-2222-222222222203",
        user_id: "00000000-0000-0000-0000-000000000101",
        scan_id: null,
        visit_date: "2026-11-01",
        length_cm: 31.6,
        length_inches: 12.44,
        calibration_method: "both",
        condition_notes: "light maintenance trim",
        trim_removed_cm: 1.2,
        created_at: "2026-11-01T09:00:00Z",
      },
      {
        id: "22222222-2222-2222-2222-222222222204",
        user_id: "00000000-0000-0000-0000-000000000101",
        scan_id: "11111111-1111-1111-1111-111111111101",
        visit_date: "2026-11-18",
        length_cm: 32.5,
        length_inches: 12.8,
        calibration_method: "both",
        condition_notes: "healthy; preparing for Hair for Hope 14 in goal",
        trim_removed_cm: 0,
        created_at: "2026-11-18T10:35:00Z",
      },
    ],
    visits: [
      {
        id: "33333333-3333-3333-3333-333333333301",
        user_id: "00000000-0000-0000-0000-000000000101",
        scan_id: null,
        is_synthetic: false,
        pre_cut_length_cm: 32.8,
        hair_density_level: "medium",
        hair_texture: "wavy",
        chosen_cut_type: "trim",
        length_removed_cm: 1.2,
        wet_or_dry: "dry",
        predicted_weight_g: 6.1,
        actual_weight_g: 5.8,
        visit_date: "2026-11-01T14:00:00Z",
        notes: "Dry maintenance dusting weighed cleanly on digital pocket scale.",
      },
      {
        id: "33333333-3333-3333-3333-333333333302",
        user_id: "00000000-0000-0000-0000-000000000101",
        scan_id: "11111111-1111-1111-1111-111111111101",
        is_synthetic: false,
        pre_cut_length_cm: 32.5,
        hair_density_level: "medium",
        hair_texture: "wavy",
        chosen_cut_type: "layered",
        length_removed_cm: 4.5,
        wet_or_dry: "dry",
        predicted_weight_g: 14.3,
        actual_weight_g: null,
        visit_date: "2026-12-08T11:15:00Z",
        notes: "Pending post-cut dry weighing.",
      },
    ],
    donationPlan: {
      id: "44444444-4444-4444-4444-444444444401",
      user_id: "00000000-0000-0000-0000-000000000101",
      mode: "donation",
      organization: "hair_for_hope_ph",
      target_length_inches: 14.0,
      is_eligible: false,
      predicted_months_remaining: 2.3,
      consent_acknowledged: true,
      updated_at: "2026-11-18T10:40:00Z",
    },
  };

  return {
    isDemo: true,
    checkHealth: async () => ({ status: "ok", environment: "local-preview" }),
    getProfile: async () => ({ ...state.profile }),
    updateProfile: async (payload) => {
      state.profile = { ...state.profile, ...payload };
      return { ...state.profile };
    },
    createSignedUpload: async (payload) => ({
      object_path: `preview/${payload.scan_id}/${payload.angle}.${payload.file_extension}`,
      signed_url: "preview://local",
      token: "preview",
    }),
    createScan: async (payload) => {
      const lengthVal = assertRange(payload.measured_length_cm, "Measured length", 0.5, 150, false);
      if (payload.detected_hair_color_hex && !/^#[0-9A-Fa-f]{6}$/.test(payload.detected_hair_color_hex)) {
        throw new Error("detected_hair_color_hex must be a #RRGGBB hex string.");
      }
      const created = {
        id: payload.id || crypto.randomUUID(),
        user_id: state.profile.id,
        image_paths_json: payload.image_paths_json || {},
        scan_glb_path: payload.scan_glb_path || null,
        detected_face_shape: payload.detected_face_shape || null,
        detected_hair_type: payload.detected_hair_type || null,
        detected_hair_color_hex: payload.detected_hair_color_hex || null,
        concern_scores_json: payload.concern_scores_json || {},
        calibration_method: payload.calibration_method || "tape_measure",
        measured_length_cm: lengthVal,
        created_at: new Date().toISOString(),
      };
      state.scans = [created, ...state.scans];
      return created;
    },
    listScans: async () => [...state.scans],
    createMeasurement: async (payload) => {
      const lenCm = assertRange(payload.length_cm, "Length (cm)", 0.5, 150, true);
      const trimCm = assertRange(payload.trim_removed_cm ?? 0, "Trim removed (cm)", 0, 120, false) ?? 0;
      const notes = String(payload.condition_notes ?? "").trim();
      if (!notes) throw new Error("Condition notes are required.");
      const created = {
        id: crypto.randomUUID(),
        user_id: state.profile.id,
        scan_id: payload.scan_id || null,
        visit_date: payload.visit_date,
        length_cm: lenCm,
        length_inches: Number((lenCm / 2.54).toFixed(2)),
        calibration_method: payload.calibration_method,
        condition_notes: notes,
        trim_removed_cm: trimCm,
        created_at: new Date().toISOString(),
      };
      state.measurements = [...state.measurements, created].sort((a, b) =>
        a.visit_date.localeCompare(b.visit_date)
      );
      return created;
    },
    listMeasurements: async () => [...state.measurements],
    createVisit: async (payload) => {
      const preLen = assertRange(payload.pre_cut_length_cm, "Pre-cut length (cm)", 1, 150, true);
      const remLen = assertRange(payload.length_removed_cm, "Length removed (cm)", 0.2, 120, true);
      if (remLen > preLen) {
        throw new Error("length_removed_cm cannot exceed pre_cut_length_cm.");
      }
      const actualG = assertRange(payload.actual_weight_g, "Actual weight (g)", 0, 2000, false);
      const est = estimateWasteLocal(
        {
          sex: state.profile.sex || "female",
          pre_cut_length_cm: preLen,
          hair_density_level: payload.hair_density_level,
          hair_texture: payload.hair_texture,
          cut_type: payload.chosen_cut_type,
          length_removed_cm: remLen,
          wet_or_dry: payload.wet_or_dry || "dry",
        },
        state.visits
      );
      const created = {
        id: crypto.randomUUID(),
        user_id: state.profile.id,
        scan_id: payload.scan_id || null,
        is_synthetic: Boolean(payload.is_synthetic),
        pre_cut_length_cm: preLen,
        hair_density_level: payload.hair_density_level,
        hair_texture: payload.hair_texture,
        chosen_cut_type: payload.chosen_cut_type,
        length_removed_cm: remLen,
        wet_or_dry: payload.wet_or_dry || "dry",
        predicted_weight_g: payload.predicted_weight_g ?? est.predicted_weight_g,
        actual_weight_g: actualG,
        visit_date: payload.visit_date || new Date().toISOString(),
        notes: payload.notes || null,
      };
      state.visits = [created, ...state.visits];
      return created;
    },
    listVisits: async () => [...state.visits],
    updateVisitActualWeight: async (visitId, payload) => {
      const actualG = assertRange(payload.actual_weight_g, "Actual weight (g)", 0, 2000, true);
      state.visits = state.visits.map((v) =>
        v.id === visitId
          ? {
              ...v,
              actual_weight_g: actualG,
              notes: payload.notes ?? v.notes,
            }
          : v
      );
      return state.visits.find((v) => v.id === visitId);
    },
    getDonationPlan: async () => ({ ...state.donationPlan }),
    assessDonation: async (payload) => {
      const currentCm =
        payload.current_length_cm ??
        state.measurements[state.measurements.length - 1]?.length_cm ??
        30;
      const currentIn = Number((currentCm / 2.54).toFixed(2));
      const growth = computeGrowthRate(state.measurements);
      const trimPerMonth = Number(payload.planned_trim_cm_per_quarter || 0) / 3;
      const netRate = Math.max(0.25, Number((growth.rate - trimPerMonth).toFixed(2)));
      const org = payload.organization || "hair_for_hope_ph";
      const targetIn =
        payload.mode === "selling" || payload.mode === "none"
          ? null
          : org === "strand_up_for_cancer"
          ? 10
          : org === "custom"
          ? Number(payload.target_length_inches || 12)
          : 14;
      const targetCm = targetIn ? targetIn * 2.54 : null;
      const remainingCm = targetCm ? Math.max(0, Number((targetCm - currentCm).toFixed(2))) : null;
      const monthsRem = remainingCm != null ? Number((remainingCm / netRate).toFixed(1)) : null;
      const condText = (payload.condition_notes || "").toLowerCase();
      const severe = condText.includes("severe") || condText.includes("bleach");
      const lengthEligible = targetIn != null ? currentIn >= targetIn : false;
      const conditionReady = !severe;
      const isEligible = Boolean(lengthEligible && conditionReady);

      const readyDate =
        monthsRem != null && monthsRem > 0
          ? new Date(Date.now() + monthsRem * 30.4375 * 86400000).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
      const checkinDate = new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10);

      if (payload.save_plan) {
        state.donationPlan = {
          ...state.donationPlan,
          mode: payload.mode,
          organization: org,
          target_length_inches: targetIn,
          is_eligible: isEligible,
          predicted_months_remaining: monthsRem,
          consent_acknowledged: Boolean(payload.consent_acknowledged),
          updated_at: new Date().toISOString(),
        };
      }

      const bundles = org === "hair_for_hope_ph" ? 9 : null;
      return {
        mode: payload.mode,
        organization: payload.mode === "donation" ? org : null,
        program_name:
          org === "strand_up_for_cancer"
            ? "Strand Up for Cancer"
            : org === "custom"
            ? "Custom Donation Program"
            : "Hair for Hope Philippines",
        current_length_cm: Number(currentCm),
        current_length_inches: currentIn,
        target_length_inches: targetIn,
        length_eligible: lengthEligible,
        condition_ready: conditionReady,
        is_eligible: isEligible,
        remaining_cm: remainingCm,
        estimated_growth_rate_cm_per_month: growth.rate,
        observed_growth_rate_cm_per_month: growth.observed,
        estimation_mode: growth.mode,
        net_growth_rate_cm_per_month: netRate,
        predicted_months_remaining: monthsRem,
        estimated_ready_date: payload.mode === "donation" ? readyDate : null,
        next_checkin_date: checkinDate,
        bundles_per_wig: bundles,
        wig_impact_note:
          bundles != null
            ? "Hair for Hope Philippines combines 9 quality-passed bundles to craft 1 cancer wig."
            : null,
        guidance_notes: [
          isEligible
            ? "Current dry length meets the target threshold; keep hair clean and unstyled on cut day."
            : `Continue gentle end care and avoid unnecessary length trims until reaching ${targetIn || 14} in.`,
          "Verify organization preparation rules (clean, dry, braided or banded bundle) before cutting.",
        ],
        selling_report:
          payload.mode === "selling"
            ? {
                current_length_cm: Number(currentCm),
                current_length_inches: currentIn,
                recommended_trim_for_clean_ends_cm: severe ? 3.5 : 1.5,
                estimated_sellable_length_inches: Number(
                  Math.max(0, (currentCm - (severe ? 3.5 : 1.5)) / 2.54).toFixed(2)
                ),
                condition_grade: severe ? "B (needs end trim first)" : "A (virgin/clean ends)",
                hair_texture: payload.hair_texture || "wavy",
                hair_density_level: payload.hair_density_level || "medium",
                guidance_notes: [
                  "Keep ends evenly trimmed and dry-weighed if submitting photos to a buyer.",
                ],
              }
            : null,
        disclaimer:
          "Readiness and timeline estimates are informational guidance only; final acceptance depends on the receiving organization or buyer inspection.",
        plan_saved: Boolean(payload.save_plan),
      };
    },
    predictWaste: async (payload) => {
      const preLen = assertRange(payload.pre_cut_length_cm, "Pre-cut length (cm)", 1, 150, true);
      const remLen = assertRange(payload.length_removed_cm, "Length removed (cm)", 0.2, 120, true);
      if (remLen > preLen) {
        throw new Error("length_removed_cm cannot exceed pre_cut_length_cm.");
      }
      return estimateWasteLocal({ ...payload, pre_cut_length_cm: preLen, length_removed_cm: remLen }, state.visits);
    },
    rankRecommendations: async (payload) => {
      const sex = payload.sex || state.profile.sex || "female";
      const candidates = CATALOG.filter((t) => t.sex === sex);
      const ranked = candidates
        .map((t) => {
          const removal = Number(
            Math.max(0.5, Math.min(t.target_removal_cm, payload.current_length_cm * 0.8)).toFixed(2)
          );
          const concernS =
            payload.primary_concern === "severe_split_ends"
              ? t.damage_clearance
              : payload.primary_concern === "healthy"
              ? payload.donation_goal === "ready_to_donate" && t.is_donation_cut
                ? 0.9
                : t.preserves_length && !t.is_donation_cut
                ? 0.96
                : 0.65
              : Number((0.75 * t.damage_clearance + (t.preserves_length ? 0.25 : 0.175)).toFixed(4));
          const faceS = Number(
            (
              0.55 * (t.best_faces.includes(payload.face_shape) ? 1.0 : 0.6) +
              0.45 * (t.best_textures.includes(payload.hair_texture) ? 1.0 : 0.65)
            ).toFixed(4)
          );
          const prefBase =
            payload.length_preference === "preserve"
              ? t.preserves_length
                ? 1.0
                : 0.5
              : payload.length_preference === "short_reset"
              ? !t.preserves_length
                ? 1.0
                : 0.5
              : t.is_donation_cut
              ? 0.35
              : 0.9;
          const maintS =
            payload.maintenance_preference === t.maintenance_level ? 1.0 : 0.78;
          const maintPrefS = Number((0.6 * prefBase + 0.4 * maintS).toFixed(4));
          const donS =
            payload.donation_goal === "growing_to_donate"
              ? removal <= 3
                ? 1.0
                : removal <= 7
                ? 0.58
                : 0.05
              : payload.donation_goal === "ready_to_donate"
              ? t.is_donation_cut
                ? 1.0
                : 0.4
              : t.is_donation_cut
              ? 0.3
              : 0.85;
          const totalScore = Number(
            (0.4 * concernS + 0.25 * faceS + 0.2 * maintPrefS + 0.15 * donS).toFixed(4)
          );
          const waste = estimateWasteLocal(
            {
              sex,
              pre_cut_length_cm: payload.current_length_cm,
              hair_density_level: payload.hair_density_level,
              hair_texture: payload.hair_texture,
              cut_type: t.cut_type,
              length_removed_cm: removal,
              wet_or_dry: "dry",
            },
            state.visits
          );
          return {
            template_id: t.template_id,
            glb_asset_path: `/models/haircuts/${t.template_id}.glb`,
            name: t.name,
            cut_type: t.cut_type,
            estimated_removal_cm: removal,
            estimated_clipping_weight_g: waste.predicted_weight_g,
            total_score: totalScore,
            score_breakdown: {
              concern_resolution: concernS,
              face_and_texture: faceS,
              maintenance_and_preference: maintPrefS,
              donation_alignment: donS,
            },
            reason:
              payload.donation_goal === "growing_to_donate" && t.preserves_length
                ? `Removes only ~${removal.toFixed(1)} cm to tidy ends without delaying donation readiness.`
                : `Addresses ${payload.primary_concern.replaceAll("_", " ")} while matching your ${payload.face_shape.toLowerCase()} face proportions.`,
            maintenance_note: t.maintenance_note,
          };
        })
        .sort((a, b) => b.total_score - a.total_score)
        .slice(0, payload.top_k || 5)
        .map((item, idx) => ({ ...item, rank: idx + 1 }));

      return {
        sex,
        primary_concern: payload.primary_concern,
        donation_goal: payload.donation_goal,
        recommendations: ranked,
      };
    },
    getAnalyticsSummary: async () => {
      const realVisits = state.visits.filter((v) => !v.is_synthetic);
      const weighed = realVisits.filter((v) => v.actual_weight_g != null);
      const totalWeighed = Number(
        weighed.reduce((s, v) => s + Number(v.actual_weight_g), 0).toFixed(2)
      );
      const paired = weighed.filter((v) => v.predicted_weight_g != null);
      const mae = paired.length
        ? Number(
            (
              paired.reduce((s, v) => s + Math.abs(v.predicted_weight_g - v.actual_weight_g), 0) /
              paired.length
            ).toFixed(2)
          )
        : null;
      const growth = computeGrowthRate(state.measurements);
      const latest = state.measurements[state.measurements.length - 1];
      return {
        scan_count: state.scans.length,
        real_visit_count: realVisits.length,
        weighed_visit_count: weighed.length,
        total_weighed_clippings_g: totalWeighed,
        mean_abs_error_g: mae,
        measurement_count: state.measurements.length,
        latest_length_cm: latest ? latest.length_cm : null,
        latest_length_inches: latest ? latest.length_inches : null,
        estimated_growth_rate_cm_per_month: growth.rate,
        growth_estimation_mode: growth.mode,
        donation_mode: state.donationPlan.mode,
        donation_organization: state.donationPlan.organization,
        donation_is_eligible: state.donationPlan.is_eligible,
        donation_months_remaining: state.donationPlan.predicted_months_remaining,
        bundles_per_wig: 9,
        ml_benchmark: {
          selected_model: "xgboost",
          model_version: "xgboost-physics-v1",
          overall_mae_g: 8.081,
          overall_r2: 0.8951,
          male_mae_g: 4.347,
          female_mae_g: 11.816,
        },
      };
    },
  };
}
