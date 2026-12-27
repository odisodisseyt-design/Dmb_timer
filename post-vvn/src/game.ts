import type {
  Cloud,
  Drone,
  DroneType,
  FlashRing,
  FloatingText,
  GameSnapshot,
  MistBand,
  ObserverPose,
  Particle,
  ScreenState,
  Star,
} from './types';
import type { SoundSystem } from './audio';
import { notifyRoundComplete } from './bridge';
import { saveBestScore } from './storage';

export const VIRTUAL_W = 270;
export const VIRTUAL_H = 480;
export const ROUND_DURATION = 30;
export const MAX_LIVES = 3;
export const BOOST_DURATION = 6;

const DRONE_CONFIG: Record<
  DroneType,
  {
    points: number;
    minSpeed: number;
    maxSpeed: number;
    hitRadius: number;
    waveAmp: number;
    waveFreq: number;
    color: string;
    boostCharge: number;
  }
> = {
  standard: {
    points: 1,
    minSpeed: 38,
    maxSpeed: 54,
    hitRadius: 36,
    waveAmp: 2.5,
    waveFreq: 2.2,
    color: '#E05A4F',
    boostCharge: 25,
  },
  recon: {
    points: 2,
    minSpeed: 64,
    maxSpeed: 84,
    hitRadius: 36,
    waveAmp: 4,
    waveFreq: 3.1,
    color: '#E8B054',
    boostCharge: 25,
  },
  stealth: {
    points: 3,
    minSpeed: 76,
    maxSpeed: 100,
    hitRadius: 34,
    waveAmp: 8,
    waveFreq: 4.2,
    color: '#7EC8E3',
    boostCharge: 30,
  },
  jammer: {
    points: 4,
    minSpeed: 40,
    maxSpeed: 54,
    hitRadius: 38,
    waveAmp: 3,
    waveFreq: 1.8,
    color: '#D9468F',
    boostCharge: 50,
  },
};

export interface GameCallbacks {
  onStateChange: () => void;
}

export class PostVvnGame {
  public screen: ScreenState = 'title';
  public score = 0;
  public bestScore = 0;
  public intercepted = 0;
  public lives = MAX_LIVES;
  public timeLeft = ROUND_DURATION;
  public isNewRecord = false;
  public endReason: 'time' | 'lives' | null = null;

  public boostCharge = 0;
  public boostTimeLeft = 0;

  public drones: Drone[] = [];
  public particles: Particle[] = [];
  public rings: FlashRing[] = [];
  public floatingTexts: FloatingText[] = [];
  public stars: Star[] = [];
  public clouds: Cloud[] = [];
  public mistBands: MistBand[] = [];

  public elapsed = 0;
  public roundElapsed = 0;
  public observerPose: ObserverPose = 1;
  public observerHoldTimer = 0;
  public observerGlintTimer = 0;
  public muzzleFlashTimer = 0;
  public recoilTimer = 0;
  public shotTargetX = VIRTUAL_W * 0.5;
  public shotTargetY = 140;
  public lookX = VIRTUAL_W * 0.5;
  public lookY = 140;

  public damageFlashTimer = 0;
  public boostFlashTimer = 0;

  private nextDroneId = 1;
  private spawnTimer = 0.3;
  private ambientSpawnTimer = 1.2;
  private jammersSpawned = 0;
  private lastWaveAlertTime = -10;
  private paused = false;

  constructor(
    private sound: SoundSystem,
    private callbacks: GameCallbacks,
  ) {
    this.initStars();
    this.initAtmosphere();
    this.seedAmbientDrones();
  }

  private initStars(): void {
    const tints = ['#FFFFFF', '#DCEEFF', '#7EC8E3', '#FFE8B8'];
    this.stars = [];
    for (let i = 0; i < 38; i++) {
      // Deterministic pleasant spread across the upper twilight sky
      const sx = Math.floor(((i * 73 + 19) % (VIRTUAL_W - 12)) + 6);
      const sy = Math.floor(((i * 41 + 11) % 210) + 8);
      this.stars.push({
        x: sx,
        y: sy,
        size: i % 7 === 0 ? 2 : 1,
        phase: i * 1.17,
        speed: 1.4 + (i % 5) * 0.45,
        tint: tints[i % tints.length],
      });
    }
  }

  private initAtmosphere(): void {
    // Subtle drifting pixel-art clouds in the twilight sky (high & mid layers)
    this.clouds = [
      { x: 14, y: 58, width: 64, height: 14, speed: 3.4, layer: 0, variant: 0, alpha: 0.44 },
      { x: 158, y: 92, width: 78, height: 16, speed: 4.1, layer: 0, variant: 1, alpha: 0.4 },
      { x: 76, y: 138, width: 58, height: 12, speed: 5.2, layer: 0, variant: 2, alpha: 0.36 },
      { x: -18, y: 178, width: 84, height: 18, speed: 6.4, layer: 1, variant: 1, alpha: 0.34 },
      { x: 144, y: 214, width: 72, height: 15, speed: 7.4, layer: 1, variant: 0, alpha: 0.32 },
      { x: 42, y: 248, width: 68, height: 13, speed: 8.2, layer: 1, variant: 2, alpha: 0.28 },
    ];

    // Light night mist / haze ribbons drifting gently near the lower twilight horizon
    this.mistBands = [
      { x: 0, y: 266, width: 150, height: 16, speed: 5.5, alpha: 0.16, phase: 0.0 },
      { x: 145, y: 280, width: 175, height: 18, speed: 7.8, alpha: 0.19, phase: 1.7 },
      { x: 55, y: 294, width: 165, height: 16, speed: 9.6, alpha: 0.21, phase: 3.4 },
    ];
  }

  private seedAmbientDrones(): void {
    this.drones = [];
    this.spawnDrone('standard', true, 75, 130, 1);
    this.spawnDrone('recon', true, 200, 195, -1);
  }

  public setBestScore(best: number): void {
    this.bestScore = Math.max(0, Math.floor(best));
    this.callbacks.onStateChange();
  }

  public isJammed(): boolean {
    if (this.screen !== 'playing') return false;
    return this.drones.some((d) => d.type === 'jammer' && !d.ambient);
  }

  public pause(): void {
    this.paused = true;
  }

  public resume(): void {
    this.paused = false;
  }

  public startRound(): void {
    this.sound.unlockAndStartBgm();
    this.sound.playButton();

    this.screen = 'playing';
    this.score = 0;
    this.intercepted = 0;
    this.lives = MAX_LIVES;
    this.timeLeft = ROUND_DURATION;
    this.isNewRecord = false;
    this.endReason = null;
    this.boostCharge = 0;
    this.boostTimeLeft = 0;
    this.roundElapsed = 0;
    this.jammersSpawned = 0;
    this.lastWaveAlertTime = -10;
    this.damageFlashTimer = 0;
    this.boostFlashTimer = 0;
    this.observerPose = 1;
    this.observerHoldTimer = 0;
    this.observerGlintTimer = 0;
    this.muzzleFlashTimer = 0;
    this.recoilTimer = 0;

    this.drones = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.spawnTimer = 0.85;

    // Spawn an immediate first target so gameplay starts briskly
    this.spawnDrone('standard', false);
    this.callbacks.onStateChange();
  }

  public returnToTitle(): void {
    this.sound.playButton();
    this.screen = 'title';
    this.endReason = null;
    this.boostTimeLeft = 0;
    this.damageFlashTimer = 0;
    this.muzzleFlashTimer = 0;
    this.recoilTimer = 0;
    this.observerPose = 1;
    this.observerHoldTimer = 0;
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.seedAmbientDrones();
    this.callbacks.onStateChange();
  }

  public activateBoost(): boolean {
    if (this.screen !== 'playing') return false;
    if (this.boostCharge < 100 || this.boostTimeLeft > 0) return false;

    this.boostCharge = 0;
    this.boostTimeLeft = BOOST_DURATION;
    this.boostFlashTimer = 0.35;
    this.sound.playBoostActivate();

    this.floatingTexts.push({
      x: VIRTUAL_W * 0.5,
      y: 270,
      vy: -26,
      text: 'СИГНАЛ ×2!',
      color: '#7EC8E3',
      life: 1.0,
      maxLife: 1.0,
    });

    this.vibrate(25);
    this.callbacks.onStateChange();
    return true;
  }

  public handleTap(virtualX: number, virtualY: number): boolean {
    this.sound.unlockAndStartBgm();
    if (this.screen !== 'playing') return false;

    this.aimObserver(virtualX, virtualY);

    // Find closest drone within generous touch hitbox
    let bestIdx = -1;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      if (d.ambient) continue;
      const dx = virtualX - d.x;
      const dy = virtualY - d.y;
      const distSq = dx * dx + dy * dy;
      const rSq = d.hitRadius * d.hitRadius;
      if (distSq <= rSq && distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      const drone = this.drones[bestIdx];
      this.drones.splice(bestIdx, 1);
      this.onInterceptDrone(drone);
      return true;
    }

    // Subtle miss ring on empty sky tap
    this.rings.push({
      x: virtualX,
      y: virtualY,
      radius: 3,
      maxRadius: 12,
      color: '#4F7296',
      life: 0.18,
      maxLife: 0.18,
    });
    this.sound.playMissTap();
    return false;
  }

  private aimObserver(x: number, y: number): void {
    this.lookX = x;
    this.lookY = y;
    this.shotTargetX = x;
    this.shotTargetY = y;
    if (x < VIRTUAL_W * 0.38) {
      this.observerPose = 0;
    } else if (x > VIRTUAL_W * 0.62) {
      this.observerPose = 2;
    } else {
      this.observerPose = 1;
    }
    this.observerHoldTimer = 0.55;
    this.observerGlintTimer = 0.22;
    this.muzzleFlashTimer = 0.11;
    this.recoilTimer = 0.16;
    this.sound.playShotgunShot();

    // Subtle crisp pixel gunsmoke wisps drifting from the MP-153 muzzle tip
    const muzzleOffsets: Record<ObserverPose, [number, number, number, number]> = {
      0: [85 + 6, 380 + 20, -0.78, -0.62],
      1: [85 + 91, 380 + 5, 0.56, -0.83],
      2: [85 + 95, 380 + 21, 0.78, -0.62],
    };
    const [mx, my, dirX, dirY] = muzzleOffsets[this.observerPose];
    for (let i = 0; i < 3; i++) {
      const speed = 14 + i * 7 + Math.random() * 8;
      const spread = (Math.random() - 0.5) * 0.45;
      const vx = (dirX + spread) * speed;
      const vy = (dirY + spread * 0.5) * speed - 6;
      const maxLife = 0.28 + Math.random() * 0.16;
      this.particles.push({
        kind: 'smoke',
        x: mx + dirX * 3,
        y: my + dirY * 3,
        prevX: mx,
        prevY: my,
        vx,
        vy,
        gravity: -14,
        drag: 0.91,
        size: 2,
        endSize: 5,
        color: '#E6EEF5',
        colorMid: '#8FA4B8',
        colorEnd: '#3B5168',
        life: maxLife,
        maxLife,
        seed: Math.random(),
      });
    }
  }

  private onInterceptDrone(drone: Drone): void {
    const cfg = DRONE_CONFIG[drone.type];
    const boosted = this.boostTimeLeft > 0;
    const gained = cfg.points * (boosted ? 2 : 1);

    this.score += gained;
    this.intercepted += 1;

    if (!boosted) {
      this.boostCharge = Math.min(100, this.boostCharge + cfg.boostCharge);
    }

    this.sound.playIntercept(drone.type, boosted);
    this.vibrate(15);

    // Pixel shockwave rings
    this.rings.push({
      x: drone.x,
      y: drone.y,
      radius: 3,
      maxRadius: boosted ? 27 : 21,
      color: boosted ? '#7EC8E3' : cfg.color,
      life: 0.26,
      maxLife: 0.26,
    });

    this.rings.push({
      x: drone.x,
      y: drone.y,
      radius: 2,
      maxRadius: 12,
      color: '#FFF6D6',
      life: 0.14,
      maxLife: 0.14,
    });

    // 1. Crisp central detonation flash core
    this.particles.push({
      kind: 'flash',
      x: drone.x,
      y: drone.y,
      prevX: drone.x,
      prevY: drone.y,
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 1,
      size: boosted ? 9 : 7,
      endSize: 1,
      color: '#FFFFFF',
      colorMid: boosted ? '#A8ECFF' : '#FFE680',
      colorEnd: cfg.color,
      life: 0.13,
      maxLife: 0.13,
      seed: Math.random(),
    });

    // 2. Expanding & dissipating pixel smoke puffs (drift gently upward & with breeze)
    const smokeCount = 8;
    for (let i = 0; i < smokeCount; i++) {
      const angle = (Math.PI * 2 * i) / smokeCount + (Math.random() - 0.5) * 0.55;
      const speed = 10 + Math.random() * 20;
      const px = drone.x + (Math.random() - 0.5) * 8;
      const py = drone.y + (Math.random() - 0.5) * 6;
      const maxLife = 0.48 + Math.random() * 0.34;
      const warmTint = i % 3 === 0;
      this.particles.push({
        kind: 'smoke',
        x: px,
        y: py,
        prevX: px,
        prevY: py,
        vx: Math.cos(angle) * speed + 5,
        vy: Math.sin(angle) * speed - 6,
        gravity: -16 - Math.random() * 10,
        drag: 0.93,
        size: 3 + (i % 2),
        endSize: 7 + Math.floor(Math.random() * 3),
        color: warmTint ? '#E4DCC8' : '#C6D4E2',
        colorMid: '#768BA0',
        colorEnd: '#354A61',
        life: maxLife,
        maxLife,
        seed: i * 1.37 + Math.random(),
      });
    }

    // 3. Crisp 16-bit fiery & accent pixel sparks with velocity + gravity
    const sparkPalettes: Record<DroneType, [string, string, string]> = {
      standard: ['#FFFFFF', '#FFE27A', '#FF7B33'],
      recon: ['#FFFFFF', '#FFF0A0', '#E8B054'],
      stealth: ['#FFFFFF', '#AEEBFF', '#7EC8E3'],
      jammer: ['#FFFFFF', '#FFB8DC', '#D9468F'],
    };
    const [hotCol, midCol, coolCol] = sparkPalettes[drone.type];
    const sparkCount = boosted ? 22 : 18;
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.45;
      const speed = 44 + Math.random() * 84;
      const px = drone.x + (Math.random() - 0.5) * 6;
      const py = drone.y + (Math.random() - 0.5) * 5;
      const maxLife = 0.36 + Math.random() * 0.34;
      const isCyanBoostSpark = boosted && i % 3 === 0;
      const isFieryAccent = drone.type === 'stealth' && i % 3 === 0;
      this.particles.push({
        kind: 'spark',
        x: px,
        y: py,
        prevX: px,
        prevY: py,
        vx: Math.cos(angle) * speed + drone.vx * 0.18,
        vy: Math.sin(angle) * speed - 22,
        gravity: 118 + Math.random() * 52,
        drag: 0.955,
        size: i % 2 === 0 ? 2 : 1,
        endSize: 1,
        color: hotCol,
        colorMid: isCyanBoostSpark ? '#7EC8E3' : isFieryAccent ? '#FFE27A' : midCol,
        colorEnd: isCyanBoostSpark ? '#3A9EC4' : isFieryAccent ? '#FF7B33' : coolCol,
        life: maxLife,
        maxLife,
        seed: Math.random(),
      });
    }

    // Cap particle pool for rock-solid 60 FPS on mobile
    if (this.particles.length > 200) {
      this.particles.splice(0, this.particles.length - 200);
    }

    // Floating score popup (kept crisp & readable above sparks/smoke)
    const textColor = boosted ? '#7EC8E3' : drone.type === 'standard' ? '#FFE6A8' : cfg.color;
    this.floatingTexts.push({
      x: Math.max(24, Math.min(VIRTUAL_W - 24, drone.x)),
      y: Math.max(66, drone.y - 8),
      vy: -34,
      text: `+${gained}`,
      color: textColor,
      life: 0.82,
      maxLife: 0.82,
    });

    this.callbacks.onStateChange();
  }

  private endRound(reason: 'time' | 'lives'): void {
    if (this.screen !== 'playing') return;

    this.screen = 'gameover';
    this.endReason = reason;
    this.boostTimeLeft = 0;

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      this.isNewRecord = this.score > 0;
      saveBestScore(this.bestScore).catch(() => {});
    } else {
      this.isNewRecord = false;
    }

    this.sound.playRoundEnd(this.isNewRecord, reason === 'lives');
    notifyRoundComplete(this.score, this.intercepted);
    this.callbacks.onStateChange();
  }

  public getDifficultyIntensity(): number {
    const timeProgress = Math.min(1, this.roundElapsed / ROUND_DURATION);
    const perfBonus = Math.min(0.24, this.intercepted * 0.012);
    return Math.min(1.18, timeProgress * 0.94 + perfBonus);
  }

  public getDifficultyPhase(): 1 | 2 | 3 {
    const intensity = this.getDifficultyIntensity();
    if (this.roundElapsed >= 19 || intensity >= 0.68) return 3;
    if (this.roundElapsed >= 9.5 || intensity >= 0.34) return 2;
    return 1;
  }

  private chooseDroneType(allowJammer = true): DroneType {
    // Spawn up to 3 jammer drones at escalating moments during the 30s shift
    const hasJammer = this.drones.some((d) => d.type === 'jammer' && !d.ambient);
    if (allowJammer && !hasJammer) {
      if (this.jammersSpawned === 0 && this.roundElapsed >= 7.5) {
        this.jammersSpawned = 1;
        return 'jammer';
      }
      if (this.jammersSpawned === 1 && this.roundElapsed >= 16.0) {
        this.jammersSpawned = 2;
        return 'jammer';
      }
      if (this.jammersSpawned === 2 && this.roundElapsed >= 23.0) {
        this.jammersSpawned = 3;
        return 'jammer';
      }
    }

    const intensity = this.getDifficultyIntensity();
    const r = Math.random();

    if (intensity < 0.22) {
      // Early warm-up: mostly standard, some recon
      if (r < 0.66) return 'standard';
      if (r < 0.93) return 'recon';
      return 'stealth';
    }
    if (intensity < 0.58) {
      // Mid shift: faster recon & stealth appear frequently
      if (r < 0.36) return 'standard';
      if (r < 0.74) return 'recon';
      return 'stealth';
    }
    // Late shift / high intercept streak: intense mix of recon (+2) & stealth (+3)
    if (r < 0.2) return 'standard';
    if (r < 0.58) return 'recon';
    return 'stealth';
  }

  private spawnDrone(
    type: DroneType,
    ambient = false,
    forcedX?: number,
    forcedY?: number,
    forcedDir?: 1 | -1,
    speedMultiplier = 1,
  ): void {
    const cfg = DRONE_CONFIG[type];
    const dir: 1 | -1 = forcedDir ?? (Math.random() < 0.5 ? 1 : -1);
    const intensity = this.getDifficultyIntensity();
    const speedFactor = ambient
      ? 0.55
      : (1.02 + Math.min(0.56, intensity * 0.48)) * speedMultiplier;
    const speed =
      (cfg.minSpeed + Math.random() * (cfg.maxSpeed - cfg.minSpeed)) * speedFactor;

    const minY = 74;
    const maxY = 276;
    let baseY = forcedY ?? minY + Math.random() * (maxY - minY);

    // Avoid spawning directly on top of another drone's altitude
    if (forcedY === undefined && this.drones.length > 0) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const tooClose = this.drones.some((d) => Math.abs(d.baseY - baseY) < 30);
        if (!tooClose) break;
        baseY = minY + Math.random() * (maxY - minY);
      }
    }

    const startX = forcedX ?? (dir === 1 ? -22 : VIRTUAL_W + 22);
    const waveBoost = ambient ? 1 : 1 + Math.min(0.35, intensity * 0.3);

    this.drones.push({
      id: this.nextDroneId++,
      type,
      x: startX,
      y: baseY,
      baseY,
      vx: speed * dir,
      dir,
      points: cfg.points,
      hitRadius: cfg.hitRadius,
      waveAmp: cfg.waveAmp * waveBoost,
      waveFreq: cfg.waveFreq * (ambient ? 1 : 1 + Math.min(0.25, intensity * 0.22)),
      phase: Math.random() * Math.PI * 2,
      blinkPhase: Math.random() * Math.PI * 2,
      rotorPhase: Math.random() * Math.PI * 2,
      ambient,
    });

    if (!ambient && type === 'jammer') {
      this.sound.playJammerAlert();
      this.callbacks.onStateChange();
    }
  }

  private spawnWave(count: number): void {
    const minY = 76;
    const maxY = 272;
    const bandHeight = (maxY - minY) / Math.max(1, count);
    const firstDir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;

    for (let i = 0; i < count; i++) {
      const bandMin = minY + i * bandHeight + 6;
      const bandMax = minY + (i + 1) * bandHeight - 6;
      const y = bandMin + Math.random() * Math.max(4, bandMax - bandMin);
      // Alternate left/right entry on multi-drone waves so player scans both flanks
      const dir: 1 | -1 = i % 2 === 0 ? firstDir : (firstDir === 1 ? -1 : 1);
      // Slight horizontal stagger so wave drones enter crisply in formation
      const stagger = i * (14 + Math.random() * 14);
      const x = dir === 1 ? -22 - stagger : VIRTUAL_W + 22 + stagger;
      const type = this.chooseDroneType(i === 0);
      this.spawnDrone(type, false, x, y, dir, count >= 3 ? 1.04 : 1.0);
    }

    if (count >= 3 && this.roundElapsed - this.lastWaveAlertTime > 4.5) {
      this.lastWaveAlertTime = this.roundElapsed;
      this.floatingTexts.push({
        x: VIRTUAL_W * 0.5,
        y: 96,
        vy: -14,
        text: 'ВОЛНА БПЛА!',
        color: '#E8B054',
        life: 1.05,
        maxLife: 1.05,
      });
    }
  }

  public step(dt: number): void {
    if (this.paused) return;
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    this.elapsed += clampedDt;

    // Drift twilight clouds slowly across the sky
    for (const c of this.clouds) {
      c.x += c.speed * clampedDt;
      if (c.x > VIRTUAL_W + 24) {
        c.x = -c.width - 18;
      }
    }

    // Drift subtle night mist bands along the lower horizon
    for (const m of this.mistBands) {
      m.x += m.speed * clampedDt;
      if (m.x > VIRTUAL_W + 30) {
        m.x = -m.width - 20;
      }
    }

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - clampedDt);
    }
    if (this.boostFlashTimer > 0) {
      this.boostFlashTimer = Math.max(0, this.boostFlashTimer - clampedDt);
    }
    if (this.observerGlintTimer > 0) {
      this.observerGlintTimer = Math.max(0, this.observerGlintTimer - clampedDt);
    }
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - clampedDt);
    }
    if (this.recoilTimer > 0) {
      this.recoilTimer = Math.max(0, this.recoilTimer - clampedDt);
    }

    // Observer idle scan or hold timer
    if (this.observerHoldTimer > 0) {
      this.observerHoldTimer = Math.max(0, this.observerHoldTimer - clampedDt);
      if (this.observerHoldTimer === 0) {
        this.observerPose = 1;
      }
    } else if (this.screen !== 'playing') {
      const scanCycle = Math.floor(this.elapsed * 0.55) % 4;
      this.observerPose = scanCycle === 1 ? 0 : scanCycle === 3 ? 2 : 1;
    }

    // Update explosion sparks, smoke puffs & flash cores
    const dragPow = clampedDt * 60;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= clampedDt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.prevX = p.x;
      p.prevY = p.y;
      p.vy += p.gravity * clampedDt;
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      if (p.drag < 1) {
        const damping = Math.pow(p.drag, dragPow);
        p.vx *= damping;
        p.vy *= damping;
      }
    }

    // Update flash rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= clampedDt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      r.radius = 3 + (r.maxRadius - 3) * progress;
    }

    // Update floating score texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.life -= clampedDt;
      if (t.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * clampedDt;
      t.vy *= 0.95;
    }

    if (this.screen === 'playing') {
      this.stepPlaying(clampedDt);
    } else {
      this.stepAmbient(clampedDt);
    }
  }

  private stepAmbient(dt: number): void {
    this.ambientSpawnTimer -= dt;
    if (this.ambientSpawnTimer <= 0 && this.drones.length < 2) {
      const types: DroneType[] = ['standard', 'recon', 'stealth'];
      this.spawnDrone(types[Math.floor(Math.random() * types.length)], true);
      this.ambientSpawnTimer = 2.4 + Math.random() * 1.8;
    }

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      d.x += d.vx * dt;
      d.phase += d.waveFreq * dt;
      d.blinkPhase += dt * 7;
      d.rotorPhase += dt * 32;
      d.y = d.baseY + Math.sin(d.phase) * d.waveAmp;

      if ((d.dir === 1 && d.x > VIRTUAL_W + 30) || (d.dir === -1 && d.x < -30)) {
        this.drones.splice(i, 1);
      }
    }
  }

  private stepPlaying(dt: number): void {
    const prevSecond = Math.ceil(this.timeLeft);
    this.roundElapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    if (this.boostTimeLeft > 0) {
      this.boostTimeLeft = Math.max(0, this.boostTimeLeft - dt);
    }

    if (this.timeLeft <= 0) {
      this.endRound('time');
      return;
    }

    // Progressive difficulty ramp over the 30s shift + intercept momentum
    const intensity = this.getDifficultyIntensity();
    const maxConcurrent =
      intensity >= 0.78 ? 8 : intensity >= 0.48 ? 6 : intensity >= 0.22 ? 5 : 3;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.drones.length < maxConcurrent) {
      const slotsAvailable = maxConcurrent - this.drones.length;
      let waveCount = 1;

      if (this.roundElapsed >= 18.5 && slotsAvailable >= 3 && Math.random() < 0.26) {
        waveCount = 3;
      } else if (
        (this.roundElapsed >= 10.5 || intensity >= 0.38) &&
        slotsAvailable >= 2 &&
        Math.random() < (this.roundElapsed >= 18.5 ? 0.52 : 0.34)
      ) {
        waveCount = 2;
      }

      if (waveCount > 1) {
        this.spawnWave(waveCount);
      } else {
        const type = this.chooseDroneType();
        this.spawnDrone(type, false);
      }

      // Base interval tightens from ~0.95s down to ~0.36s in the final stretch
      const baseInterval = Math.max(0.36, 0.96 - intensity * 0.56);
      const wavePauseFactor = waveCount === 3 ? 1.38 : waveCount === 2 ? 1.18 : 1.0;
      this.spawnTimer = baseInterval * wavePauseFactor * (0.82 + Math.random() * 0.36);
    }

    let stateDirty = Math.ceil(this.timeLeft) !== prevSecond;

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      d.x += d.vx * dt;
      d.phase += d.waveFreq * dt;
      d.blinkPhase += dt * 8.5;
      d.rotorPhase += dt * 36;
      d.y = d.baseY + Math.sin(d.phase) * d.waveAmp;

      const escaped =
        (d.dir === 1 && d.x > VIRTUAL_W + 24) || (d.dir === -1 && d.x < -24);
      if (escaped) {
        this.drones.splice(i, 1);
        this.lives = Math.max(0, this.lives - 1);
        this.damageFlashTimer = 0.35;
        this.sound.playEscape();
        this.vibrate(35);
        stateDirty = true;

        if (this.lives <= 0) {
          this.endRound('lives');
          return;
        }
      }
    }

    if (stateDirty || this.boostTimeLeft > 0) {
      this.callbacks.onStateChange();
    }
  }

  public sim(seconds: number): void {
    const fixedStep = 1 / 60;
    let remaining = Math.max(0, seconds);
    while (remaining > 0.0001) {
      const chunk = Math.min(fixedStep, remaining);
      this.step(chunk);
      remaining -= chunk;
    }
  }

  private vibrate(ms: number): void {
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Ignore unsupported devices
    }
  }

  public getSnapshot(): GameSnapshot {
    return {
      screen: this.screen,
      score: this.score,
      bestScore: this.bestScore,
      intercepted: this.intercepted,
      lives: this.lives,
      timeLeft: Number(this.timeLeft.toFixed(2)),
      isNewRecord: this.isNewRecord,
      endReason: this.endReason,
      boostCharge: Math.round(this.boostCharge),
      boostTimeLeft: Number(this.boostTimeLeft.toFixed(2)),
      jammed: this.isJammed(),
      muted: this.sound.isMuted(),
      activeDrones: this.drones.filter((d) => !d.ambient).length,
      difficultyPhase: this.getDifficultyPhase(),
      player: {
        pose: this.observerPose,
        lookX: Math.round(this.lookX),
        lookY: Math.round(this.lookY),
      },
    };
  }
}
