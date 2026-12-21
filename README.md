# Acute Peril

A neon twin-stick arena shooter for the browser. You are a triangle. Everything
else wants you gone.

Built with [PixiJS](https://pixijs.com), TypeScript, and Vite. Every shape is
drawn in code, so there are no image assets.

## Play locally

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Controls

- **W A S D** (or arrow keys): move
- **Mouse**: aim
- **Hold left click**: fire
- **Space** or **right click**: bomb
- **P** or **Esc**: pause
- **M**: mute

## Build for the web

```sh
npm run build
```

This writes a static site to `dist/`. Upload the contents of that folder to
any web host or any subfolder of your website; paths are relative, so it
works anywhere. `npm run preview` serves the build locally to check it.

## Docs

- [Plan](docs/PLAN.md): the four-step roadmap.
- [Game design](docs/DESIGN.md): controls, enemies, scoring, and style.

## License

[MIT](LICENSE)
