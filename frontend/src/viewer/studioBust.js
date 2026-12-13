import * as THREE from "three";
import { VIEWER_TOKENS as palette } from "../styles/theme";

const { sin, cos, exp, abs, PI } = Math;
const bell = (x, width) => exp(-((x / width) ** 2));

// Horizontal sections: height, half width, front and back depth.
// The underside turns back from the chin into the throat.
const skull = [
  [-.048, .002, .205, .20], [-.04, .079, .274, .106],
  [-.006, .149, .322, -.025], [.065, .218, .336, -.15],
  [.15, .26, .345, -.285], [.245, .288, .352, -.382],
  [.35, .306, .347, -.426], [.445, .303, .351, -.424],
  [.54, .301, .34, -.397], [.627, .277, .299, -.35],
  [.705, .222, .23, -.274], [.764, .132, .118, -.174],
  [.792, .001, -.026, -.028],
];

const torso = [
  [-.63, .001, -.04, -.042], [-.63, .61, .279, -.363],
  [-.627, .655, .3, -.38], [-.607, .671, .305, -.385],
  [-.548, .674, .302, -.381], [-.466, .643, .282, -.364],
  [-.39, .56, .243, -.333], [-.314, .39, .186, -.284],
  [-.232, .236, .135, -.238], [-.151, .179, .124, -.218],
  [-.046, .164, .121, -.226], [.105, .18, .12, -.263],
  [.225, .21, .123, -.29],
];

// Periodic rings share their seam vertices, so highlights wrap continuously.
function rings(columns, rows, point) {
  const positions = [], indices = [], colors = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i < columns; i++) {
      const [x, y, z, shade = 1] = point(2 * PI * i / columns, j / rows);
      positions.push(x, y, z);
      colors.push(shade, shade, shade);
      if (j === rows) continue;
      const a = j * columns + i, b = j * columns + (i + 1) % columns;
      indices.push(a, b, a + columns, b, b + columns, a + columns);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function sections(profile) {
  const curve = (axis) => new THREE.CatmullRomCurve3(
    profile.map(([y, r, front, back]) => new THREE.Vector3(r, y, axis ? front : back)),
    false, "catmullrom"
  );
  const front = curve(true), back = curve(false);
  return (t) => [front.getPoint(t), back.getPoint(t).z];
}

const skullSection = sections(skull);

function loft(profile, columns, rows, sculpt) {
  const sample = sections(profile);
  let section, rear;
  return rings(columns, rows, (angle, t) => {
    if (angle === 0) {
      [section, rear] = sample(t);
    }
    const depth = THREE.MathUtils.lerp(rear, section.z, (1 + cos(angle)) / 2);
    return sculpt(section.x * sin(angle), section.y, depth, cos(angle));
  });
}

// Relative cheek width, jaw width and length below the eyes.
const shapes = {
  Oval: [1, 1, 1], Round: [1.065, 1.11, .91], Square: [1.03, 1.155, 1],
  Heart: [1.055, .90, 1], Oblong: [.96, .98, 1.105],
};

function proportions(shape) {
  return Object.hasOwn(shapes, shape) ? shapes[shape] : shapes.Oval;
}

// The short-cut cap follows the same cross sections as the head.
// Polar angle maps to a profile station, including the flatter temples.
export function scalpPoint(a, phi, lift, shape) {
  const station = THREE.MathUtils.clamp(12 - phi * 3.92, 4, 12);
  const [section, rear] = skullSection(station / 12);
  const [cheek, jaw] = proportions(shape);
  const width = faceWidth(section.y, cheek, jaw);
  const depth = THREE.MathUtils.lerp(rear, section.z, (1 + cos(a)) / 2);
  const skin = lift + .004;
  return new THREE.Vector3(
    sin(a) * (section.x * width + sin(phi) * skin),
    section.y + cos(phi) * skin,
    depth + cos(a) * sin(phi) * skin
  );
}

function faceWidth(y, cheek, jaw) {
  return 1 + (jaw - 1) * bell(y - .095, .145) + (cheek - 1) * bell(y - .29, .13);
}

function face(shape, mobile) {
  const [cheek, jaw, length] = proportions(shape);
  const resolution = mobile ? 104 : 144;
  const geometry = loft(skull, resolution, mobile ? 104 : 128, (x, y, z, forward) => {
    // Broad overlapping forms keep the facial planes visible in studio light
    // without tracing individual eyelids or separating the lips.
    const u = abs(x);
    const brow = .016 * bell(u - .11, .136) * bell(y - .424, .067);
    const orbit = -.019 * bell(u - .125, .098) * bell(y - .349, .059);
    const cheekbone = .029 * bell(u - .167, .111) * bell(y - .268, .088);
    const midline = .022 * bell(x, .077) * bell(y - .29, .114);
    const mouthVolume = .023 * bell(x, .112) * bell(y - .139, .063);
    const chin = .019 * bell(x, .104) * bell(y - .029, .054);
    const relief = brow + orbit + cheekbone + midline + mouthVolume + chin;
    return [
      x * faceWidth(y, cheek, jaw),
      y + Math.min(0, y - .35) * (length - 1),
      z + THREE.MathUtils.smoothstep(forward, .18, .78) * relief,
    ];
  });

  // Preserve the soft bridge normals while sharpening the nose in profile.
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const z = positions.getZ(i);
    if (z <= .2) continue;
    const x = positions.getX(i);
    const y = positions.getY(i);
    const bridge = .021 * bell(x, .064) * bell(y - .305, .107);
    const tip = .044 * bell(x, .052) * bell(y - .241, .042);
    positions.setZ(i, z + bridge + tip);
  }
  return geometry;
}

function ear(side, shape) {
  // Rolled helix, inner ridge and recessed concha, tilted back at the top.
  return rings(32, 20, (angle, t) => {
    const r = 1 - t;
    const y = r * cos(angle);
    const rim = bell(r - .76, .19);
    const ridge = bell(r - .43, .16) * (.6 + .4 * cos(angle));
    const lobe = bell(y + .52, .24);
    const anchor = .29 * proportions(shape)[0] - .06 * r ** 6;
    return [side * (anchor + .043 * rim + .042 * ridge + .012 * y + .008 * lobe - .03 * y ** 2),
      .286 + .115 * y, -.022 - .024 * y + side * .067 * r * sin(angle) * (1 + .19 * y),
      .68 + .2 * rim + .1 * ridge];
  });
}

// Sample the same loft used by the mannequin. A small margin accounts for
// clavicle relief and the space between neighboring ribbon vertices.
const torsoSection = sections(torso);
const shoulderRings = Array.from({ length: 97 }, (_, i) => {
  const [front, back] = torsoSection((2 + i / 96 * (torso.length - 3)) / (torso.length - 1));
  return { y: front.y, radius: front.x, center: (front.z + back) / 2, depth: (front.z - back) / 2 };
});

export function outsideTorso(x, y, z, front) {
  if (y > .22) return z;
  const ring = shoulderRings.find(r => r.y >= y) ?? shoulderRings.at(-1);
  const ratio = x / (ring.radius + .045);
  if (Math.abs(ratio) >= 1) return z;
  const depth = Math.sqrt(1 - ratio * ratio) * (ring.depth + (front ? .056 : .028));
  return front ? Math.max(z, ring.center + depth) : Math.min(z, ring.center - depth);
}

export function buildBust(faceShape, mobile) {
  const clay = new THREE.MeshStandardMaterial({
    color: palette.bustClay, roughness: .84, vertexColors: true,
  });
  const shoulders = loft(torso, 80, 46, (x, y, z, forward) => {
    const clavicle = bell(y + .394 - .16 * abs(x), .028) * bell(abs(x) - .24, .22);
    const tendon = bell(abs(x) - .096 - .32 * (y + .26), .022) * bell(y + .16, .17);
    return [x, y, z + Math.max(0, forward) * (.035 * clavicle + .017 * tendon),
      1 - .38 * bell(y + .63, .038) - .5 * bell(y - .012, .149) - .1 * bell(y + .405, .04) * bell(x, .09)];
  });
  const bust = new THREE.Group();
  for (const geo of [shoulders, face(faceShape, mobile), ear(1, faceShape), ear(-1, faceShape)]) {
    bust.add(new THREE.Mesh(geo, clay));
  }
  return bust;
}

export function contactShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [stop, alpha] of [[0, .6], [.58, .38], [.78, .09], [1, 0]]) {
    gradient.addColorStop(stop, "rgba(255,255,255," + alpha + ")");
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.98, 1.1), new THREE.MeshBasicMaterial({
    color: palette.shadow, map: new THREE.CanvasTexture(canvas), transparent: true,
    depthWrite: false, toneMapped: false,
  }));
  shadow.rotation.x = -PI / 2;
  shadow.position.set(0, -.63, -.045);
  return shadow;
}
