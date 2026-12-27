import { createAudio, AudioManager } from '@pillowfort/web-kit/audio';

const TRACKS: Record<string, string> = {
  bgm: 'assets/audio/bgm_checkpoint.mp3',
  paper: 'assets/audio/sfx_paper.wav',
  stamp: 'assets/audio/sfx_stamp.wav',
  barrier: 'assets/audio/sfx_barrier.wav',
  approve: 'assets/audio/sfx_approve.wav',
  deny: 'assets/audio/sfx_deny.wav',
  error: 'assets/audio/sfx_error.wav',
  tick: 'assets/audio/sfx_tick.wav',
  lens: 'assets/audio/sfx_lens.wav',
  shift_end: 'assets/audio/sfx_shift_end.wav',
};

export class AudioController {
  private mgr: AudioManager;
  private loaded = false;
  private bgmPlaying = false;

  constructor() {
    this.mgr = createAudio({
      bgmVolume: 0.38,
      sfxVolume: 0.78,
      muteStorageKey: 'kpp07_muted',
      defaultSfxMinGapMs: 45,
    });
  }

  public async preload(): Promise<void> {
    if (this.loaded) return;
    await this.mgr.load(TRACKS);
    this.loaded = true;
  }

  public unlockAndStartBgm(): void {
    this.mgr.unlock();
    if (!this.bgmPlaying) {
      this.bgmPlaying = true;
      this.mgr.playBgm('bgm', { loop: true, volume: 0.42, fadeMs: 600 });
    }
  }

  public toggleMute(): boolean {
    this.mgr.unlock();
    const muted = this.mgr.toggleMute();
    return muted;
  }

  public isMuted(): boolean {
    return this.mgr.isMuted();
  }

  public playPaper(): void {
    this.mgr.playSfx('paper', { volume: 0.65, jitter: 0.08 });
  }

  public playStamp(): void {
    this.mgr.playSfx('stamp', { volume: 0.9, jitter: 0.05 });
  }

  public playBarrier(): void {
    this.mgr.playSfx('barrier', { volume: 0.72, jitter: 0.04 });
  }

  public playApprove(): void {
    this.mgr.playSfx('approve', { volume: 0.55 });
  }

  public playDeny(): void {
    this.mgr.playSfx('deny', { volume: 0.65 });
  }

  public playError(): void {
    this.mgr.playSfx('error', { volume: 0.8 });
  }

  public playTick(): void {
    this.mgr.playSfx('tick', { volume: 0.62, minGapMs: 120 });
  }

  public playLens(): void {
    this.mgr.playSfx('lens', { volume: 0.35, jitter: 0.12, minGapMs: 90 });
  }

  public playShiftEnd(): void {
    this.mgr.playSfx('shift_end', { volume: 0.85 });
  }
}
