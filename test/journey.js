import { create, replay, step } from "../src/rules/engine.js";
import { finish, send, seeded, check } from "./scenario.js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

export function journey() {
  let last, station, build, base;
  finish(3, "fixed", (s, action) => {
    last = { s, action };
    if (action.type === "base" && !base) base = { s, action };
    if (action.rate === 3) station = { s, action };
    if (action.type === "habitat" && s.phase === "action")
      build = { s, action };
  });
  const final = send(last.s, last.action);
  return { final, station, build, base };
}

// All test checkpoints are replayable states, never edited hands or pieces.
export function opening(kind, poor = false, fair = false, beforeBuy = false) {
  const top = { guardian: 0, point: 14, roads: 19, plenty: 21, monopoly: 23 };
  const rng = seeded(44);
  let s = create({ mode: "fixed", fair }, (n) =>
    kind === "crowded" && n >= 21
      ? [0, 14, 19, 21, 23][n - 21]
      : n === 25
        ? (top[kind] ?? 0)
        : rng(n),
  );
  s = send(s, "start", 0, () => 5);
  for (const id of [1, 2]) s = send(s, "start", id);
  const roll = (n) => {
    const a = Math.min(6, n - 1);
    const draws = [a - 1, n - a - 1];
    s = send(s, "roll", s.active, () => draws.shift());
  };
  if (poor) {
    roll(2);
    return s;
  }
  // Food, water, oxygen, power and materials from preset sites.
  for (const n of [3, 4, 5, 11, 9, 3, 4, 4, 4, 11, 11, 11, 11, 11, 11]) {
    roll(n);
    s = send(s, "end");
  }
  roll(5);
  if (kind === "crowded") {
    // End each round on the original actor. Produce the cost of the next card.
    for (let i = 0; i < 5; i++) {
      s = send(s, "buy");
      for (const n of [3, 4, 5]) {
        s = send(s, "end");
        roll(n);
      }
    }
    for (let i = 0; i < 12; i++) {
      s = send(s, "end");
      roll(3);
    }
    assert.ok(s.players[0].hand.F >= 10);
    assert.equal(new Set(s.players[0].cards.map((c) => c.kind)).size, 5);
  } else if (kind && !beforeBuy) {
    s = send(s, "buy");
    assert.equal(s.players[0].cards[0].kind, kind);
    s = send(s, "end");
    for (let i = 0; i < 2; i++) {
      roll(2);
      s = send(s, "end");
    }
  }
  check(s);
  assert.deepEqual(replay(s), s);
  return s;
}

// Browser-only network interception supplies trusted random outcomes/checkpoints.
// No fixture selector, injected state or seed override in the served product.
export async function mount(page, s, run, draws) {
  const source = readFileSync("src/local.js", "utf8");
  const script = run
    ? source
        .replace(
          "let state = create(config);",
          "const tape=" +
            JSON.stringify([...s.initial, ...s.log.flatMap((e) => e.random)]) +
            ";let state=create(config,()=>tape.shift());",
        )
        .replace(
          "step(state, command)",
          "step(state, command,()=>tape.shift())",
        )
    : source.replace(
        "let state = create(config);",
        "let state=" + JSON.stringify(s) + ";",
      );
  await page.unroute("**/src/local.js");
  await page.route("**/src/local.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: draws
        ? "const outcomes=" +
          JSON.stringify(draws) +
          ";" +
          script.replace(
            "step(state, command)",
            "step(state, command,()=>outcomes.shift())",
          )
        : script,
    }),
  );
  await page.goto("http://127.0.0.1:8080/?test-table");
  await page.getByText("Begin game").click();
}

export async function walk(page, final) {
  await mount(page, final, true);
  const actions = final.log.map((e) => e.command.action);
  const result = await page.evaluate((actions) => {
    const $ = (q) => document.querySelector(q);
    function click(q) {
      const el = $(q);
      if (!el || el.disabled) throw Error("Unavailable " + q);
      el.click();
    }
    function target(id) {
      const el = $('[data-id="' + id + '"]');
      if (!el) throw Error("Missing " + id);
      el.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    }
    function resource(k) {
      click("#hand button:nth-child(" + ("PMOFW".indexOf(k) + 1) + ")");
    }
    let awards = 0;
    for (const [i, a] of actions.entries()) {
      try {
        if ($('[aria-label="Reveal hand"]')) {
          if ($("#hand")) throw Error("Hand leaked");
          click("#info .primary");
        }
        switch (a.type) {
          case "start":
          case "roll":
            click("#actions .primary");
            break;
          case "end":
            click(".end");
            break;
          case "road":
          case "habitat":
          case "base":
            target(a.edge || a.vertex);
            click("#info .primary");
            break;
          case "discard":
            for (const [k, n] of Object.entries(a.pay))
              for (let i = 0; i < n; i++) resource(k);
            click("#panel .danger");
            break;
          case "pirate": {
            target(a.tile);
            const victim = [
              ...document.querySelectorAll("#info .primary"),
            ].find((b) =>
              a.victim === null
                ? b.getAttribute("aria-label") === "Take nothing"
                : b.getAttribute("aria-label") ===
                  "Take a resource from " + ["Vega", "Atlas", "Nova"][a.victim],
            );
            victim.click();
            break;
          }
          case "buy":
            click(".buy");
            click("#panel .primary");
            break;
          case "exchange":
            click(".trade");
            for (let j = 0; j < a.rate; j++) resource(a.give);
            click("#panel .ask");
            click(
              "#selector button:nth-child(" +
                ("PMOFW".indexOf(a.take) + 1) +
                ")",
            );
            click("#panel .supply,#panel .station");
            break;
          default:
            throw Error("Unexpected command");
        }
        if ($("#notice").textContent.includes("Longest Road")) awards++;
      } catch (e) {
        throw Error(
          i +
            " " +
            JSON.stringify(a) +
            " " +
            e.message +
            " " +
            document.body.innerText.slice(-300),
        );
      }
    }
    return [$("#results h2")?.textContent, awards];
  }, actions);
  assert.equal(result[0], "Vega wins");
  assert.ok(result[1] > 0);
  console.log(actions.length, "commands through UI to victory");
}
