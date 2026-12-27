import Phaser from 'phaser';
import { AudioController } from './audio';
import { SHIFT_DURATION_SECONDS } from './data';
import { CheckpointScene } from './scenes/CheckpointScene';
import { DeskController } from './ui/DeskController';

async function bootstrap(): Promise<void> {
  // Ensure offline Cyrillic OFL fonts are loaded before drawing seals or UI
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue safely if fonts API fails
    }
  }

  const audio = new AudioController();
  void audio.preload();

  const checkpointScene = new CheckpointScene();
  let desk: DeskController | null = null;
  let isPaused = false;

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-canvas-container',
    backgroundColor: '#0e1214',
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: window.innerWidth,
      height: window.innerHeight,
    },
    render: {
      antialias: true,
      mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
      powerPreference: 'default',
    },
    scene: [checkpointScene],
  });

  // Handle WebGL context loss gracefully
  game.events.once('ready', () => {
    const canvas = game.canvas;
    if (canvas) {
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        isPaused = true;
        desk?.setPaused(true);
      });
      canvas.addEventListener('webglcontextrestored', () => {
        isPaused = false;
        desk?.setPaused(false);
      });
    }
  });

  game.events.on('scene-ready', (scene: CheckpointScene) => {
    if (!desk) {
      desk = new DeskController(scene, audio);
    }
  });

  // Drive DeskController at the Phaser frame cadence
  game.events.on('step', (_time: number, delta: number) => {
    if (desk && !isPaused) {
      const dt = Math.min(0.05, delta / 1000);
      desk.step(dt);
    }
  });

  // Expose typed window.game handle for deterministic playtesting & inspection
  window.game = {
    get state() {
      if (!desk) {
        return {
          screen: 'title' as const,
          score: 0,
          lives: 3,
          timeRemaining: SHIFT_DURATION_SECONDS,
          processed: 0,
          correct: 0,
          mistakes: 0,
          streak: 0,
          currentCaseViolation: null,
          vehicleKind: null,
          barrierOpen: false,
          player: { x: 50, y: 50 },
        };
      }
      return desk.getStateSnapshot();
    },
    sim(seconds: number) {
      const steps = Math.max(1, Math.round(seconds * 60));
      const dt = seconds / steps;
      for (let i = 0; i < steps; i++) {
        checkpointScene.stepSim(dt);
        desk?.step(dt);
      }
    },
    pause() {
      isPaused = true;
      desk?.setPaused(true);
      game.scene.pause('CheckpointScene');
    },
    resume() {
      isPaused = false;
      desk?.setPaused(false);
      game.scene.resume('CheckpointScene');
    },
    startShift() {
      desk?.startShift();
    },
    decide(approve: boolean) {
      desk?.decide(approve);
    },
  };
}

void bootstrap();
