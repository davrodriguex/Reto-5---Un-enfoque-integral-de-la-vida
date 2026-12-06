import * as THREE from 'three';
import { fbm, noise3 } from './noise';
import { createRng } from './random';
import type { AnchorPoint, LayeredRock, RockLayer } from './types';

/**
 * Roca del arrecife.
 *
 * Resolución: sube los segmentos si quieres más relieve; bajarlos aligera la carga.
 * Capas: BASE_LIMIT y MIDDLE_LIMIT parten la altura (0 = arena, 1 = cima).
 * Anclas: ANCHOR_SPACING separa los puntos de agarre; ANCHORS_PER_LAYER los recorta.
 */
const WIDTH_SEGMENTS = 48;
const HEIGHT_SEGMENTS = 32;
const BASE_LIMIT = 0.34;
const MIDDLE_LIMIT = 0.68;
const ANCHOR_SPACING = 0.4;
const ANCHORS_PER_LAYER = 120;
const MIN_ANCHOR_Y = 0.2;
const BURY_DEPTH = 0.48;

export interface LayeredRockOptions {
  seed?: number;
}

export function createLayeredRock(options: LayeredRockOptions = {}): LayeredRock {
  const rng = createRng(options.seed ?? 51);
  const geometry = buildRockGeometry();
  paintRock(geometry);

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
    vertexColors: true,
  });
  const causticTime = enableCaustics(material);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'roca-capas';
  mesh.frustumCulled = false;

  const anchors = {
    base: [] as AnchorPoint[],
    middle: [] as AnchorPoint[],
    upper: [] as AnchorPoint[],
  };
  const bounds = measureAndCollectAnchors(geometry, anchors, rng);

  return {
    mesh,
    anchors,
    bounds,
    update(elapsedTime: number) {
      causticTime.value = elapsedTime;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function radiusAt(direction: THREE.Vector3): number {
  const low = fbm(direction.x * 0.9, direction.y * 0.75, direction.z * 0.9, 4);
  const mid = fbm(direction.x * 2.2 + 8, direction.y * 1.5, direction.z * 2.2, 3);
  const high = fbm(direction.x * 5.4, direction.y * 3.6, direction.z * 5.4, 2);

  let radius = 3.45;
  radius += (low - 0.5) * 1.25;
  radius += (mid - 0.5) * 0.72;
  radius += (high - 0.5) * 0.26;

  // Base ancha y cima más estrecha, para leer las tres zonas.
  radius += smoothstep(0.2, -0.9, direction.y) * 0.7;
  radius *= 1 - smoothstep(0.45, 1, direction.y) * 0.16;

  const lobe = Math.sin(direction.x * 2.1 + 0.4) * Math.cos(direction.z * 1.6);
  radius += lobe * 0.16;

  return THREE.MathUtils.clamp(radius, 2.1, 5.4);
}

function buildRockGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, WIDTH_SEGMENTS, HEIGHT_SEGMENTS);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const vertex = new THREE.Vector3();

  let minY = Infinity;
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i).normalize();
    const radial = radiusAt(vertex);
    vertex.multiplyScalar(radial);
    if (vertex.y < -0.2) {
      const flatten = smoothstep(-0.2, -1.5, vertex.y);
      vertex.y = THREE.MathUtils.lerp(vertex.y, -0.25, flatten);
    }
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    minY = Math.min(minY, vertex.y);
  }

  for (let i = 0; i < position.count; i++) {
    position.setY(i, position.getY(i) - minY);
  }

  let maxY = 0;
  for (let i = 0; i < position.count; i++) maxY = Math.max(maxY, position.getY(i));
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const t = maxY > 0 ? y / maxY : 0;
    const groove =
      Math.exp(-((t - BASE_LIMIT) ** 2) * 110) + Math.exp(-((t - MIDDLE_LIMIT) ** 2) * 110);
    const inset = 1 - groove * 0.34;
    position.setXYZ(i, position.getX(i) * inset, y - groove * maxY * 0.025, position.getZ(i) * inset);
  }

  for (let i = 0; i < position.count; i++) {
    position.setY(i, position.getY(i) - BURY_DEPTH * 0.55);
  }

  let sumX = 0;
  let sumZ = 0;
  let samples = 0;
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) <= MIN_ANCHOR_Y) continue;
    sumX += position.getX(i);
    sumZ += position.getZ(i);
    samples += 1;
  }
  const centerX = samples > 0 ? sumX / samples : 0;
  const centerZ = samples > 0 ? sumZ / samples : 0;
  for (let i = 0; i < position.count; i++) {
    position.setX(i, position.getX(i) - centerX);
    position.setZ(i, position.getZ(i) - centerZ);
  }

  // Un poco más alta que ancha para que las tres franjas tengan sitio.
  geometry.scale(1.28, 1.48, 1.28);
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function paintRock(geometry: THREE.BufferGeometry): void {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const normal = geometry.attributes.normal as THREE.BufferAttribute;
  const box = geometry.boundingBox;
  const height = Math.max(0.001, box ? box.max.y : 1);
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  const algae = new THREE.Color('#243628');
  const moss = new THREE.Color('#6a7848');
  const stone = new THREE.Color('#b88858');
  const pale = new THREE.Color('#d2be9a');
  const sand = new THREE.Color('#d2b48a');
  const coralline = new THREE.Color('#d7a090');
  const patch = new THREE.Color('#3e7a48');

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const t = THREE.MathUtils.clamp(y / height, 0, 1);
    if (t < BASE_LIMIT) color.copy(algae).lerp(moss, t / BASE_LIMIT);
    else if (t < MIDDLE_LIMIT) color.copy(stone).lerp(sand, (t - BASE_LIMIT) / (MIDDLE_LIMIT - BASE_LIMIT));
    else color.copy(pale);

    const grain = noise3(x * 1.6, y * 1.6, z * 1.6);
    if (t < 0.42 && grain > 0.62) color.lerp(patch, 0.4);
    if (t > 0.78 && grain > 0.68) color.lerp(coralline, 0.28);

    const strata =
      Math.exp(-((t - BASE_LIMIT) ** 2) * 160) + Math.exp(-((t - MIDDLE_LIMIT) ** 2) * 160);
    const ny = normal.getY(i);
    const ambientOcclusion = THREE.MathUtils.lerp(0.78, 1, THREE.MathUtils.clamp(ny * 0.5 + 0.5, 0, 1));
    color.multiplyScalar(ambientOcclusion * (0.9 + grain * 0.14) * (1 - strata * 0.42));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function measureAndCollectAnchors(
  geometry: THREE.BufferGeometry,
  anchors: Record<RockLayer, AnchorPoint[]>,
  rng: () => number,
): LayeredRock['bounds'] {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const normalAttr = geometry.attributes.normal as THREE.BufferAttribute;
  const box = geometry.boundingBox!;
  const height = Math.max(0.001, box.max.y);

  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let visible = 0;
  const candidates: Record<RockLayer, AnchorPoint[]> = { base: [], middle: [], upper: [] };

  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y <= MIN_ANCHOR_Y) continue;
    const point = new THREE.Vector3(position.getX(i), y, position.getZ(i));
    const normal = new THREE.Vector3(normalAttr.getX(i), normalAttr.getY(i), normalAttr.getZ(i));
    if (normal.lengthSq() < 1e-6) continue;
    normal.normalize();
    if (normal.y < -0.05) continue;

    sumX += point.x;
    sumY += point.y;
    sumZ += point.z;
    visible += 1;

    const t = THREE.MathUtils.clamp(y / height, 0, 1);
    const layer: RockLayer = t < BASE_LIMIT ? 'base' : t < MIDDLE_LIMIT ? 'middle' : 'upper';
    candidates[layer].push({ position: point, normal, layer });
  }

  const center = new THREE.Vector3(
    visible > 0 ? sumX / visible : 0,
    visible > 0 ? sumY / visible : height * 0.5,
    visible > 0 ? sumZ / visible : 0,
  );

  let maxHorizontalRadius = 0;
  for (const layer of Object.keys(candidates) as RockLayer[]) {
    for (const candidate of candidates[layer]) {
      maxHorizontalRadius = Math.max(maxHorizontalRadius, horizontalDistance(candidate.position, center));
    }
    anchors[layer] = sampleAnchors(candidates[layer], ANCHOR_SPACING, ANCHORS_PER_LAYER, rng);
  }

  return { center, height, maxHorizontalRadius };
}

function horizontalDistance(point: THREE.Vector3, center: THREE.Vector3): number {
  const dx = point.x - center.x;
  const dz = point.z - center.z;
  return Math.hypot(dx, dz);
}

/** Muestreo por punto más lejano: reparte las anclas por toda la capa. */
function sampleAnchors(
  candidates: AnchorPoint[],
  minDistance: number,
  maxCount: number,
  rng: () => number,
): AnchorPoint[] {
  if (candidates.length === 0) return [];

  const picked: AnchorPoint[] = [];
  const used = new Set<number>();
  const first = Math.floor(rng() * candidates.length);
  picked.push(candidates[first]!);
  used.add(first);
  const minDistanceSq = minDistance * minDistance;

  while (picked.length < maxCount && used.size < candidates.length) {
    let bestIndex = -1;
    let bestDistance = -1;
    for (let i = 0; i < candidates.length; i++) {
      if (used.has(i)) continue;
      let nearest = Infinity;
      const candidate = candidates[i]!;
      for (const chosen of picked) {
        const distance = candidate.position.distanceToSquared(chosen.position);
        if (distance < nearest) nearest = distance;
      }
      if (nearest > bestDistance) {
        bestDistance = nearest;
        bestIndex = i;
      }
    }
    if (bestIndex < 0 || bestDistance < minDistanceSq) break;
    used.add(bestIndex);
    picked.push(candidates[bestIndex]!);
  }

  return picked;
}

function enableCaustics(material: THREE.MeshStandardMaterial): { value: number } {
  const time = { value: 0 };
  material.customProgramCacheKey = () => 'rock-caustic';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCausticWorld;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vCausticWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vCausticWorld;\nuniform float uTime;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float ca1 = sin(vCausticWorld.x * 1.85 + uTime * 0.85) * sin(vCausticWorld.z * 1.55 - uTime * 0.62);
         float ca2 = sin((vCausticWorld.x + vCausticWorld.y) * 2.45 + uTime * 1.15);
         float caustic = clamp(ca1 * 0.6 + ca2 * 0.4, -1.0, 1.0) * 0.5 + 0.5;
         diffuseColor.rgb += vec3(0.16, 0.32, 0.38) * pow(caustic, 2.0) * 0.42;`,
      );
  };
  return time;
}
