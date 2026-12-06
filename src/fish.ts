import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range } from './random';
import type { LayeredRock } from './types';

/**
 * Dos especies con silueta, color y nado distintos.
 *
 * CLEARANCE: aire entre la roca y la órbita. Súbelo si un pez roza corales.
 * count: tamaño del banco.
 * speed: radianes por segundo. direction -1 invierte el sentido.
 * yAmp / radialAmp: fuerza de la onda vertical y del radio.
 * flapAmp: cuánto abre la cola. flapSpeed: rapidez del aleteo.
 */
const CLEARANCE = 2.35;
const BODY_REACH = 0.9;

const SPECIES = [
  {
    name: 'chromis',
    count: 12,
    extraRadius: [0.35, 1.25] as const,
    speed: 0.42,
    direction: 1,
    y: [1.35, 3.35] as const,
    yAmp: 0.32,
    yFreq: 2.1,
    radialAmp: 0.16,
    radialFreq: 1.7,
    flapSpeed: 10.5,
    flapAmp: 0.58,
    scale: [0.9, 1.18] as const,
    tailAttach: 0.4,
    bank: 0.26,
  },
  {
    name: 'mariposa',
    count: 7,
    extraRadius: [1.15, 2.55] as const,
    speed: 0.2,
    direction: -1,
    y: [2.15, 4.35] as const,
    yAmp: 0.78,
    yFreq: 1.15,
    radialAmp: 0.42,
    radialFreq: 0.85,
    flapSpeed: 5.1,
    flapAmp: 0.3,
    scale: [1.05, 1.32] as const,
    tailAttach: 0.34,
    bank: 0.18,
  },
] as const;

interface Agent {
  species: 0 | 1;
  index: number;
  phase: number;
  extraRadius: number;
  yBase: number;
  scale: number;
  flapPhase: number;
}

export interface FishSystem {
  group: THREE.Group;
  update(elapsedTime: number): void;
  /** 1 muestra el banco completo. Valores bajos ocultan primero al pez mariposa. */
  setPresence(presence: number): void;
  dispose(): void;
}

export interface FishOptions {
  seed?: number;
}

export function createFishSystem(rock: LayeredRock, options: FishOptions = {}): FishSystem {
  const rng = createRng(options.seed ?? 53);
  const minRadius = rock.bounds.maxHorizontalRadius + CLEARANCE + BODY_REACH;
  const center = rock.bounds.center;
  const group = new THREE.Group();
  group.name = 'peces';

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.4,
    metalness: 0.05,
    vertexColors: true,
  });
  const tailMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.46,
    metalness: 0.02,
    vertexColors: true,
    side: THREE.DoubleSide,
  });

  const geometries = [createChromisGeometry(), createButterflyGeometry()];
  const bodies: THREE.InstancedMesh[] = [];
  const tails: THREE.InstancedMesh[] = [];
  const agents: Agent[] = [];

  SPECIES.forEach((species, speciesIndex) => {
    const body = new THREE.InstancedMesh(geometries[speciesIndex]!.body, bodyMaterial, species.count);
    const tail = new THREE.InstancedMesh(geometries[speciesIndex]!.tail, tailMaterial, species.count);
    body.name = `${species.name}-cuerpo`;
    tail.name = `${species.name}-cola`;
    body.frustumCulled = false;
    tail.frustumCulled = false;
    body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(body, tail);
    bodies.push(body);
    tails.push(tail);

    for (let i = 0; i < species.count; i++) {
      const spread = (i * 0.6180339887) % 1;
      agents.push({
        species: speciesIndex as 0 | 1,
        index: i,
        phase: (i / species.count) * Math.PI * 2 + (rng() - 0.5) * 0.4,
        extraRadius: species.extraRadius[0] + spread * (species.extraRadius[1] - species.extraRadius[0]),
        yBase: range(rng, species.y[0], species.y[1]),
        scale: range(rng, species.scale[0], species.scale[1]),
        flapPhase: rng() * Math.PI * 2,
      });
      const tint = speciesIndex === 0 ? chromisTint(rng) : butterflyTint(rng);
      body.setColorAt(i, tint);
      tail.setColorAt(i, tint);
    }
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    if (tail.instanceColor) tail.instanceColor.needsUpdate = true;
  });

  const scratch = createScratch();
  let presence = 1;

  return {
    group,
    setPresence(next: number) {
      presence = THREE.MathUtils.clamp(next, 0, 1);
    },
    update(elapsedTime: number) {
      for (const agent of agents) {
        const species = SPECIES[agent.species]!;
        const angle = elapsedTime * species.speed * species.direction + agent.phase;
        const radialWave = Math.sin(elapsedTime * species.radialFreq + agent.phase) * species.radialAmp;
        const radial = Math.max(minRadius, minRadius + agent.extraRadius + radialWave);
        const y = agent.yBase + Math.sin(elapsedTime * species.yFreq + agent.phase) * species.yAmp;

        scratch.position.set(
          center.x + Math.cos(angle) * radial,
          THREE.MathUtils.clamp(y, 0.7, rock.bounds.height + 1.4),
          center.z + Math.sin(angle) * radial,
        );

        const dAngle = species.speed * species.direction;
        const dRadial = species.radialAmp * species.radialFreq * Math.cos(elapsedTime * species.radialFreq + agent.phase);
        scratch.forward.set(
          -Math.sin(angle) * dAngle * radial + Math.cos(angle) * dRadial,
          species.yAmp * species.yFreq * Math.cos(elapsedTime * species.yFreq + agent.phase),
          Math.cos(angle) * dAngle * radial + Math.sin(angle) * dRadial,
        );
        if (scratch.forward.lengthSq() < 1e-6) scratch.forward.set(1, 0, 0);
        scratch.forward.normalize();

        const flat = Math.hypot(scratch.position.x - center.x, scratch.position.z - center.z);
        if (flat < minRadius) {
          const push = minRadius / Math.max(flat, 1e-4);
          scratch.position.x = center.x + (scratch.position.x - center.x) * push;
          scratch.position.z = center.z + (scratch.position.z - center.z) * push;
        }

        orientFish(scratch, -species.direction * species.bank);
        const quota = agent.species === 1 ? Math.max(0, (presence - 0.45) / 0.55) : presence;
        const keep = agent.index < Math.ceil(species.count * quota);
        scratch.scale.setScalar(keep ? agent.scale : 0);
        scratch.fishMatrix.compose(scratch.position, scratch.quaternion, scratch.scale);

        const wag = Math.sin(elapsedTime * species.flapSpeed + agent.flapPhase) * species.flapAmp;
        scratch.tailOffset.set(-species.tailAttach, 0, 0);
        scratch.tailQuaternion.setFromAxisAngle(scratch.localY, wag);
        scratch.tailLocal.compose(scratch.tailOffset, scratch.tailQuaternion, scratch.one);
        scratch.tailMatrix.multiplyMatrices(scratch.fishMatrix, scratch.tailLocal);

        bodies[agent.species]!.setMatrixAt(agent.index, scratch.fishMatrix);
        tails[agent.species]!.setMatrixAt(agent.index, scratch.tailMatrix);
      }

      for (const mesh of bodies) mesh.instanceMatrix.needsUpdate = true;
      for (const mesh of tails) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const geometry of geometries) {
        geometry.body.dispose();
        geometry.tail.dispose();
      }
      bodyMaterial.dispose();
      tailMaterial.dispose();
      group.clear();
    },
  };
}

function chromisTint(rng: () => number): THREE.Color {
  const color = new THREE.Color();
  // Casi blanco: el patrón lo pintan los vértices y este tinte solo varía un poco cada pez.
  color.setRGB(0.92 + rng() * 0.08, 0.96 + rng() * 0.04, 0.94 + rng() * 0.06);
  return color;
}

function butterflyTint(rng: () => number): THREE.Color {
  const color = new THREE.Color();
  color.setRGB(1, 0.94 + rng() * 0.06, 0.86 + rng() * 0.1);
  return color;
}

interface Scratch {
  position: THREE.Vector3;
  forward: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
  fishMatrix: THREE.Matrix4;
  tailOffset: THREE.Vector3;
  tailQuaternion: THREE.Quaternion;
  tailLocal: THREE.Matrix4;
  tailMatrix: THREE.Matrix4;
  axisX: THREE.Vector3;
  axisY: THREE.Vector3;
  axisZ: THREE.Vector3;
  basis: THREE.Matrix4;
  bankQuaternion: THREE.Quaternion;
  localX: THREE.Vector3;
  localY: THREE.Vector3;
  one: THREE.Vector3;
}

function createScratch(): Scratch {
  return {
    position: new THREE.Vector3(),
    forward: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    scale: new THREE.Vector3(),
    fishMatrix: new THREE.Matrix4(),
    tailOffset: new THREE.Vector3(),
    tailQuaternion: new THREE.Quaternion(),
    tailLocal: new THREE.Matrix4(),
    tailMatrix: new THREE.Matrix4(),
    axisX: new THREE.Vector3(),
    axisY: new THREE.Vector3(),
    axisZ: new THREE.Vector3(),
    basis: new THREE.Matrix4(),
    bankQuaternion: new THREE.Quaternion(),
    localX: new THREE.Vector3(1, 0, 0),
    localY: new THREE.Vector3(0, 1, 0),
    one: new THREE.Vector3(1, 1, 1),
  };
}

function orientFish(scratch: Scratch, bank: number) {
  scratch.axisX.copy(scratch.forward);
  scratch.axisY.set(0, 1, 0);
  scratch.axisY.addScaledVector(scratch.axisX, -scratch.axisY.dot(scratch.axisX));
  if (scratch.axisY.lengthSq() < 1e-6) scratch.axisY.set(0, 0, 1);
  scratch.axisY.normalize();
  scratch.axisZ.crossVectors(scratch.axisX, scratch.axisY).normalize();
  scratch.basis.makeBasis(scratch.axisX, scratch.axisY, scratch.axisZ);
  scratch.quaternion.setFromRotationMatrix(scratch.basis);
  scratch.bankQuaternion.setFromAxisAngle(scratch.localX, bank);
  scratch.quaternion.multiply(scratch.bankQuaternion);
}

function createChromisGeometry(): { body: THREE.BufferGeometry; tail: THREE.BufferGeometry } {
  const body = new THREE.SphereGeometry(1, 18, 12);
  sculpt(body, (v) => {
    const x = v.x;
    const y = v.y;
    const z = v.z;
    const taper = 1 - Math.abs(x) * 0.22;
    v.set(x * 0.48, y * 0.15 * taper * (y < 0 ? 0.8 : 1), z * 0.09 * taper);
  });
  paint(body, (x, y, color) => {
    if (y < -0.02) color.set('#e8f8ff');
    else if (Math.abs(y) < 0.016) color.set('#08324a');
    else if (y > 0.075) color.set('#0d6290');
    else color.set(x > 0.12 ? '#22c0ee' : '#1287c9');
  });

  const dorsal = fin([[-0.02, 0.1], [0.08, 0.24], [-0.18, 0.08]], '#0d6290');
  const pectoralL = fin([[0, 0], [0.14, 0.04], [0.15, -0.02], [0.03, -0.07]], '#8fdfff');
  const pectoralR = pectoralL.clone();
  pectoralL.rotateY(0.85);
  pectoralL.translate(0.06, -0.01, 0.055);
  pectoralR.rotateY(-0.85);
  pectoralR.translate(0.06, -0.01, -0.055);

  const eyeL = eye(0.028, 0.03, 0.32, 0.035, 0.075);
  const eyeR = eye(0.028, 0.03, 0.32, 0.035, -0.075);
  const merged = mergeParts([body, dorsal, pectoralL, pectoralR, eyeL, eyeR]);
  const tail = fin(
    [
      [0, 0],
      [-0.08, 0.03],
      [-0.3, 0.16],
      [-0.16, 0.015],
      [-0.3, -0.16],
      [-0.08, -0.03],
    ],
    '#ffe14a',
  );
  return { body: merged, tail };
}

function createButterflyGeometry(): { body: THREE.BufferGeometry; tail: THREE.BufferGeometry } {
  const body = new THREE.SphereGeometry(1, 20, 14);
  sculpt(body, (v) => {
    const side = Math.sqrt(Math.max(0, 1 - v.x * v.x));
    v.set(v.x * 0.4, v.y * (0.16 + side * 0.26), v.z * 0.055 * (0.6 + side * 0.4));
  });
  paint(body, (x, y, color) => {
    if (Math.abs(x - 0.02) < 0.05) color.set('#1a1e24');
    else if (y < -0.08) color.set('#fff1c4');
    else if (x > 0.22) color.set('#ff9d1f');
    else color.set('#ffc83a');
  });

  const dorsal = fin([[0.04, 0.3], [-0.02, 0.5], [-0.2, 0.22]], '#ffd35c');
  const ventral = fin([[0.02, -0.22], [-0.04, -0.4], [-0.16, -0.16]], '#ffb703');
  const eyeL = eye(0.04, 0.045, 0.24, 0.08, 0.07);
  const eyeR = eye(0.04, 0.045, 0.24, 0.08, -0.07);
  const merged = mergeParts([body, dorsal, ventral, eyeL, eyeR]);
  const tail = fin(
    [
      [0, 0],
      [-0.05, 0.1],
      [-0.22, 0.13],
      [-0.26, 0],
      [-0.22, -0.13],
      [-0.05, -0.1],
    ],
    '#ff9f1c',
  );
  return { body: merged, tail };
}

function sculpt(geometry: THREE.BufferGeometry, reshape: (vertex: THREE.Vector3) => void) {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const length = vertex.length() || 1;
    vertex.multiplyScalar(1 / length);
    reshape(vertex);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
}

function paint(
  geometry: THREE.BufferGeometry,
  shade: (x: number, y: number, color: THREE.Color) => void,
) {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    shade(position.getX(i), position.getY(i), color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function paintSolid(geometry: THREE.BufferGeometry, hex: string) {
  paint(geometry, (_x, _y, color) => color.set(hex));
}

function fin(points: readonly (readonly [number, number])[], hex: string): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i]![0], points[i]![1]);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: false,
    curveSegments: 2,
  });
  geometry.translate(0, 0, -0.008);
  paintSolid(geometry, hex);
  return geometry;
}

function eye(radius: number, highlight: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const ball = new THREE.SphereGeometry(radius, 8, 6);
  paintSolid(ball, '#07141c');
  ball.translate(x, y, z);
  const glint = new THREE.SphereGeometry(highlight, 6, 4);
  paintSolid(glint, '#f4fbff');
  const side = Math.sign(z) || 1;
  glint.translate(x + radius * 0.35, y + radius * 0.25, z + side * radius * 0.55);
  return mergeParts([ball, glint]);
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((part) => {
    if (!part.getAttribute('normal')) part.computeVertexNormals();
    if (!part.getAttribute('uv')) {
      const count = part.getAttribute('position').count;
      part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!part.getAttribute('color')) paintSolid(part, '#ffffff');
    if (!part.index) return part;
    const copy = part.toNonIndexed();
    part.dispose();
    return copy;
  });
  const merged = mergeGeometries(prepared);
  for (const part of prepared) part.dispose();
  if (!merged) throw new Error('No se pudieron fusionar las geometrías de los peces.');
  return merged;
}
