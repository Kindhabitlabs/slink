/** Keep the screen on. Fails silently where unsupported or refused. */
let sentinel: { release(): Promise<void> } | null = null;
let wanted = false;

async function acquire(): Promise<void> {
  try {
    const wl = (navigator as any).wakeLock;
    if (wl) sentinel = await wl.request('screen');
  } catch {
    sentinel = null;
  }
}

export function requestWakeLock(): void {
  wanted = true;
  void acquire();
}

document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') void acquire();
});
