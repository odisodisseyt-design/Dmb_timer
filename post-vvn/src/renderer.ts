import type { Cloud, Drone, DroneType, MistBand, Particle } from './types';
import { PostVvnGame, VIRTUAL_H, VIRTUAL_W } from './game';

export interface LoadedAssets {
  bg: HTMLImageElement;
  observer: HTMLImageElement;
  drones: Record<DroneType, HTMLImageElement>;
}

const BEACON_X = 242;
const BEACON_Y = 81;

const OBSERVER_CELL_SIZE = 100;
const OBSERVER_DRAW_X = 85;
const OBSERVER_DRAW_Y = 380;

const MUZZLE_OFFSETS: Record<0 | 1 | 2, { x: number; y: number; dirX: number; dirY: number }> = {
  0: { x: 6, y: 20, dirX: -0.78, dirY: -0.62 },
  1: { x: 91, y: 5, dirX: 0.56, dirY: -0.83 },
  2: { x: 95, y: 21, dirX: 0.78, dirY: -0.62 },
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export async function loadGameAssets(): Promise<LoadedAssets> {
  const [bg, observer, standard, recon, stealth, jammer] = await Promise.all([
    loadImage('assets/backgrounds/rooftop_pixel.png'),
    loadImage('assets/sprites/observer_pixel.png'),
    loadImage('assets/sprites/drone_standard_pixel.png'),
    loadImage('assets/sprites/drone_recon_pixel.png'),
    loadImage('assets/sprites/drone_stealth_pixel.png'),
    loadImage('assets/sprites/drone_jammer_pixel.png'),
  ]);

  return {
    bg,
    observer,
    drones: {
      standard,
      recon,
      stealth,
      jammer,
    },
  };
}

export class PixelRenderer {
  private buffer: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private dctx: CanvasRenderingContext2D;
  private mastOverlay: HTMLCanvasElement;

  constructor(
    private displayCanvas: HTMLCanvasElement,
    private assets: LoadedAssets,
  ) {
    this.buffer = document.createElement('canvas');
    this.buffer.width = VIRTUAL_W;
    this.buffer.height = VIRTUAL_H;

    const bctx = this.buffer.getContext('2d', { alpha: false });
    const dctx = this.displayCanvas.getContext('2d', { alpha: false });
    if (!bctx || !dctx) {
      throw new Error('2D canvas context unavailable');
    }
    this.bctx = bctx;
    this.dctx = dctx;
    this.bctx.imageSmoothingEnabled = false;
    this.dctx.imageSmoothingEnabled = false;

    this.mastOverlay = this.extractRadioMastOverlay(assets.bg);
  }

  /**
   * Extracts the radio mast lattice pixels from the static 270x480 rooftop background
   * so drifting twilight clouds and night mist pass cleanly behind the mast.
   */
  private extractRadioMastOverlay(bg: HTMLImageElement): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = VIRTUAL_W;
    out.height = VIRTUAL_H;
    const octx = out.getContext('2d');
    if (!octx) return out;

    const tmp = document.createElement('canvas');
    tmp.width = VIRTUAL_W;
    tmp.height = VIRTUAL_H;
    const tctx = tmp.getContext('2d');
    if (!tctx) return out;

    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(bg, 0, 0, VIRTUAL_W, VIRTUAL_H);

    try {
      const src = tctx.getImageData(0, 0, VIRTUAL_W, VIRTUAL_H);
      const dst = octx.createImageData(VIRTUAL_W, VIRTUAL_H);
      const s = src.data;
      const d = dst.data;

      const median3 = (a: number, b: number, c: number): number => {
        if (a > b) [a, b] = [b, a];
        if (b > c) [b, c] = [c, b];
        if (a > b) [a, b] = [b, a];
        return b;
      };

      for (let y = 66; y <= 312; y++) {
        // Sample clean sky reference color away from the mast (median of 3 columns to skip stars)
        const i1 = (y * VIRTUAL_W + 154) * 4;
        const i2 = (y * VIRTUAL_W + 162) * 4;
        const i3 = (y * VIRTUAL_W + 170) * 4;
        const sr = median3(s[i1], s[i2], s[i3]);
        const sg = median3(s[i1 + 1], s[i2 + 1], s[i3 + 1]);
        const sb = median3(s[i1 + 2], s[i2 + 2], s[i3 + 2]);

        for (let x = 220; x < VIRTUAL_W; x++) {
          const idx = (y * VIRTUAL_W + x) * 4;
          const diff =
            Math.abs(s[idx] - sr) +
            Math.abs(s[idx + 1] - sg) +
            Math.abs(s[idx + 2] - sb);
          if (diff > 22) {
            d[idx] = s[idx];
            d[idx + 1] = s[idx + 1];
            d[idx + 2] = s[idx + 2];
            d[idx + 3] = 255;
          }
        }
      }

      octx.putImageData(dst, 0, 0);
    } catch {
      // Fallback safely if canvas readback is restricted
    }

    return out;
  }

  public syncDisplaySize(pixelWidth: number, pixelHeight: number): void {
    if (
      this.displayCanvas.width !== pixelWidth ||
      this.displayCanvas.height !== pixelHeight
    ) {
      this.displayCanvas.width = pixelWidth;
      this.displayCanvas.height = pixelHeight;
    }
    this.dctx.imageSmoothingEnabled = false;
  }

  public render(game: PostVvnGame): void {
    const ctx = this.bctx;
    ctx.imageSmoothingEnabled = false;

    // 1. Crisp 16-bit twilight rooftop background
    ctx.drawImage(this.assets.bg, 0, 0, VIRTUAL_W, VIRTUAL_H);

    // 2. Twinkling pixel stars in upper twilight sky
    for (const s of game.stars) {
      const pulse = Math.sin(game.elapsed * s.speed + s.phase);
      if (pulse > -0.25) {
        ctx.fillStyle = pulse > 0.65 ? '#FFFFFF' : s.tint;
        ctx.globalAlpha = pulse > 0.65 ? 0.95 : 0.45;
        ctx.fillRect(s.x, s.y, s.size, s.size);
      }
    }
    ctx.globalAlpha = 1;

    // 3. Subtle pixel-art drifting clouds & night mist in the twilight sky (behind mast & drones)
    this.drawClouds(ctx, game.clouds);
    this.drawMistBands(ctx, game.mistBands, game.elapsed);

    // 4. Re-composite radio mast lattice in front of clouds & mist, then draw its aviation beacon
    ctx.drawImage(this.mastOverlay, 0, 0);
    this.drawRadioBeacon(ctx, game.elapsed);

    // 5. Signal Boost active cyan radar aura
    if (game.boostTimeLeft > 0) {
      ctx.fillStyle = 'rgba(126, 200, 227, 0.08)';
      ctx.fillRect(0, 0, VIRTUAL_W, 330);
      const scanY = Math.floor((game.elapsed * 95) % 290) + 40;
      ctx.fillStyle = 'rgba(126, 200, 227, 0.25)';
      ctx.fillRect(0, scanY, VIRTUAL_W, 2);
    }

    // 6. Flying UAV drones with spinning pixel rotors and blinking nav lights
    for (const d of game.drones) {
      this.drawDrone(ctx, d, game.elapsed);
    }

    // 7. Intercept flash rings (stepped pixel circle)
    for (const r of game.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.globalAlpha = alpha;
      this.drawPixelRing(ctx, Math.round(r.x), Math.round(r.y), Math.round(r.radius), r.color);
    }
    ctx.globalAlpha = 1;

    // 8. Rich 16-bit pixel explosion smoke puffs, flash core & gravity sparks
    this.drawParticles(ctx, game.particles);

    // 9. Floating crisp pixel score text (drawn cleanly on top of smoke & sparks)
    for (const ft of game.floatingTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.45);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '8px PixelCyr, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tx = Math.round(ft.x);
      const ty = Math.round(ft.y);
      ctx.fillStyle = '#050A12';
      ctx.fillText(ft.text, tx - 1, ty);
      ctx.fillText(ft.text, tx + 1, ty);
      ctx.fillText(ft.text, tx, ty - 1);
      ctx.fillText(ft.text, tx, ty + 1);
      ctx.fillText(ft.text, tx + 1, ty + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, tx, ty);
    }
    ctx.globalAlpha = 1;

    // 10. Soldier observer behind sandbag parapet
    this.drawObserver(ctx, game);

    // 11. Screen edge feedback flashes (escape red / boost cyan / jammer static)
    if (game.damageFlashTimer > 0) {
      const a = (game.damageFlashTimer / 0.35) * 0.45;
      ctx.fillStyle = `rgba(224, 90, 79, ${a.toFixed(2)})`;
      ctx.fillRect(0, 0, VIRTUAL_W, 5);
      ctx.fillRect(0, VIRTUAL_H - 5, VIRTUAL_W, 5);
      ctx.fillRect(0, 0, 5, VIRTUAL_H);
      ctx.fillRect(VIRTUAL_W - 5, 0, 5, VIRTUAL_H);
    }

    if (game.boostFlashTimer > 0) {
      const a = (game.boostFlashTimer / 0.35) * 0.25;
      ctx.fillStyle = `rgba(126, 200, 227, ${a.toFixed(2)})`;
      ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
    }

    if (game.isJammed()) {
      // Subtle pixel radio static lines near top HUD
      for (let i = 0; i < 6; i++) {
        const sy = Math.floor(Math.random() * 44) + 6;
        const sx = Math.floor(Math.random() * 90) + 6;
        const sw = 8 + Math.floor(Math.random() * 24);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(217, 70, 143, 0.35)' : 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(sx, sy, sw, 1);
      }
    }

    // Blit crisp 270x480 pixel buffer to display canvas with strict nearest-neighbor scaling
    this.dctx.imageSmoothingEnabled = false;
    this.dctx.drawImage(
      this.buffer,
      0,
      0,
      VIRTUAL_W,
      VIRTUAL_H,
      0,
      0,
      this.displayCanvas.width,
      this.displayCanvas.height,
    );
  }

  private drawClouds(ctx: CanvasRenderingContext2D, clouds: Cloud[]): void {
    for (const c of clouds) {
      const cx = Math.floor(c.x);
      const cy = Math.floor(c.y);
      const w = c.width;
      const h = c.height;

      // Harmonized twilight palette (#0D1624 to #2C4A6B & soft steel-blue highlights)
      const baseCol = c.layer === 0 ? '#16273D' : '#203854';
      const midCol = c.layer === 0 ? '#203856' : '#2D4D70';
      const hiCol = c.layer === 0 ? '#2C4A6B' : '#3F658C';

      ctx.globalAlpha = c.alpha;

      // Stepped 16-bit cloud silhouette (3 distinct pixel variants)
      if (c.variant === 0) {
        // Wide flat-bottom stratus cloud with twin puffs
        ctx.fillStyle = baseCol;
        ctx.fillRect(cx + 4, cy + h - 4, w - 8, 3);
        ctx.fillRect(cx, cy + h - 6, w, 3);
        ctx.fillStyle = midCol;
        ctx.fillRect(cx + 6, cy + h - 9, w - 14, 4);
        ctx.fillRect(cx + 14, cy + h - 12, Math.floor(w * 0.42), 4);
        ctx.fillRect(cx + Math.floor(w * 0.56), cy + h - 11, Math.floor(w * 0.28), 3);
        ctx.fillStyle = hiCol;
        ctx.fillRect(cx + 16, cy + h - 13, Math.floor(w * 0.34), 2);
        ctx.fillRect(cx + Math.floor(w * 0.58), cy + h - 12, Math.floor(w * 0.2), 1);
      } else if (c.variant === 1) {
        // Longer drifting twilight bank with soft central crest
        ctx.fillStyle = baseCol;
        ctx.fillRect(cx + 6, cy + h - 3, w - 12, 2);
        ctx.fillRect(cx + 2, cy + h - 6, w - 4, 4);
        ctx.fillStyle = midCol;
        ctx.fillRect(cx + 10, cy + h - 10, w - 22, 5);
        ctx.fillRect(cx + Math.floor(w * 0.26), cy + h - 14, Math.floor(w * 0.44), 5);
        ctx.fillStyle = hiCol;
        ctx.fillRect(cx + Math.floor(w * 0.3), cy + h - 15, Math.floor(w * 0.34), 2);
        ctx.fillRect(cx + 12, cy + h - 11, Math.floor(w * 0.16), 1);
      } else {
        // Thin wispy night cloud
        ctx.fillStyle = baseCol;
        ctx.fillRect(cx + 2, cy + h - 4, w - 4, 2);
        ctx.fillStyle = midCol;
        ctx.fillRect(cx + 8, cy + h - 7, w - 18, 4);
        ctx.fillRect(cx + Math.floor(w * 0.35), cy + h - 10, Math.floor(w * 0.36), 3);
        ctx.fillStyle = hiCol;
        ctx.fillRect(cx + Math.floor(w * 0.38), cy + h - 11, Math.floor(w * 0.26), 1);
      }

      // Crisp 1-pixel Bayer-style dither wisps on leading/trailing edges
      ctx.fillStyle = midCol;
      ctx.fillRect(cx - 2, cy + h - 5, 1, 1);
      ctx.fillRect(cx + w + 1, cy + h - 5, 1, 1);
      ctx.fillRect(cx + 2, cy + h - 2, 2, 1);
      ctx.fillRect(cx + w - 5, cy + h - 2, 2, 1);
    }
    ctx.globalAlpha = 1;
  }

  private drawMistBands(
    ctx: CanvasRenderingContext2D,
    mistBands: MistBand[],
    elapsed: number,
  ): void {
    for (const m of mistBands) {
      const mx = Math.floor(m.x);
      const my = Math.floor(m.y + Math.sin(elapsed * 0.45 + m.phase) * 1.2);
      const w = m.width;
      const h = m.height;

      // Layered horizontal pixel mist ribbons with soft dithered top/bottom edges
      ctx.globalAlpha = m.alpha * 0.65;
      ctx.fillStyle = '#5E8CAE';
      ctx.fillRect(mx + 14, my, w - 28, 2);
      ctx.fillRect(mx + 12, my + h - 2, w - 24, 2);

      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = '#75A3C2';
      ctx.fillRect(mx + 6, my + 2, w - 12, h - 4);

      ctx.globalAlpha = m.alpha * 0.8;
      ctx.fillStyle = '#92BDD6';
      ctx.fillRect(mx + 18, my + Math.floor(h * 0.35), w - 36, Math.max(2, Math.floor(h * 0.3)));

      // Subtle 2px pixel dither taps at left & right tapered ends
      ctx.globalAlpha = m.alpha * 0.55;
      ctx.fillStyle = '#75A3C2';
      for (let dy = 3; dy < h - 3; dy += 3) {
        ctx.fillRect(mx + (dy % 2) * 2, my + dy, 3, 1);
        ctx.fillRect(mx + w - 4 - (dy % 2) * 2, my + dy, 3, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    // Pass 1: Expanding & dissipating pixel smoke puffs (behind flash & sparks)
    for (const p of particles) {
      if (p.kind !== 'smoke') continue;
      const t = 1 - p.life / p.maxLife; // 0 = fresh, 1 = dissipated
      const alpha = Math.max(0, (1 - t) * (1 - t * 0.35) * 0.78);
      const curSize = Math.max(1, Math.round(p.size + (p.endSize - p.size) * Math.min(1, t * 1.15)));
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      const half = Math.floor(curSize / 2);

      ctx.globalAlpha = alpha;
      ctx.fillStyle = t < 0.25 ? p.color : t < 0.65 ? (p.colorMid ?? p.color) : (p.colorEnd ?? p.color);

      if (t < 0.72) {
        // Stepped 16-bit pixel cloud/smoke puff (rounded cross + core)
        ctx.fillRect(px - half, py - half + 1, curSize, Math.max(1, curSize - 2));
        ctx.fillRect(px - half + 1, py - half, Math.max(1, curSize - 2), curSize);
        if (curSize >= 5 && t < 0.45) {
          // Subtle inner highlight pixel
          ctx.fillStyle = p.color;
          ctx.fillRect(px - 1, py - 1, 2, 2);
        }
      } else {
        // Breaking apart into crisp dissipating pixel specks
        const spread = Math.max(1, half);
        ctx.fillRect(px - spread, py - 1, 2, 1);
        ctx.fillRect(px + spread - 1, py + 1, 1, 2);
        ctx.fillRect(px, py - spread, 1, 1);
      }
    }

    // Pass 2: Central detonation flash cores
    for (const p of particles) {
      if (p.kind !== 'flash') continue;
      const t = 1 - p.life / p.maxLife;
      const r = Math.max(1, Math.round(p.size * (1 - t * 0.75)));
      const px = Math.round(p.x);
      const py = Math.round(p.y);

      ctx.globalAlpha = Math.max(0, 1 - t * 0.85);
      // Outer warm/accent pixel cross
      ctx.fillStyle = t < 0.45 ? (p.colorMid ?? p.color) : (p.colorEnd ?? p.color);
      ctx.fillRect(px - r, py - 1, r * 2 + 1, 3);
      ctx.fillRect(px - 1, py - r, 3, r * 2 + 1);
      // Inner pure white core
      const inner = Math.max(1, Math.floor(r * 0.55));
      ctx.fillStyle = p.color;
      ctx.fillRect(px - inner, py - inner, inner * 2 + 1, inner * 2 + 1);
    }

    // Pass 3: Crisp 16-bit gravity sparks with cooling color ramp & 1px trail
    for (const p of particles) {
      if (p.kind !== 'spark') continue;
      const t = 1 - p.life / p.maxLife;
      const alpha = Math.max(0, 1 - t * t);
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      const prevX = Math.round(p.prevX);
      const prevY = Math.round(p.prevY);

      const headCol =
        t < 0.22 ? p.color : t < 0.62 ? (p.colorMid ?? p.color) : (p.colorEnd ?? p.color);
      const tailCol = p.colorEnd ?? p.colorMid ?? p.color;

      // 1-pixel trailing ember behind fast sparks
      if (Math.abs(px - prevX) + Math.abs(py - prevY) >= 1 && t < 0.85) {
        ctx.globalAlpha = alpha * 0.6;
        ctx.fillStyle = tailCol;
        ctx.fillRect(prevX, prevY, 1, 1);
      }

      // Bright spark head
      ctx.globalAlpha = alpha;
      ctx.fillStyle = headCol;
      const sz = t > 0.65 ? 1 : p.size;
      ctx.fillRect(px, py, sz, sz);
    }

    ctx.globalAlpha = 1;
  }

  private drawRadioBeacon(ctx: CanvasRenderingContext2D, elapsed: number): void {
    const wave = (Math.sin(elapsed * 2.6) + 1) * 0.5; // smooth slow aviation blink
    if (wave > 0.25) {
      const outerAlpha = (wave - 0.25) * 0.45;
      ctx.fillStyle = `rgba(224, 90, 79, ${outerAlpha.toFixed(2)})`;
      ctx.fillRect(BEACON_X - 4, BEACON_Y - 4, 9, 9);

      ctx.fillStyle = `rgba(224, 90, 79, ${Math.min(0.85, wave).toFixed(2)})`;
      ctx.fillRect(BEACON_X - 2, BEACON_Y - 2, 5, 5);

      if (wave > 0.65) {
        ctx.fillStyle = '#FFE0DC';
        ctx.fillRect(BEACON_X, BEACON_Y, 1, 1);
      }
    }
  }

  private drawDrone(ctx: CanvasRenderingContext2D, d: Drone, elapsed: number): void {
    const sprite = this.assets.drones[d.type];
    const x = Math.round(d.x);
    const y = Math.round(d.y);
    const hw = Math.floor(sprite.width / 2);
    const hh = Math.floor(sprite.height / 2);

    // Jammer emits pulsing interference rings
    if (d.type === 'jammer' && !d.ambient) {
      const pulseR = 14 + Math.floor(((elapsed * 26) % 20));
      const pulseAlpha = Math.max(0.1, 1 - (pulseR - 14) / 20) * 0.55;
      ctx.globalAlpha = pulseAlpha;
      this.drawPixelRing(ctx, x, y, pulseR, '#D9468F');
      ctx.globalAlpha = 1;
    }

    // Draw sprite (flipped horizontally when flying left)
    ctx.save();
    ctx.translate(x, y);
    if (d.dir === -1) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(sprite, -hw, -hh);

    // Animated spinning pixel rotor streaks
    const rotorOn = Math.floor(d.rotorPhase) % 2 === 0;
    if (d.type === 'standard') {
      ctx.fillStyle = rotorOn ? '#DCEEFF' : '#7EC8E3';
      ctx.fillRect(rotorOn ? -17 : -14, -hh + 1, rotorOn ? 10 : 6, 1);
      ctx.fillRect(rotorOn ? 7 : 9, -hh + 1, rotorOn ? 10 : 6, 1);
    } else if (d.type === 'recon') {
      // Rear pusher prop flicker
      ctx.fillStyle = rotorOn ? '#DCEEFF' : '#5E87B0';
      ctx.fillRect(-hw + 1, rotorOn ? -4 : -2, 1, rotorOn ? 8 : 4);
    } else if (d.type === 'stealth') {
      ctx.fillStyle = rotorOn ? '#7EC8E3' : '#2C4A6B';
      ctx.fillRect(-6, -2, 4, 1);
      ctx.fillRect(2, 1, 4, 1);
    } else if (d.type === 'jammer') {
      ctx.fillStyle = rotorOn ? '#FFD6EA' : '#D9468F';
      ctx.fillRect(rotorOn ? -19 : -15, -hh + 2, rotorOn ? 10 : 6, 1);
      ctx.fillRect(rotorOn ? 9 : 11, -hh + 2, rotorOn ? 10 : 6, 1);
    }

    // Blinking navigation LED light
    const ledOn = Math.sin(d.blinkPhase) > 0;
    if (ledOn) {
      let ledColor = '#E05A4F';
      let lx = hw - 3;
      let ly = 0;
      if (d.type === 'recon') {
        ledColor = '#E8B054';
        lx = hw - 3;
        ly = 1;
      } else if (d.type === 'stealth') {
        ledColor = '#7EC8E3';
        lx = hw - 4;
        ly = 0;
      } else if (d.type === 'jammer') {
        ledColor = '#FF4D9E';
        lx = 0;
        ly = 4;
      }
      ctx.fillStyle = ledColor;
      ctx.fillRect(lx - 1, ly - 1, 3, 3);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(lx, ly, 1, 1);
    }

    ctx.restore();
  }

  private drawObserver(ctx: CanvasRenderingContext2D, game: PostVvnGame): void {
    const breatheY = Math.sin(game.elapsed * 2.2) > 0.65 ? 1 : 0;
    const muzzle = MUZZLE_OFFSETS[game.observerPose];

    // Crisp integer-pixel recoil kickback opposite to barrel axis
    let recoilX = 0;
    let recoilY = 0;
    if (game.recoilTimer > 0) {
      const rp = game.recoilTimer / 0.16;
      const kickMag = rp > 0.6 ? 3 : rp > 0.25 ? 2 : 1;
      recoilX = Math.round(-muzzle.dirX * kickMag * 0.65);
      recoilY = Math.round(-muzzle.dirY * kickMag);
    }

    const drawX = OBSERVER_DRAW_X + recoilX;
    const drawY = OBSERVER_DRAW_Y + breatheY + recoilY;
    const sx = game.observerPose * OBSERVER_CELL_SIZE;

    ctx.drawImage(
      this.assets.observer,
      sx,
      0,
      OBSERVER_CELL_SIZE,
      OBSERVER_CELL_SIZE,
      drawX,
      drawY,
      OBSERVER_CELL_SIZE,
      OBSERVER_CELL_SIZE,
    );

    // Quick 16-bit pixel muzzle flash & brief tracer toward tap point
    if (game.muzzleFlashTimer > 0) {
      const mx = drawX + muzzle.x;
      const my = drawY + muzzle.y;
      const dx = muzzle.dirX;
      const dy = muzzle.dirY;
      // Perpendicular unit vector for flash width
      const px = -dy;
      const py = dx;

      if (game.muzzleFlashTimer > 0.055) {
        // Brief crisp pixel shot streak from muzzle toward tap point
        const tx = game.shotTargetX - mx;
        const ty = game.shotTargetY - my;
        const dist = Math.hypot(tx, ty);
        if (dist > 14) {
          const ux = tx / dist;
          const uy = ty / dist;
          const maxStep = Math.min(dist - 6, 86);
          ctx.fillStyle = '#FFE27A';
          for (let s = 12; s < maxStep; s += 11) {
            ctx.globalAlpha = Math.max(0.2, 0.72 - (s / maxStep) * 0.55);
            ctx.fillRect(Math.round(mx + ux * s), Math.round(my + uy * s), 1, 1);
          }
          ctx.globalAlpha = 1;
        }

        // Peak stage: directional flame plume + cross spikes + white-hot core
        // Outer orange bloom along barrel direction
        ctx.fillStyle = '#FF7B33';
        for (let step = 1; step <= 8; step++) {
          const fx = Math.round(mx + dx * step);
          const fy = Math.round(my + dy * step);
          const spread = step <= 3 ? 2 : step <= 6 ? 1 : 0;
          ctx.fillRect(fx - spread, fy - spread, spread * 2 + 1, spread * 2 + 1);
        }
        // Side flare spikes perpendicular to barrel
        ctx.fillStyle = '#FFE27A';
        for (let side = -4; side <= 4; side++) {
          const sxp = Math.round(mx + dx * 2 + px * side);
          const syp = Math.round(my + dy * 2 + py * side);
          ctx.fillRect(sxp, syp, 1, 1);
        }
        // Bright yellow mid flame
        for (let step = 0; step <= 5; step++) {
          const fx = Math.round(mx + dx * step);
          const fy = Math.round(my + dy * step);
          const sz = step <= 2 ? 3 : 2;
          const off = Math.floor(sz / 2);
          ctx.fillRect(fx - off, fy - off, sz, sz);
        }
        // Pure white-hot muzzle core
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(mx - 1, my - 1, 3, 3);
        ctx.fillRect(Math.round(mx + dx * 2), Math.round(my + dy * 2), 2, 2);
      } else {
        // Decay stage: smaller amber spark burst + 2 hot embers flying out
        ctx.fillStyle = '#FF7B33';
        ctx.fillRect(mx - 2, my, 5, 1);
        ctx.fillRect(mx, my - 2, 1, 5);
        ctx.fillStyle = '#FFE27A';
        ctx.fillRect(mx - 1, my - 1, 3, 3);
        ctx.fillRect(Math.round(mx + dx * 6 + px * 2), Math.round(my + dy * 6 + py * 2), 1, 1);
        ctx.fillRect(Math.round(mx + dx * 7 - px * 2), Math.round(my + dy * 7 - py * 2), 1, 1);
      }
    }
  }

  private drawPixelRing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    color: string,
  ): void {
    if (r <= 0) return;
    ctx.fillStyle = color;
    let x = r;
    let y = 0;
    let err = 1 - x;
    while (x >= y) {
      ctx.fillRect(cx + x, cy + y, 1, 1);
      ctx.fillRect(cx + y, cy + x, 1, 1);
      ctx.fillRect(cx - y, cy + x, 1, 1);
      ctx.fillRect(cx - x, cy + y, 1, 1);
      ctx.fillRect(cx - x, cy - y, 1, 1);
      ctx.fillRect(cx - y, cy - x, 1, 1);
      ctx.fillRect(cx + y, cy - x, 1, 1);
      ctx.fillRect(cx + x, cy - y, 1, 1);
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x + 1);
      }
    }
  }
}
