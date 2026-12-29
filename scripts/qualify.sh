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
