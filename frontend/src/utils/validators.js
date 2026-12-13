/**
 * Reusable client-side validation helpers preventing HTML attribute bypasses
 * (e.g. removing `required`, `min`, `max`, or `type="number"` via DevTools)
 * while matching FastAPI / Pydantic v2 constraints.
 */

export function validateEmail(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function validatePassword(value) {
  if (typeof value !== "string" || !value.trim()) return "Enter a password.";
  return value.length < 8 ? "Password must contain at least 8 characters." : null;
}

export function isAllowedOption(value, options) {
  return options.some((option) => option.value === value);
}

export function validateNumberRange(value, { label, min, max, required = true }) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    if (value) return label + " cannot contain only spaces.";
    return required ? `${label} is required.` : null;
  }
  const num = Number(raw);
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(num)) {
    return `${label} must be a valid number.`;
  }
  if (min !== undefined && num < min) {
    return `${label} must be at least ${min}.`;
  }
  if (max !== undefined && num > max) {
    return `${label} must be ${max} or less.`;
  }
  return null;
}

export function validateDateIso(value, label = "Date") {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return `${label} is required.`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return `${label} must use YYYY-MM-DD format.`;
  }
  const [y, m, d] = raw.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return `${label} is not a valid calendar date.`;
  }
  return null;
}

export function validateNonEmptyText(
  value,
  { label, minLength = 1, maxLength = 255, required = true }
) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) {
    if (value) return label + " cannot contain only spaces.";
    return required ? `${label} is required.` : null;
  }
  if (trimmed.length < minLength) {
    return `${label} must be at least ${minLength} character${minLength === 1 ? "" : "s"}.`;
  }
  if (trimmed.length > maxLength) {
    return `${label} must be ${maxLength} characters or fewer.`;
  }
  return null;
}

export function validateHexColor(value) {
  const raw = String(value ?? "").trim();
  if (!/^#[0-9A-Fa-f]{6}$/.test(raw)) {
    return "Hair color must be a valid #RRGGBB hex value.";
  }
  return null;
}

export function validateStyleLength(value) {
  return validateNumberRange(value, { label: "Current length (cm)", min: 2, max: 150 });
}

export function validateHaircutRemoval(preCutLengthCm, lengthRemovedCm) {
  const pre = Number(preCutLengthCm);
  const rem = Number(lengthRemovedCm);
  if (Number.isFinite(pre) && Number.isFinite(rem) && rem > pre) {
    return "Length removed cannot exceed pre-cut hair length.";
  }
  return null;
}

export function validateProfileCode(value) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return value ? "Subject code cannot contain only spaces." : null;
  if (trimmed.length < 2 || trimmed.length > 64) {
    return "Subject code must be between 2 and 64 characters.";
  }
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) {
    return "Use only letters, numbers, hyphens, or underscores in the subject code.";
  }
  return null;
}

export function hasErrors(errorMap) {
  return Object.values(errorMap).some(Boolean);
}

export function focusFirstInvalidField(formElement, errorMap) {
  if (!formElement) return;
  for (const [name, err] of Object.entries(errorMap)) {
    if (!err) continue;
    const target = formElement.querySelector(`[name="${name}"]`);
    if (target && typeof target.focus === "function") {
      target.focus();
      return;
    }
  }
}
