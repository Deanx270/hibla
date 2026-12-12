import * as THREE from "three";
import { scalpPoint } from "./studioBust";
import { DEFAULT_HAIR_HEX, VIEWER_TOKENS as palette } from "../styles/theme";

const { sin, cos, PI, pow, max, min } = Math;
const { lerp, smoothstep } = THREE.MathUtils;
const V = THREE.Vector3;

// Ends in bust space. Layers shorten the outer veil, not the whole perimeter.
const cuts = {
  medium_blunt_reset: { end: -.234, layers: .028, bend: -.025, part: -.06, lift: .043 },
  long_layered_trim: { end: -.58, layers: .24, bend: .025, part: -.22, lift: .072 },
  long_minimal_trim: { end: -.615, layers: .044, bend: -.012, part: 0, lift: .036 },
  shoulder_lob_textured: { end: -.35, layers: .14, bend: .054, part: -.32, lift: .081 },
  donation_chop_bob: { end: -.075, layers: .037, bend: -.068, part: -.15, lift: .057 },
  medium_layered_flow: { end: .018, layers: .125, bend: .062, part: -.24, lift: .099, flow: true },
  clean_low_taper: { lift: .06, fade: .21, sweep: .61, sides: .016 },
  textured_crop_fade: { lift: .048, fade: .29, sweep: .14, sides: .013, fringe: .118 },
  classic_scissor_trim: { lift: .089, fade: .04, sweep: 1.32, sides: .057 },
  buzz_reset_cut: { lift: .009, fade: .052, sides: .009, buzz: true },
};

const textures = {
  straight: [.004, 5], wavy: [.021, 10], curly: [.033, 20], kinky: [.039, 31],
};

function fiberMap(random) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const field = ctx.createImageData(256, 256);
  const fibers = Array.from({ length: 256 }, () => 85 + random() * 135);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = 4 * (256 * y + x);
      const offset = x + 2 * sin(y * PI / 128 + x * PI / 64);
      const f = Math.floor(offset);
      const height = lerp(fibers[f & 255], fibers[(f + 1) & 255], offset - f);
      field.data.fill(115 + height * .58 + random() * 10, i, i + 3);
      field.data[i + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

// One indexed mesh for the scalp and all locks. Each vertex retains a tint
// multiplier and a skin fraction for instant recoloring through the fade.
function hairBuffer(mobile) {
  const positions = [], indices = [], uv = [], weights = [];
  function strip(columns, rows, sample) {
    const stride = columns + 1;
    const first = positions.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const [p, u, v, value, skin = 0] = sample(i / columns, j / rows);
        positions.push(p.x, p.y, p.z);
        uv.push(u, v);
        weights.push(value, skin);
        if (j === rows || i === columns) continue;
        const n = first + j * stride + i;
        indices.push(n, n + stride, n + 1, n + 1, n + stride, n + stride + 1);
      }
    }
  }
  function finish(material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const color = new THREE.BufferAttribute(new Float32Array(positions.length), 3);
    geo.setAttribute("color", color);
    const clay = new THREE.Color(palette.bustClay);
    const mesh = new THREE.Mesh(geo, material);
    const factors = new Float32Array(weights);
    mesh.userData.tint = (hex) => {
      const base = new THREE.Color(hex || DEFAULT_HAIR_HEX);
      const c = new THREE.Color();
      for (let i = 0; i < color.count; i++) {
        c.copy(base).multiplyScalar(factors[2 * i]).lerp(clay, factors[2 * i + 1]);
        color.setXYZ(i, c.r, c.g, c.b);
      }
      color.needsUpdate = true;
    };
    return mesh;
  }
  return { strip, finish, mobile };
}

// Scalp meridians descend from the crown through the temples, around
// the ear and down to the occipital hairline.
function hairline(a) {
  const angle = Math.abs(Math.atan2(sin(a), cos(a)));
  return .885 + .035 * cos(angle * 6) + .178 * smoothstep(angle, .24, .82)
    + .58 * smoothstep(angle, .78, 1.26)
    - .26 * smoothstep(angle, 1.29, 1.61)
    + .6 * smoothstep(angle, 1.64, 2.45);
}

// Transport the broad axis of a flattened lock along the scalp. The narrow
// edge faces out, with UVs running root to tip even through a curl.
function lock(buffer, path, width, thickness, value, steps, tipStart, phase) {
  const curve = new THREE.CatmullRomCurve3(path);
  if (buffer.mobile) steps = Math.ceil(steps * .8);
  const center = curve.getSpacedPoints(steps);
  const normal = new V(), across = new V(), tangent = new V();
  buffer.strip(buffer.mobile ? 6 : 8, steps, (u, t) => {
    const i = Math.round(t * steps);
    const p = center[i];
    if (u === 0) {
      tangent.subVectors(center[min(i + 1, steps)], center[max(0, i - 1)]).normalize();
      normal.set(p.x, max(0, p.y - .376), p.z + .03).normalize();
      across.crossVectors(tangent, normal).normalize();
      normal.crossVectors(across, tangent).normalize();
    }
    const size = smoothstep(t, 0, .18) * (1 - smoothstep(t, tipStart, 1));
    const angle = (.5 - u) * PI * 2;
    const point = p.clone().addScaledVector(across, width * size * sin(angle))
      .addScaledVector(normal, thickness * size * cos(angle));
    return [point, phase + u * .084, t, value * (.67 + .33 * cos(angle))];
  });
}

function cropped(buffer, cut, random, wave, shape) {
  if (cut.buzz) return;
  // Long overlapping sweeps, staggered so the crown has no horizontal rows.
  for (let i = 0; i < 84; i++) {
    const a = i * PI * 2 / 84;
    const front = smoothstep(cos(a), .12, .96);
    const phase = random() * PI * 2;
    const fringe = cut.fringe ? cut.fringe * front * (1 + random()) : 0;
    const end = hairline(a) - cut.fade * (1 - front) + fringe - random() * .095;
    const path = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const phi = lerp(.025, end, t);
      const swirl = cut.sweep * (1 - t) * (.48 + front * 1.16);
      const azimuth = a - swirl + .062 * sin(phase + t * 5);
      const height = lerp(cut.lift, cut.sides, smoothstep(phi, .62, 1.34));
      const curl = wave * .65 * sin(t * 11 + phase);
      const volume = height * (.57 + .65 * sin(t * PI)) + curl * sin(PI * t)
        + front * sin(t * PI) * (cut.fringe ? .011 : .055)
        - (fringe ? 0 : .043 * t ** 5);
      path.push(scalpPoint(azimuth, phi, volume, shape));
    }
    lock(buffer, path, .026 + random() * .027, .011 + random() * .012,
      .83 + random() * .72, 21, cut.fringe ? .61 : .75, phase);
  }
}

function draped(buffer, cut, random, wave, frequency) {
  for (const side of [-1, 1]) {
    for (let layer = 0; layer < 2; layer++) {
      const count = buffer.mobile ? 21 : 24;
      for (let i = 0; i < count; i++) {
        const u = (i + .42 * layer) / count;
        const phase = random() * 2 * PI;
        const frame = pow(1 - u, 7);
        const angle = lerp(cut.flow ? .98 : .91, PI, u);
        const end = cut.end + cut.layers * (.51 * layer + random() * .52 + frame * .59)
          + (cut.flow ? .034 * frame : 0);
        const radius = .05 + random() * .022;
        const volume = cut.lift + layer * .024 + random() * .033 - .021 * frame;
        // Interpolate on the skull from a shared sagittal part to the perimeter.
        const rootAngle = lerp(1.03, -.49, u);
        const root = new V(cut.part * (1 - u), cos(rootAngle), sin(rootAngle)).normalize();
        const edge = new V(side * sin(angle), 0, cos(angle));
        const path = [];
        for (let j = 0; j <= 7; j++) {
          const t = j / 7;
          const dir = root.clone().lerp(edge, t).normalize();
          const lift = volume * smoothstep(t, -.1, .5) + .018 * sin(t * PI)
            + wave * .56 * sin(phase + frequency * t * .47) * sin(t * PI);
          const p = new V(dir.x * (.333 + lift), .376 + dir.y * (.435 + lift),
            -.03 + dir.z * (.422 + lift));
          p.x += side * frame * .032 * sin(PI * t);
          p.z += .021 * sin(t * PI) * sin(phase + 3 * t);
          path.push(p);
        }
        // Keep the transition from the crown to the falling lengths vertical.
        const start = path.at(-1);
        path[6].lerp(new V(start.x, path[6].y, start.z), .56);
        const depth = start.y - end;
        const oscillation = wave * 1.16 + cut.layers * .054;
        for (let j = 1; j <= 14; j++) {
          const t = j / 14, y = lerp(start.y, end, t);
          const fall = smoothstep(t, 0, .34);
          const curl = phase + t * frequency * depth;
          const bend = cut.bend * pow(t, 3) + fall * oscillation * sin(curl);
          const p = start.clone();
          p.y = y;
          p.x += side * (bend * sin(angle) - .05 * t * t * (1 - frame) - .024 * frame * fall);
          p.z += bend * cos(angle) + fall * oscillation * cos(curl) * .55;
          // Route the face framing locks in front of the clavicle, the rest behind.
          const shoulder = smoothstep(-y, .028, .45) * smoothstep(-end, .24, .42);
          p.z += shoulder * (cos(angle) > .11 ? .219 : -.269);
          if (cut.flow) {
            p.x -= side * .071 * t * sin(angle);
            p.z -= .115 * t * (1 - u);
          }
          path.push(p);
        }
        lock(buffer, path, radius, .03 + random() * .015,
          .72 + .19 * layer + random() * .5, frequency > 15 ? 40 : 30,
          .95 - cut.layers * 1.36, phase);
        // Finer surface wisps break up the broad silhouettes along the outer veil.
        if (layer && i % (buffer.mobile ? 3 : 2) === 0) {
          const accent = path.map((p, j) => {
            const s = sin(PI * j / (path.length - 1));
            const n = new V(p.x, max(0, p.y - .376), p.z + .03).normalize();
            return p.clone().addScaledVector(n, s * (.05 + .008 * sin(j + phase)));
          });
          lock(buffer, accent, .008, .004, 1.46, 35, .56, phase);
        }
      }
    }
  }
}

export function buildHair(templateId, texture, faceShape, mobile) {
  const cut = Object.hasOwn(cuts, templateId) ? cuts[templateId] : cuts.long_layered_trim;
  const [wave, frequency] = Object.hasOwn(textures, texture) ? textures[texture] : textures.straight;
  let seed = 1729;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const buffer = hairBuffer(mobile);
  buffer.strip(96, 36, (u, t) => {
    const a = 2 * PI * u;
    const phi = max(.0001, t * hairline(a));
    const volume = cut.end != null ? .006 : lerp(cut.lift * .6, cut.sides, smoothstep(phi, .48, 1.4));
    const fade = max(.037, (cut.fade || .015) * (1 - .85 * smoothstep(cos(a), 0, .8)));
    const skin = smoothstep(t, 1 - fade, 1);
    return [scalpPoint(a, phi, volume * (1 - smoothstep(t, .84, 1)), faceShape), u * 4, t, .73 + random() * .22, skin * .94];
  });
  if (cut.end != null) draped(buffer, cut, random, wave, frequency);
  else cropped(buffer, cut, random, wave, faceShape);
  const map = fiberMap(random);
  return buffer.finish(new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: cut.buzz ? .96 : .69,
    map, bumpMap: map, bumpScale: .004, roughnessMap: map,
    sheen: .125, sheenColor: palette.fiberSheen, sheenRoughness: .62,
    clearcoat: .024, clearcoatRoughness: .55,
  }));
}
