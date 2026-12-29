import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { assignSeats, create, legal, replay } from "../src/rules/engine.js";
import { graph, incident } from "../src/rules/world.js";
import { seeded, send } from "./scenario.js";

const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
// Captured at stable 43cd250. No regeneration during normal tests.
const expected = [
  "ad6082225c9f09f25cf38f106557c614855a5acfec9c30d97180c6ff56ca6448",
  "e3f01230b7d51c6591e4371b68601ec6a3cafe9c1b4508f983fe5182f28507de",
  "e9d1136bb354104f142032840855e01e2f3eb0252b7ab0f347f7933ddb71a56d",
  "c12d6748ec605c67028595c765e1186d58cec3696be7037fc6a9ce0ce9421521",
  "9f4b38ee19edf3837903b51a6d7162c2adbaff5f05f669121ed426d74f19c707",
  "137e665b92d50a7473fd84eea3627a05066f1d550ea7daf6df707eb75f28be6e",
  "77aed1baf5f035d531992e79f758528d240d613a78f64c16d938d8489f3a2ac1",
  "a1ed15ef5ce69013e747a907f0794792013444d7aef32ce1a94f4b3a85e9bb83",
  "d3e20292a6483010ba43e92238edd5732eb83692170b79909c9199a5ae592eff",
];
test("v1 ordered graph, RNG calls, full setup state, legal choices and serialized replay", () => {
  const hashes = [
    digest([
      graph.tiles,
      [...graph.vertices],
      [...graph.edges],
      graph.perimeter,
      incident,
    ]),
  ];
  for (const seats of [3, 4])
    for (const mode of ["fixed", "variable"])
      for (const legacy of [true, false]) {
        const rng = seeded(8900 + seats),
          calls = [];
        const draw = (n) => {
          const value = rng(n);
          calls.push([n, value]);
          return value;
        };
        const config = { seats, mode };
        let s = create(legacy ? config : assignSeats(config, null, draw), draw);
        const stages = [s];
        while (s.phase !== "roll") {
          assert.ok(s.revision < 50);
          s = send(s, legal(s, s.active)[0], s.active, draw);
          stages.push(s);
        }
        s = send(s, "roll", s.active, draw);
        assert.deepEqual(replay(JSON.parse(JSON.stringify(s))), s);
        hashes.push(digest([calls, stages, s, legal(s, s.active)]));
      }

  assert.deepEqual(hashes, expected);
});
