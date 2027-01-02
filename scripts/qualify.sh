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

# Discovery: exact legacy fingerprints, all complete games/levels and native
# public projections (unit suite above), solo adapter and authoritative SQLite.
node test/discovery-legacy-fingerprints.js
for level in Easy Medium Hard; do BOT_LEVEL="$level" node test/discovery-games.js; done
node test/discovery-adapter.js
node test/discovery-browser.js
node test/discovery-render-browser.js
node test/discovery-interactions.js
for engine in chromium webkit; do
  node test/discovery-spectator-browser.js "$engine"
  PROFILE=research-partnerships:6 LIVE_PANEL=1 NORMAL_SPEED=1 node test/discovery-spectator-browser.js "$engine"
  PROFILE=new-horizons:3 TEST_SEED=8431 REVEAL_RESOURCE=open node test/discovery-spectator-browser.js "$engine"
  node test/discovery-live-browser.js "$engine"
  node test/discovery-cargo-spacing-browser.js "$engine"
  ONLY_ACTIONS=1 MOBILE_ACTIONS=1 node test/discovery-interactions.js "$engine"
  ONLY_ACTIONS=1 MOBILE_ACTIONS=1 PROFILE=survey-expedition ACTION_KEY=survey-movement MOBILE_WIDTH=390 REAL_TAB=1 node test/discovery-interactions.js "$engine"
  node test/discovery-rendered-games.js "$engine"
done
node test/discovery-live.js
DISCOVERY=1 node test/spectator-native.js
node test/discovery-spectator-load.js


# Test the actual hosted entrypoint with Worker-first routing, not the
# development runtime's static-first behavior.
node test/hosted-package.js
for engine in chromium webkit; do node test/hosted-package.js "$engine"; done
for engine in chromium webkit; do
  node test/rc2-ui-browser.js "$engine"
  node test/discovery-guide-geometry-browser.js "$engine"
done

# Authoritative multiplayer deadlines and reconnect privacy, plus actual
# player UI countdown placement and unchanged-visibility rendering.
node test/multiplayer-timer-worker.js
for engine in chromium webkit; do
  node test/turn-clock-ui-browser.js "$engine"
  node test/seat-resume-browser.js "$engine"
done
