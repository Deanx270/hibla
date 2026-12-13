import test from "node:test";
import assert from "node:assert/strict";
import {
  validateDateIso,
  validateEmail,
  validateHaircutRemoval,
  validateHexColor,
  validateNonEmptyText,
  validateNumberRange,
  validateProfileCode,
} from "../src/utils/validators.js";

test("validateEmail rejects blank, whitespace, and malformed addresses", () => {
  assert.ok(validateEmail(""));
  assert.ok(validateEmail("   "));
  assert.ok(validateEmail("not-an-email"));
  assert.equal(validateEmail("subject@example.com"), null);
});

test("validateNumberRange guards required, NaN, Infinity, and min/max bounds", () => {
  assert.ok(validateNumberRange("", { label: "Length", min: 0.5, max: 150 }));
  assert.equal(validateNumberRange("", { label: "Weight", min: 0, max: 2000, required: false }), null);
  assert.ok(validateNumberRange("abc", { label: "Length", min: 0.5, max: 150 }));
  assert.ok(validateNumberRange("Infinity", { label: "Length", min: 0.5, max: 150 }));
  assert.ok(validateNumberRange("-5", { label: "Length", min: 0.5, max: 150 }));
  assert.ok(validateNumberRange("200", { label: "Length", min: 0.5, max: 150 }));
  assert.equal(validateNumberRange("32.5", { label: "Length", min: 0.5, max: 150 }), null);
});

test("validateDateIso verifies calendar validity as well as YYYY-MM-DD shape", () => {
  assert.ok(validateDateIso("", "Measurement date"));
  assert.ok(validateDateIso("2026-02-30", "Measurement date"));
  assert.ok(validateDateIso("12/12/2026", "Measurement date"));
  assert.equal(validateDateIso("2026-12-12", "Measurement date"), null);
});

test("validateNonEmptyText trims whitespace-only strings and enforces max length", () => {
  assert.ok(validateNonEmptyText("   ", { label: "Condition notes" }));
  assert.ok(validateNonEmptyText("x".repeat(256), { label: "Condition notes", maxLength: 255 }));
  assert.equal(validateNonEmptyText("  healthy  ", { label: "Condition notes" }), null);
});

test("validateHexColor and validateHaircutRemoval reject invalid values", () => {
  assert.ok(validateHexColor("#12345"));
  assert.ok(validateHexColor("red"));
  assert.equal(validateHexColor("#2C221E"), null);

  assert.ok(validateHaircutRemoval(20, 25));
  assert.equal(validateHaircutRemoval(20, 20), null);
  assert.equal(validateHaircutRemoval(32.5, 6.5), null);
});

test("validateProfileCode validates length and safe characters when provided", () => {
  assert.equal(validateProfileCode(""), null);
  assert.equal(validateProfileCode("   "), null);
  assert.ok(validateProfileCode("a"));
  assert.ok(validateProfileCode("bad code!"));
  assert.equal(validateProfileCode("subject_f01"), null);
});
