import { Application } from 'pixi.js';
import { COLORS } from './config';
import { Game } from './game';
import { blockBrowserGestures } from './viewport';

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
  new Game(app, new URLSearchParams(location.search).get('room') ?? '');
}

boot();
