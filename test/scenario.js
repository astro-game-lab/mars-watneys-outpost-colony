import assert from "node:assert/strict";
import { create, step, legal, inventory, replay } from "../src/rules/engine.js";
import { types, count, boardFor, graph } from "../src/rules/world.js";
export function seeded(seed) {
  return (n) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  };
}
export const cmd = (s, action, actor = s.active) => ({
  id: "cmd-" + s.revision,
  actor,
  revision: s.revision,
  version: 1,
  action,
});
export const send = (s, c, actor = s.active, rng = () => 0) =>
  step(s, cmd(s, typeof c === "string" ? { type: c } : c, actor), rng);
export function check(s) {
  const { deck, graph, incident, bank } = boardFor(s.config.seats);
  assert.equal(s.log.length, s.revision);
  const hands = [s.bank, ...s.players.map((p) => p.hand)];
  for (const k of types) {
    assert.ok(hands.every((h) => Number.isInteger(h[k]) && h[k] >= 0));
    assert.equal(
      hands.reduce((a, h) => a + h[k], 0),
      bank,
    );
  }
  assert.deepEqual(
    [
      ...s.deck,
      ...s.players.flatMap((p) => [...p.played, ...p.cards.map((c) => c.kind)]),
    ].sort(),
    deck.slice().sort(),
  );
  for (const id of Object.keys(s.roads))
    assert.ok(graph.edges.has(id) && s.players[s.roads[id]]);
  for (const [v, b] of Object.entries(s.buildings)) {
    assert.ok(
      graph.vertices.has(v) &&
        (b.owner === null
          ? s.config.seats === 5 && s.config.mode === "fixed"
          : s.players[b.owner]),
    );
    assert.ok(
      incident[v].every((e) => e.ends.every((w) => w === v || !s.buildings[w])),
    );
  }
  for (const p of s.players) {
    assert.ok(Object.values(inventory(s, p.id)).every((n) => n >= 0));
  }
}
// Compare scores on full command histories. Isolated resource tests also
// use partial position fixtures with no score calculation.
export function checkScores(s) {
  for (const p of s.players) {
    const stock = inventory(s, p.id);
    const visible =
      5 -
      stock.habitat +
      2 * (4 - stock.base) +
      2 * Number(s.route === p.id) +
      2 * Number(s.army === p.id);
    const revealed =
      p.id === s.winner ? p.cards.filter((c) => c.kind === "point").length : 0;
    assert.equal(p.points, visible + revealed);
  }
}
export function discard(hand, n) {
  const pay = {};
  for (const k of types) {
    const amount = Math.min(n, hand[k]);
    if (amount) pay[k] = amount;
    n -= amount;
  }
  return { type: "discard", pay };
}
// Scripted integration fixture: no state edits or privileged commands.
// Seat zero develops its network. Other seats roll, resolve obligations and pass.
export function finish(seats, mode, observe = () => {}) {
  const rng = seeded(18);
  let s = create({ seats, mode, fair: seats === 4 }, rng);
  const seen = [];
  while (s.phase !== "finished" && s.revision < 1600) {
    check(s);
    const actor =
      s.phase === "discard" ? Number(Object.keys(s.owed)[0]) : s.active;
    const options = legal(s, actor);
    const first = (type) => options.find((a) => a.type === type);
    let action = options[0];
    if (s.phase === "initialHabitat") {
      const resources = (v) =>
        graph.vertices
          .get(v)
          .tiles.map((t) => s.tiles.find((x) => x.id === t).resource)
          .filter((k) => k !== "B");
      const owned = Object.keys(s.buildings)
        .filter((v) => s.buildings[v].owner === actor)
        .flatMap(resources);
      const value = (a) =>
        new Set([...owned, ...resources(a.vertex)]).size * 5 +
        resources(a.vertex).length;
      action = options.sort((a, b) => value(b) - value(a))[0];
    }
    if (s.phase === "discard")
      action = discard(s.players[actor].hand, s.owed[actor]);
    if (s.phase === "action" && actor === 0) {
      const hand = s.players[0].hand;
      const exchange = options.find(
        (a) => a.type === "exchange" && !hand[a.take],
      );
      action =
        first("base") ||
        first("habitat") ||
        exchange ||
        first("road") ||
        first("buy") ||
        first("end");
    }
    assert.ok(action, s.phase);
    observe(s, action);
    seen.push(action.type);
    s = send(s, action, actor, rng);
  }
  check(s);
  assert.equal(s.phase, "finished");
  assert.equal(s.winner, 0);
  assert.ok(s.players[0].points >= 10);
  assert.deepEqual(replay(JSON.parse(JSON.stringify(s))), s);
  assert.throws(() => send(s, "end"), /finished/);
  return {
    seats,
    mode,
    commands: s.revision,
    turns: s.turn + 1,
    winner: s.winner,
    points: s.players[0].points,
    actions: [...new Set(seen)],
  };
}
