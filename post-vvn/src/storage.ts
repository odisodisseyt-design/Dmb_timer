import { loadState, saveState } from '@pillowfort/web-kit/platform';

const HIGH_SCORE_KEY = 'post_vvn_high_score';
const MUTED_KEY = 'post_vvn_muted';

function readLocalNumber(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalString(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore sandboxed iframe SecurityError
  }
}

export async function loadBestScore(): Promise<number> {
  const local = readLocalNumber(HIGH_SCORE_KEY, 0);
  try {
    const remote = await loadState<number>(HIGH_SCORE_KEY, local);
    const validRemote = Number.isFinite(remote) && remote >= 0 ? Math.floor(remote) : 0;
    const best = Math.max(local, validRemote);
    writeLocalString(HIGH_SCORE_KEY, String(best));
    return best;
  } catch {
    return local;
  }
}

export async function saveBestScore(score: number): Promise<void> {
  const clean = Math.max(0, Math.floor(score));
  writeLocalString(HIGH_SCORE_KEY, String(clean));
  try {
    await saveState(HIGH_SCORE_KEY, clean);
  } catch {
    // Local storage already written
  }
}

export function loadMutedSync(): boolean {
  try {
    return window.localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean): void {
  writeLocalString(MUTED_KEY, muted ? '1' : '0');
  saveState(MUTED_KEY, muted).catch(() => {});
}
