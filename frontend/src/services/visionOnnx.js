const CONFIG_URL = "/models/model_config.json";
const MODEL_URL = "/models/hair_mobilenetv2_int8.onnx";

const DEFAULT_CLASSES = [
  "healthy",
  "dry",
  "minor_split_ends",
  "severe_split_ends",
  "scalp_concern",
];

let cachedSession = null;
let cachedConfig = null;

function softmax(logits) {
  const maxVal = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxVal));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((v) => Number((v / sum).toFixed(4)));
}

async function loadImageToTensor(imageUrl, size = 224) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not decode image for ONNX concern classification."));
    el.src = imageUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  const floatData = new Float32Array(3 * size * size);
  const planeSize = size * size;

  for (let i = 0; i < planeSize; i += 1) {
    const p = i * 4;
    floatData[i] = (data[p] / 255 - mean[0]) / std[0];
    floatData[planeSize + i] = (data[p + 1] / 255 - mean[1]) / std[1];
    floatData[2 * planeSize + i] = (data[p + 2] / 255 - mean[2]) / std[2];
  }

  return floatData;
}

/**
 * Lazily inspect whether Notebook 03's quantized MobileNetV2 ONNX artifact has been
 * placed under /models/ and run client-side concern inference when present.
 */
export async function classifyHairConcerns(imageUrl) {
  try {
    if (!cachedConfig) {
      const cfgResp = await fetch(CONFIG_URL, { method: "GET" });
      const contentType = cfgResp.headers.get("content-type") || "";
      if (!cfgResp.ok || !contentType.includes("json")) {
        return {
          status: "awaiting_colab_export",
          concernScores: null,
          topConcern: null,
          note: "INT8 MobileNetV2 ONNX weights are not yet deployed in /models/. Confirm observed concern manually below.",
        };
      }
      cachedConfig = await cfgResp.json();
    }

    const ort = await import("onnxruntime-web/wasm");
    ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
    if (!cachedSession) {
      const modelCheck = await fetch(MODEL_URL, { method: "HEAD" });
      if (!modelCheck.ok) {
        return {
          status: "awaiting_colab_export",
          concernScores: null,
          topConcern: null,
          note: "ONNX weights file missing in /models/. Confirm observed hair concern manually below.",
        };
      }
      cachedSession = await ort.InferenceSession.create(MODEL_URL, {
        executionProviders: ["wasm"],
      });
    }

    const size = cachedConfig?.input_size || 224;
    const tensorData = await loadImageToTensor(imageUrl, size);
    const inputName = cachedSession.inputNames[0];
    const inputTensor = new ort.Tensor("float32", tensorData, [1, 3, size, size]);
    const results = await cachedSession.run({ [inputName]: inputTensor });
    const outputName = cachedSession.outputNames[0];
    const probs = softmax(Array.from(results[outputName].data));

    const classes = Array.isArray(cachedConfig?.classes)
      ? cachedConfig.classes
      : DEFAULT_CLASSES;
    const concernScores = {};
    let topConcern = classes[0] || "healthy";
    let topScore = -1;

    classes.forEach((label, idx) => {
      const score = probs[idx] ?? 0;
      concernScores[label] = score;
      if (score > topScore) {
        topScore = score;
        topConcern = label;
      }
    });

    return {
      status: "onnx_ready",
      concernScores,
      topConcern,
      note: `MobileNetV2 INT8 identified "${topConcern.replaceAll("_", " ")}" (${Math.round(
        topScore * 100
      )}% confidence).`,
    };
  } catch {
    return {
      status: "awaiting_colab_export",
      concernScores: null,
      topConcern: null,
      note: "INT8 MobileNetV2 ONNX artifact not yet exported to /models/. Confirm observed hair condition manually below.",
    };
  }
}
