import type * as THREE from 'three';

export type RockLayer = 'base' | 'middle' | 'upper';

export const ROCK_LAYERS: readonly RockLayer[] = ['base', 'middle', 'upper'];

/** Punto de la superficie donde se puede anclar un coral o una planta. */
export interface AnchorPoint {
  position: THREE.Vector3;
  /** Normal apuntando hacia afuera de la roca. */
  normal: THREE.Vector3;
  layer: RockLayer;
}

export interface RockBounds {
  /** Centro de la parte visible (sobre la arena). */
  center: THREE.Vector3;
  /** Altura máxima de la roca sobre la arena. */
  height: number;
  /** Radio horizontal de la superficie visible, medido desde el centro. */
  maxHorizontalRadius: number;
}

export interface LayeredRock {
  mesh: THREE.Mesh;
  anchors: Record<RockLayer, AnchorPoint[]>;
  bounds: RockBounds;
  update(elapsedTime: number): void;
  dispose(): void;
}
