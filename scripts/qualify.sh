#!/usr/bin/env bash
set -euo pipefail
trap 'echo "Qualification failed at scripts/qualify.sh line $LINENO (browser ${engine:-none})" > failure.txt' ERR
python3 -B scripts/test_release_gate.py
npm test
bash scripts/local-package.sh --qualification
npm run demo
npm run simulate
node test/live.js
node test/live-qualification.js
node test/smoke.js
node test/controls.js
node test/route-browser.js
node test/take-browser.js
for engine in chromium webkit; do
  node test/live-frontier-browser.js "$engine"
  node test/live-frontier-browser.js "$engine" --trade
done
node test/advanced-games.js
node test/advanced-live.js
node test/advanced-privacy.js
node test/advanced-browser.js
node test/advanced-adapter.js
node test/advanced-clicks.js
node test/rc2-browser.js

# Combined profile, scenario interaction and service regression.
node test/dominion-games.js
node test/dominion-adapter.js
node test/dominion-live-validation.js
node test/dominion-private-effects.js
node test/dominion-browser.js
node test/dominion-interactions.js
node test/dominion-owner-rc2.js
node test/dominion-owner-rc3.js
node test/dominion-owner-rc4.js
node test/dominion-geometry.js
for engine in chromium webkit; do
  node test/dominion-live-browser.js "$engine"
  node test/dominion-rendered-games.js "$engine"
done
PROFILE=sentinel-outbreak:3:variable node test/dominion-live.js
PROFILE=uncharted-lands:6:variable node test/dominion-live.js

# Spectator privacy, live transport, native contract and browser acceptance.
node test/spectator-live.js
node test/spectator-rc2.js
node test/spectator-expiry.js
node test/spectator-terminal.js
node test/spectator-native.js
node test/spectator-geometry-cutover.js
node test/spectator-multi-room.js
for engine in chromium webkit; do
  node test/spectator-browser.js "$engine"
  node test/spectator-rc2-browser.js "$engine"
  node test/spectator-profile-browser.js "$engine"
  node test/public-vp-browser.js "$engine"
done

# Prosperity qualification. All scenario/player-count combinations.
for level in Easy Medium Hard; do BOT_LEVEL="$level" node test/prosperity-games.js; done
node test/prosperity-browser.js
node test/prosperity-interactions.js
node test/prosperity-rendered-games.js
PROFILE=trade-routes:3:variable node test/prosperity-live.js
PROFILE=economic-supremacy:6:variable node test/prosperity-live.js
for engine in chromium webkit; do
  node test/prosperity-spectator-browser.js "$engine"
done
