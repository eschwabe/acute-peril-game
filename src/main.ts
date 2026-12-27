import { Application } from 'pixi.js';
import { COLORS } from './config';
import { Game } from './game';
import { Together } from './together';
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
  // Co-op is still a connection test, so only a URL leads to it.
  const query = new URLSearchParams(location.search);
  if (query.has('together') || query.has('room')) new Together(app, query.get('room') ?? '');
  else new Game(app);
}

boot();
