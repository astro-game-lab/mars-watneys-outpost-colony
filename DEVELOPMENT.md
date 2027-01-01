# Local development

Use Node.js 24. Run commands from the repository root. The supported client and service use loopback HTTP. No hosting account, API token or deployment configuration is required.

## Build and test

- `npm run build` regenerates the disposable public directory from an explicit file list. It contains only browser modules, both licences, credits, styles, HTML and artwork. Keep personal files elsewhere.
- `npm test` runs the dependency-free test suite. `npm run demo` runs example game sequences.
- `npm ci --ignore-scripts` installs the locked development dependencies. `npm run integration` builds the client and runs local multiplayer service tests. `node test/live-qualification.js` checks rate limits, private choices, restarts and handoff.
- For UI checks, install the matching browsers using `npx --no-install playwright install chromium webkit`. Then run `npm run smoke` for solo openings and `npm run multiplayer` for independent live clients. The optional BROWSER_PATH and WEBKIT_PATH environment variables select compatible local executables.
- Automated push checks use Node, unit tests and the client build. Pull requests additionally run browser and spectator/Prosperity checks. Run the browser and multiplayer checks locally before submitting gameplay changes. Do not attach game state, credentials or personal data to reports.

## Architecture

The browser and the authoritative Worker share the rules engine in src/rules. Validate commands against the current actor and revision. Render only the projection intended for that seat. Keep undisclosed cards, rewards and queued choices out of diagnostics.

The scenario registry in src/profiles.js, src/v4-profiles.js and src/prosperity-profiles.js selects legal setup options and immutable capabilities. V4 profiles compose Frontier and Ascendancy within the existing engine; new scenario state and mandatory continuation modules preserve deterministic replay and project only viewer-authorized data. src/spatial.js builds boards from src/atlas.js. The renderer in src/map.js uses graph coordinates. src/camera.js handles pan and zoom. src/solo.js runs the in-memory adapter. src/online.js connects to the Worker through the local emulator.

Miniflare keeps local service data under .live when launched with npm run live. Stop the server before cleaning that directory. It may contain session and game data. Do not commit or share it. The development server is intended for one trusted machine. Do not expose it to a public interface.

## Manual qualification and local releases

All workflow jobs require the original public repository. Private staging skips runners. Push and pull request checks stay lightweight. For full qualification use a fresh checkout, install the locked dependencies and browsers as above, then run `bash scripts/qualify.sh` on Linux with Python 3 and GNU tar. The suite builds once, runs the demo and bot simulations, exercises the local service and tests solo, takeover and trade in both browsers. Ascendancy qualification also covers complete games, public/private projections, Guardian and progress-card interactions, the seven-step Marauder route and the responsive development guide. The release directory must be absent at startup to avoid mixing outputs.

Protect main and version tags. Require review for workflow and script changes. Limit the local-release environment to main and require independent approval where supported. Keep default token permissions read-only and allow the publishing job to write repository contents. No deployment credentials are needed. Check included minutes and spending controls before dispatch. Keep workflow logs private where appropriate and configure retention separately from the one-day failure artifact.

1. Review the version in package.json, distribution rights and the exact main commit. Wait for Local game checks on its push or manually dispatch Local game checks on main after publication if the initial push used [skip ci]. Either must pass on the exact SHA. Pull request runs do not qualify.
2. Dispatch Local qualification on main. Check that the successful run is for that same commit.
3. Dispatch Release local play on main with its full lowercase SHA. Review the pending environment approval. The release job rebuilds directly from the reviewed commit without fetching workflow artifacts. It reserves a new version tag, stages a draft and rechecks main, tag and both workflow results before publication.
4. Verify SHA256SUMS with `sha256sum -c SHA256SUMS` alongside the downloaded archive. Extract into an empty folder. Run `python3 -m http.server 8080 --bind 127.0.0.1` there for solo play. GitHub provides the tagged source for local multiplayer development. This build excludes the hosted service.

If a run stops after reserving the tag, inspect any partial draft and tag manually. Never retarget a published tag. Use a new reviewed version if necessary. Keep main still during publication because GitHub ref checks and release edits are separate operations.

## Browser regression checks

The manual qualification includes the compact and desktop controls, camera and multiplayer placement checks. For a longer keyboard playthrough of Base and the original nine Frontier scenarios, build once and run `node test/playthrough.js chromium` and `node test/playthrough.js webkit`. These local tests use projected seat choices and accelerate bot delays. Their browser instrumentation stays outside the packaged client.

Candidate builds use `bash scripts/local-package.sh --qualification` in a clean workspace. The default release command still accepts stable versions only.

## Dominion and Sentinel Outbreak qualification

The extended manual suite verifies all 40 new setup configurations, complete projected games and the solo adapter, actual packaged browser openings/choices/geometry, independent multiplayer clients and private forced-choice restart/receipt tests. For the broader stress matrix, run `BOT_LEVEL=Easy node test/dominion-games.js`, `BOT_LEVEL=Hard node test/dominion-games.js`, and the full SQLite replay suite `node test/dominion-live.js` (optional `SHARDS=4 SHARD=0` through shard 3 in four separate processes). The latter uses a local-only accelerated rate limiter; the validation suite tests normal rate policy. No test hooks are shipped. Legacy schema 1–3 snapshots remain readable; schema 4 is never migrated destructively.

## Prosperity qualification

The full qualification additionally exercises the 40 Prosperity scenario/player-count configurations, bot levels, paired turns, private continuation and spectator projection behavior. It runs packaged-browser openings, scenario actions and complete rendered games, including native-compatible public geometry and live sessions. The targeted regression suite `node test/prosperity-interactions.js` covers holding geometry, Samples, Credits, Bridges, Carriers, occupation, freight, and single/dual Pirate selection. `docs/prosperity-rule-manifest.md` records rules and map revisions; the spectator schema is documented in `docs/spectator-api-v1.md`.
