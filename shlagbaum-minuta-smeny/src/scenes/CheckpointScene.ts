import Phaser from 'phaser';
import { VehicleKind } from '../types';

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface ExhaustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

type VehiclePhase = 'none' | 'entering' | 'waiting' | 'passing' | 'reversing';

interface VehicleMetrics {
  textureKey: string;
  heightRatio: number;
  originY: number;
  frontRatio: number;
  headlightYRatio: number;
  exhaustXRatio: number;
}

// Per-vehicle display metrics tuned to each sprite's tight opaque bounds & wheel line
const VEHICLE_METRICS: Record<VehicleKind, VehicleMetrics> = {
  kamaz: {
    textureKey: 'veh_kamaz',
    heightRatio: 0.37,
    originY: 0.97,
    frontRatio: 0.48,
    headlightYRatio: 0.27,
    exhaustXRatio: 0.42,
  },
  btr: {
    textureKey: 'veh_btr',
    heightRatio: 0.33,
    originY: 0.96,
    frontRatio: 0.48,
    headlightYRatio: 0.36,
    exhaustXRatio: 0.44,
  },
  armored_car: {
    textureKey: 'veh_armored',
    heightRatio: 0.34,
    originY: 0.97,
    frontRatio: 0.44,
    headlightYRatio: 0.34,
    exhaustXRatio: 0.39,
  },
  uaz: {
    textureKey: 'veh_uaz',
    heightRatio: 0.33,
    originY: 0.97,
    frontRatio: 0.40,
    headlightYRatio: 0.37,
    exhaustXRatio: 0.36,
  },
  fuel_tanker: {
    textureKey: 'veh_tanker',
    heightRatio: 0.37,
    originY: 0.97,
    frontRatio: 0.48,
    headlightYRatio: 0.27,
    exhaustXRatio: 0.44,
  },
  command_van: {
    textureKey: 'veh_command_van',
    heightRatio: 0.38,
    originY: 0.97,
    frontRatio: 0.41,
    headlightYRatio: 0.25,
    exhaustXRatio: 0.37,
  },
  truck: {
    textureKey: 'veh_truck',
    heightRatio: 0.42,
    originY: 0.92,
    frontRatio: 0.44,
    headlightYRatio: 0.32,
    exhaustXRatio: 0.38,
  },
  van: {
    textureKey: 'veh_van',
    heightRatio: 0.37,
    originY: 0.92,
    frontRatio: 0.44,
    headlightYRatio: 0.30,
    exhaustXRatio: 0.38,
  },
  jeep: {
    textureKey: 'veh_jeep',
    heightRatio: 0.33,
    originY: 0.92,
    frontRatio: 0.44,
    headlightYRatio: 0.34,
    exhaustXRatio: 0.38,
  },
  sedan: {
    textureKey: 'veh_sedan',
    heightRatio: 0.25,
    originY: 0.92,
    frontRatio: 0.44,
    headlightYRatio: 0.34,
    exhaustXRatio: 0.38,
  },
};

export class CheckpointScene extends Phaser.Scene {
  private bg!: Phaser.GameObjects.Image;
  private searchlightGfx!: Phaser.GameObjects.Graphics;
  private lampGlowGfx!: Phaser.GameObjects.Graphics;
  private rainGfx!: Phaser.GameObjects.Graphics;
  private headlightGfx!: Phaser.GameObjects.Graphics;
  private exhaustGfx!: Phaser.GameObjects.Graphics;

  // Barrier gate objects
  private barrierPostGfx!: Phaser.GameObjects.Graphics;
  private barrierArmContainer!: Phaser.GameObjects.Container;
  private barrierArmGfx!: Phaser.GameObjects.Graphics;
  private beaconGlowGfx!: Phaser.GameObjects.Graphics;

  // Active vehicle sprite
  private vehicleSprite?: Phaser.GameObjects.Image;
  private vehicleKind: VehicleKind = 'kamaz';
  private vehiclePhase: VehiclePhase = 'none';
  private vehicleX = -200;
  private vehicleTargetX = 320;
  private vehicleY = 240;
  private vehicleScale = 0.5;

  // Barrier animation state
  private barrierAngle = 0; // 0 = closed (horizontal), -74 deg = open
  private barrierTargetAngle = 0;
  private beaconColor = 0xf0a830; // amber default
  private beaconFlashTimer = 0;

  // Atmosphere state
  private rainDrops: RainDrop[] = [];
  private exhaustPuffs: ExhaustPuff[] = [];
  private elapsed = 0;
  private deskVisible = false;
  private onVehicleArrived?: () => void;
  private onVehicleCleared?: () => void;

  // Layout geometry
  private viewW = 1280;
  private viewH = 720;
  private skyViewH = 380;
  private roadY = 300;
  private barrierX = 760;

  constructor() {
    super({ key: 'CheckpointScene' });
  }

  public preload(): void {
    this.load.image('checkpoint_bg', 'assets/backgrounds/checkpoint_bg.png');
    this.load.image('veh_kamaz', 'assets/sprites/vehicle_kamaz.png');
    this.load.image('veh_btr', 'assets/sprites/vehicle_btr.png');
    this.load.image('veh_armored', 'assets/sprites/vehicle_armored.png');
    this.load.image('veh_uaz', 'assets/sprites/vehicle_uaz.png');
    this.load.image('veh_tanker', 'assets/sprites/vehicle_tanker.png');
    this.load.image('veh_command_van', 'assets/sprites/vehicle_command_van.png');
    this.load.image('veh_truck', 'assets/sprites/vehicle_truck.png');
    this.load.image('veh_jeep', 'assets/sprites/vehicle_jeep.png');
    this.load.image('veh_van', 'assets/sprites/vehicle_van.png');
    this.load.image('veh_sedan', 'assets/sprites/vehicle_sedan.png');
    this.load.image('portraits_atlas', 'assets/sprites/portraits_4x4.png');
  }

  public getPortraitsImage(): HTMLImageElement | HTMLCanvasElement | null {
    if (!this.textures.exists('portraits_atlas')) return null;
    const src = this.textures.get('portraits_atlas').getSourceImage();
    if (src instanceof HTMLImageElement || src instanceof HTMLCanvasElement) {
      return src;
    }
    return null;
  }

  public create(): void {
    // Reset per-run state safely
    this.vehiclePhase = 'none';
    this.vehicleSprite = undefined;
    this.barrierAngle = 0;
    this.barrierTargetAngle = 0;
    this.beaconColor = 0xf0a830;
    this.beaconFlashTimer = 0;
    this.exhaustPuffs = [];
    this.elapsed = 0;

    this.bg = this.add.image(0, 0, 'checkpoint_bg').setOrigin(0.5, 0.5).setDepth(0);
    this.searchlightGfx = this.add.graphics().setDepth(1);
    this.lampGlowGfx = this.add.graphics().setDepth(2);
    this.exhaustGfx = this.add.graphics().setDepth(4);
    this.headlightGfx = this.add.graphics().setDepth(6);

    // Barrier gate (drawn crisp in industrial pixel-inspired geometry)
    this.barrierPostGfx = this.add.graphics().setDepth(7);
    this.barrierArmContainer = this.add.container(0, 0).setDepth(8);
    this.barrierArmGfx = this.add.graphics();
    this.barrierArmContainer.add(this.barrierArmGfx);
    this.beaconGlowGfx = this.add.graphics().setDepth(9);

    this.rainGfx = this.add.graphics().setDepth(12);

    this.initRain(90);
    this.layoutScene(this.scale.width, this.scale.height);

    const onResize = (gameSize: Phaser.Structs.Size) => {
      this.layoutScene(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
    });

    this.game.events.emit('scene-ready', this);
  }

  public setDeskVisible(visible: boolean): void {
    this.deskVisible = visible;
    this.layoutScene(this.scale.width, this.scale.height);
  }

  public setCallbacks(onArrived: () => void, onCleared: () => void): void {
    this.onVehicleArrived = onArrived;
    this.onVehicleCleared = onCleared;
  }

  public isBarrierOpen(): boolean {
    return this.barrierTargetAngle > 30;
  }

  public spawnVehicle(kind: VehicleKind): void {
    this.vehicleKind = kind;
    this.barrierTargetAngle = 0;
    this.beaconColor = 0xf0a830; // amber inspecting
    this.beaconFlashTimer = 0;

    if (this.vehicleSprite) {
      this.vehicleSprite.destroy();
    }

    const metrics = VEHICLE_METRICS[kind];
    this.vehicleSprite = this.add
      .image(-240, this.roadY, metrics.textureKey)
      .setOrigin(0.5, metrics.originY)
      .setDepth(5);
    this.computeVehicleMetrics();
    this.vehicleX = -Math.max(220, this.viewW * 0.22);
    this.vehicleSprite.setPosition(this.vehicleX, this.vehicleY);
    this.vehiclePhase = 'entering';
  }

  public approveVehicle(): void {
    this.barrierTargetAngle = 74;
    this.beaconColor = 0x38c168; // green
    this.beaconFlashTimer = 0.6;
    if (this.vehiclePhase === 'waiting' || this.vehiclePhase === 'entering') {
      this.vehiclePhase = 'passing';
    }
  }

  public denyVehicle(wasError: boolean): void {
    this.barrierTargetAngle = 0;
    this.beaconColor = 0xe04842; // red
    this.beaconFlashTimer = wasError ? 1.1 : 0.7;
    if (this.vehiclePhase === 'waiting' || this.vehiclePhase === 'entering') {
      this.vehiclePhase = 'reversing';
    }
  }

  public triggerErrorFlash(): void {
    this.beaconColor = 0xe04842;
    this.beaconFlashTimer = 1.0;
    this.cameras.main.shake(180, 0.0045);
  }

  public resetToIdle(): void {
    this.barrierTargetAngle = 0;
    this.beaconColor = 0xf0a830;
    this.beaconFlashTimer = 0;
    if (this.vehicleSprite) {
      this.vehicleSprite.destroy();
      this.vehicleSprite = undefined;
    }
    this.vehiclePhase = 'none';
  }

  private initRain(count: number): void {
    this.rainDrops = [];
    for (let i = 0; i < count; i++) {
      this.rainDrops.push({
        x: Math.random() * 1400,
        y: Math.random() * 800,
        len: 10 + Math.random() * 14,
        speed: 380 + Math.random() * 240,
        alpha: 0.14 + Math.random() * 0.22,
      });
    }
  }

  private computeVehicleMetrics(): void {
    if (!this.vehicleSprite) return;
    const metrics = VEHICLE_METRICS[this.vehicleKind];
    const desiredH = Math.max(72, Math.min(185, this.skyViewH * metrics.heightRatio));
    const texH = this.vehicleSprite.height || 256;
    this.vehicleScale = desiredH / texH;
    this.vehicleSprite.setScale(this.vehicleScale);

    // Stop bumper neatly just left of the barrier post
    const spriteDisplayW = (this.vehicleSprite.width || 512) * this.vehicleScale;
    this.vehicleTargetX = this.barrierX - spriteDisplayW * metrics.frontRatio - 16;
    this.vehicleY = this.roadY;
  }

  private layoutScene(w: number, h: number): void {
    this.viewW = Math.max(320, w);
    this.viewH = Math.max(300, h);

    // Reserve lower portion for the steel inspection desk during active play
    const isPortrait = this.viewH > this.viewW && this.viewW < 680;
    const isCompactLandscape = this.viewH < 460;
    if (this.deskVisible) {
      if (isPortrait) {
        this.skyViewH = Math.round(this.viewH * 0.42);
      } else if (isCompactLandscape) {
        this.skyViewH = Math.round(this.viewH * 0.52);
      } else {
        this.skyViewH = Math.round(this.viewH * 0.65);
      }
    } else {
      this.skyViewH = this.viewH;
    }

    // Cover-fit background into the upper checkpoint window
    const bgW = 2048;
    const bgH = 1024;
    const scaleX = this.viewW / bgW;
    const scaleY = this.skyViewH / bgH;
    const bgScale = Math.max(scaleX, scaleY);
    this.bg.setScale(bgScale);
    // Anchor bottom of background cleanly at skyViewH so the wet asphalt road meets the desk
    const renderedH = bgH * bgScale;
    this.bg.setPosition(this.viewW * 0.5, this.skyViewH - renderedH * 0.5);

    // Road ground line sits near 80% of skyViewH (comfortably above the desk border)
    this.roadY = Math.round(this.skyViewH * 0.80);
    this.barrierX = Math.round(this.viewW * (isPortrait ? 0.68 : 0.63));

    this.redrawBarrierGeometry();

    if (this.vehicleSprite) {
      const prevPhase = this.vehiclePhase;
      this.computeVehicleMetrics();
      if (prevPhase === 'waiting') {
        this.vehicleX = this.vehicleTargetX;
      }
      this.vehicleSprite.setPosition(this.vehicleX, this.vehicleY);
    }
  }

  private redrawBarrierGeometry(): void {
    const postX = this.barrierX;
    const baseY = this.roadY + 4;
    const postH = Math.max(54, Math.min(92, Math.round(this.skyViewH * 0.22)));
    const pivotY = baseY - postH + 14;
    const armLen = Math.max(120, Math.min(240, Math.round(this.viewW * 0.21)));

    // Pedestal & steel housing
    this.barrierPostGfx.clear();
    // Concrete footing
    this.barrierPostGfx.fillStyle(0x4c5459, 1);
    this.barrierPostGfx.fillRect(postX - 18, baseY - 10, 36, 12);
    this.barrierPostGfx.lineStyle(2, 0x121619, 1);
    this.barrierPostGfx.strokeRect(postX - 18, baseY - 10, 36, 12);

    // Yellow-black hazard pedestal box
    this.barrierPostGfx.fillStyle(0x2d353b, 1);
    this.barrierPostGfx.fillRect(postX - 13, baseY - postH, 26, postH - 10);
    this.barrierPostGfx.lineStyle(2, 0x111518, 1);
    this.barrierPostGfx.strokeRect(postX - 13, baseY - postH, 26, postH - 10);

    // Hazard stripe on post
    this.barrierPostGfx.fillStyle(0xc98a22, 1);
    this.barrierPostGfx.fillRect(postX - 10, baseY - postH + 24, 20, 8);
    this.barrierPostGfx.fillStyle(0x181c1f, 1);
    this.barrierPostGfx.fillRect(postX - 4, baseY - postH + 24, 6, 8);

    // Pivot bolt
    this.barrierPostGfx.fillStyle(0x8b99a3, 1);
    this.barrierPostGfx.fillCircle(postX, pivotY, 6);
    this.barrierPostGfx.lineStyle(2, 0x111518, 1);
    this.barrierPostGfx.strokeCircle(postX, pivotY, 6);

    // Red-and-white striped barrier arm extending LEFT across the lane (from pivotX toward vehicle)
    this.barrierArmContainer.setPosition(postX, pivotY);
    this.barrierArmGfx.clear();

    // Counterweight on right side of pivot
    this.barrierArmGfx.fillStyle(0x3a434a, 1);
    this.barrierArmGfx.fillRect(4, -7, 22, 14);
    this.barrierArmGfx.lineStyle(2, 0x111518, 1);
    this.barrierArmGfx.strokeRect(4, -7, 22, 14);

    // Striped arm extending to the left (-armLen..0)
    const segW = 16;
    const armH = 10;
    for (let x = -armLen; x < 0; x += segW) {
      const idx = Math.floor((x + armLen) / segW);
      const w = Math.min(segW, -x);
      this.barrierArmGfx.fillStyle(idx % 2 === 0 ? 0xd93832 : 0xeae4d5, 1);
      this.barrierArmGfx.fillRect(x, -armH / 2, w, armH);
    }
    this.barrierArmGfx.lineStyle(2, 0x111518, 1);
    this.barrierArmGfx.strokeRect(-armLen, -armH / 2, armLen, armH);

    this.barrierArmContainer.setAngle(this.barrierAngle);
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.stepSim(dt);
  }

  public stepSim(dt: number): void {
    this.elapsed += dt;

    // 1. Barrier smooth hydraulic rotation
    const angleDiff = this.barrierTargetAngle - this.barrierAngle;
    if (Math.abs(angleDiff) > 0.2) {
      this.barrierAngle += angleDiff * Math.min(1, dt * 8.5);
    } else {
      this.barrierAngle = this.barrierTargetAngle;
    }
    if (this.barrierArmContainer) {
      this.barrierArmContainer.setAngle(this.barrierAngle);
    }

    // 2. Beacon lamp glow
    if (this.beaconFlashTimer > 0) {
      this.beaconFlashTimer = Math.max(0, this.beaconFlashTimer - dt);
    }
    this.drawBeaconAndAtmosphere();

    // 3. Vehicle movement state machine
    if (this.vehicleSprite && this.vehiclePhase !== 'none') {
      const driveSpeed = Math.max(420, this.viewW * 0.58);
      if (this.vehiclePhase === 'entering') {
        const dist = this.vehicleTargetX - this.vehicleX;
        const step = Math.max(120, Math.min(driveSpeed, dist * 4.5)) * dt;
        this.vehicleX += step;
        if (this.vehicleX >= this.vehicleTargetX - 2) {
          this.vehicleX = this.vehicleTargetX;
          this.vehiclePhase = 'waiting';
          this.onVehicleArrived?.();
        }
      } else if (this.vehiclePhase === 'passing') {
        this.vehicleX += driveSpeed * 1.15 * dt;
        if (this.vehicleX > this.viewW + 240) {
          this.vehiclePhase = 'none';
          this.barrierTargetAngle = 0;
          this.onVehicleCleared?.();
        }
      } else if (this.vehiclePhase === 'reversing') {
        this.vehicleX -= driveSpeed * 0.9 * dt;
        if (this.vehicleX < -240) {
          this.vehiclePhase = 'none';
          this.onVehicleCleared?.();
        }
      }

      // Subtle engine idle rumble
      const rumble = Math.sin(this.elapsed * 32) * (this.vehiclePhase === 'waiting' ? 0.9 : 1.4);
      this.vehicleSprite.setPosition(this.vehicleX, this.vehicleY + rumble);

      // Draw warm headlight cone
      this.drawHeadlights();

      // Spawn subtle exhaust puffs
      if (Math.random() < dt * 7) {
        const metrics = VEHICLE_METRICS[this.vehicleKind];
        const spriteW = (this.vehicleSprite.width || 512) * this.vehicleScale;
        this.exhaustPuffs.push({
          x: this.vehicleX - spriteW * metrics.exhaustXRatio,
          y: this.vehicleY - 12,
          vx: -24 - Math.random() * 18,
          vy: -14 - Math.random() * 14,
          r: 4 + Math.random() * 4,
          alpha: 0.34,
        });
      }
    } else {
      this.headlightGfx?.clear();
    }

    // 4. Exhaust particles
    this.updateExhaust(dt);

    // 5. Diagonal cold rain
    this.updateRain(dt);
  }

  private drawBeaconAndAtmosphere(): void {
    // Sweeping watchtower searchlight
    this.searchlightGfx.clear();
    const towerX = this.viewW * 0.25;
    const towerY = this.skyViewH * 0.22;
    const sweep = Math.sin(this.elapsed * 0.55) * 0.28 + 0.32;
    const len = this.viewW * 0.42;
    const spread = 0.12;
    this.searchlightGfx.fillStyle(0xdde8cc, 0.06);
    this.searchlightGfx.beginPath();
    this.searchlightGfx.moveTo(towerX, towerY);
    this.searchlightGfx.lineTo(
      towerX + Math.cos(sweep - spread) * len,
      towerY + Math.sin(sweep - spread) * len
    );
    this.searchlightGfx.lineTo(
      towerX + Math.cos(sweep + spread) * len,
      towerY + Math.sin(sweep + spread) * len
    );
    this.searchlightGfx.closePath();
    this.searchlightGfx.fillPath();

    // Flickering sodium streetlamp halo
    this.lampGlowGfx.clear();
    const flicker = 0.88 + Math.sin(this.elapsed * 19) * 0.04 + (Math.sin(this.elapsed * 7.3) > 0.92 ? -0.14 : 0);
    const lampX = this.viewW * 0.58;
    const lampY = this.skyViewH * 0.25;
    this.lampGlowGfx.fillStyle(0xf2a538, 0.07 * flicker);
    this.lampGlowGfx.fillCircle(lampX, lampY, this.skyViewH * 0.36);

    // Barrier signal beacon light on top of the post
    this.beaconGlowGfx.clear();
    const postH = Math.max(54, Math.min(92, Math.round(this.skyViewH * 0.22)));
    const bx = this.barrierX;
    const by = this.roadY + 4 - postH - 6;
    const pulse =
      this.beaconFlashTimer > 0
        ? 0.55 + Math.abs(Math.sin(this.elapsed * 18)) * 0.45
        : 0.72 + Math.sin(this.elapsed * 4) * 0.16;

    this.beaconGlowGfx.fillStyle(this.beaconColor, 0.22 * pulse);
    this.beaconGlowGfx.fillCircle(bx, by, 22);
    this.beaconGlowGfx.fillStyle(this.beaconColor, 0.95);
    this.beaconGlowGfx.fillCircle(bx, by, 5);
    this.beaconGlowGfx.lineStyle(1.5, 0x111518, 1);
    this.beaconGlowGfx.strokeCircle(bx, by, 5);
  }

  private drawHeadlights(): void {
    this.headlightGfx.clear();
    if (!this.vehicleSprite) return;
    const metrics = VEHICLE_METRICS[this.vehicleKind];
    const spriteW = (this.vehicleSprite.width || 512) * this.vehicleScale;
    const spriteH = (this.vehicleSprite.height || 256) * this.vehicleScale;
    const frontX = this.vehicleX + spriteW * (metrics.frontRatio - 0.05);
    const lampY = this.vehicleY - spriteH * metrics.headlightYRatio;

    this.headlightGfx.fillStyle(0xffd27a, 0.14);
    this.headlightGfx.beginPath();
    this.headlightGfx.moveTo(frontX, lampY - 5);
    this.headlightGfx.lineTo(frontX + 165, lampY - 34);
    this.headlightGfx.lineTo(frontX + 165, lampY + 38);
    this.headlightGfx.lineTo(frontX, lampY + 6);
    this.headlightGfx.closePath();
    this.headlightGfx.fillPath();
  }

  private updateExhaust(dt: number): void {
    this.exhaustGfx.clear();
    for (let i = this.exhaustPuffs.length - 1; i >= 0; i--) {
      const p = this.exhaustPuffs[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += 10 * dt;
      p.alpha -= 0.42 * dt;
      if (p.alpha <= 0) {
        this.exhaustPuffs.splice(i, 1);
        continue;
      }
      this.exhaustGfx.fillStyle(0x88949c, p.alpha);
      this.exhaustGfx.fillCircle(p.x, p.y, p.r);
    }
  }

  private updateRain(dt: number): void {
    this.rainGfx.clear();
    const maxY = this.skyViewH + 10;
    for (const d of this.rainDrops) {
      d.x -= d.speed * 0.22 * dt;
      d.y += d.speed * dt;
      if (d.y > maxY) {
        d.y = -20;
        d.x = Math.random() * (this.viewW + 140);
      }
      if (d.x < -30) {
        d.x = this.viewW + 20;
      }
      this.rainGfx.lineStyle(1, 0xa8bcc8, d.alpha);
      this.rainGfx.lineBetween(d.x, d.y, d.x - d.len * 0.22, d.y + d.len);
    }
  }
}
