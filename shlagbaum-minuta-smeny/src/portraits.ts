export const PORTRAIT_COLS = 4;
export const PORTRAIT_ROWS = 4;
export const PORTRAIT_COUNT = PORTRAIT_COLS * PORTRAIT_ROWS;

export type PortraitRenderMode = 'doc' | 'cctv';

/**
 * Draws a driver portrait from the preloaded 4x4 Phaser texture atlas onto a 2D canvas.
 * Supports two distinct visual presentations of the exact same character:
 * - 'doc': Aged 1980s laminated checkpoint pass / driver's license ID photo
 * - 'cctv': Live checkpoint security camera feed with subtle green phosphor grading,
 *           CRT scanlines, viewfinder corners, grain, and blinking REC indicator.
 * Includes a deterministic pixel-art fallback if the atlas is ever unavailable.
 */
export function drawPortraitCanvas(
  canvas: HTMLCanvasElement,
  sourceImg: HTMLImageElement | HTMLCanvasElement | null,
  portraitIndex: number,
  mode: PortraitRenderMode,
  tick = 0
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const idx = ((portraitIndex % PORTRAIT_COUNT) + PORTRAIT_COUNT) % PORTRAIT_COUNT;

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;

  // 1. Backdrop
  if (mode === 'doc') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c6bba0');
    grad.addColorStop(1, '#9f9377');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle matte studio paper texture lines
    ctx.fillStyle = 'rgba(60, 52, 38, 0.05)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }
  } else {
    // Dark concrete/steel checkpoint booth backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#182620');
    grad.addColorStop(1, '#0c1512');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle booth window vertical mullion silhouette behind driver
    ctx.fillStyle = 'rgba(42, 72, 58, 0.28)';
    ctx.fillRect(Math.round(w * 0.14), 0, 3, h);
    ctx.fillRect(Math.round(w * 0.84), 0, 3, h);
    ctx.fillRect(0, Math.round(h * 0.22), w, 2);
  }

  // 2. Portrait sprite (from Phaser texture) or procedural pixel-art fallback
  const imgW =
    sourceImg instanceof HTMLImageElement
      ? sourceImg.naturalWidth || sourceImg.width
      : sourceImg
      ? sourceImg.width
      : 0;
  const imgH =
    sourceImg instanceof HTMLImageElement
      ? sourceImg.naturalHeight || sourceImg.height
      : sourceImg
      ? sourceImg.height
      : 0;

  if (sourceImg && imgW > 0 && imgH > 0) {
    const col = idx % PORTRAIT_COLS;
    const row = Math.floor(idx / PORTRAIT_COLS);
    const cellW = imgW / PORTRAIT_COLS;
    const cellH = imgH / PORTRAIT_ROWS;
    const sx = Math.round(col * cellW);
    const sy = Math.round(row * cellH);
    const sw = Math.round(cellW);
    const sh = Math.round(cellH);

    // Fit portrait cleanly to canvas width/height, bottom-anchored so shoulders meet frame edge
    const drawScale = Math.min((w * 0.98) / sw, (h * 0.96) / sh);
    const dw = Math.round(sw * drawScale);
    const dh = Math.round(sh * drawScale);
    const dx = Math.round((w - dw) / 2);
    const dy = h - dh;

    ctx.drawImage(sourceImg, sx, sy, sw, sh, dx, dy, dw, dh);
  } else {
    drawProceduralFallbackPortrait(ctx, w, h, idx);
  }

  // 3. Mode-specific atmospheric finishing pass
  if (mode === 'doc') {
    // Subtle warm 1980s photo patina
    ctx.fillStyle = 'rgba(176, 152, 108, 0.11)';
    ctx.fillRect(0, 0, w, h);

    // Subtle corner photo-seal arc (lower right) to look authentically stamped into the pass
    ctx.strokeStyle = 'rgba(26, 60, 92, 0.32)';
    ctx.lineWidth = Math.max(1.5, w * 0.018);
    ctx.beginPath();
    ctx.arc(w + w * 0.04, h + h * 0.02, w * 0.34, Math.PI, Math.PI * 1.55);
    ctx.stroke();

    // Inner photo border vignette
    const vig = ctx.createRadialGradient(w / 2, h * 0.48, w * 0.28, w / 2, h * 0.5, w * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(38, 32, 20, 0.24)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  } else {
    // CCTV phosphor green grading (kept light so facial details remain 100% legible)
    ctx.fillStyle = 'rgba(54, 196, 114, 0.13)';
    ctx.fillRect(0, 0, w, h);

    // Subtle CRT horizontal scanlines
    ctx.fillStyle = 'rgba(4, 14, 9, 0.20)';
    for (let y = 0; y < h; y += 3) {
      ctx.fillRect(0, y, w, 1);
    }

    // Subtle animated camera grain speckles (deterministic per tick)
    const seed = (idx * 73 + tick * 31) | 0;
    for (let i = 0; i < 18; i++) {
      const gx = ((seed + i * 97) * 29) % w;
      const gy = ((seed + i * 53) * 43) % h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(140, 255, 185, 0.16)' : 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(Math.abs(gx), Math.abs(gy), 2, 2);
    }

    // Camera lens corner vignette
    const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2, 10, 6, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Viewfinder corner brackets
    const b = Math.max(7, Math.round(w * 0.1));
    const m = 4;
    ctx.strokeStyle = 'rgba(92, 224, 145, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(m, m + b);
    ctx.lineTo(m, m);
    ctx.lineTo(m + b, m);
    // Top-right
    ctx.moveTo(w - m - b, m);
    ctx.lineTo(w - m, m);
    ctx.lineTo(w - m, m + b);
    // Bottom-left
    ctx.moveTo(m, h - m - b);
    ctx.lineTo(m, h - m);
    ctx.lineTo(m + b, h - m);
    // Bottom-right
    ctx.moveTo(w - m - b, h - m);
    ctx.lineTo(w - m, h - m);
    ctx.lineTo(w - m, h - m - b);
    ctx.stroke();

    // Blinking red REC dot in top-left
    if (tick % 2 === 0) {
      ctx.fillStyle = '#ff4d47';
      ctx.beginPath();
      ctx.arc(m + 6, m + 6, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Deterministic pixel-art face fallback so portraits are never blank even if an asset fails to decode.
 */
function drawProceduralFallbackPortrait(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  idx: number
): void {
  const skinTones = ['#d8b496', '#cfa484', '#e0bfa2', '#c49878'];
  const coatColors = ['#3b4438', '#2c3642', '#4a3d31', '#383c40', '#4f3a32', '#2f3d36'];
  const hairColors = ['#26211e', '#4d3928', '#7d7870', '#a68b5b', '#1c1d21'];

  const skin = skinTones[idx % skinTones.length];
  const coat = coatColors[idx % coatColors.length];
  const hair = hairColors[idx % hairColors.length];
  const hasHat = idx % 3 === 0;
  const hasGlasses = idx % 4 === 2;
  const hasBeard = idx % 5 === 0 || idx % 5 === 3;

  const px = (x: number, y: number, rw: number, rh: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round(x * w),
      Math.round(y * h),
      Math.max(1, Math.round(rw * w)),
      Math.max(1, Math.round(rh * h))
    );
  };

  // Shoulders / coat
  px(0.14, 0.72, 0.72, 0.28, coat);
  px(0.36, 0.72, 0.28, 0.14, '#1b1f22');
  // Neck
  px(0.41, 0.62, 0.18, 0.13, skin);
  // Head
  px(0.3, 0.25, 0.4, 0.4, skin);
  // Hair or hat
  if (hasHat) {
    px(0.24, 0.14, 0.52, 0.16, coat);
    px(0.22, 0.24, 0.56, 0.05, '#1a1e21');
  } else {
    px(0.28, 0.18, 0.44, 0.12, hair);
    px(0.27, 0.24, 0.06, 0.16, hair);
    px(0.67, 0.24, 0.06, 0.16, hair);
  }
  // Eyes
  px(0.37, 0.4, 0.06, 0.05, '#191b1d');
  px(0.57, 0.4, 0.06, 0.05, '#191b1d');
  // Glasses
  if (hasGlasses) {
    ctx.strokeStyle = '#1b1d20';
    ctx.lineWidth = Math.max(1.5, w * 0.02);
    ctx.strokeRect(w * 0.34, h * 0.38, w * 0.13, h * 0.09);
    ctx.strokeRect(w * 0.53, h * 0.38, w * 0.13, h * 0.09);
  }
  // Beard or mouth
  if (hasBeard) {
    px(0.32, 0.53, 0.36, 0.14, hair);
  } else {
    px(0.43, 0.55, 0.14, 0.03, '#6e4c42');
  }
}
