import { Application } from 'pixi.js';
import { COLORS } from './config';
import { Game } from './game';

async function boot(): Promise<void> {
  const app = new Application();
  await app.init({
    background: COLORS.background,
    resizeTo: window,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio || 1,
  });
  document.body.appendChild(app.canvas);
  new Game(app);
}

boot();
