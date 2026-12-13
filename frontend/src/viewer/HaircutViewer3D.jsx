import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Box, RotateCcw } from "lucide-react";
import { DEFAULT_HAIR_HEX, VIEWER_TOKENS } from "../styles/theme";
import { buildBust, contactShadow } from "./studioBust";
import { buildHair } from "./proceduralHair";
import { buildRemovalPreview, isHairMesh } from "./removalPreview";

const ANGLES = { reset: -.34, front: 0, left: -Math.PI / 2, right: Math.PI / 2, back: Math.PI };
const DISTANCE = 4.22;
const POLAR = Math.PI / 2 - .105;

function disposeObject(root) {
  const resources = new Set();
  const images = new Set();
  root.removeFromParent();
  root.traverse((node) => {
    if (node.geometry) resources.add(node.geometry);
    if (node.skeleton) resources.add(node.skeleton);
    if (!node.material) return;
    for (const mat of [node.material].flat()) {
      resources.add(mat);
      for (const value of Object.values(mat)) {
        if (value?.isTexture) {
          resources.add(value);
          if (value.image?.close) images.add(value.image);
        }
      }
    }
  });
  resources.forEach((resource) => resource.dispose());
  images.forEach((image) => image.close());
}

function createStudio(container, renderer) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .93;
  container.appendChild(renderer.domElement);

  const mobile = window.matchMedia("(pointer: coarse)").matches;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(VIEWER_TOKENS.background);
  const room = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  let environment;
  try {
    environment = generator.fromScene(room, .04, .1, 50, { size: mobile ? 64 : 128 });
  } finally {
    room.dispose();
    generator.dispose();
  }
  scene.environment = environment.texture;
  scene.environmentIntensity = .42;

  const key = new THREE.DirectionalLight(VIEWER_TOKENS.keyLight, 1.87);
  key.position.set(-3.4, 3.2, 2.1);
  const rim = new THREE.DirectionalLight(VIEWER_TOKENS.rimLight, 1.95);
  rim.position.set(2, 1.8, -1.95);
  const shadow = contactShadow();
  scene.add(key, rim, shadow);

  const camera = new THREE.PerspectiveCamera(27, 1, .1, 30);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, .125, 0);
  controls.enableDamping = true;
  controls.dampingFactor = .12;
  controls.enablePan = false;
  controls.minDistance = 1.54;
  controls.maxDistance = 6.4;
  controls.minPolarAngle = .36;
  controls.maxPolarAngle = 1.98;
  camera.position.setFromSphericalCoords(DISTANCE, POLAR, ANGLES.reset).add(controls.target);
  controls.update();

  let frame = 0, flight = null, disposed = false;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  function invalidate() {
    if (!frame && !disposed) frame = requestAnimationFrame(render);
  }
  function render(now) {
    frame = 0;
    if (flight) {
      const { start, from, turn, radius } = flight;
      const t = reduced.matches ? 1 : THREE.MathUtils.smoothstep(now - start, 0, 550);
      camera.position.setFromSphericalCoords(
        THREE.MathUtils.lerp(from.radius, radius, t),
        THREE.MathUtils.lerp(from.phi, POLAR, t),
        from.theta + turn * t
      ).add(controls.target);
      if (t === 1) flight = null;
      else invalidate();
    }
    // Damping schedules another frame via "change" only while the camera moves.
    controls.update();
    renderer.render(scene, camera);
  }
  function preset(name) {
    // Flush pending orbit inertia before interpolating around the shortest arc.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const delta = (ANGLES[name] ?? 0) - from.theta;
    flight = {
      start: performance.now(), from, turn: Math.atan2(Math.sin(delta), Math.cos(delta)),
      radius: name === "reset" ? DISTANCE : from.radius,
    };
    invalidate();
  }
  const cancel = () => { flight = null; };
  controls.addEventListener("start", cancel);
  controls.addEventListener("change", invalidate);
  const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
    if (!width || !height || disposed) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    // Cap fill cost on high-DPI displays without changing CSS layout.
    const pixels = mobile ? 245000 : 480000;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75,
      Math.sqrt(pixels / (width * height))));
    renderer.setSize(width, height, false);
    invalidate();
  });
  observer.observe(container);
  return {
    scene, invalidate, preset, mobile,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.removeEventListener("change", invalidate);
      controls.removeEventListener("start", cancel);
      controls.dispose();
      disposeObject(shadow);
      scene.environment = null;
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

async function loadTemplate(id, signal) {
  const path = "/models/haircuts/" + encodeURIComponent(id) + ".glb";
  const head = await fetch(path, { method: "HEAD", signal });
  // Some static hosts serve index.html with a successful status for missing files.
  if (head.status !== 405 && (!head.ok || head.headers.get("content-type")?.includes("text/html"))) return null;
  const response = await fetch(path, { signal });
  if (!response.ok) return null;
  const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "/models/haircuts/");
  if (!gltf.scene) return null;
  if (!gltf.scene.getObjectByProperty("isMesh", true)) {
    disposeObject(gltf.scene);
    return null;
  }
  return gltf.scene;
}

function tintHair(root, hex) {
  if (typeof root.userData.tint === "function") {
    root.userData.tint(hex);
    return;
  }
  root.traverse((node) => {
    if (!isHairMesh(node)) return;
    for (const material of [node.material].flat()) material.color?.set(hex || DEFAULT_HAIR_HEX);
  });
}

export default function HaircutViewer3D({
  templateId = "long_layered_trim",
  templateName = "Long Layered Trim",
  hairColorHex = DEFAULT_HAIR_HEX,
  onHairColorChange,
  hairTexture = "straight",
  faceShape = "Oval",
  currentLengthCm = 0,
  estimatedRemovalCm = 0,
}) {
  const containerRef = useRef(null);
  const studioRef = useRef(null);
  const hairRef = useRef(null);
  const [webglError, setWebglError] = useState(null);
  const [asset, setAsset] = useState(null);
  const [showRemoval, setShowRemoval] = useState(false);
  const removal = Number.isFinite(currentLengthCm) && Number.isFinite(estimatedRemovalCm)
    ? Math.max(0, Math.min(currentLengthCm, estimatedRemovalCm)) : 0;
  const visibleRemoval = showRemoval ? removal : 0;

  useEffect(() => {
    const container = containerRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
    } catch {
      setWebglError("WebGL is disabled in this browser environment.");
      return;
    }
    let studio;
    try {
      studio = createStudio(container, renderer);
    } catch {
      renderer.dispose();
      renderer.domElement.remove();
      setWebglError("This device could not initialize the 3D studio.");
      return;
    }
    studioRef.current = studio;
    return () => {
      studioRef.current = null;
      studio.dispose();
    };
  }, []);

  useEffect(() => {
    const studio = studioRef.current;
    if (!studio) return;
    const bust = buildBust(faceShape, studio.mobile);
    studio.scene.add(bust);
    studio.invalidate();
    return () => disposeObject(bust);
  }, [faceShape]);

  useEffect(() => {
    if (!studioRef.current) return;
    setAsset(null);
    const controller = new AbortController();
    const { signal } = controller;
    let model;
    loadTemplate(templateId, signal).catch(() => null).then((result) => {
      if (signal.aborted) {
        if (result) disposeObject(result);
        return;
      }
      model = result;
      setAsset({ id: templateId, model });
    });
    return () => {
      controller.abort();
      if (model) disposeObject(model);
    };
  }, [templateId]);

  const current = asset?.id === templateId ? asset : null;
  const profile = current?.model ? null : faceShape;
  const texture = current?.model ? null : hairTexture;
  useEffect(() => {
    const studio = studioRef.current;
    if (!studio || !current) return;
    const hair = current.model || buildHair(current.id, texture, profile, studio.mobile);
    hairRef.current = hair;
    studio.scene.add(hair);
    studio.invalidate();
    return () => {
      hairRef.current = null;
      if (!current.model) disposeObject(hair);
      studio.invalidate();
    };
  }, [current, profile, texture]);

  useEffect(() => {
    if (!hairRef.current) return;
    tintHair(hairRef.current, hairColorHex);
    studioRef.current.invalidate();
  }, [current, profile, texture, hairColorHex]);

  useEffect(() => {
    const studio = studioRef.current;
    if (!visibleRemoval || !studio || !current || !hairRef.current) return;
    const preview = buildRemovalPreview(hairRef.current, visibleRemoval);
    studio.scene.add(preview);
    studio.invalidate();
    return () => {
      disposeObject(preview);
      studio.invalidate();
    };
  }, [current, profile, texture, visibleRemoval]);

  function setCameraPreset(name) {
    studioRef.current?.preset(name);
  }

  return (
    <div className="viewer-stage">
      <div className="viewer-canvas-wrap">
        {webglError ? (
          <div className="viewer-fallback">
            <Box size={22} aria-hidden="true" />
            <strong>3D Preview Unavailable</strong>
            <p className="text-sm text-secondary">
              {webglError} Selected template: {templateName}.
            </p>
          </div>
        ) : (
          <div
            ref={containerRef}
            className="viewer-canvas-host"
            role="img"
            aria-label={`Interactive 3D preview of ${templateName}`}
          />
        )}
      </div>

      <div className="viewer-toolbar">
        <div className="viewer-heading">
          <div className="stack-xs">
            <strong className="text-sm">{templateName}</strong>
            {!webglError && (
              <span className="badge badge--neutral" role="status">
                {!current ? "Loading…" : current.model ? "Custom model" : "Procedural preview"}
              </span>
            )}
          </div>
          {onHairColorChange ? (
            <label htmlFor="viewer-tint-picker" className="viewer-tint-control">
              <input
                id="viewer-tint-picker"
                type="color"
                className="color-picker-input"
                aria-label="Hair tint color"
                value={hairColorHex || DEFAULT_HAIR_HEX}
                onChange={(e) => onHairColorChange(e.target.value.toUpperCase())}
              />
              <span className="text-xs text-muted">Hair tint</span>
            </label>
          ) : (
            <span
              className="swatch-dot"
              style={{ backgroundColor: hairColorHex || DEFAULT_HAIR_HEX }}
              aria-hidden="true"
            />
          )}
        </div>

        <div className="viewer-angles" role="group" aria-label="Camera angles" hidden={!!webglError}>
          {["front", "left", "right", "back"].map((angle) => (
            <button
              key={angle}
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setCameraPreset(angle)}
            >
              {angle[0].toUpperCase() + angle.slice(1)}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            aria-label="Reset 3D camera"
            title="Reset 3D camera"
            onClick={() => setCameraPreset("reset")}
          >
            <RotateCcw size={15} aria-hidden="true" />
          </button>
        </div>

        {!webglError && removal > 0 && (
          <div className="viewer-removal">
            <button
              type="button"
              className={`btn btn-sm ${showRemoval ? "btn-primary" : "btn-outline"}`}
              aria-pressed={showRemoval}
              disabled={!current}
              onClick={() => setShowRemoval((shown) => !shown)}
            >
              {showRemoval ? "Hide length removed" : "Show length removed"}
            </button>
            <span className="mono text-xs text-secondary" role="status">
              <span>≈{removal} cm off</span>{" "}
              <span>{Number(Math.max(0, currentLengthCm - removal).toFixed(1))} cm left</span>
            </span>
          </div>
        )}

        {!webglError && (
          <p className="text-xs text-muted">
            Drag to rotate. Pinch or scroll to zoom. Reset restores the starting angle and zoom.
          </p>
        )}
      </div>
    </div>
  );
}
