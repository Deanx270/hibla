import { test } from "node:test";
import assert from "node:assert/strict";
import { imageQualityWarnings } from "../src/services/photoCalibration.js";

function warningsFor(pixel, size = 800) {
  const data = new Uint8ClampedArray(32 * 32 * 4);
  for (let i = 0; i < data.length / 4; i++) {
    data.fill(pixel(i % 32), i * 4, i * 4 + 3);
  }
  return imageQualityWarnings({ data, width: 32, height: 32 }, size, size).join(" ");
}

test("detects soft detail independently of the original resolution", () => {
  assert.match(warningsFor(x => 90 + x), /blurry/);
  const sharp = x => x % 2 ? 80 : 180;
  assert.equal(warningsFor(sharp), "");
  assert.match(warningsFor(sharp, 240), /resolution/);
});

test("checks mean exposure and clipped highlights or shadows", () => {
  assert.match(warningsFor(() => 25), /dark/);
  assert.match(warningsFor(() => 230), /Bright/);
  assert.match(warningsFor(x => x % 2 ? 0 : 160), /dark/);
  assert.match(warningsFor(x => x % 2 ? 255 : 70), /Bright/);
});
