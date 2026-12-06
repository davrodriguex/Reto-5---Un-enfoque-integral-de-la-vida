import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noise3 } from './noise';
import { createRng, pick, range, shuffle } from './random';
import { ROCK_LAYERS, type LayeredRock, type RockLayer } from './types';

/**
 * Población de corales y plantas.
 *
 * maxCount: tope de piezas por capa.
 * minDistance: separación mínima en metros de escena. Súbela si se enciman;
 * bájala (y sube maxCount) si la capa se ve vacía.
 * La capa superior usa menos piezas y más separación para dejar roca a la vista.
 */
const LAYER_RULES: Record<RockLayer, { maxCount: number; minDistance: number }> = {
  base: { maxCount: 58, minDistance: 0.58 },
  middle: { maxCount: 36, minDistance: 1.08 },
  upper: { maxCount: 4, minDistance: 1.35 },
};

type CoralType = 'kelp' | 'sponge' | 'pebble' | 'branchA' | 'branchB' | 'fan' | 'crownA' | 'crownB';

interface Placement {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
  color: THREE.Color;
}

/** Cómo se ve el arrecife vivo según la decisión del juego. */
export type ReefMode = 'diverse' | 'bleaching' | 'monoculture' | 'mosaic';

export interface CoralField {
  group: THREE.Group;
  update(elapsedTime: number): void;
  setMode(mode: ReefMode): void;
  dispose(): void;
}

export interface PopulateOptions {
  seed?: number;
  rules?: Partial<typeof LAYER_RULES>;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const swayTime = { value: 0 };

export function populateLayers(rock: LayeredRock, options: PopulateOptions = {}): CoralField {
  const rng = createRng(options.seed ?? 52);
  const rules = { ...LAYER_RULES, ...options.rules };
  const placements = placeAll(rock, rules, rng);
  const geometries = createGeometries(rng);
  const materials = createMaterials();
  const group = new THREE.Group();
  group.name = 'corales';

  const records: CoralRecord[] = [];
  (Object.keys(placements) as CoralType[]).forEach((type) => {
    const list = placements[type];
    if (list.length === 0) return;
    const mesh = new THREE.InstancedMesh(geometries[type], materials[type], list.length);
    mesh.name = type;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const dummy = new THREE.Object3D();
    const baseMatrices: THREE.Matrix4[] = [];
    const baseColors: THREE.Color[] = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i]!;
      dummy.position.copy(item.position);
      dummy.quaternion.copy(item.quaternion);
      dummy.scale.copy(item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, item.color);
      baseMatrices.push(dummy.matrix.clone());
      baseColors.push(item.color.clone());
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (type === 'kelp' || type === 'fan') attachPhase(mesh, rng);
    group.add(mesh);
    records.push({ type, mesh, baseMatrices, baseColors });
  });

  return {
    group,
    update(elapsedTime: number) {
      swayTime.value = elapsedTime;
    },
    setMode(mode: ReefMode) {
      applyReefMode(records, mode);
    },
    dispose() {
      records.forEach((record) => {
        record.mesh.geometry.dispose();
        (record.mesh.material as THREE.Material).dispose();
      });
      group.clear();
    },
  };
}

interface CoralRecord {
  type: CoralType;
  mesh: THREE.InstancedMesh;
  baseMatrices: THREE.Matrix4[];
  baseColors: THREE.Color[];
}

const STRUCTURE: ReadonlySet<CoralType> = new Set(['branchA', 'branchB', 'fan', 'crownA', 'crownB']);

function applyReefMode(records: CoralRecord[], mode: ReefMode) {
  const bleached = new THREE.Color('#f3efe6');
  const edited = new THREE.Color('#ff7a3c');
  const stressedKelp = new THREE.Color('#7d8a58');

  for (const record of records) {
    const structural = STRUCTURE.has(record.type);
    for (let i = 0; i < record.mesh.count; i++) {
      const matrix = record.baseMatrices[i]!.clone();
      const color = record.baseColors[i]!.clone();
      let visible = true;

      if (mode === 'bleaching' && structural) color.lerp(bleached, 0.86);
      if (mode === 'bleaching' && record.type === 'sponge') color.lerp(bleached, 0.4);

      if (mode === 'mosaic') {
        if (record.type === 'branchB' || record.type === 'crownB') color.copy(edited);
        else if (structural && i % 2 === 0) color.lerp(bleached, 0.72);
      }

      if (mode === 'monoculture') {
        if (record.type === 'branchB') color.copy(edited);
        else if (structural || record.type === 'sponge') visible = false;
        else if (record.type === 'kelp') color.lerp(stressedKelp, 0.35);
      }

      if (!visible) matrix.makeScale(0.0001, 0.0001, 0.0001);
      record.mesh.setMatrixAt(i, matrix);
      record.mesh.setColorAt(i, color);
    }
    record.mesh.instanceMatrix.needsUpdate = true;
    if (record.mesh.instanceColor) record.mesh.instanceColor.needsUpdate = true;
  }
}

function placeAll(
  rock: LayeredRock,
  rules: typeof LAYER_RULES,
  rng: () => number,
): Record<CoralType, Placement[]> {
  const placed: THREE.Vector3[] = [];
  const buckets = emptyBuckets();

  for (const layer of ROCK_LAYERS) {
    const rule = rules[layer];
    const anchors = shuffle(rock.anchors[layer], rng);
    let count = 0;
    for (const anchor of anchors) {
      if (count >= rule.maxCount) break;
      if (isTooClose(anchor.position, placed, rule.minDistance)) continue;

      const type = chooseType(layer, anchor.normal.y, rng);
      const placement = makePlacement(type, anchor.position, anchor.normal, rng);
      if (isTooClose(placement.position, placed, rule.minDistance)) continue;

      buckets[type].push(placement);
      placed.push(placement.position.clone());
      count += 1;
    }
  }

  return buckets;
}

function isTooClose(position: THREE.Vector3, placed: THREE.Vector3[], minDistance: number): boolean {
  const limit = minDistance * minDistance;
  for (const other of placed) {
    if (other.distanceToSquared(position) < limit) return true;
  }
  return false;
}

function chooseType(layer: RockLayer, normalY: number, rng: () => number): CoralType {
  if (layer === 'base') {
    // La falda de la roca es inclinada; el kelp también crece ahí, no solo en lo plano.
    if (normalY > 0.2) return rng() < 0.52 ? 'kelp' : rng() < 0.55 ? 'sponge' : 'pebble';
    return rng() < 0.4 ? 'sponge' : 'pebble';
  }
  if (layer === 'middle') {
    const roll = rng();
    if (roll < 0.34) return 'branchA';
    if (roll < 0.68) return 'branchB';
    return 'fan';
  }
  return rng() < 0.5 ? 'crownA' : 'crownB';
}

function makePlacement(
  type: CoralType,
  anchorPosition: THREE.Vector3,
  normal: THREE.Vector3,
  rng: () => number,
): Placement {
  const upBias = type === 'kelp' ? 0.82 : type === 'pebble' ? 0.35 : type === 'sponge' ? 0.08 : 0.22;
  const quaternion = alignToSurface(normal, upBias, rng() * Math.PI * 2);
  const position = anchorPosition.clone().addScaledVector(normal, type === 'sponge' ? 0.02 : 0.035);
  return {
    position,
    quaternion,
    scale: scaleFor(type, rng),
    color: colorFor(type, rng),
  };
}

function alignToSurface(normal: THREE.Vector3, upBias: number, twist: number): THREE.Quaternion {
  const blended = WORLD_UP.clone().multiplyScalar(upBias).addScaledVector(normal, 1 - upBias);
  if (blended.lengthSq() < 1e-6) blended.copy(WORLD_UP);
  else blended.normalize();

  const align = new THREE.Quaternion().setFromUnitVectors(WORLD_UP, blended);
  const spin = new THREE.Quaternion().setFromAxisAngle(blended, twist);
  return spin.multiply(align);
}

function scaleFor(type: CoralType, rng: () => number): THREE.Vector3 {
  if (type === 'pebble') {
    return new THREE.Vector3(range(rng, 0.7, 1.35), range(rng, 0.45, 0.95), range(rng, 0.7, 1.3));
  }
  if (type === 'crownA' || type === 'crownB') {
    const scale = range(rng, 0.82, 1.2);
    return new THREE.Vector3(scale * range(rng, 0.9, 1.15), scale * range(rng, 0.75, 1), scale);
  }
  const scale = type === 'kelp' ? range(rng, 0.62, 1.05) : range(rng, 0.95, 1.28);
  return new THREE.Vector3(scale, scale, scale);
}

function colorFor(type: CoralType, rng: () => number): THREE.Color {
  const palettes: Record<CoralType, readonly string[]> = {
    kelp: ['#f4fff0', '#e7f6c8', '#dff5ea'],
    sponge: ['#e15b3a', '#d13a68', '#e0a03a', '#c4522a', '#6aaa45'],
    pebble: ['#8d7b6c', '#6f6258', '#a08b78', '#75685c'],
    branchA: ['#ff7043', '#ff8a4c', '#f25c3d', '#ffb15a'],
    branchB: ['#f07a3a', '#e86b4a', '#ff9a62', '#d85a32'],
    fan: ['#c44ad4', '#7d4dff', '#ef5d8a', '#f0a04b', '#5b6bff'],
    crownA: ['#e98696', '#f0b09a', '#d97888'],
    crownB: ['#f2a0b4', '#e89a7a', '#d98490'],
  };
  return new THREE.Color(pick(rng, palettes[type]));
}

function emptyBuckets(): Record<CoralType, Placement[]> {
  return {
    kelp: [],
    sponge: [],
    pebble: [],
    branchA: [],
    branchB: [],
    fan: [],
    crownA: [],
    crownB: [],
  };
}

function createMaterials(): Record<CoralType, THREE.Material> {
  const kelp = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  const fan = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  enableSway(kelp, 0.26, 1.35, 'kelp-sway');
  enableSway(fan, 0.05, 0.7, 'fan-sway');

  const coral = (roughness: number, flat: boolean) =>
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness,
      metalness: 0,
      flatShading: flat,
    });

  return {
    kelp,
    fan,
    sponge: coral(0.72, true),
    pebble: coral(0.96, true),
    branchA: coral(0.7, true),
    branchB: coral(0.7, true),
    crownA: coral(0.58, true),
    crownB: coral(0.58, true),
  };
}

function enableSway(material: THREE.MeshStandardMaterial, amplitude: number, height: number, cacheKey: string) {
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = swayTime;
    shader.uniforms.uSwayAmp = { value: amplitude };
    shader.uniforms.uSwayHeight = { value: height };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uSwayAmp;
         uniform float uSwayHeight;
         attribute float aPhase;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float h = clamp(position.y / uSwayHeight, 0.0, 1.0);
         float sway = sin(uTime * 1.35 + aPhase + h * 2.1) * h * h * uSwayAmp;
         transformed.x += sway;
         transformed.z += cos(uTime * 0.95 + aPhase * 1.3) * h * h * uSwayAmp * 0.45;`,
      );
  };
}

function attachPhase(mesh: THREE.InstancedMesh, rng: () => number) {
  const phases = new Float32Array(mesh.count);
  for (let i = 0; i < mesh.count; i++) phases[i] = rng() * Math.PI * 2;
  mesh.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
}

function createGeometries(rng: () => number): Record<CoralType, THREE.BufferGeometry> {
  return {
    kelp: createKelpGeometry(),
    sponge: createSpongeGeometry(),
    pebble: createPebbleGeometry(),
    branchA: createBranchGeometry(rng),
    branchB: createBranchGeometry(rng),
    fan: createFanGeometry(),
    crownA: createCrownGeometry(1.7),
    crownB: createCrownGeometry(3.1),
  };
}

function createKelpGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const blade = createBlade(1.05 + (i % 2) * 0.28, 0.075 - i * 0.012);
    blade.rotateY((i / 3) * Math.PI + i * 0.35);
    blade.translate(Math.cos(i * 2.1) * 0.035, 0, Math.sin(i * 2.1) * 0.035);
    blades.push(blade);
  }
  return mergeParts(blades);
}

function createBlade(height: number, halfWidth: number): THREE.BufferGeometry {
  const segments = 7;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const root = new THREE.Color('#145c32');
  const tip = new THREE.Color('#c6f59a');

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const y = t * height;
    const bend = Math.sin(t * Math.PI) * 0.2 * height;
    const width = halfWidth * (1 - t * 0.72);
    positions.push(-width, y, bend, width, y, bend);
    const color = root.clone().lerp(tip, t);
    colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    uvs.push(0, t, 1, t);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSpongeGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(0.2, 12, 8);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const bump = noise3(x * 9, y * 9, z * 9);
    position.setXYZ(i, x * (1 + bump * 0.16), y * 0.34, z * (1 + bump * 0.16));
  }
  position.needsUpdate = true;
  seatOnGround(geometry);
  return geometry;
}

function createPebbleGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.DodecahedronGeometry(0.16, 0);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const bump = noise3(x * 6, y * 6, z * 6);
    const scale = 1 + (bump - 0.5) * 0.35;
    position.setXYZ(i, x * scale, y * scale * 0.8, z * scale);
  }
  position.needsUpdate = true;
  seatOnGround(geometry);
  return geometry;
}

function createBranchGeometry(rng: () => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunkHeight = range(rng, 0.5, 0.78);
  parts.push(orientedCylinder(new THREE.Vector3(0, 0, 0), WORLD_UP, trunkHeight, 0.11, 7));

  const branches = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < branches; i++) {
    const height = trunkHeight * range(rng, 0.42, 0.92);
    const direction = new THREE.Vector3(range(rng, -1, 1), range(rng, 0.55, 1.15), range(rng, -1, 1)).normalize();
    const length = range(rng, 0.22, 0.38);
    const origin = new THREE.Vector3(0, height, 0);
    parts.push(orientedCylinder(origin, direction, length, range(rng, 0.03, 0.05), 6));
    const tip = new THREE.SphereGeometry(range(rng, 0.045, 0.07), 7, 6);
    const tipPosition = origin.clone().addScaledVector(direction, length);
    tip.translate(tipPosition.x, tipPosition.y, tipPosition.z);
    parts.push(tip);
  }

  return mergeParts(parts);
}

function orientedCylinder(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  length: number,
  radius: number,
  segments: number,
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius * 0.42, radius, length, segments, 1);
  geometry.translate(0, length / 2, 0);
  const rotation = new THREE.Quaternion().setFromUnitVectors(WORLD_UP, direction.clone().normalize());
  geometry.applyQuaternion(rotation);
  geometry.translate(origin.x, origin.y, origin.z);
  return geometry;
}

function createFanGeometry(): THREE.BufferGeometry {
  const stalk = new THREE.CylinderGeometry(0.02, 0.038, 0.2, 6);
  stalk.translate(0, 0.1, 0);
  const fan = new THREE.CircleGeometry(0.34, 16, 0, Math.PI);
  fan.translate(0, 0.16, 0);
  const position = fan.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const arch = Math.sin((x / 0.34) * Math.PI * 0.5) * Math.max(y - 0.16, 0) * 0.22;
    const rib = Math.sin(x * 26) * Math.max(y - 0.16, 0) * 0.012;
    position.setXYZ(i, x + rib, y, arch);
  }
  position.needsUpdate = true;
  fan.computeVertexNormals();
  return mergeParts([stalk, fan]);
}

function createCrownGeometry(noiseScale: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(0.3, 2);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const direction = vertex.clone().normalize();
    const lump = noise3(direction.x * noiseScale, direction.y * noiseScale, direction.z * noiseScale);
    const ridges = 1 - Math.abs(noise3(direction.x * 7.5, direction.y * 7.5, direction.z * 7.5) - 0.5) * 2;
    vertex.addScaledVector(direction, (lump - 0.5) * 0.16 + ridges * 0.05);
    vertex.y *= 0.82;
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  position.needsUpdate = true;
  seatOnGround(geometry);
  return geometry;
}

function seatOnGround(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  const minY = geometry.boundingBox?.min.y ?? 0;
  geometry.translate(0, -minY, 0);
  geometry.computeVertexNormals();
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((part) => prepareForMerge(part));
  const merged = mergeGeometries(prepared);
  for (const part of prepared) part.dispose();
  if (!merged) {
    throw new Error('No se pudieron fusionar las geometrías de los corales.');
  }
  return merged;
}

function prepareForMerge(part: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!part.getAttribute('normal')) part.computeVertexNormals();
  if (!part.getAttribute('uv')) {
    const count = part.getAttribute('position').count;
    part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!part.index) return part;
  const copy = part.toNonIndexed();
  part.dispose();
  return copy;
}
