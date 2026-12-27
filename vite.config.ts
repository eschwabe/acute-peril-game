import { defineConfig } from 'vite';

// Relative base so the built game works from any folder on a website.
export default defineConfig({
  base: './',
  define: {
    // Whether the site that serves the game also collects its stats. Cloudflare
    // sets WORKERS_CI when it builds the game for the Worker in server/.
    'import.meta.env.VITE_STATS': JSON.stringify(
      process.env.VITE_STATS || process.env.WORKERS_CI || '',
    ),
  },
});
