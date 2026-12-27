// Page-level setup for phones: block browser gestures that fight the game,
// and read the safe-area insets (notch, home indicator) set by the browser.

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

let probe: HTMLDivElement | null = null;

/** Current safe-area insets in CSS pixels (all zero on desktop). */
export function safeArea(): Insets {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) ' +
      'env(safe-area-inset-bottom) env(safe-area-inset-left);';
    document.body.appendChild(probe);
  }
  const s = getComputedStyle(probe);
  return {
    top: parseFloat(s.paddingTop) || 0,
    right: parseFloat(s.paddingRight) || 0,
    bottom: parseFloat(s.paddingBottom) || 0,
    left: parseFloat(s.paddingLeft) || 0,
  };
}

let awake = false;
let wakeLock: WakeLockSentinel | null = null;

async function lockScreen(): Promise<void> {
  if (!awake || wakeLock || document.hidden || !('wakeLock' in navigator)) return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    // Browsers drop it whenever the page is hidden.
    lock.addEventListener('release', () => (wakeLock = null));
    wakeLock = lock;
    if (!awake) void lock.release();
  } catch {
    // Not allowed, as on low battery. The screen just dims as usual.
  }
}
document.addEventListener('visibilitychange', () => void lockScreen());

/** Keep the screen from locking by itself. Browsers only allow it on https pages. */
export function keepAwake(on: boolean): void {
  awake = on;
  if (on) void lockScreen();
  else void wakeLock?.release();
}

/**
 * Stop page scrolling, pinch and double-tap zoom, and long-press menus. CSS
 * `touch-action: none` covers most browsers; iOS Safari also needs these.
 */
export function blockBrowserGestures(): void {
  const stop = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };
  const opts = { passive: false } as const;
  document.addEventListener('touchmove', stop, opts);
  // Older iOS pinch-zoom gesture events.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, stop, opts);
  }
  document.addEventListener('dblclick', stop, opts);
  document.addEventListener('contextmenu', stop);
  document.addEventListener('selectstart', stop);
}
