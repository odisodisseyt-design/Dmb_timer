import Phaser from 'phaser';
import { createAudio, type AudioManager } from '@pillowfort/web-kit/audio';
import { loadState, saveState } from '@pillowfort/web-kit/platform';
import type { DroneEntity, GameScreen, WatchState } from '../types';

interface PersistedWatchSave {
  highScore: number;
}

const SAVE_KEY = 'vvn_night_watch_v1';

export class WatchScene extends Phaser.Scene {
  private audio!: AudioManager;
  private screen: GameScreen = 'title';
  private score = 0;
  private highScore = 0;
  private lives = 3;
  private wave = 1;
  private reportedCount = 0;
  private combo = 0;
  private isPaused = false;
  private nextDroneId = 1;

  // World display objects
  private skyBg!: Phaser.GameObjects.TileSprite;
  private skylineLayer!: Phaser.GameObjects.TileSprite;
  private parapetLayer!: Phaser.GameObjects.TileSprite;
  private observer!: Phaser.GameObjects.Sprite;
  private radioWaveGfx!: Phaser.GameObjects.Graphics;
  private reticleGfx!: Phaser.GameObjects.Graphics;
  private droneHudGfx!: Phaser.GameObjects.Graphics;
  private scanBeamGfx!: Phaser.GameObjects.Graphics;

  // Entities
  private drones: DroneEntity[] = [];
  private radioPulses: Array<{ x: number; y: number; r: number; alpha: number; color: number }> = [];
  private tracers: Array<{ x1: number; y1: number; x2: number; y2: number; alpha: number }> = [];
  private spawnTimer = 1.4;
  private ambientTimer = 0;
  private shakeTimer = 0;
  private radioFlashTimer = 0;

  // Aim & controls
  private aimX = 0;
  private aimY = 0;
  private pointerDown = false;
  private keys!: {
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    enter: Phaser.Input.Keyboard.Key;
  };
  private resizeHandler?: (gameSize: Phaser.Structs.Size) => void;
  private domCleanup: Array<() => void> = [];

  // Cached DOM refs
  private elHudTop!: HTMLElement;
  private elHudBottom!: HTMLElement;
  private elScore!: HTMLElement;
  private elWave!: HTMLElement;
  private elLives!: HTMLElement;
  private elHint!: HTMLElement;
  private elBtnRadio!: HTMLButtonElement;
  private elBtnMute!: HTMLButtonElement;
  private elTitleOverlay!: HTMLElement;
  private elGameOverOverlay!: HTMLElement;
  private elBtnStart!: HTMLButtonElement;
  private elBtnRestart!: HTMLButtonElement;
  private elGoScore!: HTMLElement;
  private elGoBest!: HTMLElement;
  private elGoReported!: HTMLElement;

  constructor() {
    super({ key: 'WatchScene' });
  }

  preload(): void {
    this.load.image('twilight_sky', 'assets/backgrounds/twilight_sky.png');
    this.load.image('city_skyline', 'assets/backgrounds/city_skyline.png');
    this.load.image('rooftop_parapet', 'assets/sprites/rooftop_parapet.png');
    this.load.image('vvn_observer_idle_1', 'assets/sprites/vvn_observer_idle_1.png');
    this.load.image('vvn_observer_idle_2', 'assets/sprites/vvn_observer_idle_2.png');
    this.load.image('vvn_drone_1', 'assets/sprites/vvn_drone_1.png');
    this.load.image('vvn_drone_2', 'assets/sprites/vvn_drone_2.png');
  }

  create(): void {
    // Reset per-run state safely
    this.screen = 'title';
    this.score = 0;
    this.lives = 3;
    this.wave = 1;
    this.reportedCount = 0;
    this.combo = 0;
    this.isPaused = false;
    this.drones = [];
    this.radioPulses = [];
    this.tracers = [];
    this.spawnTimer = 1.4;
    this.ambientTimer = 0;
    this.shakeTimer = 0;
    this.radioFlashTimer = 0;

    // Initialize audio manager once
    if (!this.audio) {
      this.audio = createAudio({
        bgmVolume: 0.42,
        sfxVolume: 0.72,
        muteStorageKey: 'vvn_watch_mute',
        defaultSfxMinGapMs: 70,
      });
      void this.audio.load({
        bgm: 'assets/audio/twilight_watch.mp3',
        lock: 'assets/audio/sfx_scan_lock.wav',
        radio: 'assets/audio/sfx_radio_tx.wav',
        alert: 'assets/audio/sfx_alert.wav',
        click: 'assets/audio/sfx_ui_click.wav',
      });
    }

    // Hydrate high score asynchronously
    void loadState<PersistedWatchSave>(SAVE_KEY, { highScore: 0 }).then((saved) => {
      if (saved && typeof saved.highScore === 'number') {
        this.highScore = Math.max(this.highScore, saved.highScore);
      }
    });

    // Register animations (guard against scene restarts)
    if (!this.anims.exists('observer_watch')) {
      this.anims.create({
        key: 'observer_watch',
        frames: [
          { key: 'vvn_observer_idle_1' },
          { key: 'vvn_observer_idle_2' },
        ],
        frameRate: 1.5,
        repeat: -1,
      });
    }
    if (!this.anims.exists('drone_fly')) {
      this.anims.create({
        key: 'drone_fly',
        frames: [
          { key: 'vvn_drone_1' },
          { key: 'vvn_drone_2' },
        ],
        frameRate: 10,
        repeat: -1,
      });
    }

    const w = this.scale.width;
    const h = this.scale.height;

    // 1. Background layers
    this.skyBg = this.add.tileSprite(0, 0, w, h, 'twilight_sky').setOrigin(0, 0).setDepth(0);
    this.skylineLayer = this.add.tileSprite(0, 0, w, h, 'city_skyline').setOrigin(0, 0).setDepth(1);
    this.parapetLayer = this.add.tileSprite(0, h - 96, w, 96, 'rooftop_parapet').setOrigin(0, 0).setDepth(4);

    // 2. Scan beam (subtle binocular field cone from observer toward reticle)
    this.scanBeamGfx = this.add.graphics().setDepth(3);

    // 3. Observer sprite standing on rooftop watch facing RIGHT
    this.observer = this.add
      .sprite(0, 0, 'vvn_observer_idle_1')
      .setOrigin(0.5, 1)
      .setDepth(5)
      .play('observer_watch');

    // 4. Graphics overlays for radio waves, drone target brackets, and binocular reticle
    this.radioWaveGfx = this.add.graphics().setDepth(6);
    this.droneHudGfx = this.add.graphics().setDepth(7);
    this.reticleGfx = this.add.graphics().setDepth(8);

    // Aim starts in upper-right twilight sky
    this.aimX = w * 0.62;
    this.aimY = h * 0.36;

    // Layout world for current viewport
    this.layoutWorld(w, h);
    this.resizeHandler = (gameSize: Phaser.Structs.Size) => {
      this.layoutWorld(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', this.resizeHandler);

    // Keyboard input
    if (this.input.keyboard) {
      this.keys = {
        left: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
        right: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
        up: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
        down: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
        a: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        d: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        w: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        s: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        space: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
        enter: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER),
      };
    }

    // Pointer / Touch input directly on canvas
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.screen !== 'playing') return;
      if (p.isDown || !window.matchMedia('(pointer: coarse)').matches) {
        this.aimX = Phaser.Math.Clamp(p.x, 28, this.scale.width - 28);
        this.aimY = Phaser.Math.Clamp(p.y, 56, this.scale.height - 96);
      }
    });

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.unlockAndStartAudio();
      if (this.screen !== 'playing') return;
      this.pointerDown = true;
      this.aimX = Phaser.Math.Clamp(p.x, 28, this.scale.width - 28);
      this.aimY = Phaser.Math.Clamp(p.y, 56, this.scale.height - 96);
      // If clicking/tapping near an already-locked drone, transmit immediately!
      const locked = this.getLockedDrone();
      if (locked) {
        const dist = Phaser.Math.Distance.Between(p.x, p.y, locked.sprite.x, locked.sprite.y);
        if (dist < 110 || !window.matchMedia('(pointer: coarse)').matches) {
          this.transmitRadioReport();
        }
      }
    });

    this.input.on('pointerup', () => {
      this.pointerDown = false;
    });

    // Bind DOM HUD controls
    this.bindDomUi();

    // Spawn 2 atmospheric patrol drones on title screen so the live world feels alive
    this.spawnDrone(true);
    this.spawnDrone(true);

    // Expose deterministic window.game handle
    this.registerWindowHandle();

    // Clean up listeners on shutdown
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.resizeHandler) {
        this.scale.off('resize', this.resizeHandler);
      }
      for (const fn of this.domCleanup) fn();
      this.domCleanup = [];
    });
  }

  private bindDomUi(): void {
    this.elHudTop = document.getElementById('hud-top')!;
    this.elHudBottom = document.getElementById('hud-bottom')!;
    this.elScore = document.getElementById('hud-score')!;
    this.elWave = document.getElementById('hud-wave')!;
    this.elLives = document.getElementById('hud-lives')!;
    this.elHint = document.getElementById('radio-hint')!;
    this.elBtnRadio = document.getElementById('btn-radio') as HTMLButtonElement;
    this.elBtnMute = document.getElementById('btn-mute') as HTMLButtonElement;
    this.elTitleOverlay = document.getElementById('title-overlay')!;
    this.elGameOverOverlay = document.getElementById('gameover-overlay')!;
    this.elBtnStart = document.getElementById('btn-start') as HTMLButtonElement;
    this.elBtnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
    this.elGoScore = document.getElementById('go-score')!;
    this.elGoBest = document.getElementById('go-best')!;
    this.elGoReported = document.getElementById('go-reported')!;

    // Device-aware control instructions
    const controlsCopy = document.getElementById('controls-copy');
    if (controlsCopy && window.matchMedia('(pointer: coarse)').matches) {
      controlsCopy.textContent = 'Ведите пальцем по небу — бинокль · Кнопка «РАЦИЯ» — доклад';
    }

    // Enable Start button now that scene is ready
    this.elBtnStart.disabled = false;
    this.elBtnStart.textContent = 'НАЧАТЬ ВАХТУ';
    this.elTitleOverlay.classList.remove('hidden');
    this.elGameOverOverlay.classList.add('hidden');
    this.elHudTop.classList.remove('visible');
    this.elHudBottom.classList.remove('visible');

    const onStart = () => {
      this.unlockAndStartAudio();
      this.audio.playSfx('click');
      this.startWatch();
    };
    const onRestart = () => {
      this.unlockAndStartAudio();
      this.audio.playSfx('click');
      this.startWatch();
    };
    const onRadio = (e: Event) => {
      e.stopPropagation();
      this.unlockAndStartAudio();
      if (this.screen === 'playing') {
        this.transmitRadioReport();
      }
    };
    const onMute = (e: Event) => {
      e.stopPropagation();
      this.unlockAndStartAudio();
      this.audio.toggleMute();
      this.syncMuteButton();
    };

    this.elBtnStart.addEventListener('click', onStart);
    this.elBtnRestart.addEventListener('click', onRestart);
    this.elBtnRadio.addEventListener('click', onRadio);
    this.elBtnMute.addEventListener('click', onMute);

    this.domCleanup.push(() => {
      this.elBtnStart.removeEventListener('click', onStart);
      this.elBtnRestart.removeEventListener('click', onRestart);
      this.elBtnRadio.removeEventListener('click', onRadio);
      this.elBtnMute.removeEventListener('click', onMute);
    });

    this.syncMuteButton();
    this.syncHud();
  }

  private syncMuteButton(): void {
    if (!this.elBtnMute) return;
    this.elBtnMute.textContent = this.audio.isMuted() ? 'ТИХО' : 'ЗВУК';
  }

  private unlockAndStartAudio(): void {
    this.audio.unlock();
    this.audio.playBgm('bgm', { loop: true, volume: 0.42, fadeMs: 600 });
  }

  private startWatch(): void {
    this.screen = 'playing';
    this.score = 0;
    this.lives = 3;
    this.wave = 1;
    this.reportedCount = 0;
    this.combo = 0;
    this.spawnTimer = 0.7;
    this.radioPulses = [];
    this.tracers = [];

    // Clear title-screen drones
    for (const d of this.drones) {
      d.sprite.destroy();
    }
    this.drones = [];

    this.elTitleOverlay.classList.add('hidden');
    this.elGameOverOverlay.classList.add('hidden');
    this.elHudTop.classList.add('visible');
    this.elHudBottom.classList.add('visible');

    // Spawn first drone promptly so gameplay begins immediately
    this.spawnDrone(false);
    this.syncHud();
    this.syncWindowState();
  }

  private triggerGameOver(): void {
    this.screen = 'gameover';
    if (this.score > this.highScore) {
      this.highScore = this.score;
      void saveState<PersistedWatchSave>(SAVE_KEY, { highScore: this.highScore });
    }
    this.elHudTop.classList.remove('visible');
    this.elHudBottom.classList.remove('visible');
    this.elGoScore.textContent = String(this.score);
    this.elGoBest.textContent = String(this.highScore);
    this.elGoReported.textContent = String(this.reportedCount);
    this.elGameOverOverlay.classList.remove('hidden');
    this.syncWindowState();
  }

  private layoutWorld(w: number, h: number): void {
    // Integer pixel scale for crisp 16-bit sprites
    const isNarrow = w < 520;
    const obsScale = isNarrow ? 2 : h >= 640 ? 3 : 2;
    const parapetScale = isNarrow ? 2 : 2;
    const parapetH = 48 * parapetScale;

    // Sky fills entire viewport
    this.skyBg.setPosition(0, 0).setSize(w, h);
    const skyScaleY = h / 1024;
    this.skyBg.setTileScale(skyScaleY, skyScaleY);

    // Skyline sits right above the rooftop parapet
    const skylineH = Math.max(220, Math.round(h * 0.78));
    const skylineScale = skylineH / 1024;
    this.skylineLayer
      .setPosition(0, h - parapetH - skylineH + Math.round(skylineH * 0.08))
      .setSize(w, skylineH)
      .setTileScale(skylineScale, skylineScale);

    // Rooftop concrete parapet anchored at bottom
    this.parapetLayer
      .setPosition(0, h - parapetH)
      .setSize(w, parapetH)
      .setTileScale(parapetScale, parapetScale);

    // Observer stands on the rooftop deck, left-side facing RIGHT
    const obsX = Math.round(Math.max(54, Math.min(w * 0.16, 170)));
    const obsY = Math.round(h - parapetH + 28 * parapetScale);
    this.observer.setPosition(obsX, obsY).setScale(obsScale);

    // Clamp aim inside active sky area
    this.aimX = Phaser.Math.Clamp(this.aimX, 28, w - 28);
    this.aimY = Phaser.Math.Clamp(this.aimY, 56, h - parapetH - 12);
  }

  private spawnDrone(ambient: boolean): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const parapetH = 96;
    const skyTop = 76;
    const skyBottom = Math.max(skyTop + 80, h - parapetH - 90);

    // Determine drone type based on wave
    const roll = Math.random();
    let kind: DroneEntity['kind'] = 'scout';
    if (!ambient && this.wave >= 2 && roll > 0.68) kind = 'fast';
    else if (!ambient && this.wave >= 3 && roll < 0.25) kind = 'high';

    const scale = kind === 'high' ? 2 : w < 520 ? 2 : 3;
    const y = Phaser.Math.Between(skyTop, skyBottom);
    const fromRight = true; // Drones approach from eastern horizon (right) toward observer post (left)
    const startX = fromRight ? w + 48 : -48;

    const baseSpeed =
      kind === 'fast'
        ? 92 + this.wave * 10
        : kind === 'high'
          ? 56 + this.wave * 7
          : 64 + this.wave * 8;
    const speed = ambient ? 36 + Math.random() * 18 : baseSpeed * (0.9 + Math.random() * 0.25);

    const sprite = this.add
      .sprite(startX, y, 'vvn_drone_1')
      .setScale(scale)
      .setFlipX(true) // flying right-to-left across twilight sky
      .setDepth(4)
      .play('drone_fly');

    const freq = (142 + Math.floor(Math.random() * 18)) + '.' + Math.floor(Math.random() * 9);

    this.drones.push({
      id: this.nextDroneId++,
      sprite,
      vx: -speed,
      vy: 0,
      baseY: y,
      bobPhase: Math.random() * Math.PI * 2,
      bobAmp: kind === 'fast' ? 14 : 8,
      lockProgress: 0,
      locked: false,
      reported: false,
      reportFade: 0,
      kind,
      freqLabel: `${freq} МГц`,
    });
  }

  private getLockedDrone(): DroneEntity | null {
    for (const d of this.drones) {
      if (d.locked && !d.reported) return d;
    }
    return null;
  }

  private transmitRadioReport(): void {
    const target = this.getLockedDrone();
    if (!target) {
      // Short static click if no target locked
      this.audio.playSfx('click', { rate: 0.75 });
      return;
    }

    target.reported = true;
    target.reportFade = 1.0;
    this.reportedCount += 1;
    this.combo += 1;
    const basePts = target.kind === 'fast' ? 150 : target.kind === 'high' ? 120 : 100;
    const bonus = Math.min(this.combo - 1, 5) * 20;
    this.score += basePts + bonus;

    // Advance wave every 5 confirmed reports
    const nextWave = 1 + Math.floor(this.reportedCount / 5);
    if (nextWave > this.wave) {
      this.wave = nextWave;
    }

    if (this.score > this.highScore) {
      this.highScore = this.score;
    }

    // Visual radio pulse from observer's antenna tip!
    const antennaX = this.observer.x - 12 * this.observer.scaleX;
    const antennaY = this.observer.y - 60 * this.observer.scaleY;
    this.radioPulses.push(
      { x: antennaX, y: antennaY, r: 6, alpha: 0.95, color: 0xffc845 },
      { x: antennaX, y: antennaY, r: 16, alpha: 0.7, color: 0x3ce6f5 },
    );
    this.tracers.push({
      x1: antennaX,
      y1: antennaY,
      x2: target.sprite.x,
      y2: target.sprite.y,
      alpha: 0.85,
    });
    this.radioFlashTimer = 0.25;

    this.audio.playSfx('radio');
    navigator.vibrate?.(18);
    this.syncHud();
  }

  update(_time: number, delta: number): void {
    if (this.isPaused) return;
    const dt = Math.min(delta / 1000, 0.05);
    this.stepSimulation(dt);
  }

  public stepSimulation(dt: number): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const parapetH = 96;

    // Keyboard & gamepad aiming + start/transmit triggers
    if (this.keys) {
      if (this.screen === 'title' && (Phaser.Input.Keyboard.JustDown(this.keys.space) || Phaser.Input.Keyboard.JustDown(this.keys.enter))) {
        this.unlockAndStartAudio();
        this.startWatch();
        return;
      }
      if (this.screen === 'gameover' && (Phaser.Input.Keyboard.JustDown(this.keys.space) || Phaser.Input.Keyboard.JustDown(this.keys.enter))) {
        this.unlockAndStartAudio();
        this.startWatch();
        return;
      }

      if (this.screen === 'playing') {
        const aimSpeed = 340;
        let dx = 0;
        let dy = 0;
        if (this.keys.left.isDown || this.keys.a.isDown) dx -= 1;
        if (this.keys.right.isDown || this.keys.d.isDown) dx += 1;
        if (this.keys.up.isDown || this.keys.w.isDown) dy -= 1;
        if (this.keys.down.isDown || this.keys.s.isDown) dy += 1;

        // Hardware gamepad polling
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = pads?.[0];
        if (pad) {
          if (Math.abs(pad.axes[0] || 0) > 0.18) dx += pad.axes[0];
          if (Math.abs(pad.axes[1] || 0) > 0.18) dy += pad.axes[1];
          if (pad.buttons[0]?.pressed && this.getLockedDrone()) {
            this.transmitRadioReport();
          }
        }

        if (dx !== 0 || dy !== 0) {
          const len = Math.hypot(dx, dy);
          this.aimX = Phaser.Math.Clamp(this.aimX + (dx / Math.max(1, len)) * aimSpeed * dt, 28, w - 28);
          this.aimY = Phaser.Math.Clamp(this.aimY + (dy / Math.max(1, len)) * aimSpeed * dt, 56, h - parapetH - 12);
        }

        if (Phaser.Input.Keyboard.JustDown(this.keys.space) || Phaser.Input.Keyboard.JustDown(this.keys.enter)) {
          this.transmitRadioReport();
        }
      }
    }

    // Subtle twilight cloud drift + parallax pan tied to binocular aim
    this.ambientTimer += dt;
    const normAimX = w > 0 ? (this.aimX / w - 0.5) : 0;
    this.skyBg.tilePositionX = this.ambientTimer * 4 + normAimX * 26;
    this.skylineLayer.tilePositionX = normAimX * 72;
    this.parapetLayer.tilePositionX = normAimX * 140;

    // Spawn logic
    if (this.screen === 'playing') {
      this.spawnTimer -= dt;
      const maxDrones = Math.min(6, 2 + this.wave);
      if (this.spawnTimer <= 0 && this.drones.length < maxDrones) {
        this.spawnDrone(false);
        this.spawnTimer = Math.max(1.15, 2.7 - this.wave * 0.22) + Math.random() * 0.7;
      }
    } else if (this.screen === 'title') {
      // Gentle background patrols
      if (this.drones.length < 2) {
        this.spawnDrone(true);
      }
    }

    // Update drones & optical binocular lock-on
    const lockRadius = w < 520 ? 78 : 72;
    let lockedNow: DroneEntity | null = null;

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      if (d.reported) {
        d.reportFade -= dt * 2.2;
        d.sprite.y -= 28 * dt;
        d.sprite.setAlpha(Math.max(0, d.reportFade));
        if (d.reportFade <= 0) {
          d.sprite.destroy();
          this.drones.splice(i, 1);
        }
        continue;
      }

      d.bobPhase += dt * (d.kind === 'fast' ? 4.2 : 2.6);
      d.sprite.x += d.vx * dt;
      d.sprite.y = d.baseY + Math.sin(d.bobPhase) * d.bobAmp;

      if (this.screen === 'playing') {
        const dist = Phaser.Math.Distance.Between(this.aimX, this.aimY, d.sprite.x, d.sprite.y);
        if (dist <= lockRadius) {
          const prevLocked = d.locked;
          d.lockProgress = Math.min(1, d.lockProgress + dt * 1.45);
          if (d.lockProgress >= 1) {
            d.locked = true;
            if (!prevLocked) {
              this.audio.playSfx('lock');
              navigator.vibrate?.(10);
            }
          }
        } else {
          d.lockProgress = Math.max(0, d.lockProgress - dt * 0.55);
          if (d.lockProgress < 0.2) d.locked = false;
        }
        if (d.locked && !lockedNow) lockedNow = d;
      }

      // Check if drone exited left edge
      if (d.sprite.x < -56) {
        d.sprite.destroy();
        this.drones.splice(i, 1);

        if (this.screen === 'playing') {
          this.lives -= 1;
          this.combo = 0;
          this.shakeTimer = 0.25;
          this.audio.playSfx('alert');
          navigator.vibrate?.(40);
          this.syncHud();
          if (this.lives <= 0) {
            this.triggerGameOver();
          }
        }
      }
    }

    // Update radio pulses
    for (let i = this.radioPulses.length - 1; i >= 0; i--) {
      const p = this.radioPulses[i];
      p.r += dt * 130;
      p.alpha -= dt * 1.6;
      if (p.alpha <= 0) this.radioPulses.splice(i, 1);
    }

    // Update tracer lines
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.alpha -= dt * 2.5;
      if (t.alpha <= 0) this.tracers.splice(i, 1);
    }

    if (this.radioFlashTimer > 0) this.radioFlashTimer = Math.max(0, this.radioFlashTimer - dt);
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const mag = this.shakeTimer * 18;
      this.cameras.main.setScroll((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    } else {
      this.cameras.main.setScroll(0, 0);
    }

    // Render diegetic graphics (scan cone, drone brackets, binocular reticle, radio waves)
    this.renderDiegeticGraphics(lockedNow);

    // Update radio button readiness & contextual hint
    if (this.screen === 'playing') {
      if (lockedNow) {
        this.elBtnRadio.classList.add('ready');
        this.elHint.textContent = `ЦЕЛЬ ЗАХВАЧЕНА (${lockedNow.freqLabel}) — передайте доклад!`;
      } else {
        this.elBtnRadio.classList.remove('ready');
        this.elHint.textContent =
          this.drones.length > 0
            ? 'Удерживайте бинокль на БПЛА для захвата цели'
            : 'Небо чистое — продолжайте наблюдение за горизонтом';
      }
    }

    this.syncWindowState();
  }

  private renderDiegeticGraphics(lockedDrone: DroneEntity | null): void {
    this.scanBeamGfx.clear();
    this.radioWaveGfx.clear();
    this.droneHudGfx.clear();
    this.reticleGfx.clear();

    // Radio waves from observer's antenna
    for (const p of this.radioPulses) {
      this.radioWaveGfx.lineStyle(2, p.color, Math.max(0, p.alpha));
      this.radioWaveGfx.strokeCircle(p.x, p.y, p.r);
    }
    for (const tr of this.tracers) {
      this.radioWaveGfx.lineStyle(2, 0x4ce5f2, Math.max(0, tr.alpha));
      this.radioWaveGfx.lineBetween(tr.x1, tr.y1, tr.x2, tr.y2);
    }

    if (this.screen !== 'playing') return;

    // Subtle optical sightline cone from observer's binoculars toward aim reticle
    const binoX = this.observer.x + 15 * this.observer.scaleX;
    const binoY = this.observer.y - 46 * this.observer.scaleY;
    const angle = Math.atan2(this.aimY - binoY, this.aimX - binoX);
    const spread = 0.08;
    const dist = Phaser.Math.Distance.Between(binoX, binoY, this.aimX, this.aimY);
    this.scanBeamGfx.fillStyle(lockedDrone ? 0xf6c453 : 0x7ac7e8, 0.06);
    this.scanBeamGfx.fillTriangle(
      binoX,
      binoY,
      binoX + Math.cos(angle - spread) * dist,
      binoY + Math.sin(angle - spread) * dist,
      binoX + Math.cos(angle + spread) * dist,
      binoY + Math.sin(angle + spread) * dist,
    );

    // Drone target brackets & lock progress arcs
    for (const d of this.drones) {
      if (d.reported) continue;
      const sx = d.sprite.x;
      const sy = d.sprite.y;
      if (d.lockProgress > 0.02) {
        const col = d.locked ? 0xf6c453 : 0x4ce5f2;
        const r = 30;
        this.droneHudGfx.lineStyle(2, col, 0.9);
        // Corner brackets
        const b = 8;
        this.droneHudGfx.lineBetween(sx - r, sy - r, sx - r + b, sy - r);
        this.droneHudGfx.lineBetween(sx - r, sy - r, sx - r, sy - r + b);
        this.droneHudGfx.lineBetween(sx + r, sy - r, sx + r - b, sy - r);
        this.droneHudGfx.lineBetween(sx + r, sy - r, sx + r, sy - r + b);
        this.droneHudGfx.lineBetween(sx - r, sy + r, sx - r + b, sy + r);
        this.droneHudGfx.lineBetween(sx - r, sy + r, sx - r, sy + r - b);
        this.droneHudGfx.lineBetween(sx + r, sy + r, sx + r - b, sy + r);
        this.droneHudGfx.lineBetween(sx + r, sy + r, sx + r, sy + r - b);

        // Lock progress bar below drone
        const barW = 48;
        this.droneHudGfx.fillStyle(0x0d111a, 0.85);
        this.droneHudGfx.fillRect(sx - barW / 2, sy + r + 5, barW, 5);
        this.droneHudGfx.fillStyle(col, 1);
        this.droneHudGfx.fillRect(sx - barW / 2, sy + r + 5, Math.round(barW * d.lockProgress), 5);
      }
    }

    // Binocular reticle (twin tactical military mil-dot ring)
    const rx = this.aimX;
    const ry = this.aimY;
    const retColor = lockedDrone ? 0xf6c453 : 0x8cd6f0;
    const retRadius = 46;

    this.reticleGfx.lineStyle(2, retColor, 0.78);
    this.reticleGfx.strokeCircle(rx, ry, retRadius);
    this.reticleGfx.lineStyle(1, retColor, 0.45);
    this.reticleGfx.strokeCircle(rx, ry, retRadius - 10);

    // Crosshair ticks
    this.reticleGfx.lineStyle(2, retColor, 0.85);
    this.reticleGfx.lineBetween(rx - retRadius - 10, ry, rx - 14, ry);
    this.reticleGfx.lineBetween(rx + 14, ry, rx + retRadius + 10, ry);
    this.reticleGfx.lineBetween(rx, ry - retRadius - 10, rx, ry - 14);
    this.reticleGfx.lineBetween(rx, ry + 14, rx, ry + retRadius + 10);

    // Center mil-dot
    this.reticleGfx.fillStyle(lockedDrone ? 0xff5666 : 0x4ce5f2, 1);
    this.reticleGfx.fillRect(rx - 1, ry - 1, 3, 3);
  }

  private syncHud(): void {
    if (!this.elScore) return;
    this.elScore.textContent = String(this.score);
    this.elWave.textContent = String(this.wave);
    this.elLives.textContent = '■'.repeat(Math.max(0, this.lives)) + '□'.repeat(Math.max(0, 3 - this.lives));
  }

  private getWatchState(): WatchState {
    const locked = this.getLockedDrone();
    return {
      screen: this.screen,
      score: this.score,
      highScore: this.highScore,
      lives: this.lives,
      wave: this.wave,
      reportedCount: this.reportedCount,
      combo: this.combo,
      dronesActive: this.drones.filter((d) => !d.reported).length,
      lockedDroneId: locked ? locked.id : null,
      player: {
        x: Math.round(this.observer?.x ?? 0),
        y: Math.round(this.observer?.y ?? 0),
        aimX: Math.round(this.aimX),
        aimY: Math.round(this.aimY),
      },
    };
  }

  private syncWindowState(): void {
    if (window.game) {
      window.game.state = this.getWatchState();
    }
  }

  private registerWindowHandle(): void {
    window.game = {
      state: this.getWatchState(),
      sim: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds * 60));
        const stepDt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          this.stepSimulation(stepDt);
        }
      },
      pause: () => {
        this.isPaused = true;
      },
      resume: () => {
        this.isPaused = false;
      },
    };
  }
}
