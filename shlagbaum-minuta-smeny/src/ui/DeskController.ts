import { loadState, saveState } from '@pillowfort/web-kit/platform';
import { AudioController } from '../audio';
import {
  drawSealCanvas,
  evaluateShiftRank,
  generateShiftRules,
  generateTravelerCase,
  SHIFT_DURATION_SECONDS,
} from '../data';
import { drawPortraitCanvas } from '../portraits';
import { CheckpointScene } from '../scenes/CheckpointScene';
import {
  GameStateSnapshot,
  SavedProgress,
  ScreenMode,
  ShiftRules,
  ShiftStats,
  TravelerCase,
  VehicleKind,
} from '../types';

const STORAGE_KEY = 'kpp07_progress_v1';
const MAGNIFY_ZOOM = 1.38;

export class DeskController {
  private scene: CheckpointScene;
  private audio: AudioController;

  private screen: ScreenMode = 'title';
  private paused = false;
  private rules: ShiftRules = generateShiftRules();
  private currentCase: TravelerCase | null = null;
  private caseCounter = 0;
  private lastPortraitIndex = -1;
  private lastVehicleKind: VehicleKind | null = null;
  private cctvTickAccum = 0;
  private cctvTick = 0;
  private timeRemaining = SHIFT_DURATION_SECONDS;
  private lastWholeSecond = SHIFT_DURATION_SECONDS;
  private awaitingDecision = false;
  private nextVehicleTimer = 0;

  private stats: ShiftStats = this.freshStats();
  private saved: SavedProgress = { bestScore: 0, shiftsCompleted: 0, bestProcessed: 0 };

  // Magnifier coordinates relative to pass-viewport
  private lensX = 0.65;
  private lensY = 0.55;
  private feedbackTimeout = 0;

  // DOM Elements
  private titleOverlay = document.getElementById('title-overlay')!;
  private titleBestEl = document.getElementById('title-best-score')!;
  private btnStartShift = document.getElementById('btn-start-shift') as HTMLButtonElement;

  private topHud = document.getElementById('top-hud')!;
  private hudTimerBox = document.getElementById('hud-timer-box')!;
  private hudTimerVal = document.getElementById('hud-timer-val')!;
  private hudScoreVal = document.getElementById('hud-score-val')!;
  private hudCountVal = document.getElementById('hud-count-val')!;
  private btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private feedbackBanner = document.getElementById('feedback-banner')!;

  private deskWrapper = document.getElementById('desk-wrapper')!;
  private ruleDateEl = document.getElementById('rule-date')!;
  private ruleCodeEl = document.getElementById('rule-code')!;
  private sealRefCanvas = document.getElementById('seal-ref-canvas') as HTMLCanvasElement;

  private cctvPortraitEl = document.getElementById('cctv-portrait') as HTMLCanvasElement;
  private cctvPlateEl = document.getElementById('cctv-plate')!;
  private cctvVehTypeEl = document.getElementById('cctv-veh-type')!;

  private passViewport = document.getElementById('pass-viewport')!;
  private passDocBase = document.getElementById('pass-doc-base')!;
  private magnifierLens = document.getElementById('magnifier-lens')!;
  private magnifierZoomContent = document.getElementById('magnifier-zoom-content')!;
  private passDecisionStamp = document.getElementById('pass-decision-stamp')!;
  private lensInstruction = document.getElementById('lens-instruction')!;
  private controlsKeyHint = document.getElementById('controls-key-hint')!;

  private btnApprove = document.getElementById('btn-approve') as HTMLButtonElement;
  private btnDeny = document.getElementById('btn-deny') as HTMLButtonElement;

  private reportOverlay = document.getElementById('report-overlay')!;
  private reportDateLine = document.getElementById('report-date-line')!;
  private repTotal = document.getElementById('rep-total')!;
  private repCorrect = document.getElementById('rep-correct')!;
  private repErrors = document.getElementById('rep-errors')!;
  private repAccuracy = document.getElementById('rep-accuracy')!;
  private repScore = document.getElementById('rep-score')!;
  private repErrorsLog = document.getElementById('rep-errors-log')!;
  private shiftFinalStamp = document.getElementById('shift-final-stamp')!;
  private btnNewShift = document.getElementById('btn-new-shift') as HTMLButtonElement;

  // Gamepad edge-trigger state
  private gpPrevApprove = false;
  private gpPrevDeny = false;

  constructor(scene: CheckpointScene, audio: AudioController) {
    this.scene = scene;
    this.audio = audio;

    this.scene.setCallbacks(
      () => this.onVehicleArrivedAtBarrier(),
      () => this.onVehicleClearedBarrier()
    );

    this.bindEvents();
    this.adaptTouchCopy();
    drawSealCanvas(this.sealRefCanvas, 'valid');
    this.hydrateSavedProgress();
    this.syncMuteButton();
  }

  private freshStats(): ShiftStats {
    return {
      processed: 0,
      correct: 0,
      mistakes: 0,
      streak: 0,
      bestStreak: 0,
      score: 0,
      mistakeLog: [],
    };
  }

  private async hydrateSavedProgress(): Promise<void> {
    this.saved = await loadState<SavedProgress>(STORAGE_KEY, {
      bestScore: 0,
      shiftsCompleted: 0,
      bestProcessed: 0,
    });
    this.updateTitleBest();
  }

  private updateTitleBest(): void {
    if (this.saved.bestScore > 0) {
      this.titleBestEl.textContent = `РЕКОРД СМЕНЫ: ${this.saved.bestScore} ОЧК. (АВТО: ${this.saved.bestProcessed})`;
    } else {
      this.titleBestEl.textContent = 'СМЕНА: 3 МИНУТЫ • БЕЗ ОШИБОК';
    }
  }

  private adaptTouchCopy(): void {
    const isCoarse = window.matchMedia?.('(pointer: coarse)').matches;
    if (isCoarse) {
      this.lensInstruction.innerHTML =
        'Водите пальцем с <strong class="pass-hint-accent">лупой</strong> по пропуску';
      this.controlsKeyHint.style.display = 'none';
    }
  }

  private bindEvents(): void {
    this.btnStartShift.addEventListener('click', () => {
      this.audio.unlockAndStartBgm();
      this.startShift();
    });

    this.btnNewShift.addEventListener('click', () => {
      this.audio.unlockAndStartBgm();
      this.startShift();
    });

    this.btnApprove.addEventListener('click', () => {
      this.audio.unlockAndStartBgm();
      this.decide(true);
    });

    this.btnDeny.addEventListener('click', () => {
      this.audio.unlockAndStartBgm();
      this.decide(false);
    });

    this.btnMute.addEventListener('click', () => {
      this.audio.toggleMute();
      this.syncMuteButton();
    });

    // Pointer / Touch Magnifying Glass ("Лупа") tracking
    const moveLensFromPointer = (clientX: number, clientY: number, isTouch: boolean) => {
      const rect = this.passViewport.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const offsetY = isTouch ? -24 : 0;
      const nx = Math.max(0.06, Math.min(0.94, (clientX - rect.left) / rect.width));
      const ny = Math.max(0.08, Math.min(0.92, (clientY + offsetY - rect.top) / rect.height));
      this.lensX = nx;
      this.lensY = ny;
      this.updateMagnifierVisual();
    };

    this.passViewport.addEventListener('pointermove', (ev) => {
      if (this.screen !== 'playing') return;
      moveLensFromPointer(ev.clientX, ev.clientY, ev.pointerType === 'touch');
    });

    this.passViewport.addEventListener('pointerdown', (ev) => {
      if (this.screen !== 'playing') return;
      this.audio.unlockAndStartBgm();
      moveLensFromPointer(ev.clientX, ev.clientY, ev.pointerType === 'touch');
      this.audio.playLens();
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (ev) => {
      if (this.screen === 'title' && (ev.code === 'Space' || ev.code === 'Enter')) {
        ev.preventDefault();
        this.audio.unlockAndStartBgm();
        this.startShift();
        return;
      }
      if (this.screen === 'gameover' && (ev.code === 'KeyR' || ev.code === 'Enter' || ev.code === 'Space')) {
        ev.preventDefault();
        this.audio.unlockAndStartBgm();
        this.startShift();
        return;
      }
      if (this.screen !== 'playing' || this.paused) return;

      if (ev.code === 'KeyA' || ev.code === 'ArrowLeft' || ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        this.decide(true);
      } else if (ev.code === 'KeyD' || ev.code === 'ArrowRight' || ev.code === 'Backspace') {
        ev.preventDefault();
        this.decide(false);
      } else if (ev.code === 'KeyM') {
        this.audio.toggleMute();
        this.syncMuteButton();
      }
    });

    window.addEventListener('resize', () => {
      if (this.screen === 'playing') {
        this.updateMagnifierVisual();
      }
    });
  }

  private syncMuteButton(): void {
    this.btnMute.textContent = this.audio.isMuted() ? 'ТИХО' : 'ЗВУК';
  }

  public startShift(): void {
    this.screen = 'playing';
    this.paused = false;
    this.rules = generateShiftRules();
    this.stats = this.freshStats();
    this.caseCounter = 0;
    this.lastVehicleKind = null;
    this.timeRemaining = SHIFT_DURATION_SECONDS;
    this.lastWholeSecond = SHIFT_DURATION_SECONDS;
    this.awaitingDecision = false;
    this.nextVehicleTimer = 0;
    this.currentCase = null;

    this.titleOverlay.classList.add('hidden');
    this.reportOverlay.classList.add('hidden');
    this.topHud.classList.remove('hidden');
    this.deskWrapper.classList.remove('hidden');
    this.feedbackBanner.classList.remove('show', 'ok', 'err');

    this.ruleDateEl.textContent = this.rules.dateStr;
    this.ruleCodeEl.textContent = this.rules.entryCode;
    drawSealCanvas(this.sealRefCanvas, 'valid');

    this.scene.setDeskVisible(true);
    this.updateHud();
    this.spawnNextTraveler();
  }

  private spawnNextTraveler(): void {
    if (this.screen !== 'playing') return;
    this.caseCounter += 1;
    this.currentCase = generateTravelerCase(
      this.caseCounter,
      this.rules,
      this.lastPortraitIndex,
      this.lastVehicleKind
    );
    this.lastPortraitIndex = this.currentCase.actualPortraitIndex;
    this.lastVehicleKind = this.currentCase.vehicleKind;
    this.awaitingDecision = true;

    this.btnApprove.disabled = false;
    this.btnDeny.disabled = false;

    this.passViewport.classList.remove('slide-out-left', 'slide-out-right', 'slide-in');
    void this.passViewport.offsetWidth;
    this.passViewport.classList.add('slide-in');

    this.passDecisionStamp.classList.remove('stamped', 'approve', 'deny');

    this.renderCurrentCase(this.currentCase);
    this.scene.spawnVehicle(this.currentCase.vehicleKind);
    this.audio.playPaper();

    // Reset lens to center-right so player immediately sees the spotlight effect
    this.lensX = 0.68;
    this.lensY = 0.56;
    this.updateMagnifierVisual();
  }

  private onVehicleArrivedAtBarrier(): void {
    // Vehicle has braked at the barrier; player can already inspect & decide immediately
  }

  private onVehicleClearedBarrier(): void {
    if (this.screen === 'playing' && !this.awaitingDecision && this.nextVehicleTimer <= 0) {
      this.spawnNextTraveler();
    }
  }

  private renderCurrentCase(c: TravelerCase): void {
    const portraitsImg = this.scene.getPortraitsImage();

    // 1. Update CCTV booth monitor with ACTUAL driver portrait & ACTUAL vehicle plate
    drawPortraitCanvas(this.cctvPortraitEl, portraitsImg, c.actualPortraitIndex, 'cctv', this.cctvTick);
    this.cctvPlateEl.textContent = c.actualPlate;
    this.cctvVehTypeEl.textContent = c.vehicleLabel;

    // 2. Render pass / driver's license document into BOTH base layer and 1.38x magnified layer
    const docHtml = `
      <div class="doc-header">
        <span class="doc-org">ПРОПУСК • ПРАВА ВОДИТЕЛЯ</span>
        <span class="doc-serial">${c.serialNumber}</span>
      </div>
      <div class="doc-body">
        <canvas class="doc-photo-frame" data-photo="1" width="128" height="148"></canvas>
        <div class="doc-fields">
          <div class="doc-field">
            <div class="doc-field-lbl">Водитель</div>
            <div class="doc-field-val">${c.driverName}</div>
          </div>
          <div class="doc-field">
            <div class="doc-field-lbl">Гос. номер</div>
            <div class="doc-field-val mono">${c.docPlate}</div>
          </div>
          <div class="doc-field" style="display:flex; justify-content:space-between; gap:6px;">
            <div>
              <div class="doc-field-lbl">Код</div>
              <div class="doc-field-val mono micro-detail">${c.entryCode}</div>
            </div>
            <div style="text-align:right;">
              <div class="doc-field-lbl">Годен до</div>
              <div class="doc-field-val mono micro-detail">${c.expiryDateStr}</div>
            </div>
          </div>
        </div>
        <div class="doc-seal-col">
          <canvas class="doc-seal-canvas micro-detail" width="96" height="96"></canvas>
          <span class="doc-seal-caption">ПЕЧАТЬ</span>
        </div>
      </div>
      <div class="doc-footer">
        <span>Тип ТС: <strong>${c.vehicleLabel}</strong></span>
        <span class="micro-detail">СЛУЖБА КОНТРОЛЯ</span>
      </div>
    `;

    this.passDocBase.innerHTML = docHtml;
    this.magnifierZoomContent.innerHTML = docHtml;

    const layers = [this.passDocBase, this.magnifierZoomContent];
    for (const layer of layers) {
      const photoCanvas = layer.querySelector('canvas[data-photo="1"]') as HTMLCanvasElement | null;
      if (photoCanvas) {
        drawPortraitCanvas(photoCanvas, portraitsImg, c.docPortraitIndex, 'doc');
      }
      const sealCanvas = layer.querySelector('canvas.doc-seal-canvas') as HTMLCanvasElement | null;
      if (sealCanvas) {
        drawSealCanvas(sealCanvas, c.sealVariant);
      }
    }
  }

  private updateMagnifierVisual(): void {
    const rect = this.passViewport.getBoundingClientRect();
    const w = rect.width || 460;
    const h = rect.height || 210;
    const px = this.lensX * w;
    const py = this.lensY * h;

    const lensSize = this.magnifierLens.offsetWidth || 124;
    const halfLens = lensSize / 2;

    this.magnifierLens.style.left = `${px}px`;
    this.magnifierLens.style.top = `${py}px`;

    // Match zoomed document dimensions to base document and align point (px, py) to lens center
    this.magnifierZoomContent.style.width = `${w}px`;
    this.magnifierZoomContent.style.height = `${h}px`;
    const tx = halfLens - px * MAGNIFY_ZOOM;
    const ty = halfLens - py * MAGNIFY_ZOOM;
    this.magnifierZoomContent.style.transform = `translate(${tx}px, ${ty}px) scale(${MAGNIFY_ZOOM})`;
  }

  public decide(approve: boolean): void {
    if (this.screen !== 'playing' || !this.awaitingDecision || !this.currentCase) return;

    this.awaitingDecision = false;
    this.btnApprove.disabled = true;
    this.btnDeny.disabled = true;

    const c = this.currentCase;
    const shouldApprove = c.violation === 'none';
    const isCorrect = approve === shouldApprove;

    this.stats.processed += 1;

    // Stamp animation on pass
    this.passDecisionStamp.textContent = approve ? 'ПРОПУСК' : 'ОТКАЗ';
    this.passDecisionStamp.classList.remove('approve', 'deny');
    this.passDecisionStamp.classList.add(approve ? 'approve' : 'deny', 'stamped');
    this.audio.playStamp();

    if (approve) {
      this.scene.approveVehicle();
      this.audio.playBarrier();
    } else {
      this.scene.denyVehicle(!isCorrect);
      this.audio.playDeny();
    }

    if (isCorrect) {
      this.stats.correct += 1;
      this.stats.streak += 1;
      if (this.stats.streak > this.stats.bestStreak) {
        this.stats.bestStreak = this.stats.streak;
      }
      const bonus = Math.min(50, (this.stats.streak - 1) * 10);
      this.stats.score += 100 + bonus;
      this.audio.playApprove();
      const msg = approve
        ? `ВЕРНО: ПРОПУЩЕН (+${100 + bonus})`
        : `ВЕРНО: ${c.violationReasonRu.toUpperCase()} (+${100 + bonus})`;
      this.showFeedback(msg, true);
      navigator.vibrate?.(12);
    } else {
      this.stats.mistakes += 1;
      this.stats.streak = 0;
      this.stats.score = Math.max(0, this.stats.score - 50);
      this.audio.playError();
      this.scene.triggerErrorFlash();
      const errText = approve
        ? `ОШИБКА: ПРОПУЩЕН НАРУШИТЕЛЬ (${c.violationReasonRu})`
        : 'ОШИБКА: ОТКАЗАНО ЧИСТОМУ ПРОПУСКУ';
      this.stats.mistakeLog.push({
        caseNumber: c.id,
        plate: c.actualPlate,
        detail: approve ? c.violationReasonRu : 'Чистый пропуск отклонён',
      });
      this.showFeedback(errText, false);
      navigator.vibrate?.([35, 30, 35]);
    }

    this.updateHud();

    // Slide pass off the desk quickly and queue next vehicle (~0.48s for snappy 1-minute pace)
    this.passViewport.classList.add(approve ? 'slide-out-right' : 'slide-out-left');
    this.nextVehicleTimer = 0.48;
  }

  private showFeedback(text: string, ok: boolean): void {
    this.feedbackBanner.textContent = text;
    this.feedbackBanner.classList.remove('ok', 'err', 'show');
    void this.feedbackBanner.offsetWidth;
    this.feedbackBanner.classList.add(ok ? 'ok' : 'err', 'show');
    this.feedbackTimeout = 1.45;
  }

  private formatTimer(totalSeconds: number): string {
    const mins = Math.floor(totalSeconds / 60);
    const rem = totalSeconds % 60;
    return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
  }

  private updateHud(): void {
    const secs = Math.max(0, Math.ceil(this.timeRemaining));
    this.hudTimerVal.textContent = this.formatTimer(secs);
    if (secs <= 15 && secs > 0) {
      this.hudTimerBox.classList.add('urgent');
    } else {
      this.hudTimerBox.classList.remove('urgent');
    }
    this.hudScoreVal.textContent = `${this.stats.score}`;
    this.hudCountVal.textContent = `${this.stats.processed}`;
  }

  public step(dt: number): void {
    if (this.paused) return;

    this.pollGamepad(dt);

    if (this.feedbackTimeout > 0) {
      this.feedbackTimeout -= dt;
      if (this.feedbackTimeout <= 0) {
        this.feedbackBanner.classList.remove('show');
      }
    }

    if (this.screen !== 'playing') return;

    // Subtle live CCTV surveillance grain & blinking REC indicator (~2.6 Hz)
    if (this.currentCase) {
      this.cctvTickAccum += dt;
      if (this.cctvTickAccum >= 0.38) {
        this.cctvTickAccum -= 0.38;
        this.cctvTick += 1;
        drawPortraitCanvas(
          this.cctvPortraitEl,
          this.scene.getPortraitsImage(),
          this.currentCase.actualPortraitIndex,
          'cctv',
          this.cctvTick
        );
      }
    }

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    const wholeSec = Math.ceil(this.timeRemaining);
    if (wholeSec !== this.lastWholeSecond) {
      this.lastWholeSecond = wholeSec;
      this.updateHud();
      if (wholeSec <= 10 && wholeSec > 0) {
        this.audio.playTick();
      }
    }

    if (this.timeRemaining <= 0) {
      this.finishShift();
      return;
    }

    if (this.nextVehicleTimer > 0) {
      this.nextVehicleTimer -= dt;
      if (this.nextVehicleTimer <= 0 && !this.awaitingDecision) {
        this.spawnNextTraveler();
      }
    }
  }

  private pollGamepad(dt: number): void {
    const pads = navigator.getGamepads?.();
    if (!pads) return;
    const gp = pads[0];
    if (!gp) return;

    // Left stick moves magnifying glass
    if (this.screen === 'playing') {
      const ax = Math.abs(gp.axes[0] || 0) > 0.2 ? gp.axes[0] : 0;
      const ay = Math.abs(gp.axes[1] || 0) > 0.2 ? gp.axes[1] : 0;
      if (ax !== 0 || ay !== 0) {
        this.lensX = Math.max(0.06, Math.min(0.94, this.lensX + ax * dt * 0.9));
        this.lensY = Math.max(0.08, Math.min(0.92, this.lensY + ay * dt * 0.9));
        this.updateMagnifierVisual();
      }
    }

    const approvePressed = Boolean(gp.buttons[0]?.pressed || gp.buttons[7]?.pressed);
    const denyPressed = Boolean(gp.buttons[1]?.pressed || gp.buttons[6]?.pressed);

    if (approvePressed && !this.gpPrevApprove) {
      if (this.screen === 'title' || this.screen === 'gameover') {
        this.audio.unlockAndStartBgm();
        this.startShift();
      } else if (this.screen === 'playing') {
        this.decide(true);
      }
    }
    if (denyPressed && !this.gpPrevDeny && this.screen === 'playing') {
      this.decide(false);
    }

    this.gpPrevApprove = approvePressed;
    this.gpPrevDeny = denyPressed;
  }

  private finishShift(): void {
    this.screen = 'gameover';
    this.awaitingDecision = false;
    this.btnApprove.disabled = true;
    this.btnDeny.disabled = true;
    this.hudTimerBox.classList.remove('urgent');
    this.feedbackBanner.classList.remove('show');
    this.audio.playShiftEnd();

    // Update persistent high score
    const isNewBest = this.stats.score > this.saved.bestScore;
    if (isNewBest) {
      this.saved.bestScore = this.stats.score;
    }
    if (this.stats.processed > this.saved.bestProcessed) {
      this.saved.bestProcessed = this.stats.processed;
    }
    this.saved.shiftsCompleted += 1;
    void saveState(STORAGE_KEY, this.saved);
    this.updateTitleBest();

    // Populate end-of-shift report dossier
    const accuracy =
      this.stats.processed > 0
        ? Math.round((this.stats.correct / this.stats.processed) * 100)
        : 0;

    this.reportDateLine.textContent = `Пост ${this.rules.postName} • Смена ${this.rules.dateStr}`;
    this.repTotal.textContent = `${this.stats.processed}`;
    this.repCorrect.textContent = `${this.stats.correct}`;
    this.repErrors.textContent = `${this.stats.mistakes}`;
    this.repAccuracy.textContent = `${accuracy}%`;
    this.repScore.textContent = `${this.stats.score} / ${this.saved.bestScore}`;

    if (this.stats.mistakeLog.length === 0) {
      this.repErrorsLog.textContent =
        this.stats.processed > 0
          ? 'Нарушений за смену не зафиксировано. Отличная бдительность!'
          : 'Ни одной машины не проверено за смену.';
    } else {
      this.repErrorsLog.innerHTML = this.stats.mistakeLog
        .map((m) => `<div>• Авто #${m.caseNumber} (${m.plate}): ${m.detail}</div>`)
        .join('');
    }

    const { rank, cssClass } = evaluateShiftRank(this.stats);
    this.shiftFinalStamp.textContent = rank;
    this.shiftFinalStamp.className = `shift-final-stamp ${cssClass}`;

    this.reportOverlay.classList.remove('hidden');

    // Slam physical shift stamp after a short dramatic beat
    window.setTimeout(() => {
      if (this.screen === 'gameover') {
        this.shiftFinalStamp.classList.add('slammed');
        this.audio.playStamp();
      }
    }, 220);
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  public getStateSnapshot(): GameStateSnapshot {
    return {
      screen: this.screen,
      score: this.stats.score,
      lives: Math.max(0, 3 - this.stats.mistakes),
      timeRemaining: Number(this.timeRemaining.toFixed(2)),
      processed: this.stats.processed,
      correct: this.stats.correct,
      mistakes: this.stats.mistakes,
      streak: this.stats.streak,
      currentCaseViolation: this.currentCase ? this.currentCase.violation : null,
      vehicleKind: this.currentCase ? this.currentCase.vehicleKind : null,
      barrierOpen: this.scene.isBarrierOpen(),
      player: { x: Math.round(this.lensX * 100), y: Math.round(this.lensY * 100) },
    };
  }
}
