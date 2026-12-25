import { SoundSystem } from './audio';
import { notifyExit } from './bridge';
import { PostVvnGame, VIRTUAL_H, VIRTUAL_W } from './game';
import { loadGameAssets, PixelRenderer } from './renderer';
import { loadBestScore } from './storage';

const ASPECT = VIRTUAL_W / VIRTUAL_H; // 9 / 16

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

async function bootstrap(): Promise<void> {
  const stage = getEl<HTMLDivElement>('stage');
  const canvas = getEl<HTMLCanvasElement>('game-canvas');

  const titleScreen = getEl<HTMLDivElement>('title-screen');
  const endScreen = getEl<HTMLDivElement>('end-screen');
  const hudTop = getEl<HTMLDivElement>('hud-top');
  const hudStatusRow = getEl<HTMLDivElement>('hud-status-row');
  const hudBottom = getEl<HTMLDivElement>('hud-bottom');

  const titleBestEl = getEl<HTMLDivElement>('title-best');
  const hudScoreBox = getEl<HTMLDivElement>('hud-score-box');
  const hudScoreEl = getEl<HTMLDivElement>('hud-score');
  const hudTimerBox = getEl<HTMLDivElement>('hud-timer-box');
  const hudTimerEl = getEl<HTMLDivElement>('hud-timer');
  const signalLivesEl = getEl<HTMLDivElement>('signal-lives');
  const jammerBanner = getEl<HTMLDivElement>('jammer-banner');
  const boostBanner = getEl<HTMLDivElement>('boost-banner');
  const boostBtn = getEl<HTMLButtonElement>('boost-btn');
  const boostBtnLabel = getEl<HTMLSpanElement>('boost-btn-label');
  const boostBarFill = getEl<HTMLSpanElement>('boost-bar-fill');

  const endTitleEl = getEl<HTMLHeadingElement>('end-title');
  const endReasonEl = getEl<HTMLDivElement>('end-reason');
  const endScoreEl = getEl<HTMLSpanElement>('end-score');
  const endInterceptedEl = getEl<HTMLSpanElement>('end-intercepted');
  const endBestEl = getEl<HTMLSpanElement>('end-best');

  const btnStart = getEl<HTMLButtonElement>('btn-start');
  const btnRetry = getEl<HTMLButtonElement>('btn-retry');
  const btnHome = getEl<HTMLButtonElement>('btn-home');
  const muteButtons = [
    getEl<HTMLButtonElement>('title-mute-btn'),
    getEl<HTMLButtonElement>('hud-mute-btn'),
    getEl<HTMLButtonElement>('end-mute-btn'),
  ];

  // Wait for local offline pixel font & raster assets
  const sound = new SoundSystem();
  const [assets, bestScore] = await Promise.all([
    loadGameAssets(),
    loadBestScore(),
    sound.preload(),
    document.fonts ? document.fonts.ready : Promise.resolve(),
  ]);

  let renderer: PixelRenderer | null = null;
  let lastHudSync = 0;

  const syncUi = (): void => {
    const snap = game.getSnapshot();

    // Screen visibility
    titleScreen.classList.toggle('visible', snap.screen === 'title');
    endScreen.classList.toggle('visible', snap.screen === 'gameover');
    const playing = snap.screen === 'playing';
    hudTop.classList.toggle('visible', playing);
    hudStatusRow.classList.toggle('visible', playing);
    hudBottom.classList.toggle('visible', playing);

    // Mute buttons
    for (const btn of muteButtons) {
      btn.textContent = snap.muted ? 'ТИХО' : 'ЗВУК';
      btn.classList.toggle('muted', snap.muted);
    }

    // Title screen best score
    titleBestEl.textContent = `РЕКОРД: ${snap.bestScore}`;

    // Gameplay HUD
    if (playing) {
      hudScoreBox.classList.toggle('jammed', snap.jammed);
      if (snap.jammed) {
        const glyphs = ['█', '▓', '▒', '?', '#'];
        const tick = Math.floor(game.elapsed * 14);
        hudScoreEl.textContent =
          glyphs[tick % glyphs.length] +
          glyphs[(tick + 2) % glyphs.length] +
          glyphs[(tick + 4) % glyphs.length];
      } else {
        hudScoreEl.textContent = String(snap.score);
      }

      const secDisplay = Math.max(0, Math.ceil(snap.timeLeft));
      hudTimerEl.textContent = `${secDisplay} с`;
      hudTimerBox.classList.toggle('urgent', secDisplay <= 5);

      const lifeNodes = signalLivesEl.children;
      for (let i = 0; i < lifeNodes.length; i++) {
        lifeNodes[i].classList.toggle('lost', i >= snap.lives);
      }

      jammerBanner.classList.toggle('visible', snap.jammed);
      const boostActive = snap.boostTimeLeft > 0;
      boostBanner.classList.toggle('visible', boostActive);
      if (boostActive) {
        boostBanner.textContent = `СИГНАЛ ×2 · ${Math.ceil(snap.boostTimeLeft)} с`;
      }

      const boostReady = snap.boostCharge >= 100 && !boostActive;
      boostBtn.classList.toggle('ready', boostReady);
      boostBtn.classList.toggle('active', boostActive);

      if (boostActive) {
        boostBtnLabel.textContent = `×2 АКТИВНО`;
        boostBarFill.style.width = `${Math.round((snap.boostTimeLeft / 6) * 100)}%`;
      } else if (boostReady) {
        boostBtnLabel.textContent = `УСИЛЕНИЕ ×2!`;
        boostBarFill.style.width = '100%';
      } else {
        boostBtnLabel.textContent = `УСИЛЕНИЕ ${snap.boostCharge}%`;
        boostBarFill.style.width = `${snap.boostCharge}%`;
      }
    }

    // End screen
    if (snap.screen === 'gameover') {
      endTitleEl.textContent = snap.isNewRecord ? 'НОВЫЙ РЕКОРД!' : 'СМЕНА ОКОНЧЕНА';
      endTitleEl.classList.toggle('record', snap.isNewRecord);
      endReasonEl.textContent =
        snap.endReason === 'lives' ? 'Сигнал потерян (3 пропуска)' : 'Время смены истекло';
      endScoreEl.textContent = String(snap.score);
      endInterceptedEl.textContent = String(snap.intercepted);
      endBestEl.textContent = String(snap.bestScore);
    }
  };

  const game = new PostVvnGame(sound, { onStateChange: syncUi });
  game.setBestScore(bestScore);

  renderer = new PixelRenderer(canvas, assets);

  // Responsive 9:16 integer/DPR-crisp stage layout
  const updateLayout = (): void => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let cssW = vw;
    let cssH = cssW / ASPECT;
    if (cssH > vh) {
      cssH = vh;
      cssW = cssH * ASPECT;
    }

    // Snap backing store to crisp integer multiples of 270x480 when possible
    const physW = Math.floor(cssW * dpr);
    const physH = Math.floor(cssH * dpr);
    const intScale = Math.max(1, Math.floor(Math.min(physW / VIRTUAL_W, physH / VIRTUAL_H)));

    stage.style.width = `${Math.floor(cssW)}px`;
    stage.style.height = `${Math.floor(cssH)}px`;

    renderer?.syncDisplaySize(VIRTUAL_W * intScale, VIRTUAL_H * intScale);
  };

  updateLayout();
  window.addEventListener('resize', updateLayout);
  window.addEventListener('orientationchange', updateLayout);

  // Touch / pointer interception on the canvas
  canvas.addEventListener(
    'pointerdown',
    (ev: PointerEvent) => {
      if (game.screen !== 'playing') return;
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const vx = ((ev.clientX - rect.left) / rect.width) * VIRTUAL_W;
      const vy = ((ev.clientY - rect.top) / rect.height) * VIRTUAL_H;
      game.handleTap(vx, vy);
    },
    { passive: false },
  );

  // UI buttons
  btnStart.addEventListener('click', () => game.startRound());
  btnRetry.addEventListener('click', () => game.startRound());
  btnHome.addEventListener('click', () => {
    notifyExit();
    game.returnToTitle();
  });

  boostBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    game.activateBoost();
  });

  for (const btn of muteButtons) {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      sound.toggleMute();
      syncUi();
    });
  }

  // Keyboard shortcuts for desktop & hardware keyboard testing
  window.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.code === 'Space' || ev.code === 'Enter') {
      if (game.screen === 'title' || game.screen === 'gameover') {
        ev.preventDefault();
        game.startRound();
      } else if (game.screen === 'playing') {
        ev.preventDefault();
        game.activateBoost();
      }
    } else if (ev.code === 'KeyB' && game.screen === 'playing') {
      game.activateBoost();
    } else if (ev.code === 'KeyM') {
      sound.toggleMute();
      syncUi();
    }
  });

  // Expose deterministic handle on window.game
  window.game = {
    get state() {
      return game.getSnapshot();
    },
    sim(seconds: number) {
      game.sim(seconds);
      syncUi();
      renderer?.render(game);
    },
    pause() {
      game.pause();
    },
    resume() {
      game.resume();
    },
    start() {
      game.startRound();
      renderer?.render(game);
    },
    activateBoost() {
      const ok = game.activateBoost();
      renderer?.render(game);
      return ok;
    },
    tapAt(vx: number, vy: number) {
      const hit = game.handleTap(vx, vy);
      syncUi();
      renderer?.render(game);
      return hit;
    },
  };

  syncUi();

  // Main 60 FPS loop
  let lastTs = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;

    game.step(dt);

    // Keep jammed score static and boost timer smoothly refreshed in HUD
    if (game.screen === 'playing' && (game.isJammed() || game.boostTimeLeft > 0)) {
      if (now - lastHudSync > 70) {
        lastHudSync = now;
        syncUi();
      }
    }

    renderer?.render(game);
    requestAnimationFrame(loop);
  };

  renderer.render(game);
  requestAnimationFrame(loop);
}

bootstrap().catch((err) => {
  console.error('Post VVN boot error:', err);
});
