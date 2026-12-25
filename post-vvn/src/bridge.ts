export function notifyRoundComplete(score: number, interceptedCount: number): void {
  try {
    window.AndroidBridge?.onRoundComplete?.(score, interceptedCount);
  } catch {
    // Ignore bridge errors in standard browsers
  }
}

export function notifyExit(): void {
  try {
    window.AndroidBridge?.onExit?.();
  } catch {
    // Ignore bridge errors in standard browsers
  }
}
