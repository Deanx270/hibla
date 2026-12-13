import * as THREE from "three";
import { VIEWER_TOKENS } from "../styles/theme";
import { outsideTorso } from "./studioBust";

const { smoothstep, lerp } = THREE.MathUtils;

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

// Continue the individual locks instead of stretching the entire crown.
// Keep each ribbon on one side of the shoulder and taper its width and tint.
function extendEnds(ends, length) {
  const positions = [], colors = [], indices = [];
  const steps = Math.max(6, Math.ceil(length / .028));
  for (const [i, { tip, width, phase, wave, rhythm, front }] of ends.entries()) {
    const side = Math.sign(tip.x);
    const variation = Math.sin(i * 17.23);
    const drop = length * (.94 + .1 * variation + .06 * Math.sin(phase));
    const offset = positions.length / 3;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const y = tip.y + .022 * (1 - t) - drop * t;
      const fall = smoothstep(t, 0, .55) * Math.min(1, drop / .34);
      const curl = phase + drop * t * rhythm;
      const sway = fall * (.012 + wave) * Math.sin(curl);
      const shoulder = smoothstep(-y, .05, .42) - smoothstep(-tip.y, .05, .42);
      const x = tip.x + side * (sway + .036 * Math.sin(t * Math.PI) * shoulder
        - .045 * shoulder * t + .012 * variation * fall);
      const route = front ? .29 + .26 * tip.z : -.33 + .19 * tip.z;
      const z = lerp(tip.z, route, shoulder) + .016 * fall * Math.cos(curl);
      const span = width * (.64 + .15 * variation) * (1 - smoothstep(t, .48, 1));
      for (const edge of [-1, 0, 1]) {
        const px = x + span * edge;
        const pz = z + edge * span * .45 * Math.sin(phase + t * 3);
        positions.push(px, y, outsideTorso(px, y, pz, front));
        const light = .85 + .14 * variation - .18 * Math.abs(edge);
        const alpha = (.84 + .15 * variation - .35 * Math.abs(edge))
          * smoothstep(t, 0, .13) * (1 - smoothstep(t, .74, 1));
        colors.push(light, light, light, alpha);
      }
      if (j === steps) continue;
      for (const n of [offset + j * 3, offset + j * 3 + 1]) {
        indices.push(n, n + 3, n + 1, n + 1, n + 3, n + 4);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return geometry;
}

function removalGeometry(root, removalCm) {
  const distance = removalCm * .025;
  if (root.userData.ends?.length) {
    const hem = Math.min(...root.userData.ends.map(end => end.tip.y));
    return [extendEnds(root.userData.ends, Math.min(distance, hem + .69))];
  }
  const { parts, bounds } = sampleHair(root);
  if (!parts.length) return [];
  // Illustrative scale for the studio bust. Keep the longest donation cut
  // inside the initial camera framing.
  const length = Math.min(distance, Math.max(.04, bounds.min.y + .69));
  const draped = bounds.min.y < .12;
  const point = new THREE.Vector3();
  const direction = new THREE.Vector3();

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
        point.z = outsideTorso(point.x, point.y, point.z, z > 0);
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
  }
  return parts;
}

export function buildRemovalPreview(root, removalCm) {
  const group = new THREE.Group();
  const parts = removalGeometry(root, removalCm);
  if (!parts.length) return group;
  // Limit the tint to the nearest surface. Otherwise hundreds of overlapping
  // translucent ribbons build up to an opaque mass.
  const depth = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, colorWrite: false, transparent: true, depthWrite: true,
  });
  const tint = new THREE.MeshBasicMaterial({
    color: VIEWER_TOKENS.removedHair, transparent: true, opacity: root.userData.ends ? .58 : .42,
    vertexColors: true, side: THREE.DoubleSide, toneMapped: false,
    depthWrite: false, depthFunc: THREE.EqualDepth,
  });
  depth.forceSinglePass = tint.forceSinglePass = true;

  for (const geometry of parts) {
    const mask = new THREE.Mesh(geometry, depth);
    const surface = new THREE.Mesh(geometry, tint);
    mask.renderOrder = 1;
    surface.renderOrder = 2;
    group.add(mask, surface);
  }
  return group;
}
