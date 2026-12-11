const WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";
const HAIR_SEGMENTER_URL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite";
const FACE_LANDMARKER_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task";

let segmenterPromise = null;
let landmarkerPromise = null;

async function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unable to decode image for analysis."));
    img.src = src;
  });
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  ).toUpperCase();
}

function fallbackColorSample(img) {
  const w = 128;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(Math.floor(w * 0.28), 8, Math.floor(w * 0.44), Math.floor(h * 0.28));

  const reds = [];
  const greens = [];
  const blues = [];
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum > 18 && lum < 225) {
      reds.push(r);
      greens.push(g);
      blues.push(b);
    }
  }
  if (!reds.length) return "#2C221E";
  reds.sort((a, b) => a - b);
  greens.sort((a, b) => a - b);
  blues.sort((a, b) => a - b);
  const mid = Math.floor(reds.length / 2);
  return rgbToHex(reds[mid], greens[mid], blues[mid]);
}

function classifyFaceShape(landmarks) {
  if (!landmarks || landmarks.length < 460) return "Oval";
  const dist = (a, b) =>
    Math.hypot(landmarks[a].x - landmarks[b].x, landmarks[a].y - landmarks[b].y);

  const foreheadW = dist(103, 332);
  const cheekW = dist(234, 454);
  const jawW = dist(58, 288);
  const faceH = dist(10, 152);

  if (cheekW <= 0 || faceH <= 0) return "Oval";
  const heightRatio = faceH / cheekW;
  const jawRatio = jawW / cheekW;
  const foreheadRatio = foreheadW / cheekW;

  if (heightRatio >= 1.48) return "Oblong";
  if (heightRatio <= 1.16) return "Round";
  if (jawRatio >= 0.88 && foreheadRatio >= 0.86) return "Square";
  if (jawRatio <= 0.72 && foreheadRatio >= 0.82) return "Heart";
  return "Oval";
}

async function getVisionModels() {
  const vision = await import("@mediapipe/tasks-vision");
  const { FilesetResolver, ImageSegmenter, FaceLandmarker } = vision;
  const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);

  if (!segmenterPromise) {
    segmenterPromise = ImageSegmenter.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: HAIR_SEGMENTER_URL,
        delegate: "GPU",
      },
      runningMode: "IMAGE",
      outputCategoryMask: true,
      outputConfidenceMasks: false,
    }).catch(() =>
      ImageSegmenter.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: HAIR_SEGMENTER_URL,
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        outputCategoryMask: true,
        outputConfidenceMasks: false,
      })
    );
  }

  if (!landmarkerPromise) {
    landmarkerPromise = FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: FACE_LANDMARKER_URL,
        delegate: "GPU",
      },
      runningMode: "IMAGE",
      numFaces: 1,
    }).catch(() =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_URL,
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        numFaces: 1,
      })
    );
  }

  const [segmenter, landmarker] = await Promise.all([segmenterPromise, landmarkerPromise]);
  return { segmenter, landmarker };
}

/**
 * Run on-device MediaPipe Hair Segmentation + Face Landmarking on a photo DataURL/ObjectURL.
 * Falls back cleanly to canvas color sampling when WebGL/CDN WASM is unavailable offline.
 */
export async function analyzeFrontPhoto(imageUrl) {
  const img = await loadImageElement(imageUrl);

  try {
    const { segmenter, landmarker } = await getVisionModels();
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const width = Math.max(64, Math.round((img.naturalWidth || img.width) * scale));
    const height = Math.max(64, Math.round((img.naturalHeight || img.height) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, width, height);

    const segResult = segmenter.segment(canvas);
    const mask = segResult?.categoryMask?.getAsUint8Array?.();
    const imgData = ctx.getImageData(0, 0, width, height);
    const pixels = imgData.data;

    let hairPixels = 0;
    const reds = [];
    const greens = [];
    const blues = [];

    if (mask && mask.length === width * height) {
      for (let idx = 0; idx < mask.length; idx += 1) {
        if (mask[idx] === 1) {
          hairPixels += 1;
          const p = idx * 4;
          const r = pixels[p];
          const g = pixels[p + 1];
          const b = pixels[p + 2];
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (lum > 14 && lum < 230 && idx % 3 === 0) {
            reds.push(r);
            greens.push(g);
            blues.push(b);
          }
          // Warm terracotta segmentation tint overlay
          pixels[p] = Math.round(r * 0.68 + 156 * 0.32);
          pixels[p + 1] = Math.round(g * 0.68 + 68 * 0.32);
          pixels[p + 2] = Math.round(b * 0.68 + 38 * 0.32);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    let hairColorHex = "#2C221E";
    if (reds.length >= 25) {
      reds.sort((a, b) => a - b);
      greens.sort((a, b) => a - b);
      blues.sort((a, b) => a - b);
      const mid = Math.floor(reds.length / 2);
      hairColorHex = rgbToHex(reds[mid], greens[mid], blues[mid]);
    } else {
      hairColorHex = fallbackColorSample(img);
    }

    const faceResult = landmarker.detect(canvas);
    const faceShape = classifyFaceShape(faceResult?.faceLandmarks?.[0]);
    const hairCoveragePct = mask
      ? Number(((hairPixels / mask.length) * 100).toFixed(1))
      : null;

    return {
      mode: "mediapipe",
      hairColorHex,
      faceShape,
      hairCoveragePct,
      maskPreviewUrl: canvas.toDataURL("image/jpeg", 0.85),
      note:
        hairCoveragePct !== null
          ? `Detected ${hairCoveragePct}% hair region and ${faceShape} face proportions on-device.`
          : "On-device vision completed.",
    };
  } catch {
    const sampledHex = fallbackColorSample(img);
    return {
      mode: "fallback",
      hairColorHex: sampledHex,
      faceShape: "Oval",
      hairCoveragePct: null,
      maskPreviewUrl: null,
      note: "MediaPipe WASM/model assets could not load in this environment; sampled dominant hair tone locally and kept manual controls editable.",
    };
  }
}
