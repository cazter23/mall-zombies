# Releasing the game

Three ways to play the same build, from the lightest to the most self-contained:

| Way | What the player gets | Built by |
|---|---|---|
| **GitHub Pages** | A link: https://cazter23.github.io/mall-zombies/ (needs internet) | `.github/workflows/pages.yml`, on every push to `main` |
| **Launcher** | One small program per operating system (about 50 MB). Double-click it: it serves the game from the player's own computer and opens a window. Works offline. | `.github/workflows/release.yml`, on a version tag |
| **Single file** | `sunset-galleria.html` (about 57 MB), double-click, no program at all. Loads slowly: the music is inlined as text. | the same release workflow |

All three come from the one Vite build; nothing is built twice by hand.

## One-time setup

- **Pages:** repository Settings > Pages > Build and deployment > Source: **GitHub Actions**. The first push to `main` afterwards deploys it.
- The site lives at `/mall-zombies/`, so the Pages build is `vite build --base=/mall-zombies/` (`npm run build:pages`). A plain `npm run build` keeps the root base the launcher and your own site use.

## Cutting a release

1. Add a `## vX.Y.Z` entry at the top of `CHANGELOG.md` following the template comment at the top of the file (one-line summary, optional `### Highlights`, and `### Changes` grouped by area). Preview the assembled GitHub Release body anytime with `node tools/releaseNotes.mjs vX.Y.Z`.
2. Bump `version` in `package.json`, commit, push to `main`.
3. `git tag v1.3.0` then `git push origin v1.3.0`.
4. The Release workflow builds the launcher for Windows, Linux and macOS (x64 and arm64), runs the launcher's tests against the embedded game, builds the single file, assembles the standardized release notes from `CHANGELOG.md` (appending **How to Play**, the **Full Changelog** compare link, and the font licence footer; falling back to auto-generated notes if no section matches), and publishes the GitHub Release titled `vX.Y.Z` with all artifacts and `SHA256SUMS.txt`.

Running the workflow by hand from the Actions tab builds the same files as a downloadable artifact without publishing a release.

## Building the launcher yourself

Needs [Go](https://go.dev/dl) (1.22 or newer). If `go` is not on the PATH, set `GO` to its full path.

```bash
npm run build:launcher                  # this computer's OS only, into dist-launcher/
npm run build:launcher -- --all         # every platform
npm run build:launcher -- --no-web      # reuse the dist/ already built
cd launcher && go test ./...            # needs launcher/game/ filled by one of the above
```

`tools/buildLauncher.mjs` runs the Vite build, copies `dist/` into `launcher/game/` (git-ignored, embedded into the program), and cross-compiles. No C compiler is needed (`CGO_ENABLED=0`).

## What the launcher does

- Serves the embedded game on `127.0.0.1` only (nothing on the network can reach it), on any free port, so it never fights over 5173 or 5175. `--port 8080` picks one.
- Opens the game in a plain app window (no tabs, no address bar) in Chrome, Edge, Brave or Chromium if one is installed, otherwise in the default browser. `--browser <path>` picks one; `--no-browser` only starts the server.
- Stays open until you close its window or press Ctrl+C. There is no way to tell when the browser window closes (browsers hand `--app` to an already-running copy and exit), so the program cannot quit by itself.
- Sends the right type for scripts and workers explicitly, because Windows sometimes reports `.js` as plain text, which browsers reject for modules.

## Known limits

- **macOS:** the binary is unsigned. Gatekeeper blocks a downloaded unsigned program the first time: right-click > Open, or `xattr -d com.apple.quarantine <file>`.
- **Windows:** SmartScreen may warn about an unsigned program: More info > Run anyway.
- **Linux:** `chmod +x sunset-galleria-linux-amd64` after extracting (the tar keeps the executable bit, so usually unnecessary).
- A player's browser still decides WebGL and audio behaviour: Firefox, Chrome and Chromium are the ones to test.
- If more players want a stand-alone window that carries its own Chromium (Steam, itch.io), wrap the same `dist/` in Electron; nothing here needs to change for that.
