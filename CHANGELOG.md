# 1.7.0 — Discovery

- Add the sixth game type, Discovery, with seven scenarios supporting 3–6 players. Introduce independent expedition Rovers, cargo, Colonists, Crew, Credits, and Liberation, Recovery and Innovation missions. Preserve existing scenario rules and support public spectator parity.
- Add authoritative human multiplayer turn and response deadlines, secure seat recovery, and consistent reference-card layouts.
- Keep compact, equal cargo-chit spacing in the action panel for both identical and mixed cargo after transfers, without changing board chit placement or gameplay.

Owner accepted RC3 on January 2, 2027. Stable 1.7.0 includes the accepted candidate behavior and the verified cargo action-panel spacing correction. The candidate history below records the refinement sequence.

## 1.7.0 RC3 — Discovery

- Use plain, vertically centered Building Cost names, consistent 8-unit spacing, and no secondary labels or prose footer. Preserve relevant rules on the instructions and Mission cards.
- Give human multiplayer turns a five-minute server-authoritative clock, ten-second rolling deadline and capped 30-second action bonuses. Add independent 30-second trade and mandatory-response deadlines; finish expired turns through legal continuations without new clock time. Completed resource transfers earn one bonus even when a bot or timed-out recipient completes the settlement. No countdowns or automatic actions in solo games or spectator views.
- Prevent endless turn-clock refills from repeatedly moving the same cargo or reopening and cancelling Supply Exchange. Keep the underlying legal actions unchanged; genuine new cargo transfers and completed exchanges still earn time.
- Preserve the same authenticated seat through temporary disconnection, reload and reopening within five minutes. Replace departed or expired humans with bots without pausing remaining players, and retire a match when every human leaves.
- Preserve unchanged action/info panels and selections across browser visibility changes; update only from a new committed game state or genuine connection/interaction change.

## 1.7.0 RC2 — Discovery

- Use the canonical Power, Materials, Oxygen, Food and Water display order in building costs and action panels, without altering costs.
- Use the approved outlined Credits coin alone for the exchange-for-Credits action.
- Anchor Discovery guide cards to static board geometry with consistent gaps, independent of the mobile or parked Space Pirate. Keep outer-edge cargo and transiting Rover chits clear of the fixed guide gutter.
- Preserve timed public map inspection information across bot and live updates, while retaining explicit action priority.
- Qualify the repository-owned hosted static dispatcher so the deployed root, modules, styles and images are served correctly alongside the existing API.

## 1.7.0 RC1 — Discovery

- Introduce seven Discovery scenarios for 3–6 players: New Horizons, Pirate Outposts, Meteorite Recovery, Research Partnerships, Grand Discovery, Martian Renaissance and Survey Expedition.
- Add independently moving expedition Rovers, adaptable cargo, Colonists, Crew, concealed-region discovery, expedition missions and Credits. Reuse shared terrain, resources, infrastructure, trade, paired turns, Samples and Ascendancy where applicable.
- Add version-6 scenario profiles, validated deterministic commands and public-only spectator geometry, mission tracks and event receipts. Preserve all earlier scenario profiles and rules.

# 1.6.0 — Prosperity

- Add the fifth game type, Prosperity, with ten scenarios supporting 3–6 players: Field Survey, Canyons, Trade Routes, Occupation, Freight, Marauder Siege, Economic Supremacy, Badlands Cargo, Territorial Trade and Canyon Defense.
- Introduce Samples, Credits, canyon Bridges, neutral Carriers, localized Marauder occupation and Hauler freight; combine these with existing Frontier and Ascendancy concepts where appropriate.
- Preserve Base, Frontier, Ascendancy and Dominion; ship the same public spectator geometry and event contract to the corresponding Android release. Player hands and undisclosed scenario choices remain private.
- Standardize holding-card dimensions, stacks and spacing, remove zero holdings, use trade-style Sample payment, and simplify the Pirate selection flow.

Owner accepted RC7 on January 1, 2027. Stable 1.6.0 preserves the accepted rules, assets and application behavior. The candidate history below records the refinement sequence.

## 1.6.0 RC7

- Select a pirate type only in scenarios with both Space Pirate and Travel Pirate. The two distinct helmet controls precede tile highlighting; a Back control returns to the type picker, and victim-selection Back retains the selected pirate. Single-pirate scenarios show eligible tiles directly, while preserving legal parking, victim selection, fair targeting, and convoy actions.

## 1.6.0 RC6

- In every Sample action panel, show the actual selected payment as "Selected Samples X/Y", followed by the selected Sample cards and a contextual next-action label before the unlocked legal controls. This applies to all five rewards and replacement; the approved "Selected Resources" label remains for supply redemption.
- Mark each Logistics Hub’s three fixed Carrier starting edges with the approved subtle, shaftless 120-degree outward chevrons, based on the public board geometry. Do not alter legal routes or interaction targets.

## 1.6.0 RC5

- Use correct singular and plural labels for all displayed count nouns, including player and spectator assets, discard instructions, Credits changes, map inspection, votes, cargo, and movement points.
- Keep identical visible edge-to-edge spacing between bottom hand stacks regardless of card count or type; preserve responsive hand scrolling.
- Replace the shared Trade and trade-confirmation icon with a simple horizontal double-headed arrow.
- Keep Carrier map chits upright on every road angle, like other non-directional circular chits.
- Remove extra hover button backgrounds, borders and brightness changes on clickable cards. Keep pointer and keyboard-focus indications and ordinary action-button hover.
- In the Sample payment panel, show "Selected Resources" between selected Sample cards and the available resource cards once the chosen payment is legal. Display the actual payment total without altering redemption rules.

## 1.6.0 RC4

- Unify all player holdings at a common 32×44 native face size and fixed, equidistant stack positions.
- Stack same-type cards and preserve approved artwork, palette, Sample denominations and reserved-project distinction. Keep artwork inside the frame; represent each Credit as one single-coin card and hide all empty holdings, including available Credits during trade.
- Move Sample selections into the upper trade-style selection panel; undo or cancel restores the lower inventory. Preserve legal access to earning Credits at zero balance.

## 1.6.0 RC3

- Use the fixed orange Road color for Bridge artwork in Building Costs. Board Bridges still use owner colors.
- Render singular Marauder counts correctly in map inspection, capture notices and public player assets.

## 1.6.0 RC2

- Owner acceptance: correct Home version; resource-style Survey Site hexes; Occupation renamed; restored approved medium-fidelity sprites and inspectable unlabelled special facilities; Freight guides and facility chits; bridge cost and menu icons; Credits and shared action-panel layout; targeted balance and rendering regression coverage.

## 1.6.0 RC1 — Prosperity foundation

- Add Prosperity and its ten standalone and combined scenarios for 3–6 players.
- Introduce Samples, Credits, Canyons and Bridges, Carriers, localized Marauder occupation, and Hauler cargo.
- Add public spectator parity and a version-5 authoritative rules contract.

# 1.5.2 — Public victory-point cards

- Display each player’s entire VP total, including acquired victory-point development cards, throughout every game. The player information panel shows the VP-card count (including public progress-card awards) to players and spectators. Other unplayed card identities remain private.
- Expose the same count and total in the native spectator API. Avoid double-counting at game end, preserve winning conditions and deterministic command/replay state.

Owner accepted the release candidate on December 31, 2026.

# 1.5.1 — Android spectator compatibility

- Support no-input QR device authorization with one-use high-entropy browser proof, explicit approval by an Access-verified allowlisted email, and separate device-secret claim. Existing email-first native authorization and grant scope remain unchanged.
- Correct Base and Ascendancy public graph vertex/edge serialization; repair known legacy snapshots and stale outbox projections during upgrade without calling Match or changing gameplay.
- Add security, protocol and persistent-cutover regression tests. No changes to game rules or player interface (other than release label).

Owner authorized the separate 1.5.1 release on December 30, 2026. Native Kotlin client integration against isolated Workers passed QR pairing, public/private game discovery, private invitation acceptance/rejection, live snapshots/deltas, reconnection and credential renewal. Tester restrictions remain unchanged.

# 1.5.0 — Live spectating

- Watch running public multiplayer games or invited private games without occupying a player seat. Reuse the existing map, public player boxes, reference cards, dice and event notices without exposing private hands or player actions.
- Browse public and invited private games; join and watch invitations share the home dialog. Spectators receive unique server-generated nicknames; private invitations are bound to the authorized guest identity.
- Deliver isolated read-only live updates over WebSocket, with bounded spectator capacity and automatic reconnect, while player commands and bots remain authoritative.
- Retire multiplayer games after 24 hours without an accepted human action, or when all human players leave. Bot turns proceed independently of browser focus.
- Provide the future Android TV app with a versioned native spectator service and QR-ready email authorization, verified through a dedicated Cloudflare Access approval Worker. Hosted web and device sessions support 30-day authorization, with short-lived rotating native tokens and revocation.
- Preserve all four game types, maps, rules, and existing solo and multiplayer play.

Owner accepted RC6, including live native simulator authorization, public and private streaming, re-entry and revocation, on December 30, 2026.

# 1.5.0-rc.6 — Dedicated TV authorization listener

- Isolate TV approval on a protected Worker without static assets; validate Cloudflare's runtime-provided Access audience and verified email, then authorize only the matching device challenge.
- Preserve the QR-ready login, 30-day bounded grant, rotating tokens, Directory allowlist and all game behavior.

Restricted owner-test candidate; not a stable release.

# 1.5.0-rc.5 — QR-ready TV pairing and authorization lifetime

- Use a QR-ready protected approval URL that prefills the eight-digit device code while keeping explicit approval and manual fallback.
- Cap native authorization at 30 days and at the signed Cloudflare Access application expiry; retain 15-minute rotating access tokens and revocation.
- Hosted Colony Access application grants are configured for 30 days; the tester policy and game inactivity rules are unchanged.

Restricted owner-test candidate; not a stable release.

# 1.5.0-rc.4 — Native device authorization

- Verify the signed Cloudflare Access app cookie when the authorization assertion is not forwarded; preserve signature, issuer, audience, email, expiration and scope checks.
- Reject conflicting signed identities and retain generic rejection responses. Log only non-identifying failure categories.

Restricted owner-test candidate; not a stable release.

# 1.5.0-rc.3 — Final spectator layout and inactive games

- Float transient public event messages over the top edge of the map. No empty notice row, map resize, or dice shift.
- Put the public player boxes and spectator nickname in one header row; remove the redundant Watching label.
- Retire active multiplayer games after 24 hours without a newly accepted human command, or immediately when all human players leave. Bot turns, polls and spectators do not extend the lifetime.
- Retain explicit confirmation before relinquishing an unexpired seat belonging to the same nickname in another tab.

Restricted owner-test candidate; not a stable release.

# 1.5.0-rc.2 — Spectator acceptance refinements

- Run bot decisions on the authoritative Match alarm even when player tabs are unfocused; pause at human decisions and retain player-private command validation.
- Place spectator event messages in a fixed-height top row, keeping the board and last dice visible and stable.
- Show Watching centered in the header and the spectator nickname at the top right, separate from public player information.
- Retain admission errors across lobby refreshes and offer an explicit, authenticated way to relinquish a previous player session without changing nickname.
- Add targeted browser and live regression coverage of bot scheduling, session release, and spectator layout.

Restricted owner-test candidate; not a stable release.

# 1.5.0-rc.1 — Live spectating

- Watch public multiplayer matches or invited private matches without occupying a seat.
- Reuse the existing board, player boxes, pan/phone overview, public notices and reference guides, with no private cards or player actions.
- Browse joinable and watchable public/private games and accept or reject both types of invitation in the existing home dialog.
- Add an isolated, read-only spectator WebSocket service and native API with email-verified device pairing and shared guest nicknames.
- Preserve all four game types and existing player rules, storage and command path.

Restricted owner-test candidate; not a stable release.

# 1.4.0 — Dominion

- Play Dominion, the new combined game type with ten scenarios, spanning exploration, resource development, Guardians, specialized Bases and cooperative challenges.
- Explore Supply Pods, production-number transfers, Water Lifeline pipeline construction and Forbidden Zone Guardian encounters.
- Play Sentinel Outbreak, the tenth Frontier scenario, with accumulating and spreading Sentinels and Guardian recovery.
- Retain Base, Frontier and Ascendancy rules and the shared solo and live multiplayer engine.
- Includes the accepted RC2–RC4 interface, resource choice, marker and legal Habitat inspection refinements.

Owner acceptance completed on December 30, 2026.

# 1.4.0-rc.4 — Board inspection and marker refinements

- Add a small monochrome Marauder graphic to the arrival triangle, using Trading Station artwork sizing.
- Reduce the droplet artwork within all three Pipeline marker states without changing the rings or the hit targets.
- Prevent invalid Habitat site selection while retaining cost inspection for valid sites with insufficient resources and independent Guardian actions.

# 1.4.0-rc.3 — Resource choice refinements

- Use directly clickable resource-card faces, without a surrounding square button, for Supply rewards and special Trading Station placement.
- Clarify the station interaction: choose a location and resource for a trading station.
- Verify selection, accessibility, and card geometry in packaged browser tests.

# 1.4.0-rc.2 — Owner acceptance refinements

- Constrain selected Rover/Road artwork to normal contextual-panel size.
- Render special chit explanations without a redundant empty top dock or camera shift.
- Highlight the selected Guardian deployment vertex distinctly before confirmation.
- Render secured Supply Pods as display-only, resource-sized opaque stacked cards beside the hand.
- Add packaged desktop/mobile browser regressions covering these interactions.

# 1.4.0-rc.1 — Dominion and Sentinel Outbreak

- Add Dominion, combining Frontier routes and exploration with the Ascendancy commodity economy, development tracks, Guardians, specialist Bases, progress cards and Marauder defence on a single Martian map.
- Ten Dominion scenarios: Beyond the Outpost, Across the Barrens, Uncharted Lands, Lost Expedition, Science Exchange, Salvage Fields, Deep Frontier, Dwindling Reserves, Water Lifeline and Forbidden Zone.
- Add Supply Pods and private rewards, Open/Secure choices and lasting retained benefits, production-number transfers, shared pipeline construction and remote Guardian encounters.
- Add Sentinel Outbreak to Frontier for 3–4 players: accumulating and spreading Sentinels, blocked production and routes, Guardian clearing, direct resource-taking on a seven and no ordinary pirate.
- Reuse current game dialogs and map, bottom hand and action panels, progress cards and dynamic Mission/Building costs/Development guides. New special markers match the existing artwork scale; transparent terrain, fog, pipe droplets, Sentinel chits and retained Supply Pod stack use familiar visual categories.
- Preserve Base, the existing nine Frontier scenarios, Ascendancy and legacy wire/storage schemas. New profiles select supported player-count/layout combinations and use the shared validated engine in solo and authoritative live multiplayer.

Restricted owner-test candidate; not a stable release.

# 1.3.0 — Ascendancy

- Add Ascendancy as a standalone game type for 3–6 players, with solo bots and live multiplayer, using the shared rules engine and interface.
- Upgrade Habitats to Outposts and specialist Bases; deploy, ready, promote and move Guardians, and build Perimeters.
- Collect and trade Data, Money and Credentials; advance Research, Commerce and Security development tracks, unlock abilities and use progress cards.
- Roll an event die and defend the colony against Marauders; the compact route uses seven equal advances along hex edges and an arrival triangle.
- Use dynamic Development references beside the board, updated building costs, new artwork, a Trade Envoy and familiar contextual selection panels.
- Keep Base and Frontier games, existing ledger keys and validated multiplayer state compatible. The accepted RC4 behaviour is unchanged.

# 1.2.1

- Pan left for Building costs and right for Mission, or jump to either card from the game menu. Costs show each required resource separately. Mission explains your scenario and victory conditions. Both cards hide independently, with their reopen buttons aligned across the board.
- Place an initial Road or Rover with one tap when only one piece is legal. Coastal edges that allow both still ask you to choose.
- Pirate and trade choices group actions by player. Clearer prompts and a Back option help with target selection. Science Exchange distinguishes taking a resource from taking Research data.
- Desktop hands and controls scale to fit the available width. Phone hands still scroll in one row. A coloured ring marks the active player.
- Trading Stations use round markers showing the resource or the 3:1 rate. Trade has a new card-and-arrow icon and a larger, high-contrast confirmation symbol.
- The home screen has larger buttons and a left-aligned desktop title. The menu appears only during play.

## 1.3.0-rc.1 — Ascendancy test candidate

- New standalone Ascendancy game type for 3–6 players in solo and multiplayer.
- Commodity economy, development tracks, Guardian ranks and readiness, Perimeters and specialized Bases.
- Event die, Marauder route, raid defence and compulsory choices; progress-card effects and Trade Envoy.
- Shared engine and UI, original Colony art, and backward-compatible Base/Frontier game state. Habitat → Outpost → Base terminology.
- Expanded regression, complete-game simulation, browser, multiplayer and privacy qualification.

Restricted testing candidate; not a stable release.

## 1.3.0-rc.2 — Ascendancy acceptance fixes

- Reserve the home header and backdrop on first paint and restore the cached display name without waiting for sprite loading.
- Give the Marauder track a compact S-shaped route; space the map-side references evenly.
- Keep the desktop Development guide full-height during transient notices; enlarge the Commerce button graphic.
- Give commodity cards opaque dark-grey gradient faces, light inset margins and smaller artwork for clean stacking.
- Render the Trade Envoy above the resource artwork without obscuring the number.
- Scale map Guardian chits slightly below Habitat size and inset the helmet artwork inside the ring while retaining rank and readiness.
- Show the required card count at the start of compulsory progress-card discards and gifts, rather than a blank panel.

## 1.3.0-rc.3 — Ascendancy refinement

- Increase equal board-guide gaps to 42 world pixels and simplify Development references, retaining the level count without duplicate numbered boxes.
- Use the approved Data, Money and Credentials card artwork and terminology, with a matching coin-stack Commerce icon. Ledger keys and game rules are unchanged.
- Match next-upgrade commodity cards to Building costs card dimensions.

## 1.3.0-rc.4 — Compact Marauder route

- Draw the route along the external hex-edge lattice with seven equal edge-length advances and eight stops, without empty hex outlines. Connect its final stop to the board with an unused coastal triangle.
- Keep the standard stop circle at the destination; display the coloured Marauder there during the attack notice, then return it to the start. Preserve the underlying raid rules and saved state.
- Keep route and guide footprint stable and decorative station pads clear of the route.
