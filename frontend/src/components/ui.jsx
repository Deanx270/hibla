import { useEffect, useId, useRef } from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from "lucide-react";

export function Button({
  children,
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  type = "button",
  className = "",
  disabled = false,
  ...props
}) {
  const classes = [
    "btn",
    `btn-${variant}`,
    size === "sm" ? "btn-sm" : "",
    fullWidth ? "btn-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? "Working…" : children}
    </button>
  );
}

export function Field({
  id,
  label,
  required = false,
  hint,
  error,
  children,
}) {
  const autoId = useId();
  const fieldId = id || autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field">
      <label className="field-label" htmlFor={fieldId}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {hint ? (
        <span id={hintId} className="field-hint">
          {hint}
        </span>
      ) : null}
      {children({
        id: fieldId,
        "aria-describedby": describedBy,
        "aria-invalid": error ? "true" : undefined,
        required,
      })}
      {error ? (
        <span id={errId} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function TextInput({
  id,
  name,
  label,
  hint,
  error,
  required = false,
  className = "",
  ...inputProps
}) {
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required}>
      {(a11y) => (
        <input
          name={name}
          className={`input-control ${className}`.trim()}
          {...a11y}
          {...inputProps}
        />
      )}
    </Field>
  );
}

export function SelectInput({
  id,
  name,
  label,
  hint,
  error,
  required = false,
  options = [],
  className = "",
  ...selectProps
}) {
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required}>
      {(a11y) => (
        <select
          name={name}
          className={`select-control ${className}`.trim()}
          {...a11y}
          {...selectProps}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function RadioGroup({ legend, name, value, onChange, options = [] }) {
  return (
    <fieldset className="radio-fieldset">
      <legend className="radio-legend">{legend}</legend>
      <div className="radio-row">
        {options.map((opt) => {
          const checked = value === opt.value;
          return (
            <label key={opt.value} className="radio-pill">
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={checked}
                onChange={() => onChange(opt.value)}
              />
              <span>{opt.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const BANNER_ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

export function StatusBanner({ tone = "info", children, action }) {
  const Icon = BANNER_ICONS[tone] || Info;
  const role = tone === "error" ? "alert" : "status";

  return (
    <div className={`status-banner status-banner--${tone}`} role={role}>
      <Icon size={18} strokeWidth={2} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ flex: "1 1 auto" }}>{children}</div>
      {action ? <div style={{ flexShrink: 0 }}>{action}</div> : null}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state">
      {Icon ? <Icon size={22} aria-hidden="true" color="var(--color-primary)" /> : null}
      <div className="stack-sm">
        <h3 style={{ fontSize: "var(--text-lg)" }}>{title}</h3>
        <p style={{ color: "var(--color-ink-secondary)", fontSize: "var(--text-sm)", maxWidth: "56ch" }}>
          {description}
        </p>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export function SkeletonBlock({ rows = 3 }) {
  return (
    <div className="surface-panel stack-md" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="skeleton-line"
          style={{ inlineSize: idx === 0 ? "58%" : idx % 2 === 1 ? "94%" : "76%" }}
        />
      ))}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-title" id="page-heading" tabIndex={-1}>
          {title}
        </h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="row-wrap">{actions}</div> : null}
    </header>
  );
}

export function MetricStrip({ items = [] }) {
  return (
    <div className="metric-strip" role="region" aria-label="Key metrics">
      {items.map((item) => (
        <div className="metric-cell" key={item.label}>
          <span className="metric-label">{item.label}</span>
          <span className="metric-value">{item.value}</span>
          {item.hint ? <span className="metric-hint">{item.hint}</span> : null}
        </div>
      ))}
    </div>
  );
}

export function ModalDialog({ open, onClose, title, children }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="hibla-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="row-between" style={{ marginBottom: "var(--space-4)" }}>
        <h2 id={titleId} style={{ fontSize: "var(--text-xl)" }}>
          {title}
        </h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
