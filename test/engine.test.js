import test from "node:test";
import assert from "node:assert/strict";
import {
  create,
  step,
  project,
  legal,
  replay,
  inventory,
} from "../src/rules/engine.js";
import {
  uniform,
  graph,
  edges,
  vertices,
  world,
  types,
  bag,
  deck,
  count,
  score,
  longest,
  incident,
} from "../src/rules/world.js";
import { move, produce, roads, pirateTargets } from "../src/rules/actions.js";
import { check, cmd, send, seeded, finish } from "./scenario.js";

const blank = (phase = "action", fair = false) => {
  const s = create({ fair }, seeded(57));
  s.phase = phase;
  s.turn = 3;
  return s;
};
function fund(s, id, payment) {
  move(s.bank, s.players[id].hand, payment);
}
function grantCard(s, kind, id = 0, turn = 0) {
  const at = s.deck.indexOf(kind);
  assert.ok(at >= 0);
  s.deck.splice(at, 1);
  s.players[id].cards.push({ kind, turn });
}
function build(s, vertex, owner = 0, kind = "habitat") {
  s.buildings[vertex] = { owner, kind };
}
function next(s, type, id = s.active) {
  return legal(s, id).find((a) => a.type === type);
}
function reject(s, c, id = s.active) {
  const before = JSON.stringify(s);
  assert.throws(() => send(s, c, id));
  assert.equal(JSON.stringify(s), before);
}
for (const seats of [3, 4])
  for (const mode of ["fixed", "variable"])
    test(
      seats + " seats " + mode + " through victory, invariants and replay",
      () => finish(seats, mode),
    );

test("fixed setup pins starting production, pieces and markers", () => {
  const s = create({ seats: 4, mode: "fixed" }, seeded(5));
  assert.deepEqual(
    s.players.map((p) => types.map((k) => p.hand[k]).join("")),
    ["01011", "10110", "01110", "02010"],
  );
  assert.deepEqual(
    s.tiles.map((t) => t.number),
    [null, 8, 11, 6, 3, 4, 9, 10, 5, 12, 11, 5, 2, 9, 4, 8, 6, 3, 10],
  );
  assert.deepEqual(
    s.stations.map((t) => graph.perimeter.indexOf(t.edge)),
    [27, 0, 4, 7, 10, 14, 17, 20, 24],
  );
  check(s);
  assert.throws(() => create({ seats: 2 }));
  assert.throws(() => create({ mode: "custom" }));
});
test("variable setup conserves discs, frame attachment pairs and shuffled supplies", () => {
  const rng = seeded(698),
    variants = new Set(),
    tops = new Set();
  for (let i = 0; i < 200; i++) {
    const w = world(false, rng);
    variants.add(JSON.stringify(w.tiles));
    tops.add(w.deck.at(-1));
    assert.deepEqual(w.deck.slice().sort(), deck.slice().sort());
    assert.equal(w.tiles.find((t) => t.id === w.pirate).resource, "B");
    assert.equal(w.tiles.filter((t) => t.number === null).length, 1);
    assert.equal(
      w.tiles
        .map((t) => t.resource)
        .sort()
        .join(""),
      "BFFFFMMMOOOOPPPPWWW",
    );
    assert.equal(
      new Set(w.stations.flatMap((t) => graph.edges.get(t.edge).ends)).size,
      18,
    );
    assert.equal(
      w.stations
        .map((t) => t.resource)
        .sort()
        .join(""),
      "FMOPWanyanyanyany",
    );
    for (const e of edges)
      if (e.tiles.length === 2)
        assert.ok(
          !e.tiles.every((id) =>
            [6, 8].includes(w.tiles.find((t) => t.id === id).number),
          ),
        );
  }
  assert.equal(variants.size, 200);
  assert.equal(tops.size, 5);
});
test("highest tied seats reroll, snake reverses and grants only the second habitat", () => {
  let s = create({}, seeded(33));
  for (const n of [0, 5, 5, 5, 1]) s = send(s, "start", s.active, () => n);
  assert.equal(s.active, 1);
  for (const id of [1, 2, 0, 0, 2, 1]) {
    assert.equal(s.active, id);
    const first = inventory(s, id).habitat === 5;
    const action = next(s, "habitat");
    s = send(s, action);
    reject(s, "end");
    reject(s, {
      type: "road",
      edge: edges.find((e) => !e.ends.includes(action.vertex)).id,
    });
    const n = s.tiles.filter(
      (t) =>
        graph.vertices.get(action.vertex).tiles.includes(t.id) &&
        t.resource !== "B",
    ).length;
    assert.equal(count(s.players[id].hand), first ? 0 : n);
    s = send(s, next(s, "road"));
  }
  assert.equal(s.phase, "roll");
  assert.equal(s.active, 1);
  check(s);
});
test("bounded sampling rejects excess tail, both dice have independent draws", () => {
  const words = [4294967295, 4294967294, 7];
  assert.equal(
    uniform(6, () => words.shift()),
    1,
  );
  assert.equal(words.length, 0);
  const rng = () => {
    let x = seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    seed = x;
    return x >>> 0;
  };
  let seed = 416;
  const freq = Array(36).fill(0);
  for (let i = 0; i < 72000; i++)
    freq[6 * uniform(6, () => rng(2 ** 32)) + uniform(6, () => rng(2 ** 32))]++;
  assert.ok(freq.every((n) => Math.abs(n - 2000) < 190));
  const tape = [0, 5];
  const s = send(blank("roll"), "roll", 0, () => tape.shift());
  assert.deepEqual(s.dice, [1, 6]);
  assert.equal(s.phase, "pirate");
  assert.throws(() => send(blank("roll"), "roll", 0, () => 6));
});
test("protocol fences, invalid payloads, replay bounds and projections", () => {
  const s = create({}, seeded(3));
  const c = cmd(s, { type: "start" });
  const next = step(s, c, () => 1);
  assert.equal(s.revision, 0);
  assert.throws(() => step(next, c), /Duplicate/);
  assert.throws(() => step(next, { ...c, id: "other" }), /Stale/);
  assert.throws(() => step(s, { ...c, version: 2 }), /version/);
  reject(s, "start", 2);
  reject(s, { type: "start", extra: true });
  assert.throws(() => replay({ ...next, initial: [] }));
  assert.throws(() => replay({ ...next, initial: [...s.initial, 0] }));
  const a = blank();
  fund(a, 1, { M: 2 });
  grantCard(a, "point", 1);
  const b = structuredClone(a);
  b.players[1].hand = { ...bag(), F: 2 };
  b.bank.M += 2;
  b.bank.F -= 2;
  // Non-VP identities stay private; VP count is deliberately public.
  b.players[1].cards.push({kind:"guardian",turn:0});
  a.players[1].cards.push({kind:"roads",turn:0});
  b.deck.reverse();
  b.initial = [];
  assert.deepEqual(project(a, 0), project(b, 0));
  const pub = project(a);
  for (const key of ["initial", "log", "deck", "bank"])
    assert.ok(!(key in pub));
  assert.deepEqual(pub.actions, []);
  assert.equal(pub.players[1].development, 2);
  assert.equal(pub.players[1].points, 1);
  assert.equal(pub.players[1].vpCards, 1);
  assert.equal(pub.players[1].cards, undefined);
  b.players[1].cards[0].kind="guardian";
  assert.equal(project(b,0).players[1].points,0);
  assert.equal(project(b,0).players[1].vpCards,0);
  const own = project(a, 1);
  own.players[1].hand.M = 0;
  assert.equal(a.players[1].hand.M, 2);
  assert.equal(own.players[1].cards[0].kind, "point");
});
test("production, blocked terrain and per-resource shortage", () => {
  const s = blank();
  const t = graph.tiles[0];
  s.tiles[0] = { id: t.id, resource: "P", number: 2 };
  build(s, t.corners[0], 0, "base");
  s.pirate = t.id;
  produce(s, 2);
  assert.equal(s.players[0].hand.P, 0);
  s.pirate = graph.tiles[18].id;
  produce(s, 2);
  assert.equal(s.players[0].hand.P, 2);
  fund(s, 2, { P: 16 });
  build(s, t.corners[3], 1);
  produce(s, 2);
  assert.equal(s.bank.P, 1);
  delete s.buildings[t.corners[3]];
  produce(s, 2);
  assert.equal(s.players[0].hand.P, 3);
  check(s);
});
test("7, 8 and 9 cards, concurrent discard retries, no premature movement", () => {
  let s = blank("roll");
  [7, 8, 9].forEach((n, id) => fund(s, id, { [types[id]]: n }));
  const rng = [2, 3];
  s = send(s, "roll", 0, () => rng.shift());
  assert.deepEqual(s.owed, { 1: 4, 2: 4 });
  reject(s, { type: "discard", pay: { M: 3 } }, 1);
  reject(s, { type: "discard", pay: { P: 4 } }, 1);
  reject(s, "end");
  const c = cmd(s, { type: "discard", pay: { O: 4 } }, 2);
  s = send(s, { type: "discard", pay: { M: 4 } }, 1);
  assert.throws(() => step(s, { ...c, id: "retry" }), /Stale/);
  reject(s, { type: "discard", pay: { M: 4 } }, 1);
  s = send(s, c.action, 2);
  assert.equal(s.phase, "pirate");
  reject(s, { type: "pirate", tile: s.pirate, victim: null });
  s = send(s, next(s, "pirate"));
  assert.equal(s.phase, "action");
  check(s);
});
test("fair pirate filters reachable pairs before minimizing, ties, empty and self exclusion", () => {
  let s = blank("pirate", true);
  s.resume = "action";
  s.pirate = graph.tiles[0].id;
  build(s, graph.tiles[0].corners[0], 1);
  build(s, graph.tiles[18].corners[3], 2);
  fund(s, 0, { O: 1 });
  fund(s, 1, { F: 1 });
  fund(s, 2, { M: 2, W: 1 });
  s.players[2].losses = 3;
  const move = next(s, "pirate");
  assert.equal(move.victim, 2);
  reject(s, { ...move, victim: 1 });
  const after = send(s, move, 0, (n) => n - 1);
  assert.equal(after.players[0].hand.W, 1);
  assert.equal(after.players[2].losses, 4);
  build(s, graph.tiles[12].corners[4], 1);
  assert.ok(pirateTargets(s).every((a) => a.victim === 1));
  s.players[1].losses = 3;
  assert.deepEqual(
    new Set(pirateTargets(s).map((a) => a.victim)),
    new Set([1, 2]),
  );
  s.players[1].hand = bag();
  s.players[2].hand = bag();
  assert.equal(pirateTargets(s).length, 18);
  assert.equal(send(s, next(s, "pirate")).players[2].losses, 3);
});
test("ordinary pirate permits vacant tile but requires eligible theft on occupied tile", () => {
  const s = blank("pirate");
  s.resume = "roll";
  s.pirate = graph.tiles[18].id;
  const tile = graph.tiles[0];
  build(s, tile.corners[0], 1);
  build(s, tile.corners[2], 2);
  fund(s, 1, { P: 1 });
  fund(s, 2, { M: 1 });
  const choices = legal(s, 0).filter((c) => c.tile === tile.id);
  assert.equal(choices.length, 2);
  reject(s, { ...choices[0], victim: null });
  assert.equal(send(s, choices[0]).phase, "roll");
  assert.ok(legal(s, 0).some((c) => c.victim === null));
});

test("paid builds use stock, distance, connection and conversion rules", () => {
  let s = blank();
  const t = graph.tiles[0];
  build(s, t.corners[0]);
  reject(s, { type: "road", edge: t.sides[0] });
  fund(s, 0, { P: 3, M: 3, O: 1, F: 3, W: 3 });
  reject(s, { type: "road", edge: t.sides[3] });
  reject(s, { type: "habitat", vertex: t.corners[3] });
  s = send(s, { type: "road", edge: t.sides[0] });
  reject(s, { type: "road", edge: t.sides[0] });
  reject(s, { type: "habitat", vertex: t.corners[1] });
  s = send(s, { type: "road", edge: t.sides[1] });
  s = send(s, { type: "habitat", vertex: t.corners[2] });
  assert.equal(inventory(s, 0).habitat, 3);
  s = send(s, { type: "base", vertex: t.corners[2] });
  assert.deepEqual(inventory(s, 0), { road: 13, habitat: 4, base: 3 });
  assert.equal(count(s.players[0].hand), 0);
  reject(s, { type: "base", vertex: t.corners[2] });
  check(s);
});
test("opponent junction interrupts roads and placement inventory is finite", () => {
  const s = blank();
  const t = graph.tiles[0];
  s.roads[t.sides[0]] = 0;
  build(s, t.corners[1], 1);
  assert.ok(!roads(s, 0).some((a) => a.edge === t.sides[1]));
  for (const edge of edges.slice(0, 15)) s.roads[edge.id] = 0;
  assert.equal(roads(s, 0).length, 0);
  fund(s, 0, { F: 6, W: 3, P: 1, M: 1, O: 1 });
  vertices.slice(2, 7).forEach((v) => build(s, v));
  vertices.slice(8, 12).forEach((v) => build(s, v, 0, "base"));
  assert.ok(!next(s, "base") && !next(s, "habitat"));
});
test("road trails use edges once, loops and branches count, cut ties relinquish and transfer", () => {
  const s = blank();
  const [a, b, c] = [graph.tiles[0], graph.tiles[18], graph.tiles[11]];
  a.sides.forEach((e) => (s.roads[e] = 0));
  assert.equal(longest(s, 0), 6);
  const spur = incident[a.corners[2]].find((e) => !a.sides.includes(e.id));
  s.roads[spur.id] = 0;
  assert.equal(longest(s, 0), 7);
  score(s);
  assert.equal(s.route, 0);
  b.sides.slice(0, 5).forEach((e) => (s.roads[e] = 1));
  c.sides.slice(0, 5).forEach((e) => (s.roads[e] = 2));
  build(s, a.corners[2], 1);
  build(s, a.corners[5], 2);
  score(s);
  assert.equal(longest(s, 0), 3);
  assert.equal(s.route, null);
  s.roads[b.sides[5]] = 1;
  score(s);
  assert.equal(s.route, 1);
  s.roads[c.sides[5]] = 2;
  score(s);
  assert.equal(s.route, 1);
});
test("buy, turn lock, hidden points, deck exhaustion and one play per turn", () => {
  let s = blank();
  grantCard(s, "guardian");
  s.deck = ["monopoly"];
  fund(s, 0, { O: 2, F: 2, W: 2 });
  s = send(s, "buy");
  reject(s, "buy");
  reject(s, { type: "monopoly", resource: "P" });
  s.turn++;
  s = send(s, { type: "monopoly", resource: "P" });
  reject(s, "guardian");
  reject(s, { type: "point" });
  assert.equal(s.players[0].played.length, 1);
});
test("pre-roll guardian resolves mandatory fair theft and army changes only on strict lead", () => {
  let s = blank("roll", true);
  s.players[0].played = ["guardian", "guardian"];
  s.players[1].played = ["guardian", "guardian", "guardian"];
  s.army = 1;
  grantCard(s, "guardian");
  build(s, vertices[1], 2);
  fund(s, 2, { O: 2 });
  s = send(s, "guardian");
  assert.equal(s.army, 1);
  assert.equal(s.phase, "pirate");
  reject(s, "roll");
  reject(s, "end");
  s = send(s, next(s, "pirate"));
  assert.equal(s.players[2].losses, 1);
  assert.equal(s.phase, "roll");
  s.players[0].played.push("guardian");
  score(s);
  assert.equal(s.army, 0);
});
test("free roads lock normal actions, recompute connectivity and stop on last piece", () => {
  let s = blank("roll");
  grantCard(s, "roads");
  reject(s, "roads");
  build(s, vertices[0]);
  s = send(s, "roads");
  reject(s, "roll");
  s = send(s, next(s, "road"));
  reject(s, "roads");
  s = send(s, next(s, "road"));
  assert.equal(s.phase, "roll");
  assert.equal(inventory(s, 0).road, 13);
  assert.equal(count(s.players[0].hand), 0);
  const a = blank();
  grantCard(a, "roads");
  edges.slice(0, 14).forEach((e) => (a.roads[e.id] = 0));
  const b = send(a, "roads");
  assert.equal(send(b, next(b, "road")).phase, "action");
});
test("plenty checks supply, supports doubles and pairs, monopoly drains only opponents", () => {
  let s = blank();
  grantCard(s, "plenty");
  fund(s, 1, { W: 18 });
  reject(s, { type: "plenty", take: { W: 2 } });
  reject(s, { type: "plenty", take: { P: 1, M: 1, F: 1 } });
  const pair = send(s, { type: "plenty", take: { W: 1, P: 1 } });
  assert.equal(pair.bank.W, 0);
  s = send(s, { type: "plenty", take: { F: 2 } });
  assert.equal(s.players[0].hand.F, 2);
  const a = blank();
  grantCard(a, "monopoly");
  fund(a, 0, { M: 1 });
  fund(a, 1, { M: 2, O: 1 });
  fund(a, 2, { M: 4 });
  reject(a, { type: "monopoly", resource: "B" });
  const b = send(a, { type: "monopoly", resource: "M" });
  assert.equal(b.players[0].hand.M, 7);
  assert.equal(b.players[1].hand.O, 1);
  check(b);
});
test("new point wins immediately despite card use; inactive ten waits for turn", () => {
  let s = blank();
  for (const v of vertices.slice(0, 4)) build(s, v, 0, "base");
  build(s, vertices[5]);
  fund(s, 0, { O: 1, F: 1, W: 1 });
  s.used = true;
  s.deck = ["point"];
  score(s);
  assert.equal(s.players[0].points, 9);
  s = send(s, "buy");
  assert.equal(s.winner, 0);
  assert.equal(project(s, 2).players[0].revealed, 1);
  assert.equal(project(s, 2).players[0].points, 10);
  assert.equal(project(s, 2).players[0].vpCards, 1);
  assert.deepEqual(legal(s, 0), []);
  reject(s, "end");
  const a = blank();
  for (const v of vertices.slice(0, 4)) build(a, v, 1, "base");
  grantCard(a, "point", 1);
  grantCard(a, "point", 1);
  score(a);
  assert.equal(a.winner, null);
  assert.equal(project(a, 2).players[1].points, 10);
  assert.equal(project(a, 2).players[1].vpCards, 2);
  assert.equal(send(a, "end").winner, 1);
});
test("supply and both station types check access, rates, ownership and supply", () => {
  const s = blank();
  fund(s, 0, { P: 8, F: 5 });
  const swap = (rate) => ({ type: "exchange", give: "P", take: "O", rate });
  reject(s, swap(3));
  reject(s, swap(2));
  reject(s, { ...swap(4), take: "P" });
  assert.equal(send(s, swap(4)).players[0].hand.P, 4);
  const at = (k) =>
    graph.edges.get(s.stations.find((t) => t.resource === k).edge).ends;
  build(s, at("any")[0], 0, "base");
  assert.equal(send(s, swap(3)).players[0].hand.P, 5);
  build(s, at("P")[1], 1);
  reject(s, swap(2));
  build(s, at("P")[1]);
  assert.equal(send(s, swap(2)).players[0].hand.P, 6);
  reject(s, { ...swap(2), give: "F" });
  fund(s, 2, { O: 19 });
  reject(s, swap(2));
});
function market() {
  const s = blank();
  fund(s, 0, { P: 3, M: 2 });
  fund(s, 1, { F: 2, O: 3 });
  fund(s, 2, { F: 2, W: 1 });
  return s;
}
const offer = { type: "offer", give: { P: 2, M: 1 }, want: { F: 2 } };
test("trade validates ownership and terms; single acceptance automatic, multiple mutually exclusive", () => {
  const s = market();
  for (const want of [
    {},
    { P: 1 },
    { O: -1 },
    { F: 0 },
    { W: 1.5 },
    { Z: 2 },
    null,
  ])
    reject(s, { ...offer, want });
  reject(s, { ...offer, give: { M: 3 } });
  reject(s, offer, 2);
  const opened = send(s, offer);
  reject(opened, "end");
  reject(opened, "accept");
  const pending = send(opened, "accept", 1);
  reject(pending, "accept", 1);
  reject(pending, { type: "settle", partner: 1 });
  const single = send(pending, "reject", 2);
  assert.equal(single.phase, "action");
  assert.equal(single.players[1].hand.P, 2);
  check(single);
  const both = send(pending, "accept", 2);
  assert.equal(both.phase, "trade");
  const done = send(both, { type: "settle", partner: 2 });
  assert.equal(done.players[1].hand.P, 0);
  assert.equal(done.players[2].hand.P, 2);
  reject(done, { type: "settle", partner: 1 });
  check(done);
  both.players[2].hand.F = 0;
  reject(both, { type: "settle", partner: 2 });
});
test("counter locks exact mixed request, keeps payment private and requires funds", () => {
  const s = market();
  const want = { F: 2, O: 1 };
  const opened = send(s, { ...offer, want });
  const counter = { type: "counter", request: { P: 1, M: 2 } };
  for (const pay of [{ F: 1, O: 1 }, { W: 2, O: 1 }, { F: 2 }, want])
    reject(opened, { ...counter, pay }, 1);
  for (const request of [offer.give, { F: 1 }, { P: 0 }, { W: 20 }, {}, null])
    reject(opened, { type: "counter", request }, 1);
  reject(opened, counter, 2);
  assert.ok(!legal(opened, 2).some((a) => a.type === "counter"));
  const pending = send(opened, counter, 1);
  assert.deepEqual(project(pending, 2).offer.responses[1], { type: "counter" });
  assert.deepEqual(
    project(pending, 0).offer.responses[1].request,
    counter.request,
  );
  assert.deepEqual(project(pending, 0).offer.responses[2], { type: "reject" });
  reject(pending, "reject", 2);
  assert.equal(send(pending, "cancel").phase, "action");
  const ready = pending;
  const no = send(ready, { type: "decline", partner: 1 });
  assert.equal(no.phase, "action");
  assert.deepEqual(no.players, opened.players);
  const yes = send(ready, { type: "settle", partner: 1 });
  assert.deepEqual(yes.lastTrade.receive, want);
  assert.deepEqual(yes.lastTrade.give, counter.request);
  check(yes);
  const pricey = send(opened, { type: "counter", request: { W: 1 } }, 1);
  reject(pricey, { type: "settle", partner: 1 });
  assert.equal(send(pricey, "cancel").lastTrade, null);
});
test("original replies take priority in either order and exactly once", () => {
  const opened = send(market(), offer);
  const counter = { type: "counter", request: { P: 1 } };
  for (const first of [1, 2]) {
    const pending = send(opened, first === 1 ? "accept" : counter, first);
    const command = cmd(
      pending,
      first === 1 ? counter : { type: "accept" },
      3 - first,
    );
    const done = step(pending, command);
    assert.equal(done.offer, null);
    assert.deepEqual(done.lastTrade, {
      actor: 0,
      partner: 1,
      revision: 3,
      give: offer.give,
      receive: offer.want,
    });
    assert.throws(() => step(done, command), /Duplicate/);
    assert.throws(
      () => step(send(pending, "cancel"), { ...command, id: "late" }),
      /Stale/,
    );
    check(done);
  }
  assert.equal(send(send(opened, "reject", 1), "reject", 2).offer, null);
  const four = create({ seats: 4 }, seeded(12));
  four.phase = "action";
  fund(four, 0, offer.give);
  for (const id of [1, 2, 3]) fund(four, id, offer.want);
  const replies = send(
    send(send(send(four, offer), counter, 3), "accept", 1),
    "accept",
    2,
  );
  assert.deepEqual(
    legal(replies, 0)
      .filter((a) => a.type === "settle")
      .map((a) => a.partner),
    [1, 2],
  );
  reject(replies, { type: "settle", partner: 3 });
  reject(replies, { type: "decline", partner: 3 });
  assert.equal(
    send(replies, { type: "settle", partner: 2 }).lastTrade.partner,
    2,
  );
});

test("record real entropy once, replay without consulting a random source", () => {
  let s = create({ mode: "variable", seats: 4 });
  while (s.phase === "start") s = step(s, cmd(s, { type: "start" }));
  const state = JSON.parse(JSON.stringify(s));
  assert.deepEqual(replay(state), s);
  const view = project(s, s.active);
  view.actions.length = 0;
  assert.ok(legal(s, s.active).length > 0);
});
test("pirate draw samples cards, not resource types, and rejects wrong victim", () => {
  const s = blank("pirate");
  s.resume = "action";
  s.pirate = graph.tiles[18].id;
  build(s, graph.tiles[0].corners[0], 1);
  fund(s, 1, { P: 3, W: 1 });
  const action = next(s, "pirate");
  reject(s, { ...action, victim: 0 });
  const draws = [0, 1, 2, 3].map(
    (i) =>
      send(s, action, 0, (n) => {
        assert.equal(n, 4);
        return i;
      }).players[0].hand.P,
  );
  assert.deepEqual(draws, [1, 1, 1, 0]);
});
test("station attachment covers both endpoints and no neighboring corner", () => {
  for (const frame of world(true, () => 0).stations) {
    const s = create({ mode: "fixed" }, seeded(311));
    s.phase = "action";
    s.buildings = {};
    s.roads = {};
    s.players.forEach((p) => (p.hand = bag()));
    s.bank = bag(19);
    const give = frame.resource === "any" ? "M" : frame.resource;
    const rate = frame.resource === "any" ? 3 : 2;
    fund(s, 0, { [give]: rate });
    const action = {
      type: "exchange",
      rate,
      give,
      take: types.find((k) => k !== give),
    };
    const [endpoint] = graph.edges.get(frame.edge).ends;
    const neighbor = incident[endpoint]
      .find((e) => e.id !== frame.edge)
      .ends.find((v) => v !== endpoint);
    build(s, neighbor);
    reject(s, action);
    for (const v of graph.edges.get(frame.edge).ends) {
      s.buildings = {};
      build(s, v);
      assert.equal(send(s, action).players[0].hand[give], 0);
    }
  }
});
test("a live offer cannot be finalized twice through stale concurrent responses", () => {
  let s = send(market(), offer);
  const first = cmd(s, { type: "accept" }, 1);
  const second = { ...cmd(s, { type: "accept" }, 2), id: "other" };
  s = step(s, first);
  assert.throws(() => step(s, second), /Stale/);
  s = step(s, { ...second, revision: s.revision });
  s = send(s, { type: "settle", partner: 2 });
  assert.throws(
    () => step(s, { ...second, revision: s.revision }),
    /Duplicate/,
  );
  assert.equal(s.players[1].hand.P, 0);
  check(s);
});

for (const counter of [false, true])
  test(
    "public settlement, privacy, duplicate protection and replay: " +
      (counter ? "counter" : "original"),
    () => {
      let s = create({ mode: "fixed" }, seeded(5));
      s = send(s, "start", 0, () => 5);
      s = send(s, "start", 1);
      s = send(s, "start", 2);
      s = send(s, "roll");
      assert.deepEqual(project(s).lastRoll, {
        revision: 4,
        actor: 0,
        opening: false,
        blockedTile: s.pirate,
        dice: [1, 1],
      });
      const give = { M: 1, F: 1 };
      s = send(s, { type: "offer", give, want: { O: 1 } });
      s = send(
        s,
        counter ? { type: "counter", request: { W: 1 } } : "accept",
        1,
      );
      assert.equal(project(s, 2).lastTrade, null);
      assert.equal(project(s, 2).offer.responses[1].request, undefined);
      if (counter) s = send(s, "reject", 2);
      const command = counter
        ? cmd(s, { type: "settle", partner: 1 })
        : cmd(s, { type: "reject" }, 2);
      const settled = step(s, command);
      const expected = {
        revision: settled.revision,
        actor: 0,
        partner: 1,
        give: counter ? { W: 1 } : give,
        receive: { O: 1 },
      };
      for (const viewer of [null, 0, 1, 2]) {
        const view = project(settled, viewer);
        assert.equal(view.offer, null);
        assert.deepEqual(view.lastTrade, expected);
        for (const p of view.players)
          if (p.id !== viewer) {
            assert.equal(p.hand, undefined);
            assert.equal(p.cards, undefined);
          }
        for (const key of ["deck", "initial", "random", "log"])
          assert.ok(!(key in view));
        view.lastTrade.give.M = 19;
      }
      assert.throws(() => step(settled, command), /Duplicate/);
      assert.deepEqual(project(settled).lastTrade, expected);
      const after = send(settled, "end");
      assert.deepEqual(project(after, 2).lastTrade, expected);
      assert.deepEqual(replay(JSON.parse(JSON.stringify(after))), after);
      check(after);
    },
  );
test("cancel and decline do not publish pending terms; selected partner alone is public", () => {
  const opened = send(market(), offer);
  const pending = send(opened, { type: "counter", request: { M: 2 } }, 1);
  assert.equal(project(send(pending, "cancel")).lastTrade, null);
  const denied = send(send(pending, "reject", 2), {
    type: "decline",
    partner: 1,
  });
  assert.equal(project(denied).lastTrade, null);
  const both = send(send(opened, "accept", 1), "accept", 2);
  assert.equal(project(both).lastTrade, null);
  const done = send(both, { type: "settle", partner: 2 });
  assert.deepEqual(project(done, 1).lastTrade, {
    revision: 4,
    actor: 0,
    partner: 2,
    give: offer.give,
    receive: offer.want,
  });
});
test("safe notices distinguish repeated rolls, opening ties and award changes", () => {
  let s = create({ mode: "fixed" }, seeded(9));
  for (const id of [0, 1, 2]) s = send(s, "start", id);
  assert.deepEqual(s.rolls, {});
  assert.deepEqual(project(s).lastRoll, {
    revision: 3,
    actor: 2,
    opening: true,
    dice: [1, 1],
  });
  s = send(s, "start", 0);
  assert.equal(project(s).lastRoll.revision, 4);
  const a = blank();
  const ring = graph.tiles[0].sides;
  ring.slice(0, 4).forEach((edge) => (a.roads[edge] = 0));
  fund(a, 0, { M: 1, P: 1 });
  const b = send(a, { type: "road", edge: ring[4] });
  assert.deepEqual(project(b, 2).lastAward, {
    revision: 1,
    award: "route",
    previous: null,
    holder: 0,
  });
  assert.deepEqual(project(send(b, "end")).lastAward, project(b).lastAward);
});

test("single supply action rejects grouped requests without partial spending", () => {
  const s = blank();
  fund(s, 0, { P: 8 });
  const unit = { type: "exchange", give: "P", take: "W", rate: 4 };
  reject(s, { ...unit, quantity: 2 });
  reject(s, { ...unit, take: { W: 2 } });
  const once = send(s, unit);
  assert.equal(once.players[0].hand.P, 4);
  assert.equal(once.players[0].hand.W, 1);
  assert.equal(project(once).lastTrade, null);
  check(once);
});

test("atomic mixed rates, exact stock, failed groups and duplicate delivery", () => {
  const s = blank();
  for (const key of ["P", "any"])
    build(
      s,
      graph.edges.get(s.stations.find((t) => t.resource === key).edge).ends[0],
    );
  fund(s, 0, { P: 4, F: 3, M: 4 });
  const action = {
    type: "batch",
    give: { P: 4, F: 3, M: 4 },
    want: { W: 3, O: 1 },
  };
  const result = send(s, action);
  assert.deepEqual(result.players[0].hand, { ...bag(), W: 3, O: 1 });
  check(result);
  assert.throws(() => step(result, cmd(s, action)), /Duplicate/);
  reject(s, { ...action, give: { P: 3, M: 2 } });
  reject(s, { ...action, want: { P: 4 } });
  reject(s, { ...action, want: { W: 5 } });
  reject(s, { ...action, give: { P: 6 } });
  fund(s, 1, { W: 17 });
  reject(s, action);
  assert.equal(s.players[0].hand.P, 4);
});
test("grouped supply requires whole units from original holdings", () => {
  const s = blank();
  fund(s, 0, { P: 8 });
  const action = { type: "batch", give: { P: 8 }, want: { M: 2 } };
  assert.equal(send(s, action).players[0].hand.M, 2);
  reject(s, { ...action, give: { P: 7 } });
  reject(s, { ...action, want: { M: 3 } });
  reject(s, { ...action, give: { P: 4 }, want: { M: 1 } });
  reject(s, action, 1);
});

test("unfunded replies are ordinary rejections in the opening revision", () => {
  const s = market();
  const closed = send(s, { ...offer, want: { F: 3 } });
  assert.equal(closed.phase, "action");
  assert.equal(closed.offer, null);
  assert.deepEqual(closed.players, s.players);
  const mixed = send(s, { ...offer, want: { O: 1, F: 2 } });
  for (const viewer of [null, 0, 1, 2]) {
    const view = project(mixed, viewer);
    assert.deepEqual(view.offer.responses, { 2: { type: "reject" } });
    assert.ok(
      view.players.every((p) => p.id === viewer || (!p.hand && !p.cards)),
    );
  }
  assert.deepEqual(legal(mixed, 2), []);
  reject(mixed, "accept", 2);
  assert.equal(send(mixed, "accept", 1).lastTrade.partner, 1);
  const four = create({ seats: 4 }, seeded(12));
  four.phase = "action";
  fund(four, 0, offer.give);
  for (const id of [1, 2]) fund(four, id, offer.want);
  fund(four, 3, { F: 1 });
  const pending = send(four, offer);
  assert.deepEqual(pending.offer.responses, { 3: { type: "reject" } });
  const choose = send(send(pending, "accept", 1), "accept", 2);
  assert.equal(choose.phase, "trade");
  assert.equal(
    send(choose, { type: "settle", partner: 2 }).lastTrade.partner,
    2,
  );
});
