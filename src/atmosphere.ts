import * as THREE from 'three';
import { noise3 } from './noise';
import { createRng, range } from './random';

/**
 * Arena, superficie, burbujas y nieve marina.
 * SAND_RADIUS: tamaño del fondo. BUBBLE_COUNT y SNOW_COUNT son el coste de partículas.
 */
const SAND_RADIUS = 48;
const BUBBLE_COUNT = 28;
const SNOW_COUNT = 140;

export interface Atmosphere {
  update(elapsedTime: number): void;
  dispose(): void;
}

export function createAtmosphere(scene: THREE.Scene, footprint: number): Atmosphere {
  const rng = createRng(54);
  const time = { value: 0 };
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const objects: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geometry: T): T => {
    geometries.push(geometry);
    return geometry;
  };
  const trackMat = <T extends THREE.Material>(material: T): T => {
    materials.push(material);
    return material;
  };
  const add = <T extends THREE.Object3D>(object: T): T => {
    scene.add(object);
    objects.push(object);
    return object;
  };

  const sand = createSand(trackGeo, trackMat, time, footprint);
  add(sand);

  const surfaceTime = createSurface(trackGeo, trackMat, add);
  const bubbles = createBubbles(trackGeo, trackMat, add, rng, footprint);
  const snow = createSnow(trackGeo, trackMat, add, rng);
  createShafts(trackGeo, trackMat, add, rng);
  createScatter(trackGeo, trackMat, add, rng, footprint);

  return {
    update(elapsedTime: number) {
      time.value = elapsedTime;
      surfaceTime.value = elapsedTime;
      bubbles.update(elapsedTime);
      snow.update(elapsedTime);
    },
    dispose() {
      for (const object of objects) scene.remove(object);
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

function createSand(
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
  time: { value: number },
  footprint: number,
): THREE.Mesh {
  const geometry = trackGeo(new THREE.CircleGeometry(SAND_RADIUS, 72));
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const bump = (noise3(x * 0.16, 0.2, z * 0.16) - 0.5) * 0.28;
    position.setY(i, bump);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();

  const material = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb79a72,
      roughness: 1,
      metalness: 0,
    }),
  );
  const shadowRadius = Math.max(2.5, footprint * 0.95);
  material.customProgramCacheKey = () => 'sand-caustic';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uShadowRadius = { value: shadowRadius };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandWorld;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vSandWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSandWorld;\nuniform float uTime;\nuniform float uShadowRadius;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float dist = length(vSandWorld.xz);
         float ca1 = sin(vSandWorld.x * 1.55 + uTime * 0.8) * sin(vSandWorld.z * 1.4 - uTime * 0.6);
         float ca2 = sin((vSandWorld.x * 0.75 + vSandWorld.z) * 2.35 + uTime * 1.1);
         float caustic = clamp(ca1 * 0.6 + ca2 * 0.4, -1.0, 1.0) * 0.5 + 0.5;
         diffuseColor.rgb *= mix(vec3(0.72, 0.8, 0.72), vec3(1.0), smoothstep(22.0, 5.0, dist));
         diffuseColor.rgb += vec3(0.22, 0.36, 0.42) * pow(caustic, 2.0) * 0.22 * smoothstep(26.0, 3.0, dist);
         float shadow = smoothstep(uShadowRadius * 0.28, uShadowRadius * 1.15, dist);
         diffuseColor.rgb *= mix(0.52, 1.0, shadow);`,
      );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'arena';
  mesh.frustumCulled = false;
  return mesh;
}

function createSurface(
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
  add: <T extends THREE.Object3D>(object: T) => T,
): { value: number } {
  const geometry = trackGeo(new THREE.PlaneGeometry(80, 80, 24, 24));
  const material = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xb7e7f8,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const time = { value: 0 };
  material.customProgramCacheKey = () => 'water-surface';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed.z += sin(position.x * 0.35 + uTime * 0.8) * 0.16;
         transformed.z += sin(position.y * 0.28 - uTime * 0.55) * 0.12;`,
      );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 13.5;
  mesh.name = 'superficie';
  mesh.frustumCulled = false;
  add(mesh);
  return time;
}

function createBubbles(
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
  add: <T extends THREE.Object3D>(object: T) => T,
  rng: () => number,
  footprint: number,
): { update(elapsedTime: number): void } {
  const geometry = trackGeo(new THREE.SphereGeometry(0.055, 8, 6));
  const material = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd7f3ff,
      transparent: true,
      opacity: 0.32,
      roughness: 0.08,
      metalness: 0,
      depthWrite: false,
    }),
  );
  const mesh = new THREE.InstancedMesh(geometry, material, BUBBLE_COUNT);
  mesh.name = 'burbujas';
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  add(mesh);

  const seeds = Array.from({ length: BUBBLE_COUNT }, () => ({
    x: range(rng, -footprint - 2, footprint + 2),
    z: range(rng, -footprint - 1, footprint + 3),
    speed: range(rng, 0.35, 0.85),
    phase: rng(),
    scale: range(rng, 0.45, 1.7),
    wobble: range(rng, 0.08, 0.22),
  }));
  const dummy = new THREE.Object3D();

  return {
    update(elapsedTime: number) {
      for (let i = 0; i < seeds.length; i++) {
        const bubble = seeds[i]!;
        const cycle = (elapsedTime * bubble.speed + bubble.phase) % 1;
        dummy.position.set(
          bubble.x + Math.sin(elapsedTime * 0.8 + bubble.phase * 6) * bubble.wobble,
          cycle * 8.2,
          bubble.z + Math.cos(elapsedTime * 0.6 + bubble.phase * 4) * bubble.wobble,
        );
        dummy.scale.setScalar(bubble.scale * (0.75 + cycle * 0.4));
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function createSnow(
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
  add: <T extends THREE.Object3D>(object: T) => T,
  rng: () => number,
): { update(elapsedTime: number): void } {
  const geometry = trackGeo(new THREE.BufferGeometry());
  const positions = new Float32Array(SNOW_COUNT * 3);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = trackMat(
    new THREE.PointsMaterial({
      color: 0xd9f4ff,
      size: 0.035,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const points = new THREE.Points(geometry, material);
  points.name = 'nieve-marina';
  points.frustumCulled = false;
  add(points);

  const seeds = Array.from({ length: SNOW_COUNT }, () => ({
    x: range(rng, -16, 16),
    y: range(rng, 0, 12),
    z: range(rng, -16, 16),
    speed: range(rng, 0.08, 0.28),
    phase: rng() * Math.PI * 2,
  }));

  return {
    update(elapsedTime: number) {
      for (let i = 0; i < seeds.length; i++) {
        const flake = seeds[i]!;
        const y = (flake.y - elapsedTime * flake.speed) % 12;
        positions[i * 3] = flake.x + Math.sin(elapsedTime * 0.25 + flake.phase) * 0.25;
        positions[i * 3 + 1] = y < 0 ? y + 12 : y;
        positions[i * 3 + 2] = flake.z + Math.cos(elapsedTime * 0.2 + flake.phase) * 0.2;
      }
      geometry.attributes.position!.needsUpdate = true;
    },
  };
}

function createShafts(
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
  add: <T extends THREE.Object3D>(object: T) => T,
  rng: () => number,
) {
  const geometry = trackGeo(new THREE.PlaneGeometry(1.6, 12));
  const material = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc5ecff,
      transparent: true,
      opacity: 0.028,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  for (let i = 0; i < 5; i++) {
    const shaft = new THREE.Mesh(geometry, material);
    shaft.position.set(range(rng, -7, 7), 7.2, range(rng, -6, 6));
    shaft.rotation.set(0.15, range(rng, 0, Math.PI), range(rng, -0.35, 0.15));
    shaft.name = 'haz-de-luz';
    shaft.frustumCulled = false;
    add(shaft);
  }
}

function createScatter(
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
  add: <T extends THREE.Object3D>(object: T) => T,
  rng: () => number,
  footprint: number,
) {
  const geometry = trackGeo(new THREE.DodecahedronGeometry(0.14, 0));
  const material = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8c7a6a,
      roughness: 0.96,
      flatShading: true,
    }),
  );
  const count = 16;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'guijarros';
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = footprint + range(rng, 1.45, 3.4);
    const scale = range(rng, 0.45, 1.25);
    dummy.position.set(Math.cos(angle) * radius, range(rng, -0.02, 0.05), Math.sin(angle) * radius);
    dummy.rotation.set(rng() * 2, rng() * 3, rng() * 2);
    dummy.scale.set(scale, scale * range(rng, 0.45, 0.8), scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  add(mesh);
}
