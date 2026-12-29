import test from "node:test";
import assert from "node:assert/strict";
import {
  assignSeats,
  create,
  legal,
  project,
  replay,
  step,
  inventory,
} from "../src/rules/engine.js";
import { boardFor, bag, count, score, longest } from "../src/rules/world.js";
import {
  roads,
  produce,
  pirateTargets,
  move,
  validBundle,
} from "../src/rules/actions.js";
import { quote } from "../src/rules/exchange.js";
import { cmd, send, seeded, check } from "./scenario.js";
import { simulate } from "./simulate.js";
import { levels } from "../src/bot.js";

function start(n, mode = "fixed", winner = 0, fair = false) {
  let s = create({ seats: n, mode, fair }, seeded(n));
  while (s.phase === "start")
    s = send(s, "start", s.active, () => (s.active === winner ? 5 : 0));
  return s;
}
const act = (n) => send(start(n), "roll");
const secondary = (n) => send(act(n), "end");
const option = (s, type) => legal(s, s.active).find((a) => a.type === type);
const illegal = (s, a, id = s.active) =>
  assert.throws(() => send(s, a, id), /Illegal action/);
function fund(s, id, pay) {
  move(s.bank, s.players[id].hand, pay, s.config.seats);
}
function clearHands(s) {
  for (const p of s.players) p.hand = bag();
  s.bank = bag(boardFor(s.config.seats).bank);
}
function card(s, kind, turn = -1) {
  const i = s.deck.indexOf(kind);
  assert.ok(i >= 0);
  s.deck.splice(i, 1);
  s.players[s.active].cards.push({ kind, turn });
}
function top(s, kind) {
  const i = s.deck.indexOf(kind);
  assert.ok(i >= 0);
  s.deck.push(...s.deck.splice(i, 1));
}
function privateViews(s) {
  for (const id of [null, ...s.players.map((p) => p.id)]) {
    const v = project(s, id);
    assert.deepEqual(v.actions, legal(s, id));
    for (const key of ["initial", "log", "deck", "bank"])
      assert.ok(!(key in v));
    for (const p of v.players) {
      assert.equal("hand" in p, id === p.id);
      assert.equal("cards" in p, id === p.id);
      if (p.id !== v.winner) assert.equal(p.revealed, 0);
    }
    assert.deepEqual(
      [v.primary, v.role, v.cycle],
      [s.primary, s.role, s.cycle],
    );
  }
}

for (const n of [5, 6]) {
  test(
    n + " fixed and random opening, colour validation and reverse placement",
    () => {
      const config = assignSeats({ mode: "fixed", seats: n }, 5, seeded(42));
      assert.equal(config.assignment.colors[0], 5);
      for (const key of ["pairs", "colors"]) {
        for (const bad of [6, -1, config.assignment[key][1]]) {
          const invalid = structuredClone(config);
          invalid.assignment[key][0] = bad;
          assert.throws(() => create(invalid), /Invalid seat/);
        }
      }
      const fixed = create(config, seeded(2));
      check(fixed);
      assert.equal(fixed.players.length, n);
      assert.equal(fixed.deck.length, 34);
      assert.equal(Object.keys(fixed.roads).length, n * 2);
      assert.equal(Object.keys(fixed.buildings).length, 12);
      assert.equal(
        Object.values(fixed.buildings).filter((b) => b.owner === null).length,
        n === 5 ? 2 : 0,
      );
      for (const p of fixed.players) {
        const pair = boardFor(n).pairs[config.assignment.pairs[p.id]];
        const expected = bag();
        for (const { edge, vertex } of pair) {
          assert.equal(fixed.roads[edge], p.id);
          assert.equal(fixed.buildings[vertex].owner, p.id);
        }
        for (const id of boardFor(n).graph.vertices.get(pair[1].vertex).tiles)
          expected[fixed.tiles.find((t) => t.id === id).resource]++;
        assert.deepEqual(p.hand, expected);
        assert.deepEqual(inventory(fixed, p.id), {
          road: 13,
          habitat: 3,
          base: 4,
        });
        assert.equal(p.points, 2);
      }
      let s = start(n, "variable", n - 1);
      assert.equal(Object.keys(s.buildings).length, 0);
      const order = [n - 1, ...Array.from({ length: n - 1 }, (_, i) => i)];
      for (const [i, id] of [...order, ...order.reverse()].entries()) {
        assert.equal(s.active, id);
        assert.equal(s.role, null);
        s = send(s, option(s, "habitat"));
        assert.equal(
          count(s.players[id].hand),
          i < n
            ? 0
            : boardFor(n)
                .graph.vertices.get(s.anchor)
                .tiles.filter(
                  (t) => s.tiles.find((x) => x.id === t).resource !== "B",
                ).length,
        );
        illegal(s, "end");
        s = send(s, option(s, "road"));
      }
      assert.deepEqual(
        [s.primary, s.active, s.phase, s.role],
        [n - 1, n - 1, "roll", "primary"],
      );
      assert.deepEqual(replay(s), s);
      check(s);
    },
  );

  test(
    n + " seats rotate in pairs, preserving dice and ending only once",
    () => {
      let s = start(n);
      for (let i = 0; i < n * 2; i++) {
        const a = i % n,
          b = (i + 3) % n;
        assert.deepEqual(
          [s.active, s.primary, s.role, s.cycle, s.turn, s.dice],
          [a, a, "primary", i, 2 * i, null],
        );
        illegal(s, "end");
        s = send(s, "roll");
        const roll = s.lastRoll;
        assert.deepEqual(roll.dice, [1, 1]);
        const stale = cmd(s, { type: "end" });
        s = step(s, stale);
        assert.throws(() => step(s, stale), /Duplicate/);
        assert.throws(() => step(s, { ...stale, id: "late" }), /Stale/);
        assert.deepEqual(
          [s.active, s.primary, s.role, s.phase, s.cycle, s.turn],
          [b, a, "secondary", "action", i, 2 * i + 1],
        );
        assert.deepEqual(project(s, a).lastRoll, roll);
        assert.deepEqual(s.dice, roll.dice);
        illegal(s, "roll");
        illegal(s, "end", a);
        illegal(s, { type: "offer", give: { O: 1 }, want: { F: 1 } });
        privateViews(s);
        s = send(s, "end");
      }
      assert.deepEqual(replay(s), s);
    },
  );

  test(
    n + " secondary plays one eligible card, resumes from mandatory decisions",
    () => {
      let s = act(n);
      clearHands(s);
      fund(s, 0, { O: 1, F: 1, W: 1 });
      top(s, "guardian");
      s = send(s, "buy");
      assert.equal(option(s, "guardian"), undefined);
      s = send(s, "end");
      card(s, "roads");
      card(s, "plenty");
      s = send(s, "roads");
      illegal(s, "end");
      illegal(s, "plenty");
      for (let i = 0; i < 2; i++) s = send(s, option(s, "road"));
      assert.equal(s.role, "secondary");
      assert.equal(s.phase, "action");
      assert.equal(option(s, "plenty"), undefined);
      while (s.active !== 0) {
        if (s.phase === "roll") s = send(s, "roll");
        s = send(s, "end");
      }
      assert.equal(s.role, "secondary");
      assert.equal(s.used, false);
      s = send(s, "guardian");
      illegal(s, "end");
      s = send(s, option(s, "pirate"));
      assert.deepEqual(
        [s.role, s.active, s.phase, s.used],
        ["secondary", 0, "action", true],
      );
      check(s);
    },
  );

  test(
    n + " seven, concurrent obligations, Fair Pirate and private offers",
    () => {
      let s = start(n, "fixed", 0, true);
      clearHands(s);
      fund(s, 0, { P: 8 });
      fund(s, n - 1, { M: 8 });
      for (let i = 1; i < n - 1; i++) fund(s, i, { O: 1 });
      const dice = [1, 4];
      s = send(s, "roll", 0, () => dice.shift());
      assert.deepEqual(s.owed, { 0: 4, [n - 1]: 4 });
      illegal(s, "end");
      const old = {
        ...cmd(s, { type: "discard", pay: { P: 4 } }, 0),
        id: "late-discard",
      };
      s = send(s, { type: "discard", pay: { M: 4 } }, n - 1);
      assert.throws(() => step(s, old), /Stale/);
      s = send(s, old.action, 0);
      assert.equal(s.phase, "pirate");
      illegal(s, "end");
      s.players[1].losses = 1;
      assert.ok(legal(s, 0).every((a) => a.victim > 1));
      s = send(s, option(s, "pirate"));
      clearHands(s);
      fund(s, 0, { P: 2 });
      for (let i = 1; i < n; i++) fund(s, i, { O: 1 });
      s = send(s, { type: "offer", give: { P: 1 }, want: { O: 1 } });
      illegal(s, "end");
      s = send(s, { type: "counter", request: { P: 2 } }, n - 1);
      assert.deepEqual(project(s, 1).offer.responses[n - 1], {
        type: "counter",
      });
      for (let i = 1; i < n - 1; i++)
        s = send(s, i === 1 ? "accept" : "reject", i);
      assert.equal(s.lastTrade.partner, 1);
      s = send(s, "end");
      assert.deepEqual(s.dice, [2, 5]);
      privateViews(s);
    },
  );

  for (const role of ["primary", "secondary"])
    test(n + " immediate point-card victory as " + role, () => {
      let s = role === "primary" ? act(n) : secondary(n);
      const id = s.active;
      s.buildings = {};
      for (const v of boardFor(n)
        .pairs.slice(0, 4)
        .map((pair) => pair[0].vertex))
        s.buildings[v] = { owner: id, kind: "base" };
      card(s, "point");
      score(s);
      assert.equal(s.players[id].points, 8);
      privateViews(s);
      clearHands(s);
      fund(s, id, { O: 1, F: 1, W: 1 });
      top(s, "point");
      s = send(s, "buy");
      assert.equal(s.phase, "finished");
      assert.equal(s.winner, id);
      assert.equal(s.players[id].points, 10);
      assert.equal(project(s).players[id].revealed, 2);
      assert.deepEqual(legal(s, id), []);
      privateViews(s);
    });
}

test("five-seat neutral sites block connectivity and distance without production, theft or points", () => {
  let s = act(5);
  const [v, b] = Object.entries(s.buildings).find(([, b]) => b.owner === null);
  assert.ok(!s.config.assignment.colors.includes(b.color));
  const { graph, incident } = boardFor(5);
  s.buildings = { [v]: b };
  s.roads = {};
  clearHands(s);
  fund(s, 0, { P: 1, M: 1, O: 1, F: 1 });
  const [left, right] = incident[v];
  s.roads[left.id] = 0;
  assert.ok(!roads(s, 0).some((a) => a.edge === right.id));
  assert.ok(!legal(s, 0).some((a) => a.type === "habitat"));
  s.roads[right.id] = 0;
  assert.equal(longest(s, 0), 1);
  score(s);
  assert.ok(s.players.every((p) => p.points === 0));
  for (const tile of graph.vertices.get(v).tiles)
    produce(s, s.tiles.find((t) => t.id === tile).number);
  assert.equal(count(s.players[0].hand), 4);
  assert.ok(pirateTargets(s).every((a) => a.victim === null));
  delete s.buildings[v];
  assert.equal(longest(s, 0), 2);
});

test("24-card cap, secondary station groups, shortage, Monopoly and high discards", () => {
  let s = secondary(6);
  const id = s.active;
  clearHands(s);
  const station = s.stations.find((t) => t.resource === "P");
  const ends = boardFor(6).graph.edges.get(station.edge).ends;
  s.buildings = { [ends[0]]: { owner: id, kind: "habitat" } };
  fund(s, id, { P: 24 });
  assert.equal(validBundle({ P: 24 }, 6), true);
  assert.equal(validBundle({ P: 25 }, 6), false);
  assert.equal(validBundle({ P: 20 }, 4), false);
  const group = { type: "batch", give: { P: 24 }, want: { F: 12 } };
  assert.equal(
    quote(legal(s, id), s.players[id].hand, group.give, group.want, 6).length,
    12,
  );
  fund(s, 1, { F: 13 });
  assert.throws(() => send(s, group), /supply/);
  assert.equal(s.players[id].hand.P, 24);
  clearHands(s);
  fund(s, id, { P: 24 });
  s = send(s, group);
  assert.equal(s.players[id].hand.F, 12);
  card(s, "monopoly");
  s = send(s, { type: "monopoly", resource: "P" });
  clearHands(s);
  fund(s, 4, { P: 24 });
  fund(s, 2, { M: 24 });
  fund(s, 2, { W: 24 });
  s = send(s, "end");
  card(s, "monopoly");
  s = send(s, { type: "monopoly", resource: "P" });
  assert.equal(s.players[s.active].hand.P, 24);
  assert.equal(s.players[4].hand.P, 0);
  const rolls = [0, 5];
  s = send(s, "roll", s.active, () => rolls.shift());
  assert.equal(s.owed[2], 24);
  s = send(s, { type: "discard", pay: { M: 24 } }, 2);
  assert.equal(s.bank.M, 24);
  check(s);
});

for (const seats of [5, 6])
  for (const level of [...levels, "Mixed"])
    test(
      seats +
        " " +
        level +
        " complete games across layouts and Pirate settings",
      () => {
        for (const seed of [100, 101, 102, 103]) {
          const r = simulate(seats, level, seed, true);
          assert.ok(
            r.turns < 700 && r.commands < 3500 && Number.isFinite(r.peak),
          );
          assert.ok(r.moves.roll && r.moves.end && r.moves.road);
        }
      },
    );

test("interleaved boards retain independent geometry and versions", () => {
  const games = [3, 6, 4, 5].map((n) => start(n));
  for (let i = 0; i < 12; i++)
    for (const [k, s] of games.entries()) {
      const n = s.config.seats;
      assert.equal(s.tiles.length, n > 4 ? 30 : 19);
      const next = send(s, s.phase === "roll" ? "roll" : "end");
      check(next);
      assert.deepEqual(replay(next), next);
      assert.equal("role" in project(next), n > 4);
      games[k] = next;
    }
});
test("secondary supply exchange, build, Plenty and later primary use of newly bought card", () => {
  let s = secondary(5);
  const id = s.active;
  clearHands(s);
  fund(s, id, { P: 5, M: 1, F: 1, O: 1, W: 1 });
  s = send(s, { type: "exchange", give: "P", take: "O", rate: 4 });
  s = send(s, option(s, "road"));
  assert.equal(inventory(s, id).road, 12);
  top(s, "plenty");
  s = send(s, "buy");
  assert.equal(option(s, "plenty"), undefined);
  do {
    s = send(s, "end");
    if (s.active !== id && s.phase === "roll") s = send(s, "roll");
  } while (s.active !== id);
  assert.equal(s.role, "primary");
  assert.equal(s.phase, "roll");
  s = send(s, option(s, "plenty"));
  assert.ok(s.used);
  assert.equal(s.phase, "roll");
  check(s);
});
test("only the acting seat can win, including at the secondary handoff", () => {
  let s = act(6);
  s.buildings = {};
  for (const pair of boardFor(6).pairs.slice(0, 4))
    s.buildings[pair[0].vertex] = { owner: 3, kind: "base" };
  for (const pair of boardFor(6).pairs.slice(4))
    s.buildings[pair[0].vertex] = { owner: 3, kind: "habitat" };
  score(s);
  assert.equal(s.winner, null);
  s = send(s, "end");
  assert.equal(s.winner, 3);
  assert.equal(s.phase, "finished");
});
test("large supply shortage pays a single claimant only and checks full trade bounds", () => {
  let s = act(6);
  clearHands(s);
  const tile = s.tiles[29],
    corners = boardFor(6).graph.tiles[29].corners;
  s.buildings = {
    [corners[0]]: { owner: 0, kind: "base" },
    [corners[3]]: { owner: 5, kind: "habitat" },
  };
  fund(s, 1, { W: 23 });
  produce(s, tile.number);
  assert.equal(s.bank.W, 1);
  delete s.buildings[corners[3]];
  produce(s, tile.number);
  assert.equal(s.players[0].hand.W, 1);
  clearHands(s);
  fund(s, 0, { O: 24 });
  fund(s, 5, { F: 24 });
  assert.throws(() =>
    send(s, { type: "offer", give: { O: 24 }, want: { F: 25 } }),
  );
  s = send(s, { type: "offer", give: { O: 24 }, want: { F: 24 } });
  s = send(s, "accept", 5);
  assert.equal(s.players[5].hand.O, 24);
  assert.equal(s.players[0].hand.F, 24);
  score(s);
  check(s);
});
