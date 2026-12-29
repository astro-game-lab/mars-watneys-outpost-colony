import test from "node:test";
import assert from "node:assert/strict";
import { simulate } from "./simulate.js";
import { seeded, send, cmd } from "./scenario.js";
import {
  assignSeats,
  create,
  project,
  step,
  replay,
} from "../src/rules/engine.js";
import { chooseBot, levels, botNames } from "../src/bot.js";
import { decision, emptyTurn, advance } from "../src/schedule.js";
import { solo } from "../src/solo.js";
import { colors } from "../src/art.js";
import { opening } from "./journey.js";

const profile = { name: "Viking204", color: colors[0], level: "Medium" };
for (const seats of [3, 4]) {
  for (const level of [...levels, "Mixed"])
    test(
      seats + " seats " + level + " finish, conserve supplies and replay",
      () => {
        for (const seed of [100, 101, 102, 103]) {
          const r = simulate(seats, level, seed, true);
          assert.ok(r.turns < 300 && r.commands < 1600);
          assert.ok(
            r.moves.roll &&
              r.moves.end &&
              r.moves.pirate &&
              r.moves.offer &&
              r.moves.road,
          );
        }
      },
    );
}
test("decision RNG and simulated outcomes are repeatable independently", () => {
  const a = simulate(3, "Mixed", 103),
    b = simulate(3, "Mixed", 103);
  assert.deepEqual(a.moves, b.moves);
  assert.equal(a.winner, b.winner);
  const s = create({ mode: "variable" }, seeded(5));
  const v = project(s, 0);
  const tape = seeded(8);
  for (const level of levels) {
    const action = chooseBot(v, 0, level, emptyTurn(), () => tape(1000) / 1000);
    const result = step(s, cmd(s, action), seeded(774));
    assert.deepEqual(
      result.rolls[0],
      send(s, "start", 0, seeded(774)).rolls[0],
    );
  }
});
test("tiers differ on identical public boards, no hidden data or view mutation", () => {
  const choices = new Set();
  let easyMedium = 0,
    mediumHard = 0;
  for (let seed = 0; seed < 25; seed++) {
    let s = create({}, seeded(seed));
    s = send(s, "start", 0, () => 5);
    s = send(s, "start", 1);
    s = send(s, "start", 2);
    const v = project(s, 0);
    const before = JSON.stringify(v);
    const moves = levels.map(
      (l) => chooseBot(v, 0, l, emptyTurn(), () => 0.5).vertex,
    );
    if (moves[0] !== moves[1]) easyMedium++;
    const second = send(s, { type: "habitat", vertex: moves[1] });
    const road = levels.map(
      (l) => chooseBot(project(second, 0), 0, l, emptyTurn(), () => 0.5).edge,
    );
    if (moves[1] !== moves[2] || road[1] !== road[2]) mediumHard++;
    assert.equal(JSON.stringify(v), before);
    choices.add(moves.join());
  }
  assert.ok(choices.size > 2 && easyMedium > 0 && mediumHard > 0);
  const s = opening();
  const v = project(s, 0);
  for (const q of v.players.slice(1)) {
    for (const key of ["hand", "cards"])
      Object.defineProperty(q, key, {
        get() {
          throw Error("Opponent secret");
        },
      });
  }
  for (const key of ["deck", "log", "bank", "initial"])
    Object.defineProperty(v, key, {
      get() {
        throw Error("Private state");
      },
    });
  for (const l of levels) assert.ok(chooseBot(v, 0, l));
});
test("all levels handle mandatory cards, transfers, replies and turn cutoffs", () => {
  for (const level of levels) {
    for (const k of ["guardian", "roads", "plenty", "monopoly"]) {
      let s = opening(k);
      s = send(s, "roll", 0, () => 0);
      // Isolate each card choice from other optional builds.
      const v = project(s, 0);
      v.actions = v.actions.filter((a) => [k, "end"].includes(a.type));
      const choice = chooseBot(v, 0, level);
      assert.equal(choice.type, k);
      s = send(s, choice);
      while (s.phase !== "action") {
        const a = chooseBot(project(s, 0), 0, level, {
          steps: 30,
          offered: true,
        });
        s = send(s, a);
      }
      assert.equal(
        chooseBot(project(s, 0), 0, level, { steps: 20 }).type,
        "end",
      );
    }
    const s = opening();
    const opened = send(s, { type: "offer", give: { F: 1 }, want: { W: 1 } });
    const actor = decision(opened);
    const reply = chooseBot(project(opened, actor), actor, level);
    assert.ok(["reject", "counter"].includes(reply.type));
    assert.doesNotThrow(() => send(opened, reply, actor));
  }
});

test("solo controllers are independent in-memory games and expose only seat zero", () => {
  const start = () =>
    solo({ profile, config: { seats: 3, mode: "fixed", fair: true } });
  const game = start(),
    first = game.view();
  assert.throws(() => game.view(1));
  assert.throws(() =>
    game.submit({ ...cmd(first, { type: "start" }), actor: 1 }),
  );
  game.submit(cmd(first, { type: "start" }));
  const v = game.tick().view;
  assert.equal(v.revision, 2);
  assert.ok(!v.players[1].hand && !v.log && !v.deck);
  assert.equal(start().view().revision, 0);
  assert.equal(game.view().revision, 2);
});
test("new standard games deal complete preset pairs independently of player colours", () => {
  for (const seats of [3, 4]) {
    const config = { seats, mode: "fixed", fair: true };
    const old = create(config, seeded(17));
    assert.deepEqual(replay(old), old);
    const pairs = new Set(),
      hues = new Set(),
      draw = seeded(721);
    for (let i = 0; i < 64; i++) {
      const fresh = assignSeats(config, null, draw);
      const { colors: palette, pairs: order } = fresh.assignment;
      pairs.add(order[0]);
      hues.add(palette[0]);
      assert.equal(new Set(palette).size, seats);
      assert.deepEqual(
        [...order].sort(),
        old.players.map((p) => p.id),
      );
      const game = create(fresh, seeded(17));
      assert.deepEqual(game.tiles, old.tiles);
      assert.deepEqual(game.stations, old.stations);
      assert.deepEqual(game.deck, old.deck);
      for (const [v, b] of Object.entries(game.buildings))
        assert.equal(order[b.owner], old.buildings[v].owner);
      for (const [e, owner] of Object.entries(game.roads))
        assert.equal(order[owner], old.roads[e]);
      for (const p of game.players)
        assert.deepEqual(p.hand, old.players[order[p.id]].hand);
      assert.deepEqual(replay(game), game);
      assert.equal(
        assignSeats(config, i % 4, draw).assignment.colors[0],
        i % 4,
      );
    }
    assert.equal(pairs.size, seats);
    assert.equal(hues.size, 4);
    for (const bad of [
      { version: 2 },
      { colors: [0, 0, 1] },
      { pairs: [1, 2, 3] },
      { pairs: null },
    ]) {
      const fresh = assignSeats(config);
      Object.assign(fresh.assignment, bad);
      assert.throws(() => create(fresh), /Invalid seat assignment/);
    }
  }
});

test("Eighteen fixed bot names by difficulty and actual seat", () => {
  assert.deepEqual(
    levels.map((l) => botNames[l]),
    [
      ["Atlas", "Nova", "Luna", "Orion", "Cosmo", "Lyra"],
      ["Vega", "Titan", "Sirius", "Polaris", "Rigel", "Selene"],
      ["Ares", "Apollo", "Phoenix", "Helios", "Draco", "Nyx"],
    ],
  );
  assert.equal(new Set(Object.values(botNames).flat()).size, 18);
});

test("solo colours and private controller views follow the selected profile", () => {
  for (const seats of [3, 4, 5, 6]) {
    const start = (index) =>
      solo({
        profile: { ...profile, color: colors[index] },
        config: { seats, mode: "fixed" },
      });
    if (seats < 5) assert.throws(() => start(4), /colour/);
    const game = start(seats > 4 ? 5 : 3);
    game.submit(cmd(game.view(), { type: "start" }));
    for (let id = 1; id < seats; id++) {
      assert.throws(() => game.view(id), /Private seat/);
      const { view, actor } = game.tick();
      assert.equal(actor, id);
      assert.equal(view.players.length, seats);
      assert.ok(view.players.slice(1).every((p) => !p.hand && !p.cards));
    }
  }
});
