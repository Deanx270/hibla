import * as THREE from "three";
import { VIEWER_TOKENS } from "../styles/theme";

const { smoothstep } = THREE.MathUtils;

export function isHairMesh(node) {
  return node.isMesh && !node.name.toLowerCase().includes("head");
}

// Sample the fitted model in studio coordinates. The overlay owns its buffers
// so changing the estimate cannot deform or dispose the selected haircut.
function sampleHair(root) {
  const parts = [];
  const bounds = new THREE.Box3();
  const p = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((node) => {
    if (!isHairMesh(node)) return;
    const source = node.geometry;
    const positions = new THREE.BufferAttribute(new Float32Array(source.attributes.position.count * 3), 3);
    for (let i = 0; i < positions.count; i++) {
      node.getVertexPosition(i, p).applyMatrix4(node.matrixWorld);
      positions.setXYZ(i, p.x, p.y, p.z);
      bounds.expandByPoint(p);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", positions);
    if (source.index) geometry.setIndex(source.index.clone());
    parts.push(geometry);
  });
  return { parts, bounds };
}

export function buildRemovalPreview(root, removalCm) {
  const { parts, bounds } = sampleHair(root);
  const group = new THREE.Group();
  if (!parts.length) return group;

  // Illustrative scale for the studio bust. Keep the longest donation cut
  // inside the initial camera framing.
  const length = Math.min(removalCm * .025, Math.max(.04, bounds.min.y + .69));
  const draped = bounds.min.y < .12;
  const point = new THREE.Vector3();
  const direction = new THREE.Vector3();

  // Limit the tint to the nearest surface. Otherwise hundreds of overlapping
  // translucent ribbons build up to an opaque mass.
  const depth = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, colorWrite: false, transparent: true, depthWrite: true,
  });
  const tint = new THREE.MeshBasicMaterial({
    color: VIEWER_TOKENS.removedHair, transparent: true, opacity: .42,
    vertexColors: true, side: THREE.DoubleSide, toneMapped: false,
    depthWrite: false, depthFunc: THREE.EqualDepth,
  });
  depth.forceSinglePass = tint.forceSinglePass = true;

  for (const geometry of parts) {
    const positions = geometry.attributes.position;
    const colors = new THREE.BufferAttribute(new Uint8Array(positions.count * 4), 4, true);
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      const { x, y, z } = point;
      let weight;
      if (draped) {
        // Grow out the free lengths, keeping the part and crown fixed.
        weight = smoothstep(.42 - y, 0, .42 - bounds.min.y);
        point.y -= length * weight;
        const shoulder = smoothstep(-point.y, .07, .46) - smoothstep(-y, .07, .46);
        point.z += .86 * shoulder * (z > 0 ? Math.max(0, .32 - z) : Math.min(0, -.39 - z));
        point.x *= 1 + .055 * weight;
      } else {
        // A close crop grows outward from the crown, with less lift at the ears.
        direction.set(x, Math.max(0, y - .36), z + .03).normalize();
        weight = .32 + .68 * smoothstep(y, .29, .78);
        point.addScaledVector(direction, length * weight);
      }
      positions.setXYZ(i, point.x, point.y, point.z);
      colors.setXYZW(i, 1, 1, 1, weight);
    }
    geometry.setAttribute("color", colors);
    const mask = new THREE.Mesh(geometry, depth);
    const surface = new THREE.Mesh(geometry, tint);
    mask.renderOrder = 1;
    surface.renderOrder = 2;
    group.add(mask, surface);
  }
  return group;
}
