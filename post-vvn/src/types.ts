export type ScreenState = 'title' | 'playing' | 'gameover';

export type DroneType = 'standard' | 'recon' | 'stealth' | 'jammer';

export type ObserverPose = 0 | 1 | 2; // 0 = up-left, 1 = up-center, 2 = up-right

export interface Drone {
  id: number;
  type: DroneType;
  x: number;
  y: number;
  baseY: number;
  vx: number;
  dir: 1 | -1;
  points: number;
  hitRadius: number;
  waveAmp: number;
  waveFreq: number;
  phase: number;
  blinkPhase: number;
  rotorPhase: number;
  ambient?: boolean;
}

export type ParticleKind = 'spark' | 'smoke' | 'flash';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  endSize: number;
  color: string;
  colorMid?: string;
  colorEnd?: string;
  life: number;
  maxLife: number;
  seed: number;
}

export interface FlashRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface Star {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  tint: string;
}

export interface Cloud {
  x: number;
  y: number;
  width: number;
  height: number;
  speed: number;
  layer: 0 | 1; // 0 = far high twilight cloud, 1 = mid twilight cloud
  variant: 0 | 1 | 2;
  alpha: number;
}

export interface MistBand {
  x: number;
  y: number;
  width: number;
  height: number;
  speed: number;
  alpha: number;
  phase: number;
}

export interface GameSnapshot {
  screen: ScreenState;
  score: number;
  bestScore: number;
  intercepted: number;
  lives: number;
  timeLeft: number;
  isNewRecord: boolean;
  endReason: 'time' | 'lives' | null;
  boostCharge: number; // 0..100
  boostTimeLeft: number;
  jammed: boolean;
  muted: boolean;
  activeDrones: number;
  difficultyPhase: 1 | 2 | 3;
  player: {
    pose: ObserverPose;
    lookX: number;
    lookY: number;
  };
}

export interface AndroidBridgeApi {
  onRoundComplete?: (score: number, interceptedCount: number) => void;
  onExit?: () => void;
}

export interface GameHandle {
  state: GameSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  start(): void;
  activateBoost(): boolean;
  tapAt(virtualX: number, virtualY: number): boolean;
}

declare global {
  interface Window {
    game?: GameHandle;
    AndroidBridge?: AndroidBridgeApi;
  }
}
