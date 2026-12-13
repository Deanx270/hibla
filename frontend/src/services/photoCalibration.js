// Limit pixel reads to a small, consistent scale, even for large phone photos.
const SAMPLE_EDGE = 480;

export function imageQualityWarnings({ data, width, height }, sourceWidth, sourceHeight) {
  const luma = new Float32Array(width * height);
  let sum = 0, shadows = 0, highlights = 0;
  for (let i = 0; i < luma.length; i++) {
    const j = i * 4;
    const value = .2126 * data[j] + .7152 * data[j + 1] + .0722 * data[j + 2];
    luma[i] = value;
    sum += value;
    if (value <= 5) shadows++;
    if (value >= 250) highlights++;
  }

  // Four-neighbor Laplacian. Exclude borders to avoid artificial edges.
  let total = 0, squares = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = luma[i - 1] + luma[i + 1] + luma[i - width] + luma[i + width] - 4 * luma[i];
      total += lap;
      squares += lap * lap;
    }
  }
  const count = (width - 2) * (height - 2);
  const mean = sum / luma.length;
  const warnings = [];
  // These are retake suggestions. Uniform backgrounds can also have few edges.
  if (mean < 48 || shadows > .35 * luma.length) {
    warnings.push("Too dark in places. Try brighter, even light.");
  } else if (mean > 220 || highlights > .35 * luma.length) {
    warnings.push("Bright areas may hide detail. Reduce glare.");
  }
  if (width > 2 && height > 2 && squares / count - (total / count) ** 2 < 45) {
    warnings.push("Possibly blurry. Focus on the hair and hold still.");
  }
  if (Math.min(sourceWidth, sourceHeight) < 480) {
    warnings.push("Low resolution. Try the original photo.");
  }
  return warnings;
}

export function checkPhotoQuality(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, SAMPLE_EDGE / Math.max(width, height));
  const sample = document.createElement("canvas");
  sample.width = Math.max(1, Math.round(width * scale));
  sample.height = Math.max(1, Math.round(height * scale));
  const ctx = sample.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, sample.width, sample.height);
  return imageQualityWarnings(ctx.getImageData(0, 0, sample.width, sample.height), width, height);
}

export const RULER_CM = 15;

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Points use original image pixels, independent of viewport size and orientation.
export function measurePhoto(points) {
  if (points.length < 2) return {};
  const pixelsPerCm = distance(points[0], points[1]) / RULER_CM;
  if (!(pixelsPerCm > 0)) return { error: "Mark two different ends of the ruler." };
  if (points.length < 4) return { pixelsPerCm };
  const length = distance(points[2], points[3]) / pixelsPerCm;
  if (!(length >= .5 && length <= 150)) {
    return { error: "Check your marks. Hair length must be between 0.5 and 150 cm." };
  }
  return { pixelsPerCm, lengthCm: Number(length.toFixed(1)) };
}
