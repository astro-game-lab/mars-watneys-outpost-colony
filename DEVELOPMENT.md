# Local development

Use Node.js 24. Run commands from the repository root. The supported client and service use loopback HTTP. No hosting account, API token or deployment configuration is required.

## Build and test

- `npm run build` regenerates the disposable public directory from an explicit file list. It contains only browser modules, credits, styles, HTML and artwork. Keep personal files elsewhere.
- `npm test` runs the dependency-free test suite. `npm run demo` runs example game sequences.
- `npm ci --ignore-scripts` installs the locked development dependencies. `npm run integration` builds the client and runs local multiplayer service tests. `node test/live-qualification.js` checks rate limits, private choices, restarts and handoff.
- For UI checks, install the matching browsers using `npx --no-install playwright install chromium webkit`. Then run `npm run smoke` for solo openings and `npm run multiplayer` for independent live clients. The optional BROWSER_PATH and WEBKIT_PATH environment variables select compatible local executables.
- Automated push and pull request checks use only Node, unit tests and the client build. Run the browser and multiplayer checks locally before submitting gameplay changes. Do not attach game state, credentials or personal data to reports.

## Architecture

The browser and the authoritative Worker share the rules engine in src/rules. Validate commands against the current actor and revision. Render only the projection intended for that seat. Keep undisclosed cards, rewards and queued choices out of diagnostics.

The scenario registry in src/profiles.js selects the legal setup options. src/spatial.js builds boards from src/atlas.js. The renderer in src/map.js uses graph coordinates. src/camera.js handles pan and zoom. src/solo.js runs the in-memory adapter. src/online.js connects to the Worker through the local emulator.

Miniflare keeps local service data under .live when launched with npm run live. Stop the server before cleaning that directory. It may contain session and game data. Do not commit or share it. The development server is intended for one trusted machine. Do not expose it to a public interface.
