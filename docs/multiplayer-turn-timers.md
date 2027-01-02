# Multiplayer clocks and seat recovery

Human multiplayer players only. Solo play uses the unchanged local engine/adapter; spectators receive the existing public projection with no player countdown metadata.

## Clock policy

- A human opening/regular roll is due in 10 seconds. Its main action clock starts after the roll. Each logical setup placement and each primary/paired secondary turn has its own budget of 300 seconds. Related phases (including Discovery action and Rover movement) share that budget.
- A newly committed, substantive active-human action or successfully completed trade adds 30 seconds, never above 300 seconds. Offers, negotiation replies that do not settle, cancellations, no-ops, invalid/stale/replayed commands, phase advancement and automatic actions do not grant time. A genuine completed resource transfer earns the human offerer a single bonus regardless of settlement trigger (including a bot acceptance or a prior accepted offer settled after another recipient times out), but never after the main clock has expired.
- Pending human trade recipients each have a 30-second response deadline from offer creation, independent of the offering player's main clock. Expiry rejects that recipient. The active clock continues during negotiation; when it expires, an open offer is cancelled before the turn ends.
- Independent out-of-turn mandatory responses have 30-second deadlines; the active budget freezes until blockers resolve. Concurrent discard/hub responses retain their original deadline; a new sequential mandatory choice obtains a new deadline. The server chooses a legal pass/default at expiry, including constructing required resource bundles. Bot responses remain autonomous.
- An expired main clock latches for the logical turn. Skip optional decisions, resolve compulsory continuation (including Rover transit, reveals and end-of-turn flows), and finish the whole turn rather than just advance a phase. Temporarily disconnected owners may receive one substantive automatic legal move before minimum required completion. Automatic commands are logged/replayable and earn no action bonus (the genuine completed-trade exception above still applies). Bound each automatic batch and schedule the next due continuation rather than mutating game state directly.

## Server architecture

`server/turn-timer.js` is a pure policy given canonical engine state, server `now`, and seat status. It does not mutate engine state or use browser time; timers are separate from replay data. `Match` in `server/worker.js` processes overdue work before admitting commands or renewing presence. The existing idempotent command IDs, revision validation, event log and atomic SQLite commits remain the sole rules transition path. A single alarm selects the earliest autonomous bot, roll, main, mandatory, trade, presence, observer publication or cleanup deadline. Presence is durable in narrow per-seat rows (last heartbeat, epoch, disconnect hint), not a full snapshot write on every unchanged poll. No new per-second polling or public clock publications are needed.

Only the authenticated player's normal Match response contains `clock` (or `null`): `{kind, deadline, remaining, frozen, serverNow}`. `kind` is `main`, `roll`, `trade` or `mandatory`; durations and absolute deadlines are milliseconds; a frozen clock has `deadline: null` and fixed `remaining`. Clients display a local monotonic estimate using the authoritative response; the server enforces all expirations. The clock is white `m:ss`, red at five seconds or less, placed by the associated local action. Timer ticks update only their text, not panel content, and visibility changes do not discard selection or re-render an unchanged revision.

## Presence and security

A seat belongs to the authenticated guest and its opaque page/seat proof. Before the last heartbeat plus 300000ms it can be resumed by the original guest and capability; the Directory compare-and-swaps the page nonce and increments an epoch that the Match fences durably. An old capability/epoch cannot revive an expired or explicitly relinquished seat, or act after newer admission. Browser storage retains the capability for recovery after reload/close under an exclusive Web Lock; unrelated tabs cannot take that active seat, and unsupported locking falls back to no persisted resume. Do not expose credentials in URLs or public projections.

Page unload is a temporary disconnect hint and does not renew the last heartbeat, revoke the seat, or pause other players. Explicit Leave replaces the seat immediately. At the five-minute presence deadline, permanent replacement is checked before any new heartbeat. The last human departure/replacement retires the room and public observer state; the existing inactive-game cleanup remains a fallback.

## Qualification

`test/turn-timer.test.js`: pure boundary, bonus and continuation cases with actual legal game states. `test/multiplayer-timer-worker.js`: real local Worker and SQLite restart, command/timeout/heartbeat boundaries, privacy, and autonomous alarms. `test/turn-clock-ui-browser.js` and `test/seat-resume-browser.js`: actual packaged UI, two browser engines, timer placement, visibility and same-seat recovery. These are part of the existing qualification workflow, without additional artifact uploads. Deterministic legacy game replay fingerprints are separately verified.
