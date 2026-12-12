import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Box, RotateCcw } from "lucide-react";
import { DEFAULT_HAIR_HEX, VIEWER_TOKENS } from "../styles/theme";

const VIEW_PRESETS = {
  front: [0, 0.28, 2.35],
  left: [-2.25, 0.28, 0.45],
  right: [2.25, 0.28, 0.45],
  back: [0, 0.34, -2.35],
};

function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

function buildBustGroup() {
  const bust = new THREE.Group();
  bust.name = "hibla_bust";

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(VIEWER_TOKENS.bustClay),
    roughness: 0.72,
    metalness: 0.04,
  });

  const headGeo = new THREE.SphereGeometry(0.42, 32, 24);
  headGeo.scale(0.84, 1.08, 0.94);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 0.36, 0);
  bust.add(head);

  const noseGeo = new THREE.ConeGeometry(0.045, 0.14, 12);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.34, 0.405);
  bust.add(nose);

  const neckGeo = new THREE.CylinderGeometry(0.155, 0.195, 0.34, 24);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, -0.08, -0.02);
  bust.add(neck);

  const shoulderGeo = new THREE.SphereGeometry(0.58, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
  shoulderGeo.scale(1.18, 0.46, 0.62);
  const shoulders = new THREE.Mesh(shoulderGeo, skinMat);
  shoulders.position.set(0, -0.45, -0.03);
  bust.add(shoulders);

  return bust;
}

function addStrand(group, mat, { x, y, z, rx = 0, ry = 0, rz = 0, sx = 0.2, sy = 0.7, sz = 0.14 }) {
  const geo = new THREE.CapsuleGeometry(0.18, 0.75, 8, 16);
  geo.scale(sx / 0.2, sy / 0.75, sz / 0.18);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  group.add(mesh);
}

function buildProceduralHaircut(templateId, hairColorHex) {
  const hairGroup = new THREE.Group();
  hairGroup.name = `haircut_${templateId}`;

  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hairColorHex || DEFAULT_HAIR_HEX),
    roughness: 0.48,
    metalness: 0.08,
  });

  const capGeo = new THREE.SphereGeometry(0.435, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.58);
  capGeo.scale(0.87, 1.07, 0.96);
  const cap = new THREE.Mesh(capGeo, hairMat);
  cap.position.set(0, 0.4, -0.025);
  cap.rotation.x = -0.14;
  hairGroup.add(cap);

  switch (templateId) {
    case "buzz_reset_cut": {
      cap.scale.set(0.85, 1.03, 0.94);
      break;
    }

    case "clean_low_taper": {
      const topGeo = new THREE.SphereGeometry(0.32, 24, 16);
      topGeo.scale(0.95, 0.42, 1.12);
      const top = new THREE.Mesh(topGeo, hairMat);
      top.position.set(0, 0.75, 0.02);
      top.rotation.x = -0.1;
      hairGroup.add(top);

      const backTap = new THREE.CylinderGeometry(
        0.32,
        0.26,
        0.28,
        20,
        1,
        false,
        Math.PI * 0.68,
        Math.PI * 0.64
      );
      const backMesh = new THREE.Mesh(backTap, hairMat);
      backMesh.position.set(0, 0.24, -0.06);
      hairGroup.add(backMesh);
      break;
    }

    case "textured_crop_fade": {
      const cropGeo = new THREE.BoxGeometry(0.56, 0.2, 0.64, 6, 4, 6);
      const crop = new THREE.Mesh(cropGeo, hairMat);
      crop.position.set(0, 0.77, 0.05);
      crop.rotation.x = 0.08;
      hairGroup.add(crop);

      [-0.16, -0.05, 0.06, 0.17].forEach((xPos, i) => {
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: 0.68,
          z: 0.31,
          rx: 0.55,
          rz: (i - 1.5) * 0.06,
          sx: 0.075,
          sy: 0.14,
          sz: 0.06,
        });
      });
      break;
    }

    case "classic_scissor_trim": {
      const crownGeo = new THREE.SphereGeometry(0.39, 24, 16);
      crownGeo.scale(0.94, 0.5, 1.06);
      const crown = new THREE.Mesh(crownGeo, hairMat);
      crown.position.set(0.02, 0.74, 0.01);
      crown.rotation.z = -0.08;
      hairGroup.add(crown);
      [-0.31, 0.31].forEach((xPos) => {
        addStrand(hairGroup, hairMat, { x: xPos, y: 0.42, z: -0.02, sx: 0.09, sy: 0.28, sz: 0.18 });
      });
      addStrand(hairGroup, hairMat, { x: 0, y: 0.32, z: -0.34, sx: 0.24, sy: 0.34, sz: 0.11 });
      break;
    }

    case "medium_layered_flow": {
      const waveGeo = new THREE.SphereGeometry(0.44, 28, 18);
      waveGeo.scale(0.96, 0.52, 1.12);
      const wave = new THREE.Mesh(waveGeo, hairMat);
      wave.position.set(0, 0.73, -0.02);
      hairGroup.add(wave);
      [-0.36, 0.36].forEach((xPos) => {
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: 0.3,
          z: -0.03,
          rz: xPos < 0 ? 0.12 : -0.12,
          sx: 0.12,
          sy: 0.46,
          sz: 0.22,
        });
      });
      addStrand(hairGroup, hairMat, { x: 0, y: 0.2, z: -0.35, sx: 0.32, sy: 0.52, sz: 0.14 });
      break;
    }

    case "medium_blunt_reset":
    case "donation_chop_bob": {
      const isShort = templateId === "donation_chop_bob";
      const dropY = isShort ? 0.22 : 0.12;
      const lenY = isShort ? 0.54 : 0.66;
      [-0.37, 0.37].forEach((xPos) => {
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: dropY,
          z: 0.02,
          rz: xPos < 0 ? 0.08 : -0.08,
          sx: 0.13,
          sy: lenY,
          sz: 0.26,
        });
      });
      [-0.22, 0, 0.22].forEach((xPos) => {
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: dropY - 0.02,
          z: -0.33,
          sx: 0.18,
          sy: lenY + 0.04,
          sz: 0.13,
        });
      });
      break;
    }

    case "shoulder_lob_textured": {
      [-0.38, 0.38].forEach((xPos) => {
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: 0.04,
          z: 0.03,
          rz: xPos < 0 ? 0.12 : -0.12,
          sx: 0.14,
          sy: 0.78,
          sz: 0.25,
        });
      });
      [-0.24, 0, 0.24].forEach((xPos, idx) => {
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: 0.02 - (idx === 1 ? 0.04 : 0),
          z: -0.35,
          sx: 0.19,
          sy: 0.84,
          sz: 0.14,
        });
      });
      break;
    }

    case "long_layered_trim":
    case "long_minimal_trim":
    default: {
      const isMinimal = templateId === "long_minimal_trim";
      const backSy = isMinimal ? 1.15 : 1.02;
      const sideSy = isMinimal ? 1.02 : 0.86;
      [-0.39, 0.39].forEach((xPos) => {
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: isMinimal ? -0.1 : -0.02,
          z: 0.04,
          rz: xPos < 0 ? 0.1 : -0.1,
          sx: 0.14,
          sy: sideSy,
          sz: 0.24,
        });
      });
      [-0.26, -0.09, 0.09, 0.26].forEach((xPos, idx) => {
        const taper = idx === 1 || idx === 2 ? 0.08 : 0;
        addStrand(hairGroup, hairMat, {
          x: xPos,
          y: isMinimal ? -0.14 : -0.08 - taper,
          z: -0.35,
          sx: 0.17,
          sy: backSy + taper,
          sz: 0.15,
        });
      });
      break;
    }
  }

  return hairGroup;
}

export default function HaircutViewer3D({
  templateId = "long_layered_trim",
  templateName = "Long Layered Trim",
  hairColorHex = DEFAULT_HAIR_HEX,
  onHairColorChange,
}) {
  const containerRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const hairSlotRef = useRef(null);

  const [webglError, setWebglError] = useState(null);
  const [assetMode, setAssetMode] = useState("procedural");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
    } catch {
      setWebglError("WebGL is disabled in this browser environment.");
      return undefined;
    }

    setWebglError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 360, container.clientHeight || 280);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(VIEWER_TOKENS.background);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || 360) / (container.clientHeight || 280),
      0.1,
      50
    );
    camera.position.set(...VIEW_PRESETS.front);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.24, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 1.45;
    controls.maxDistance = 4.2;
    controls.minPolarAngle = 0.55;
    controls.maxPolarAngle = 2.05;
    controls.update();
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight(
      VIEWER_TOKENS.hemiSky,
      VIEWER_TOKENS.hemiGround,
      1.15
    );
    const keyLight = new THREE.DirectionalLight(VIEWER_TOKENS.keyLight, 1.35);
    keyLight.position.set(2.2, 3.0, 2.5);
    const rimLight = new THREE.DirectionalLight(VIEWER_TOKENS.rimLight, 0.55);
    rimLight.position.set(-2.4, 1.4, -2.0);
    scene.add(hemi, keyLight, rimLight);

    const bust = buildBustGroup();
    const hairSlot = new THREE.Group();
    hairSlot.name = "hibla_hair_slot";
    hairSlotRef.current = hairSlot;
    scene.add(bust, hairSlot);

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width === 0 || rect.height === 0) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
    });
    resizeObserver.observe(container);

    let frameId = 0;
    const renderLoop = () => {
      controls.update();
      renderer.render(scene, camera);
      frameId = window.requestAnimationFrame(renderLoop);
    };
    renderLoop();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      if (renderer.domElement?.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const slot = hairSlotRef.current;
    if (!slot) return undefined;

    let cancelled = false;

    function clearSlot() {
      while (slot.children.length > 0) {
        const child = slot.children[0];
        slot.remove(child);
        disposeObject3D(child);
      }
    }

    async function loadHairTemplate() {
      const glbPath = `/models/haircuts/${templateId}.glb`;
      let hasGlb = false;
      try {
        const headResp = await fetch(glbPath, { method: "HEAD" });
        const contentType = headResp.headers.get("content-type") || "";
        hasGlb =
          headResp.ok &&
          (contentType.includes("gltf") ||
            contentType.includes("octet-stream") ||
            contentType === "");
      } catch {
        hasGlb = false;
      }

      if (cancelled) return;

      if (hasGlb) {
        try {
          const loader = new GLTFLoader();
          const gltf = await loader.loadAsync(glbPath);
          if (cancelled) {
            disposeObject3D(gltf.scene);
            return;
          }
          clearSlot();
          gltf.scene.traverse((node) => {
            if (node.isMesh && node.material && !node.name.toLowerCase().includes("head")) {
              node.material.color = new THREE.Color(hairColorHex || DEFAULT_HAIR_HEX);
            }
          });
          slot.add(gltf.scene);
          setAssetMode("glb");
          return;
        } catch {
          // Fall through cleanly to procedural sculpted geometry
        }
      }

      clearSlot();
      slot.add(buildProceduralHaircut(templateId, hairColorHex));
      setAssetMode("procedural");
    }

    loadHairTemplate();
    return () => {
      cancelled = true;
    };
  }, [templateId, hairColorHex]);

  function setCameraPreset(presetKey) {
    const pos = VIEW_PRESETS[presetKey] || VIEW_PRESETS.front;
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(...pos);
    controlsRef.current.target.set(0, 0.24, 0);
    controlsRef.current.update();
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
        <div className="row-wrap">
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
          <strong className="text-sm">{templateName}</strong>
          <span className="badge badge--neutral">
            {assetMode === "glb" ? "Custom GLB Mesh" : "Procedural 3D Template"}
          </span>
        </div>

        <div className="row-wrap" role="group" aria-label="Camera angles">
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
            className="btn btn-ghost btn-sm"
            aria-label="Reset 3D camera"
            onClick={() => setCameraPreset("front")}
          >
            <RotateCcw size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
