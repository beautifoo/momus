# Momus

A Chrome and Firefox extension that detects likely AI-generated text on X, Reddit, and YouTube using heuristic patterns and detection-based highlighting.

## Features

- Scans posts on X, and comments on Reddit and on YouTube video pages
- Highlights content using detection levels: `low`, `medium`, `high`
- Shows an inline badge, and shades the text (you can turn off the shading for each level)
- Supports persistent settings via an options page
- Built with TypeScript and bundled for Manifest V3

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

## Load the extension in Firefox

1. Open `about:debugging#/runtime/this-firefox`
2. Click `Load Temporary Add-on…`
3. Select `dist/chrome/manifest.json`

Firefox removes a temporary add-on when it closes.

## Project structure

- `src/content.ts` — content script with detection logic and DOM injection
- `src/background.ts` — background script for settings/context menu integration
- `src/options.ts` — options page script
- `src/options.html` — options page UI
- `src/styles.css` — badge and highlight styles
- `src/icons` — extension icons
- `scripts/build.ts` — Bun-native build script for bundling and asset copy
- `src/manifest.chrome.json` — MV3 manifest for Chrome and Firefox

## Notes

- The project uses Bun as the package manager, but output is standard JavaScript for extension packaging.
- Chrome (121 or later) and Firefox (140 or later) use the same build, which is placed in `dist/chrome`.
- The icon shows Momus, from Vincenzo Cartari, *Le vere e nove imagini de gli dei delli antichi* (Padua, 1615). Biblioteca Nazionale Centrale di Roma copy, digitized by Google, via Internet Archive (`bub_gb_Hoi_2urekcAC`), Public Domain Mark 1.0.
- The build includes [`webextension-polyfill`](https://github.com/mozilla/webextension-polyfill) by Mozilla, under the Mozilla Public License 2.0.

## License

Copyright (c) 2026 Lorenzo Pieri

Momus is under the [Mozilla Public License 2.0](LICENSE).
