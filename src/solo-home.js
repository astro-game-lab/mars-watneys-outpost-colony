import { setupControls } from "./selection.js";
import { assignSeats } from "./rules/engine.js";
import { uniform, boardFor } from "./rules/world.js";
import { homeFeed, layoutField, soloName, showGuest } from "./online.js";
import { solo } from "./solo.js";
import { levels, botNames } from "./bot.js";
import { colors, colorNames } from "./art.js";
// Retire the two pre-live game keys without touching guest identity.
try {
  localStorage.removeItem("colony.solo");
} catch {}
try {
  sessionStorage.removeItem("colony.activeSolo");
} catch {}
const escape = (name) =>
  name
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function team(profile, seats, game) {
  const order = game.view().config.assignment?.colors;
  const remaining = colors.filter((c) => c !== profile.color);
  return [
    { name: escape(profile.name), color: profile.color },
    ...botNames[profile.level].slice(1, seats).map((name, i) => ({
      name,
      color: order ? colors[order[i + 1]] : remaining[i],
    })),
  ];
}
export function soloHome(root, begin, live) {
  function landing() {
    root.innerHTML =
      '<form class="solo landing"><small>ASTRO GAME LAB</small><h1>Mars: Watney\'s Outpost - <em>Colony</em></h1><p>Build your Martian outpost.</p>' +
      '<section id="inbox" aria-live="polite"></section>' +
      '<button id="solo" type="button" class="primary">Play solo</button> <button type="button" id="create">Start multiplayer game</button> <button type="button" id="join">Join multiplayer game</button> ' +
      "</form>";
    const tools = document.querySelector("#tools");
    const bar = document.querySelector("#crew");
    const menu = document.querySelector("#menu");
    const stop = homeFeed(root.querySelector("#inbox"), (intent) =>
      goOnline(intent),
    );
    function depart() {
      stop();
      tools.hidden = true;
      tools.replaceChildren();
      bar.textContent = "Single player";
    }
    function goOnline(intent) {
      depart();
      live(intent);
    }
    function startSolo() {
      depart();
      setup();
    }
    root.querySelector("#solo").onclick = startSolo;
    for (const op of ["create", "join"])
      root.querySelector("#" + op).onclick = () => goOnline({ op });
    menu.onclick = () => {
      tools.hidden = !tools.hidden;
      tools.replaceChildren();
      if (tools.hidden) return;
      for (const [title, run] of [
        ["Start solo game", startSolo],
        ["Start multiplayer game", () => goOnline({ op: "create" })],
        ["Join multiplayer game", () => goOnline({ op: "join" })],
      ]) {
        const button = document.createElement("button");
        button.textContent = title;
        button.onclick = run;
        tools.append(button);
      }
    };
  }
  function setup() {
    document.querySelector("#menu").onclick = landing;
    root.innerHTML =
      '<form class="solo"><small>SINGLE PLAYER</small><h2>Start game</h2>' +
      '<div class="field">Colour <select aria-label="Colour" id="color">' +
      "</select></div>" +
      '<div class="field">Opponents <select aria-label="Opponents" id="opponents"><option value="2">2 bots</option><option value="3">3 bots</option><option value="4">4 bots</option><option value="5">5 bots</option></select></div>' +
      '<div class="field">Difficulty <select aria-label="Difficulty" id="level">' +
      levels
        .map(
          (l) =>
            "<option " +
            (l === "Medium" ? "selected" : "") +
            ">" +
            l +
            "</option>",
        )
        .join("") +
      "</select></div>" +
      layoutField() +
      '<div class="toggle">Fair Space Pirate<input aria-label="Fair Space Pirate" type="checkbox" id="fairSolo" checked></div>' +
      '<button class="primary">Start game</button> <button type="button" id="back">Back</button></form>';
    const opponents = root.querySelector("#opponents"),
      color = root.querySelector("#color");
    let chosen = false;
    color.onchange = () => {
      chosen = true;
    };
    function palette() {
      const size = boardFor(Number(opponents.value) + 1).colors.length;
      if (color.options.length === size) return;
      const prior = color.selectedIndex;
      color.replaceChildren(
        ...colorNames
          .slice(0, size)
          .map((name, i) => new Option(name, colors[i])),
      );
      if (prior >= size) chosen = false;
      color.selectedIndex = chosen ? prior : uniform(size);
    }
    opponents.onchange = palette;
    const selection = setupControls(root, opponents);
    palette();
    root.querySelector("#back").onclick = landing;
    const form = root.querySelector("form");
    const start = form.querySelector(".primary");
    start.disabled = true;
    start.textContent = "Preparing…";
    soloName().then((name) => {
      if (!form.isConnected) return;
      showGuest(document.querySelector("#crew"), name);
      start.textContent = "Start game";
      start.disabled = false;
      form.onsubmit = (e) => {
        e.preventDefault();
        const val = (id) => root.querySelector("#" + id).value;
        const profile = {
          level: val("level"),
          name,
          color: val("color"),
        };
        const config = {
          ...selection(),
          seats: Number(val("opponents")) + 1,
          mode: val("layout"),
          fair: root.querySelector("#fairSolo").checked,
        };
        const game = solo({
          profile,
          config: assignSeats(config, colors.indexOf(profile.color)),
        });
        begin(game, team(profile, config.seats, game), profile.level);
      };
    });
  }
  landing();
}
