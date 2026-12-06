import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createAtmosphere } from './atmosphere';
import { populateLayers, type ReefMode } from './coralLayers';
import { createFishSystem } from './fish';
import { createLayeredRock } from './rock';

/**
 * Controlador de la escena.
 *
 * WATER_COLOR y FOG_DENSITY definen el agua. Más densidad = más turbia.
 * SEED cambia la distribución de anclas, corales y peces.
 * La cámara se encuadra sola a partir del tamaño de la roca.
 */
const WATER_COLOR = 0x0c6488;
const FOG_DENSITY = 0.02;
const SEED = 5;

export type ReefScenario = 'diverse' | 'bleaching' | 'monoculture' | 'mosaic';

export interface UnderwaterScene {
  update(elapsedTime: number): void;
  /** Cambia agua, corales y peces según el escenario ecológico del juego. */
  setScenario(scenario: ReefScenario): void;
  dispose(): void;
}

export function createUnderwaterScene(canvas: HTMLCanvasElement): UnderwaterScene {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(WATER_COLOR, 1);
  applyPixelRatio(renderer);

  const scene = new THREE.Scene();
  const baseWater = new THREE.Color(WATER_COLOR);
  const hotWater = new THREE.Color(0x5d847c);
  const water = baseWater.clone();
  scene.background = water;
  const fog = new THREE.FogExp2(WATER_COLOR, FOG_DENSITY);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.4;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;

  const hemi = new THREE.HemisphereLight(0xb7e6ff, 0x3a684e, 2.35);
  const ambient = new THREE.AmbientLight(0x1c6d8c, 0.55);
  const sun = new THREE.DirectionalLight(0xfff3d4, 2.75);
  sun.position.set(16, 28, 10);
  sun.target.position.set(0, 2, 0);
  scene.add(hemi, ambient, sun, sun.target);

  const rock = createLayeredRock({ seed: SEED });
  const corals = populateLayers(rock, { seed: SEED + 1 });
  const fish = createFishSystem(rock, { seed: SEED + 2 });
  const atmosphere = createAtmosphere(scene, rock.bounds.maxHorizontalRadius);
  scene.add(rock.mesh, corals.group, fish.group);

  const frame = Math.max(rock.bounds.maxHorizontalRadius, rock.bounds.height);
  camera.position.set(
    rock.bounds.center.x + frame * 0.9,
    rock.bounds.height * 0.98,
    rock.bounds.center.z + frame * 1.58,
  );
  controls.target.set(rock.bounds.center.x, rock.bounds.height * 0.36, rock.bounds.center.z);
  controls.minDistance = rock.bounds.maxHorizontalRadius + 1.7;
  controls.maxDistance = frame * 3.2;
  controls.update();

  const onResize = () => {
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    applyPixelRatio(renderer);
  };
  onResize();
  window.addEventListener('resize', onResize);

  let sunBase = sun.intensity;
  let heat = 0;
  let heatTarget = 0;

  const scenarios: Record<ReefScenario, { heat: number; mode: ReefMode; fish: number }> = {
    diverse: { heat: 0, mode: 'diverse', fish: 1 },
    bleaching: { heat: 1, mode: 'bleaching', fish: 0.7 },
    monoculture: { heat: 0.28, mode: 'monoculture', fish: 0.34 },
    mosaic: { heat: 0.42, mode: 'mosaic', fish: 0.85 },
  };

  return {
    setScenario(scenario: ReefScenario) {
      const next = scenarios[scenario];
      heatTarget = next.heat;
      corals.setMode(next.mode);
      fish.setPresence(next.fish);
    },
    update(elapsedTime: number) {
      heat = THREE.MathUtils.lerp(heat, heatTarget, 0.045);
      water.copy(baseWater).lerp(hotWater, heat);
      fog.color.copy(water);
      fog.density = FOG_DENSITY + heat * 0.012;
      renderer.setClearColor(water, 1);
      sun.intensity = sunBase + Math.sin(elapsedTime * 1.35) * 0.08 + Math.sin(elapsedTime * 2.6) * 0.04;
      rock.update(elapsedTime);
      corals.update(elapsedTime);
      fish.update(elapsedTime);
      atmosphere.update(elapsedTime);
      controls.update();
      renderer.render(scene, camera);
    },
    dispose() {
      window.removeEventListener('resize', onResize);
      controls.dispose();
      rock.dispose();
      corals.dispose();
      fish.dispose();
      atmosphere.dispose();
      hemi.dispose();
      ambient.dispose();
      sun.dispose();
      renderer.dispose();
      scene.clear();
    },
  };
}

function applyPixelRatio(renderer: THREE.WebGLRenderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}
