# Discovery 1.7 / map revision 2027

This manifest pins the original Colony data representation of the seven owner-approved profiles. Geometry is transcribed from the published setup diagrams, not from the illustrative concept previews; no source art, table scans or rulebook text are packaged. Ruleset 1, map revision 2027, `mode: variable`; each profile supports exactly 3, 4, 5 and 6 players. The larger seat bands use the same map for either count. See `discovery-rule-manifest.md` for rules, scoring, costs and timing.

## Sources reviewed visually

- [2025 E&P Mission Guide, Book 2](https://www.catan.com/sites/default/files/2025-04/CN3085%20CATAN%20%E2%80%93%20E%26P%20Missions.pdf): PDF pp. 3–5 (starting island, Land Ho map), 8–9 (Pirate Lairs map and opening anchorage markers), 14–15 (Fish map and mission facility), 16–17 (Spices map), 18–19 (Innovation and full scenario).
- [2025 E&P Rulebook, Book 1](https://www.catan.com/sites/default/files/2025-04/CN3085%20CATAN%20%E2%80%93%20E%26P%20Rulebook.pdf): PDF pp. 3–4 (hex inventories, six private number discs per region, mission and Council component imagery), 5–7 (full scenario diagram extends across facing pages; inspected with both pages aligned), 8–15 (terrain and mission semantics). Enlarged p. 3 benefit icons confirm north intelligence die **5**, south intelligence die **4**. The Council art has north/south delivery anchors.
- [2025 E&P 5–6-player guide](https://www.catan.com/sites/default/files/2025-04/CN3086%20CATAN%20%E2%80%93%20E%26P%205-6%20Expansion%20Rules.pdf): PDF p. 2 (eight additional explorer terrain tiles and six number discs, nine sea tiles), pp. 4–7 (all four enlarged expedition maps, actual row/region shapes and component tables). No official enlarged Land Ho map exists; see adaptation below.
- [Official FAQ](https://www.catan.com/faq/explorer-pirates): confirms the built-in starting pasture's #6 disc, parallel coastal roads/rovers, immediate extra movement from a Research benefit and voyages between the home island and Mission Control.
- [2025 E&P + C&K crossover](https://www.catan.com/sites/default/files/2025-08/ExplorersPirates%20w%20CnK.pdf), pp. 1–2: full expedition topology with altered home terrain composition and region-bound Guardians; no dedicated 5–6 map.
- [2025 E&P + T&B crossover](https://www.catan.com/sites/default/files/2025-08/ExplorersPirates%20w%20TnB.pdf), p. 1: six illustrated exterior survey grounds and optional basin replacing central #12 and one Water terrain; no dedicated 5–6 map.

## Canonical geometry

Map templates use the same integer pointy-top lattice as `compileSlots` and `compileBoard`. Rows are numbered top-down from zero; columns start at zero on the left of each row. Position `[x,r]` is `[2*c-min(r,last-r),r]`, with graph tile center `y=3*r`, vertex IDs `v{x},{y}` and edges `e{ordered endpoint IDs}`. Each row normally has `top+min(r,last-r)` cells. Remove the final column in the central row because the white-outlined protrusion is a sea *frame* piece, not a placeable tile. Peripheral frame edges are navigable and may adjoin known land or fog; neither fictitious sea tiles nor pirate destinations are added there. The one left-side built-in terrain hex is real playable land. This distinction reconciles the official inventory tables and actual visual footprint.

Both exploration regions are laid out as mirror images vertically, preserving the exact north row positions and reflecting onto the south rows. The following row coordinates are north **column indexes**, grouped by row zero outward. `a..b` means every integer in that interval. The source templates in `src/discovery-maps.js` are the executable contract.

| Profile family | Band | Top row width | North fog columns in each row (top to middle) | South | Tiles / home / fog per region / transit |
|---|---:|---:|---|---|---|
| New Horizons, Survey Expedition | 3–4 | 6 | `4,5 / 4..6 / 4,6,7` | mirrored | 50 / 15 / 8 / 19 |
| New Horizons, Survey Expedition | 5–6 | 7 | `4,6 / 4..6 / 4..7 / 5,7` | mirrored | 78 / 22 / 11 / 34 |
| Pirate Outposts | 3–4 | 7 | `4..6 / 4..7 / 4,5,7,8` | mirrored | 57 / 15 / 11 / 20 |
| Pirate Outposts | 5–6 | 7 | `4,6 / 4..7 / 4..8 / 5,7,9` | mirrored | 78 / 22 / 14 / 28 |
| Meteorite Recovery | 3–4 | 7 | `4..6 / 4..7 / 4,5,7,8` | mirrored | 57 / 15 / 11 / 20 |
| Meteorite Recovery | 5–6 | 8 | `4,6,7 / 4..8 / 4,5,6,9 / 5,7,8,10` | mirrored | 87 / 22 / 16 / 33 |
| Research Partnerships | 3–4 | 8 | `4..7 / 4..8 / 4,5,7,9` | mirrored | 64 / 15 / 13 / 23 |
| Research Partnerships | 5–6 | 8 | `4,6,7 / 4..8 / 4,5,6,9 / 5,7,8,10` | mirrored | 87 / 22 / 16 / 33 |
| Grand Discovery, Martian Renaissance | 3–4 | 9 | `4..8 / 4..9 / 4,5,7,9,10` | mirrored | 71 / 15 / 16 / 24 |
| Grand Discovery, Martian Renaissance | 5–6 | 9 | `4,6,8 / 4..9 / 4..10 / 5,7,9,11` | mirrored | 96 / 22 / 20 / 34 |

The transit count includes Mission Control as a sea-class facility where applicable, rather than treating it as productive land. The Book 2 face-up tables omit the built-in extra terrain hex and count a Council separately. Thus the actual tile count includes both when appropriate. Fish for Catan p. 14 does not draw a Council icon; p. 15 explicitly requires it and its anchors. Colony places it at the corresponding central coastal sea tile in the p. 16 and p. 6–7 diagrams (small row 3 column 3; large row 4 column 4, illustrated in the extension). This resolves the visual omission without changing route footprint. The two marked anchors are corners 0,3 clockwise from north. The Council is not a land tile or pirate destination.

## Starting island

Home occupies the first `home row length` columns of each row. Exact small lengths `[2,2,2,3,2,2,2]`, large `[2,2,2,3,4,3,2,2,2]`. Small production-number rows use `[11,9] / [3,8] / [4,10] / [6,12,8] / [10,4] / [11,6] / [3,5]`. Large rows `[2,9] / [11,8] / [4,10] / [10,3,8] / [6,5,4,5] / [3,10,6] / [8,4] / [11,6] / [12,9]`. No #7 token. With the Survey Basin, its replaced number is absent.

The small Land Ho teaching board uses the painted diagram terrain order (`W,P / F,O / M,O / M,W,P / F,O / P,M / W,P`); the extra #6 tile is Materials in that specific diagram (where the other printed diagrams show Oxygen). The owner-approved variable profile allows players to choose their opening placements instead of forcing source teaching colors. All other maps pin the #6 extra central-left tile to Oxygen, including Survey Expedition; the remaining 14 or 21 terrain faces are shuffled against the fixed number locations from the public layout seed. Small variable ordinary pool M2/P4/O3/F2/W3. Large variable ordinary pool M3/P5/O5/F3/W5. Martian Renaissance swaps one P for one F in each band per crossover's altered source stock. Opening Depot sites are the eastern two corners of each row's final home tile, yielding exactly 14 small and 18 large marked vertices. Starting Habitats/Outposts may occupy other valid home vertices subject to ordinary distance rules. Every marked anchor touches a known traversable edge. Open frame coast edges and ordinary roads may coexist as defined by the original rules. The map contains no Trading Station/port tokens in Discovery.

## Concealed pool inventories (engine-private; no hidden assignments in geometry)

North normal resource faces small M1/P1/O1/F1/W2; South M1/P1/O1/F2/W1. Large North adds P1/F1/W1, giving M1/P2/O1/F2/W3. Large South adds M1/O1/W1, giving M2/P1/O2/F2/W2. Number disc draws: small North `[3,4,5,6,9,10]`; South `[4,5,8,9,10,11]`. Larger North additionally `[2,5,9]`, South `[3,4,10]`. Ordinary terrain-number assignment is independent, with no number on open terrain, Pirate Outpost, Meteorite Field or Research Station. Captured Mint uses the separate shuffled global counter values in the rule manifest.

The following are additional concealed face counts **per region**, excluding ordinary six/nine resource faces. `N/S` are north/south counts. Every inventory plus ordinary resource count equals its fog slots, after the one explicit draw omission below.

| Profile | Band | Open N/S | Pirate Outpost N/S | Meteorite Field N/S | Research Station N/S |
|---|---:|---:|---:|---:|---:|
| New Horizons / Survey Expedition | 3–4 | 2/2 | 0/0 | 0/0 | 0/0 |
| New Horizons / Survey Expedition | 5–6 | 2/2 | 0/0 | 0/0 | 0/0 |
| Pirate Outposts | 3–4 | 2/2 | 3/3 | 0/0 | 0/0 |
| Pirate Outposts | 5–6 | 1/1 | 4/4 | 0/0 | 0/0 |
| Meteorite Recovery | 3–4 | 0/0 | 3/2 | 2/3 | 0/0 |
| Meteorite Recovery | 5–6 | 0/0 | 4/4 | 3/3 | 0/0 |
| Research Partnerships | 3–4 / 5–6 | 1/1 | 0/0 | 3/3 | 3/3 |
| Grand Discovery / Martian Renaissance | 3–4 / 5–6 | 1/1 | 3/3 or 4/4 | 3/3 | 3/3 |

Small Meteorite Recovery uses 2 randomly selected north field indices from 1,2,3 (p. 14 footnote). The engine removes a matching candidate privately through the authoritative random tape before privately shuffling the remaining pool; the public seed can never expose the omitted index. Its south has only two outposts per the authorized 2025 table; one unused counter is normal. Other Recovery profiles use all six field indices (north 1–3, south 4–6). Research Stations have one `drive`, `intelligence`, and `exchange` benefit in each region; north intelligence 5, south 4. Public research benefit metadata appears only after reveal. No private special arrangement is chosen by the map generator.

## Explicit adaptations

- **Large New Horizons and Survey Expedition:** start from the official larger Pirate Outposts frame footprint and home island. Preserve all nine normal explored-land faces and both ordinary sea faces in each exploration region. Convert three former fog positions in each region into known sea (instead of adding artificial mission tiles). Eleven fog positions per region are arranged in the staggered region pattern above, with a continuous central and outer transit corridor. The six-seat starting-island Depot count grows from 14 to 18. This is an owner-authorized Colony map adaptation, not an official scenario diagram. Balance and pacing remain subject to full seeded game qualification.
- **Survey Expedition:** include six exterior grounds at small virtual `[x,r]` coordinates `[1,-1],[-2,0],[-4,2],[-4,4],[-2,6],[1,7]`, transcribing the positions illustrated in the official crossover. The larger map adds left-side grounds for eight total `[1,-1],[-2,0],[-4,2],[-5,3],[-5,5],[-4,6],[-2,8],[1,9]`. Each decorative location shares exactly two real home edges and three playable vertices, never extending the graph or becoming a Rover tile. Distribute existing Prosperity Survey Site numbers `[4,5,6,8,9,10]` and larger extra `[5,9]` via public seed. Include the optional Basin on small center #12 (row3 col1) and large interior #4 (row4 col2); replace one Water face and that number disc, preserving all marked coast sites and the extra #6 terrain. Both Basin number sets are `[2,3,11,12]` for the single included Basin. Larger Basin and larger survey positions are explicitly Colony adaptations. Samples remain hand assets, not expedition cargo. No pirate or Council is introduced by this crossover.
- **Martian Renaissance:** use exact Grand Discovery graph for each seat band, with the prescribed one P-to-F substitution in the ordinary home terrain pile and separate defender/raid mechanics. The 5–6 adaptation reuses the larger official full map rather than inventing extra mission stocks. No additional public terrain or pirate site identities added before reveal.

## Public contract / validation

`discoveryMap(config,seed)` returns immutable `{graph,assignment,concealed,public,starts}`. `graph` is compiled canonical topology; every initial concealed tile has `kind:'unknown'`, stable positional ID and public region, with corresponding `assignment` `{id,resource:'unknown',number:null,region}`. `concealed.north/south` are **unshuffled** inventory arrays plus private number arrays and optional omit descriptor; the authoritative engine uses independent recorded random draws and never projects them. Public metadata: `{missionControl:{tile,vertices}|null,surveySites:[{id,center,edges,vertices,number}],surveyBasins:[{id,numbers}],regions:{tileId:region},pirateFrame:[x,y]|null,pirateExcluded:[tileId]}`. Revealed site metadata belongs to state, projected only after discovery; `pirateFrame` is only an optional marker and not a tile. `starts:{homeVertices,coastalVertices,deliveryVertices}` are public legal geometry sets. Crew/cargo, live move allowance, revealed site statuses, Mint production and event details are authoritative game state, never attached to hidden geometry.

The `test/discovery-maps.test.js` suite checks all 28 pinned configs × seeds 0, 1, 42, 31337 and 2^32−1 (140 configurations), known and concealed inventory, terrain and special count, research die/region, exact graph references, connected transit including frame routes, existence of spaced starting Depots, Mission Control anchors, Survey constraints, frozen deterministic results and unsupported input rejection. All 29 test cases pass. Reachability checks demonstrate every hidden tile touches a navigable edge endpoint regardless of terrain draw; simulated all-player opening balance and actual game/replay/renderer qualification remain separate stages.
