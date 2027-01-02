# Discovery 1.7.0 RC1 qualification record

The protected release gate requires the complete existing qualification suite and the added Discovery checks. A local test result never substitutes for a protected publication approval. This record distinguishes completed evidence from checks still in progress.

## Immutable source and build

- Stable comparison: `f85e971ab8389014e10146d11687d8cafcae93ba` (1.6.0).
- Discovery rules and independent solo adapter runtime: `9078ff1e5c9310728b02ce35647b695a4d8ff92d`.
- Spectator focus repair runtime: `87cda0f625ddc03853ed568c8add70704ce0f902`.
- Candidate feature source: `78da743edc2b45d8e06548a3dc8b82cd99cf8fc9`; only the canonical open/Barren terrain reveal label mapping differs from the preceding UI runtime. Both UI-only changes leave rules, solo adapter and public protocol unchanged.
- Candidate local package `colony-1.7.0-rc.1-local.tar.gz`: SHA-256 `9b3e861b3f6198e2559ae371e18979e522bbfd2c4f33d804f964f1cf4cd9311d`. Archive extracted byte-identically to the packaged files. Ten approved PNG hashes verified against the asset manifest.
- Rule manifest SHA-256 `3c52835621d03233b4d7b704041752c452604e94583ff2effbf0c5938395d8cb`; map manifest `4a8de3a4e319c09beec152ff025e5fb34e85e2239676f67e06f8e6e486a88d81`.

## Completed rules qualification

All 28 pinned Discovery scenario/count combinations compile and open. The 146 previous configurations and 4,334 exact replay/projected fingerprints remain unchanged. New unit tests cover ordinary and paired turns, Credit quotas/production, Rover cargo/stop rules, capture, search, research, crossovers, profile pins and public privacy. Rules/adapter runtime and focus-repaired runtime full unit suites each passed 522/522. The later copy-only terrain-name regression passed independently. The protected release-gate tests passed (7/7).

The frozen dependency-closure SHA-256 `9a86a5c32397132c8586169916148a26e318554813254c2fc9391d723a9be755` was identical at the start and end of each 28-case run.

| Level | Complete games | Validated and exactly replayed commands |
| --- | ---: | ---: |
| Easy | 28 | 36,682 |
| Medium | 28 | 35,075 |
| Hard | 28 | 33,223 |
| **Total** | **84** | **104,980** |

All games terminated at the permitted winning point threshold, including legitimate score overshoot in Martian Renaissance. Across those games: 6,746 turns, 682 foundings, 1,756 actual revealed tiles, 235 captured outposts and 1,448 deliveries. Each command was legal; conservation, unique pieces/cargo, movement capacity, mission track leadership, and projection/privacy invariants held. Every full authoritative state replayed exactly. The reusable runner reports each seed, action breakdown, turn/command count and final state digest.

The independent solo adapter completed 28/28 actual games, 35,187 commands, then replayed all games through the adapter and compared every ordered public frame by digest (70,374 commands actually executed). No seat or spectator privacy boundary failure occurred. The all-source manifest was identical before and after that run; the subsequent spectator-only focus fix does not enter the solo adapter dependency closure.

## Public contract and browser checks

Version-6 public allowlists and actual reveal/capture/search/chase/delivery/founding receipts were qualified, including adversarial hidden state and prior profile parity. A sole contributor capture emits the automatic hero and an empty die-roll array. A separate authenticated local native gateway passed Discovery private invitation, valid public WebSocket projection, QR device authorization with a signed test assertion, refresh/revoke and unauthorized route checks. Hosted authorization remains a deployment verification step.

The live spectator keyboard-focus regression was reproduced against the prior candidate at normal bot pace, fixed by retaining focus on the corresponding enabled public player control without rescaling or replacing the selected panel, and verified against the new candidate in Chromium and WebKit. Both browser engines also completed all 56 actual public viewer openings (28 each), with real authoritative bot games, exact public mission lane progress, no private hand/legal controls, pan, leave/reentry and live terrain reveal. Chromium verified multi-touch pinch; local WPE driver does not expose the Chromium CDP multi-touch API. Both engines verified a committed actual Open terrain exploration event against the copy-only successor (seed 8431, public revision 50), exact rendered Open terrain notice, DOM reveal and reentry. Barren terrain is not concealed in these profiles; its canonical mapping was separately tested. The focus-repaired package completed all 56 actual fresh browser launches (28 scenarios/counts in each browser, using pointer Roll activation) and 54 exact legal interaction receipts (27 per browser), including the rare mandatory multiple-fog choice, cargo transfer and swap, missions, pirate and tribute, Credits and three Sample benefits. The copy-only successor package served Home, channel and new JavaScript modules, stylesheet and approved PNG with correct MIME types and matching 1.7.0-rc.1 version from the actual local runtime; deployment must repeat those checks. The exact successor also passed 30/30 actual touch action receipts (15 in Chromium and 15 in WPE WebKit, at 320px and 390px), with visible hit testing, dock/viewport and zero DOM-scroll checks. Both browsers passed actual Arrow-key camera pan and sequential Tab from an offscreen-adjacent map vertex to a legal Rover, correct recenter/focus without scrolling the outer map container, then an actual touch Sample second-movement receipt. No CSS workaround was needed. Both 1920×1080 rendered visual fixtures on the exact successor passed the approved Rover/cargo/facility dimensions, 18 mission lanes, research badges, map hit targets, PNG decoding and page/asset error checks. Independent real multiplayer browser flows passed all 14 scenario/count-band combinations (seven three-seat Chromium and seven six-seat WebKit), including public joins, private invitations, actual human opening commands, server bots and reconnect. The large paired setup test recognizes a legitimate secondary Action phase after a primary bot finishes its first turn.

## Authoritative multiplayer and controlled load

The exact authoritative Worker source digest `18a193516ca0436d79a1a7feb077bf88818d859ce21c59917469e0c8ecc1da35` remained unchanged across both 14-case shards. All 28 actual independent-guest games finished and all **34,183 committed SQLite commands** replayed exactly (15,316 and 18,867 commands). Each game included a real interruption/restart, duplicate receipt, stale revision/interface version and incorrect actor check. Each shard checked private/public admission and peer projection boundaries. Across the two shards: 43,118 requests, 309,683 measured reads, 142,702 writes and peak serialized response size 100,714 bytes. Request p95 under concurrent bulk qualification was 248/272ms; those are not a controlled latency comparison.

After all browser, engine, adapter and other qualification processes stopped, interleaved identical stable/candidate Base simulations measured 150 commands per tier.

| Profile | Observers | Command p95 | Commands/s |
| --- | ---: | ---: | ---: |
| Stable Base | 0 | 29.47 ms | 37.55 |
| Candidate Base | 0 | 23.84 ms | 46.04 |
| Stable Base | 25 | 24.36 ms | 55.57 |
| Candidate Base | 25 | 22.22 ms | 56.91 |
| Candidate Grand Discovery, 6 seats | 0 | 61.29 ms | 21.19 |
| Candidate Grand Discovery, 6 seats | 25 | 45.39 ms | 29.47 |

All four Base tiers had the same deterministic action fingerprint, zero player errors and all 67 dice reached each observer in the two observation tiers. Observer age p95 was 731/732ms for stable/candidate; final catch-up 430/478ms. The six-seat Grand Discovery 200-command comparison retained the same action fingerprint with/without viewers, zero errors, all 13 dice and all 9 actual exploration reveals delivered to every observer, and final catch-up 347ms. No material slowdown was observed in this controlled local trial. Absolute throughput/percentiles vary with runtime scheduling; this is not a production capacity guarantee.

## Release gate distinction

All above local plan evidence is complete. Seven representative full rendered games also completed in the earlier packaged Chromium/WebKit runtime (before final rare-rule and focused UI corrections); the exact final corrected engine/solo/Worker complete-game replay gates and actual browser opening/action/focus/reveal/mobile/multiplayer flows are recorded separately above. The added protected qualification workflow runs the full rendered-games suite again on its exact source, along with the previous legacy checks and all added Discovery suites.

The protected GitHub PR/main qualification workflows, restricted hosted deployment/authentication and paired owner acceptance remain separate steps. A local run does not claim the hosted protected workflow has executed or passed. Passing local evidence stays in logs and this summary; no passing CI diagnostic artifact upload is added.
