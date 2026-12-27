import { Application } from 'pixi.js';
import { COLORS } from './game/config';
import { App } from './app';
import { blockBrowserGestures } from './input/viewport';

async function boot(): Promise<void> {
  blockBrowserGestures();
  const app = new Application();
  await app.init({
    background: COLORS.background,
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    // Phones often report 3x; 2x looks the same there and keeps the bloom cheap.
    resolution: Math.min(window.devicePixelRatio || 1, 2),
  });
  document.body.appendChild(app.canvas);
  // A link from a friend leads straight into their room.
  new App(app, new URLSearchParams(location.search).get('room') ?? '');
}

/** Say so when the game can't start, as when the browser has no WebGL. */
function showProblem(error: unknown): void {
  console.error(error);
  const note = document.createElement('p');
  note.textContent = "Acute Peril couldn't start. It needs a browser with WebGL turned on.";
  note.style.cssText = 'margin: 0; padding: 24px; color: #fff; font: 16px/1.5 monospace';
  document.body.replaceChildren(note);
}

boot().catch(showProblem);
