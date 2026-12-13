import * as THREE from "three";
import { scalpPoint } from "./studioBust";
import { DEFAULT_HAIR_HEX, VIEWER_TOKENS as palette } from "../styles/theme";

const { sin, cos, PI, pow, max, min } = Math;
const { lerp, smoothstep } = THREE.MathUtils;
const V = THREE.Vector3;

// Ends in bust space. Layers shorten the outer veil, not the whole perimeter.
const cuts = {
  medium_blunt_reset: { end: -.245, layers: .012, bend: -.018, part: -.045, lift: .029, blunt: true },
  long_layered_trim: { end: -.605, layers: .27, bend: .006, part: -.12, lift: .055, layered: true },
  long_minimal_trim: { end: -.61, layers: .019, bend: -.008, part: 0, lift: .026, minimal: true },
  shoulder_lob_textured: { end: -.37, layers: .087, bend: .009, part: -.36, lift: .051, lob: true },
  donation_chop_bob: { end: -.078, layers: .016, bend: -.069, part: .26, lift: .042, bob: true },
  medium_layered_flow: { flow: true },
  clean_low_taper: { lift: .042, fade: .26, sweep: .61, sides: .014, taper: true },
  textured_crop_fade: { lift: .045, fade: .44, sweep: .08, sides: .005, fringe: .21 },
  classic_scissor_trim: { lift: .064, fade: .075, sweep: 1.28, sides: .031, classic: true },
  buzz_reset_cut: { lift: .006, fade: .14, sides: .009, buzz: true },
};

const textures = {
  straight: [.004, 5], wavy: [.021, 10], curly: [.033, 20], kinky: [.039, 31],
};

function fiberMap(random, buzz) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const field = ctx.createImageData(256, 256);
  const fibers = Array.from({ length: 256 }, () => 40 + random() * 210);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = 4 * (256 * y + x);
      const offset = x + 2 * sin(y * PI / 128 + x * PI / 64);
      const f = Math.floor(offset);
      const height = lerp(fibers[f & 255], fibers[(f + 1) & 255], offset - f);
      // Reserve the upper quarter for stubble that fades into bare clay.
      const stubble = 65 + random() * 190;
      const fiber = buzz ? stubble : 78 + height * .66 + random() * 12;
      const tone = y < 64 ? lerp(255, stubble, smoothstep(y, 2, 48)) : fiber;
      field.data.fill(tone, i, i + 3);
      field.data[i + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  return map;
}

// One indexed mesh for the scalp and all locks. Each vertex retains a tint
// multiplier and a skin fraction for instant recoloring through the fade.
function hairBuffer(mobile, feathered) {
  const positions = [], indices = [], uv = [], weights = [];
  const opacity = feathered ? [] : null;
  const ends = [];
  function strip(columns, rows, sample) {
    const stride = columns + 1;
    const first = positions.length / 3;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= columns; i++) {
        const [p, u, v, value, skin = 0, alpha = 1] = sample(i / columns, j / rows);
        positions.push(p.x, p.y, p.z);
        uv.push(u, v);
        weights.push(value, skin);
        opacity?.push(alpha);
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
    const channels = feathered ? 4 : 3;
    const color = new THREE.BufferAttribute(new Float32Array(positions.length / 3 * channels), channels);
    geo.setAttribute("color", color);
    const clay = new THREE.Color(palette.bustClay);
    const mesh = new THREE.Mesh(geo, material);
    if (ends.length) mesh.userData.ends = ends;
    const factors = new Float32Array(weights);
    // Multisampling softens the silhouette without sorting transparent strands.
    if (feathered) {
      for (let i = 0; i < color.count; i++) color.setW(i, opacity[i]);
    }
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
  return { strip, finish, mobile, ends };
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

// Open ribbons share a curved cross section. A thin, tapered margin lets
// neighboring ribbons overlap without the rounded edges of closed tubes.
function ribbon(buffer, path, width, relief, value, steps, tipStart, phase, rootWidth = .08, feather = 0) {
  const curve = new THREE.CatmullRomCurve3(path, false, "catmullrom");
  const center = curve.getPoints(steps);
  const normal = new V(), across = new V(), tangent = new V();
  buffer.strip(buffer.mobile ? 2 : 3, steps, (u, t) => {
    const i = Math.round(t * steps);
    const p = center[i];
    if (u === 0) {
      tangent.subVectors(center[min(i + 1, steps)], center[max(0, i - 1)]).normalize();
      normal.set(p.x, max(0, p.y - .376), p.z + .03).normalize();
      across.crossVectors(normal, tangent).normalize();
      normal.crossVectors(tangent, across).normalize();
    }
    const span = 2 * u - 1;
    const taper = 1 - smoothstep(t, tipStart, 1);
    const edge = feather * smoothstep(t, .89 + .006 * sin(phase), 1);
    const size = lerp(rootWidth, 1, smoothstep(t, 0, .23)) * taper;
    const point = p.clone().addScaledVector(across, width * size * span)
      .addScaledVector(normal, relief * size * (1 - span * span));
    return [point, phase + u * width * .96, t * .71, value * (1 - .32 * span * span), 0, 1 - edge];
  });
}

function fadeWidth(cut, a) {
  const side = smoothstep(cos(a), -.05, .8);
  if (cut.fringe) return lerp(cut.fade, .035, smoothstep(cos(a), .36, .76));
  // Keep weight above the ears on the taper. Blend only at temples and nape.
  const lower = cut.taper ? .52 + .48 * smoothstep(Math.abs(cos(a)), .05, .38) : 1;
  return max(.037, (cut.fade || 0) * lower * (1 - .88 * side));
}

// Blend the full-length front into the shorter sides without changing
// the fringe, which already extends past the scalp.
function frontCoverage(cut, angle) {
  return cut.taper || cut.classic ? smoothstep(cos(angle), .29, .65) : 0;
}

function backingInset(cut, angle) {
  if (cut.flow) return .23 * smoothstep(cos(angle), -.23, .27);
  if (cut.end != null) return .052 * smoothstep(cos(angle), .45, .92);
  return .028 * frontCoverage(cut, angle);
}

function cropped(buffer, cut, random, wave, shape) {
  if (cut.buzz) return;
  const count = buffer.mobile ? 158 : 242;
  for (let i = 0; i < count; i++) {
    const a = (i + random() * .45) * PI * 2 / count;
    const front = smoothstep(cos(a), .12, .96);
    const phase = random() * PI * 2;
    const fringe = cut.fringe ? smoothstep(cos(a), .61, .84) : 0;
    const perimeter = hairline(a);
    const coverage = frontCoverage(cut, a);
    const fadedEnd = lerp(perimeter * (1 - fadeWidth(cut, a) * .78),
      .91 + (cut.fringe || 0) + .032 * sin(a * 18), fringe) - random() * .058;
    const end = lerp(fadedEnd, perimeter + .004 * sin(a * 39), coverage);
    const path = [];
    const offset = random() * .014;
    // Start the comb-over along the part from the crown to the left temple.
    const part = cut.classic ? smoothstep(cos(a), -.55, .65) : 0;
    const root = part * (.09 + .61 * random());
    const sweep = lerp(cut.sweep * (.5 + front * .72), .82 + Math.atan2(sin(a), cos(a)), part);
    const tousle = cut.fringe ? .155 : .026;
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      const phi = lerp(.02, end, t);
      const azimuth = a - sweep * (1 - t) + tousle * sin(phase + t * 5) * sin(PI * t);
      const height = lerp(cut.lift, cut.sides, smoothstep(phi, .56, 1.24));
      const curl = wave * (cut.classic ? .28 : .73) * sin(t * 11 + phase);
      const lift = height * (.51 + .65 * sin(t * PI)) + (curl + offset) * sin(PI * t)
        + front * sin(t * PI) * (cut.fringe ? .008 : cut.taper ? .021 : .04)
        + (fringe ? .016 * fringe : -.023) * t ** 5;
      const volume = lerp(lift, -.01, coverage * t ** 9);
      const station = phi + root * (1 - t) ** 2
        + coverage * t ** 5 * (hairline(azimuth) - perimeter);
      path.push(scalpPoint(azimuth, station, volume, shape));
    }
    ribbon(buffer, path, (.012 + random() * .014) * (buffer.mobile ? 1.35 : 1),
      .003 + random() * .004, .75 + random() * .92, buffer.mobile ? 14 : 21,
      cut.fringe ? .88 : .86, phase, .08, coverage);
  }
}

// Guide curves from the central quiff to the temple. Each row follows the
// direction of growth, sweeping over the ear and turning out at the nape.
const flowGuides = [
  [[0,.705,.304],[0,.833,.164],[0,.852,-.083],[0,.78,-.33],
    [0,.602,-.462],[0,.405,-.492],[0,.202,-.435],[0,.075,-.386],[0,.012,-.405]],
  [[.234,.705,.24],[.275,.777,.116],[.302,.746,-.136],[.321,.634,-.272],
    [.32,.501,-.339],[.31,.349,-.346],[.294,.219,-.297],[.27,.106,-.266],[.302,.063,-.31]],
  [[.319,.562,.153],[.355,.582,.071],[.378,.545,-.033],[.38,.487,-.125],
    [.371,.417,-.183],[.354,.345,-.183],[.337,.278,-.145],[.322,.205,-.123],[.36,.17,-.174]],
  [[.309,.441,.121],[.334,.443,.092],[.349,.429,.04],[.354,.416,-.007],
    [.356,.401,-.066],[.355,.37,-.107],[.343,.338,-.119],[.335,.298,-.105],[.354,.266,-.142]],
].map(row => row.map(coords => new V(...coords)));

function sweptBack(buffer, random, wave, frequency, shape) {
  const count = buffer.mobile ? 82 : 122;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const u = (i + random() * .55) / count;
      const station = u * (flowGuides.length - 1);
      const angle = side * (2.02 * u - .82 * u * u);
      const boundary = hairline(angle) - .11 * smoothstep(u, .62, 1) + .009 * sin(u * 43 + side);
      const root = scalpPoint(angle, boundary, -.005, shape);
      const k = Math.floor(station);
      const phase = u * 21 + random() * .55 + side;
      const height = .013 * random();
      const trim = .065 * random();
      const path = [root, ...flowGuides[k].map((start, index) => {
        const p = start.clone().lerp(flowGuides[k + 1][index], station - k);
        const t = (index + 1) / flowGuides[k].length;
        const crest = sin(PI * t);
        const curl = wave * .63 * sin(phase + frequency * t);
        p.x = side * (p.x + (height + curl) * crest * smoothstep(u, 0, .36))
          + .061 * sin(t * 2 * PI) * (1 - u) ** 2;
        p.y += (height + curl) * crest + trim * t ** 4 - .024 * u * sin(PI * t);
        p.z += (height + curl) * cos(t * PI) + .035 * sin(phase) * t ** 3;
        p.x += side * .027 * u * sin(t * PI * 3) * crest;
        return p;
      })];
      buffer.ends.push({ tip: path.at(-1), width: .013, phase, wave, rhythm: frequency, front: false });
      ribbon(buffer, path, (buffer.mobile ? .026 : .019) * (.78 + .54 * random()),
        .004, .91 + .78 * random(), buffer.mobile ? 20 : 30, .73, phase, .56);
    }
  }
}

// Height relative to each cut's longest point, from face to center back.
function hemHeight(cut, u, layer, frame) {
  if (cut.blunt) return 0;
  if (cut.bob) return .126 * smoothstep(u, .05, .89);
  if (cut.minimal) return .046 * (1 - u) ** 2;
  if (cut.lob) return .044 * u + .061 * layer * frame;
  // Preserve long interior lengths under shorter cheek-to-collarbone layers.
  return .148 * (1 - smoothstep(u, .24, 1)) + frame * (layer ? .275 : .012);
}

// A shared part runs from the forehead to the crown. Nearby fibers bend
// together, with smaller individual variations along the surface.
function draped(buffer, cut, random, wave, frequency, shape) {
  const count = buffer.mobile ? 44 : 66;
  const steps = (buffer.mobile ? 23 : 32) + (frequency > 15 ? 10 : 0);
  for (const side of [-1, 1]) {
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < count; i++) {
        const u = (i + .47 * layer + random() * .26) / count;
        const phase = u * (cut.lob ? 26 : 17) + side + random() * .39 + layer * .35;
        const frame = pow(1 - u, 7);
        const angle = lerp(cut.layered ? .685 : cut.bob ? .79 : .84, PI, u);
        const hem = hemHeight(cut, u, layer, frame);
        const end = cut.end + hem + cut.layers * (.49 * layer + random() * (cut.layered ? .25 : .43));
        const volume = cut.lift + layer * .016 + random() * .009;
        const rootAngle = lerp(1.025, -.58, u);
        const root = new V(cut.part * (1 - u), cos(rootAngle), sin(rootAngle)).normalize();
        const edge = new V(side * sin(angle), 0, cos(angle));
        const path = [];
        for (let j = 0; j <= 8; j++) {
          const t = j / 8;
          const dir = root.clone().lerp(edge, t).normalize();
          const lift = volume * smoothstep(t, -.1, .52) + .015 * sin(t * PI)
            + wave * .36 * sin(phase + frequency * t * .47) * sin(t * PI);
          const p = new V(dir.x * (.333 + lift), .376 + dir.y * (.435 + lift),
            -.03 + dir.z * (.422 + lift));
          // Seat the leading edge of the part on the actual forehead.
          if (j === 0 && u < .12) {
            const a = Math.atan2(dir.x, dir.z);
            p.lerp(scalpPoint(a, hairline(a) - .028, -.007, shape), 1 - smoothstep(u, 0, .12));
          }
          const sweep = sin(PI * t) * frame;
          p.y += sweep * (cut.layered ? .034 : .009);
          p.x += side * sweep * (cut.layered ? .047 : .015);
          p.z -= sweep * .009;
          path.push(p);
        }
        const start = path.at(-1);
        path[7].lerp(new V(start.x, path[7].y, start.z), .56);
        const depth = start.y - end;
        const front = cos(angle) > .06;
        const oscillation = wave * (cut.blunt || cut.bob ? .42 : 1) + (cut.lob ? .016 : 0);
        const rhythm = cut.lob ? max(13, frequency) : frequency;
        for (let j = 1; j <= 14; j++) {
          const t = j / 14, y = lerp(start.y, end, t);
          const fall = smoothstep(t, 0, .34);
          const curl = phase + t * rhythm * depth + .48 * sin(u * 45 + side);
          const flick = cut.layered ? frame * (.034 * sin(t * PI * 2) + .044 * t ** 4) : 0;
          const bend = cut.bend * t ** 3 + fall * oscillation * sin(curl)
            + (cut.bob ? .033 * sin(PI * t) : 0);
          const p = start.clone();
          p.y = y;
          p.x += side * (flick + bend * sin(angle) - .044 * t * t * (1 - frame) - .022 * frame * fall);
          p.z += bend * cos(angle) + fall * oscillation * cos(curl) * .55;
          // Split at the shoulder, keeping the back close to the neck and
          // carrying the front sections over the clavicle.
          const shoulder = smoothstep(-y, .115, .46) * smoothstep(-cut.end, .25, .39);

          const drape = front ? .316 + .094 * frame : -.302 + .135 * min(0, cos(angle));
          const overShoulder = 1 - smoothstep(Math.abs(cos(angle) - .06), 0, .44);
          const clearance = smoothstep(-y, .12, .34) * (1 - smoothstep(-y, .34, .52));
          p.z += shoulder * (drape - start.z) * (1 - .51 * clearance * overShoulder);
          p.x += side * .069 * clearance * overShoulder;
          p.x -= side * shoulder * (front ? .084 * frame : .022 * t);
          if (cut.layered && layer) {
            p.z += .04 * frame * fall;
            p.x += side * .028 * t ** 3 * sin(angle);
          }
          path.push(p);
        }
        // Blend the transition into free fall over several control points.
        for (let pass = 0; pass < 3; pass++) {
          for (let k = 5; k <= 11; k++) {
            path[k].lerp(path[k - 1].clone().lerp(path[k + 1], .5), .58);
          }
        }
        const width = (.016 + random() * .01) * (buffer.mobile ? 1.48 : 1);
        // The removal preview starts at the actual hem of each lock.
        buffer.ends.push({ tip: path.at(-1), width, phase, wave, rhythm, front });
        const tip = cut.blunt || cut.bob || cut.minimal ? .996 : cut.layered && layer ? .74 : .93;
        ribbon(buffer, path, width, .003 + random() * .004,
          .8 + .19 * layer + random() * .77, steps, tip, phase, .08 + .39 * frame);
      }
    }
  }
}

export function buildHair(templateId, texture, faceShape, mobile) {
  const cut = Object.hasOwn(cuts, templateId) ? cuts[templateId] : cuts.long_layered_trim;
  const [wave, frequency] = Object.hasOwn(textures, texture) ? textures[texture] : textures.straight;
  let seed = 1729;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const feathered = !!(cut.taper || cut.classic);
  const buffer = hairBuffer(mobile, feathered);
  buffer.strip(96, 36, (u, t) => {
    const a = 2 * PI * u;
    // Keep the cap behind the visible strands at the hairline.
    const inset = backingInset(cut, a);
    const phi = max(.0001, t * (hairline(a) - inset));
    const volume = cut.end != null || cut.flow ? .006 : lerp(cut.lift * .6, cut.sides, smoothstep(phi, .48, 1.4));
    const fade = lerp(fadeWidth(cut, a), .075, frontCoverage(cut, a));
    const skin = smoothstep(t, 1 - fade, 1);
    const grain = cut.buzz ? .042 + .038 * random() : 0;
    const lift = volume * (1 - smoothstep(t, .84, 1)) - .012 * frontCoverage(cut, a) * skin;
    return [scalpPoint(a, phi, lift, faceShape),
      u * 4, cut.fade && !cut.buzz ? .76 + .24 * skin : lerp(.71 * t, 1, skin), .73 + random() * .22, lerp(grain, .98, skin)];
  });
  if (cut.flow) sweptBack(buffer, random, wave, frequency, faceShape);
  else if (cut.end != null) draped(buffer, cut, random, wave, frequency, faceShape);
  else cropped(buffer, cut, random, wave, faceShape);
  const map = fiberMap(random, cut.buzz);
  return buffer.finish(new THREE.MeshPhysicalMaterial({
    side: THREE.DoubleSide, alphaToCoverage: feathered,
    vertexColors: true, roughness: cut.buzz ? 1 : .84,
    map, bumpMap: map, bumpScale: .0015, roughnessMap: map,
    sheen: cut.buzz ? .025 : .125, sheenColor: palette.fiberSheen, sheenRoughness: .62,
    clearcoat: .008, clearcoatRoughness: .55,
  }));
}
