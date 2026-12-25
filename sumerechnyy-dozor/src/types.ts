export type GameScreen = 'title' | 'playing' | 'gameover';

export interface DroneEntity {
  id: number;
  sprite: Phaser.GameObjects.Sprite;
  vx: number;
  vy: number;
  baseY: number;
  bobPhase: number;
  bobAmp: number;
  lockProgress: number; // 0..1
  locked: boolean;
  reported: boolean;
  reportFade: number;
  kind: 'scout' | 'fast' | 'high';
  freqLabel: string;
}

export interface WatchState {
  screen: GameScreen;
  score: number;
  highScore: number;
  lives: number;
  wave: number;
  reportedCount: number;
  combo: number;
  dronesActive: number;
  lockedDroneId: number | null;
  player: {
    x: number;
    y: number;
    aimX: number;
    aimY: number;
  };
}

export interface GameHandle {
  state: WatchState;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
