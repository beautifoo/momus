# Momus

A Chrome extension that detects likely AI-generated text on X, Reddit, and YouTube using heuristic patterns and detection-based highlighting.

## Features

- Scans posts on X, and comments on Reddit and on YouTube video pages
- Highlights content using detection levels: `low`, `medium`, `high`
- Shows an inline badge, and shades the text (you can turn off the shading for each level)
- Supports persistent settings via an options page
- Built with TypeScript and bundled for Chrome MV3

## Technology

- Bun
- TypeScript
- Biome
- Lefthook
- Commitlint

## Setup

```bash
bun install
```

## Development

Type-check the source:

```bash
bun run typecheck
```

Run Biome linting:

```bash
bun run lint
```

Format with Biome:

```bash
bun run format:write
```

Build the extension:

```bash
bun run build
```

Install git hooks (once per clone):

```bash
bun run hooks:install
```

## Commit conventions

- Commit messages are validated with Commitlint (Conventional Commits).
- Example: `feat: add youtube severity scoring`

## Load the extension in Chrome

1. Open `chrome://extensions`
2. Enable `Developer mode`
3. Click `Load unpacked`
4. Select `dist/chrome`

## Project structure

- `src/content.ts` — content script with detection logic and DOM injection
- `src/background.ts` — service worker for settings/context menu integration
- `src/options.ts` — options page script
- `src/options.html` — options page UI
- `src/styles.css` — badge and highlight styles
- `scripts/build.ts` — Bun-native build script for bundling and asset copy
- `src/manifest.chrome.json` — Chrome MV3 manifest

## Notes

- The project uses Bun as the package manager, but output is standard JavaScript for Chrome extension packaging.
- The extension is currently targeted at Chrome; build outputs are placed in `dist/chrome`.
