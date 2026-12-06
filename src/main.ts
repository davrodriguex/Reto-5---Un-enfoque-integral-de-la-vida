import * as THREE from 'three';
import { createGame } from './game';
import { createUnderwaterScene } from './scene';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const gameRoot = document.querySelector<HTMLElement>('#game');
if (!canvas || !gameRoot) {
  throw new Error('No se encontró el canvas o el panel del juego.');
}

const app = createUnderwaterScene(canvas);
createGame(gameRoot, app);
const clock = new THREE.Clock();
let frameId = 0;

function loop() {
  frameId = requestAnimationFrame(loop);
  app.update(clock.getElapsedTime());
}

loop();

window.addEventListener('pagehide', () => {
  cancelAnimationFrame(frameId);
  app.dispose();
});
