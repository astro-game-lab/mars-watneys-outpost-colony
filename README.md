# Mars: Watney’s Outpost – Colony

Build a settlement on Mars, connect habitats and trade for the resources you need. Play Base, Frontier (ten scenarios), Ascendancy, Dominion (ten combined scenarios), Prosperity (ten scenarios), or Discovery (seven scenarios). The game supports 3–6 seats, depending on scenario. Try solo play against bots or host a live game on your computer.

## Run locally

Use Node.js 24 with npm. From the repository root run

```sh
npm ci --ignore-scripts
npm run live
```

Open **http://127.0.0.1:8787**. Choose **Play solo** or **Start multiplayer game**. For multiple human seats on one computer, open the same address in separate browser profiles. Tabs sharing a profile share a guest identity. Use Ctrl+C to stop the server.

For solo play without the multiplayer service, install Python 3 and run `npm start`. Open **http://127.0.0.1:8080**. This shortcut builds the client using Node and serves it on loopback. It requires no installed npm dependencies.

## Playing

Use the in-game menu to jump to Building costs or Mission, plus Development, Hauler and Discovery mission progress guides in applicable scenarios. You can also pan beyond either side of the board to find these cards. Close each independently and use its square icon to reopen it.

Select the player count, difficulty and game type. Frontier adds Rovers, exploration, Research Stations, Pirate Outposts and Great Projects. The scenario determines available board layouts. Ascendancy adds Data, Money and Credentials, development tracks, Guardians and Perimeters, specialist Bases, progress cards, the Trade Envoy and a shared defence against Marauders. Dominion combines both styles, with five new exploration and cooperative scenarios. Frontier also includes Sentinel Outbreak, with advancing environmental threats and Guardian recovery. Prosperity adds Field Survey, Canyons, Trade Routes, Occupation and Freight, plus Marauder Siege, Economic Supremacy, Badlands Cargo, Territorial Trade and Canyon Defense. All ten support 3–6 players. Samples, Credits, canyon Bridges, Carriers, localized Marauders and Haulers add scenario-specific choices. Discovery adds New Horizons, Pirate Outposts, Meteorite Recovery, Research Partnerships, Grand Discovery, Martian Renaissance and Survey Expedition for 3–6 seats. Expedition Rovers discover concealed terrain and transport Colonists, Crew and mission cargo. With five or six seats, watch the prompt for your part of the paired turn.

Drag or use the arrow keys to pan. On phones, pinch between normal and overview scale. Tap a special marker for an explanation. Tab moves between controls and Enter or Space selects. The menu includes building costs and the option to leave.

Solo state lives in the current page and has no timers. Human multiplayer turns have a five-minute action clock, ten-second roll clock, and capped 30-second additions for committed actions. Trade and other-player mandatory responses have separate 30-second clocks. A temporary connection interruption, refresh or closed tab can resume the same authenticated seat within five minutes of its last heartbeat; explicit Leave or a missed five-minute presence deadline replaces that seat with a bot. Games retire when all humans have left or been replaced. The existing 24-hour inactive-game limit remains a fallback; polling, bots and spectators do not extend that limit. See [multiplayer clocks and seat recovery](docs/multiplayer-turn-timers.md).

## Development and rights

See [development and testing](DEVELOPMENT.md) for local setup and qualification.

Original software and documentation use the [MIT licence](LICENSE). Authored artwork uses [CC BY 4.0 with exclusions](LICENSE-ASSETS.md). See the [credits](ATTRIBUTIONS.md) for sources and changes. Generated art, the WebP images and third-party scenario arrangements are excluded from these grants.

This is an unofficial fan work inspired by Andy Weir’s *The Martian*. Neither licence grants rights to the Watney name or character, third-party branding or rulebook material. No endorsement is implied.
