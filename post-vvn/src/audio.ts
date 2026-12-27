import { createAudio, type AudioManager } from '@pillowfort/web-kit/audio';
import type { DroneType } from './types';
import { loadMutedSync, saveMuted } from './storage';

export class SoundSystem {
  private audio: AudioManager;
  private bgmLoaded = false;
  private bgmStarted = false;

  constructor() {
    const initialMuted = loadMutedSync();
    this.audio = createAudio({
      bgmVolume: 0.34,
      sfxVolume: 0.55,
      muted: initialMuted,
      muteStorageKey: 'post_vvn_audio_muted',
      defaultSfxMinGapMs: 35,
    });
  }

  public async preload(): Promise<void> {
    try {
      const res = await this.audio.load({
        bgm: 'assets/audio/bgm_twilight.mp3',
      });
      this.bgmLoaded = res.loaded.includes('bgm');
    } catch {
      this.bgmLoaded = false;
    }
  }

  public unlockAndStartBgm(): void {
    this.audio.unlock();
    if (this.bgmLoaded && !this.bgmStarted) {
      this.bgmStarted = true;
      this.audio.playBgm('bgm', { loop: true, volume: 0.32, fadeMs: 400 });
    }
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    saveMuted(muted);
    if (!muted && this.bgmLoaded && !this.bgmStarted) {
      this.bgmStarted = true;
      this.audio.playBgm('bgm', { loop: true, volume: 0.32, fadeMs: 250 });
    }
    return muted;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  private playNoise(duration: number, volume: number, highpassHz = 1200, delay = 0): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest) return;

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(highpassHz, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  public playIntercept(type: DroneType, boosted: boolean): void {
    const pitchMult = boosted ? 1.18 : 1.0;
    if (type === 'standard') {
      this.playTone(540 * pitchMult, 880 * pitchMult, 0.085, 'square', 0.24);
      this.playNoise(0.06, 0.14, 1800, 0.01);
    } else if (type === 'recon') {
      this.playTone(660 * pitchMult, 1120 * pitchMult, 0.08, 'square', 0.24);
      this.playTone(990 * pitchMult, 1320 * pitchMult, 0.07, 'triangle', 0.22, 0.05);
      this.playNoise(0.06, 0.14, 2100, 0.01);
    } else if (type === 'stealth') {
      this.playTone(880 * pitchMult, 1480 * pitchMult, 0.07, 'square', 0.22);
      this.playTone(1320 * pitchMult, 1760 * pitchMult, 0.09, 'square', 0.2, 0.055);
      this.playNoise(0.07, 0.15, 2600, 0.01);
    } else {
      // Jammer cleared!
      this.playNoise(0.11, 0.18, 900);
      this.playTone(440, 880, 0.09, 'sawtooth', 0.22, 0.02);
      this.playTone(880, 1320, 0.12, 'square', 0.22, 0.09);
    }
  }

  public playShotgunShot(): void {
    // Crisp 16-bit shotgun report: punchy low thump + filtered noise crack
    this.playTone(155, 48, 0.095, 'triangle', 0.24);
    this.playNoise(0.11, 0.22, 650, 0);
    this.playNoise(0.055, 0.12, 2200, 0.008);
  }

  public playMissTap(): void {
    this.playTone(210, 140, 0.05, 'triangle', 0.09);
  }

  public playEscape(): void {
    this.playTone(320, 190, 0.13, 'sawtooth', 0.24);
    this.playTone(230, 130, 0.15, 'sawtooth', 0.22, 0.12);
  }

  public playBoostActivate(): void {
    this.playTone(523, 659, 0.07, 'square', 0.22, 0);
    this.playTone(659, 784, 0.07, 'square', 0.22, 0.06);
    this.playTone(784, 1046, 0.14, 'square', 0.24, 0.12);
  }

  public playJammerAlert(): void {
    this.playNoise(0.14, 0.16, 1500);
    this.playTone(190, 160, 0.12, 'sawtooth', 0.16, 0.02);
  }

  public playRoundEnd(isRecord: boolean, lostLives: boolean): void {
    if (isRecord) {
      this.playTone(523, 523, 0.09, 'square', 0.22, 0);
      this.playTone(659, 659, 0.09, 'square', 0.22, 0.1);
      this.playTone(784, 784, 0.09, 'square', 0.22, 0.2);
      this.playTone(1046, 1046, 0.24, 'square', 0.24, 0.3);
    } else if (lostLives) {
      this.playTone(330, 260, 0.14, 'sawtooth', 0.22, 0);
      this.playTone(240, 160, 0.24, 'sawtooth', 0.22, 0.15);
    } else {
      this.playTone(440, 440, 0.09, 'square', 0.2, 0);
      this.playTone(554, 554, 0.09, 'square', 0.2, 0.1);
      this.playTone(659, 659, 0.18, 'square', 0.2, 0.2);
    }
  }

  public playButton(): void {
    this.playTone(620, 780, 0.055, 'square', 0.16);
  }
}
