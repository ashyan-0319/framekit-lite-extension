# Contributing to Framekit Lite

Read [LICENSE](LICENSE) and [third-party notices](docs/THIRD-PARTY.md). Please discuss a change before starting a large integration. Use synthetic examples and submit only material you have permission to contribute.

## Run locally

Use Node.js 22.12 or newer, npm and Python 3.9+ with zlib. Build from a clean checkout.

```sh
npm ci
npm test
npm run build
```

Open chrome://extensions/ in a separate test profile, enable Developer mode and load dist/Framekit-Lite. Allow file URLs in that test profile to try examples/playground.html. Rebuild and reload the extension after source changes.

| Area | Where to start |
| --- | --- |
| [UI conventions](docs/design.md) and color roles | src/lite/theme.js, panel.css, test-theme.mjs |
| Action and page connection | src/lite/worker.js, panel.js, pick.js |
| Layout and selection export | src/lite/layout.js, geometry.js, selection-export.js |
| Spacing and text editing | src/lite/ruler.js, text.js |
| Color picker and palette | src/lite/colors.js, palette.js, examples/palette.json |
| Drafts, change notes and screenshots | src/lite/drafts.js, handoff.js, capture.js |
| HTML round-trip | src/source.js, src/sheet.js |
| Build and ZIP allowlist | build.mjs, package-release.py |

## Test the browser

The tests use a disposable Chromium profile, a generated local file and an HTTP loopback server. Run the following after building. Playwright is a test-only install. No user profile is needed.

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
npm run test:browser
```

Set FRAMEKIT_HTTPS=1 to additionally open example.com. The suite prints the temporary screenshot folder. Do not commit the folder. To test the finished ZIP, extract it and point FRAMEKIT_EXTENSION at the extracted directory containing manifest.json.

## Before a pull request

- Keep the change focused. Include a reproduction on public or synthetic content, what changed, and tests run.
- For UI work follow the [state rules](docs/design.md) and check narrow and wide panels, keyboard focus, Escape, undo, and both inspect and browse modes.
- Preserve existing drafts and keep browser access user-initiated. Explain any permission, storage, dependency or outbound data change.
- Run npm run check to build and validate the release archive. Keep dist, logs, profiles, credentials, team palettes and customer pages out of commits.
- Report security concerns privately using [SECURITY.md](SECURITY.md).
