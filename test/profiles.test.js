import test from "node:test";
import assert from "node:assert/strict";
import { boardFor, assignments, world } from "../src/rules/world.js";
import { create, assignSeats, legal } from "../src/rules/engine.js";
import { seeded } from "./scenario.js";

const unique = (xs) => new Set(xs).size;
const sorted = (xs) => [...xs].sort().join(",");
const big = boardFor(6);

for (const [seats, rows, nv, ne, rim] of [
  [3, [3, 4, 5, 4, 3], 54, 72, 30],
  [5, [3, 4, 5, 6, 5, 4, 3], 80, 109, 38],
])
  test(
    seats + " and " + (seats + 1) + " seats share a read-only connected board",
    () => {
      const p = boardFor(seats),
        g = p.graph;
      assert.equal(p, boardFor(seats + 1));
      assert.deepEqual(p.rows, rows);
      assert.deepEqual(
        [...new Set(g.tiles.map((t) => t.y))].map(
          (y) => g.tiles.filter((t) => t.y === y).length,
        ),
        rows,
      );
      assert.equal(g.vertices.size, nv);
      assert.equal(g.edges.size, ne);
      assert.equal(
        unique(g.tiles.map((t) => t.id)),
        rows.reduce((a, b) => a + b),
      );
      assert.equal(g.perimeter.length, rim);
      assert.equal(unique(g.perimeter), rim);
      const seen = new Set([p.vertices[0]]);
      for (const v of seen) {
        const incident = p.incident[v];
        assert.ok([2, 3].includes(incident.length));
        for (const e of incident) {
          assert.ok(e.ends.includes(v));
          for (const end of e.ends) seen.add(end);
        }
      }
      assert.equal(seen.size, nv);
      for (const t of g.tiles)
        for (const [i, v] of t.corners.entries()) {
          assert.ok(g.vertices.get(v).tiles.includes(t.id));
          const e = g.edges.get(t.sides[i]);
          assert.deepEqual(e.ends, [v, t.corners[(i + 1) % 6]].sort());
          assert.ok(e.tiles.includes(t.id));
          assert.equal(e.tiles.length, g.perimeter.includes(e.id) ? 1 : 2);
        }
      const joins = g.perimeter.map((id, i) => {
        const e = g.edges.get(id),
          next = g.edges.get(g.perimeter[(i + 1) % rim]);
        const join = e.ends.filter((v) => next.ends.includes(v));
        assert.equal(join.length, 1);
        return join[0];
      });
      assert.equal(unique(joins), rim);
      assert.throws(() => p.frames[0].push("O"));
      assert.throws(() => g.tiles[0].corners.reverse());
      assert.throws(() => g.edges.clear());
      assert.throws(() => p.incident[p.vertices[0]][0].ends.pop());
      assert.throws(() => (p.pairs[0][0].vertex = "v0,0"));
      assert.equal(p.bank, seats === 3 ? 19 : 24);
      assert.equal(p.deck.length, seats === 3 ? 25 : 34);
      assert.deepEqual(
        p.colors,
        ["blue", "orange", "red", "white", "green", "purple"].slice(
          0,
          seats + 1,
        ),
      );
    },
  );

test("fixed large rows, station faces, starting roads and second-site production", () => {
  const w = world(true, seeded(1), big);
  assert.equal(w.pirate, w.tiles[2].id);
  assert.equal(
    w.tiles.map((t) => t.resource + (t.number ?? "")).join(" "),
    "M10 O6 B M6 F2 W9 M11 P3 W11 P5 F10 O4 B O5 F4 W6 O3 F8 P12 W10 O2 M4 P11 P8 F3 P9 F5 M9 O12 W8",
  );
  assert.deepEqual(
    w.stations.map((s) => {
      const i = big.graph.tiles.findIndex((t) => t.sides.includes(s.edge));
      return [i, big.graph.tiles[i].sides.indexOf(s.edge), s.resource];
    }),
    [
      [0, 5, "any"],
      [1, 0, "O"],
      [6, 0, "any"],
      [17, 1, "any"],
      [22, 2, "M"],
      [29, 1, "O"],
      [28, 2, "P"],
      [27, 3, "any"],
      [23, 4, "F"],
      [12, 3, "any"],
      [7, 4, "W"],
    ],
  );
  const sites = big.pairs.flat();
  assert.equal(unique(sites.map((s) => s.vertex)), 12);
  assert.equal(unique(sites.map((s) => s.edge)), 12);
  assert.deepEqual(
    sites.map(({ vertex, edge }) => {
      const ends = big.graph.edges.get(edge).ends;
      assert.ok(ends.includes(vertex));
      assert.ok(
        big.incident[vertex].every((e) =>
          e.ends.every(
            (v) => v === vertex || !sites.some((s) => s.vertex === v),
          ),
        ),
      );
      return [vertex, ends.find((v) => v !== vertex)].join(">");
    }),
    [
      "v5,2>v4,1",
      "v2,1>v2,-1",
      "v-3,8>v-2,7",
      "v0,1>v-1,2",
      "v-4,-5>v-3,-4",
      "v-2,1>v-3,2",
      "v4,-5>v3,-4",
      "v1,-2>v1,-4",
      "v-1,-10>v-1,-8",
      "v-1,-2>v-1,-4",
      "v3,8>v2,7",
      "v1,4>v2,5",
    ],
  );
  assert.deepEqual(
    big.pairs.map(([, site]) =>
      sorted(
        big.graph.vertices
          .get(site.vertex)
          .tiles.map((id) => w.tiles.find((t) => t.id === id).resource),
      ),
    ),
    ["M,O,W", "F,O,W", "F,O,W", "F,P,W", "F,P,W", "M,O,P"],
  );
});

test("large spiral, inventory, frame gaps, Pirate and assignment pools across seeds", () => {
  const skipped = new Set(),
    pirates = new Set(),
    starts = new Set();
  for (let i = 0; i < 512; i++) {
    const rng = seeded(i * 7919),
      w = world(false, rng, big);
    assert.deepEqual(
      [..."PMOFWB"].map((k) => w.tiles.filter((t) => t.resource === k).length),
      [6, 5, 6, 6, 5, 2],
    );
    assert.deepEqual(
      [2, 3, 4, 5, 6, 8, 9, 10, 11, 12].map(
        (n) => w.tiles.filter((t) => t.number === n).length,
      ),
      [2, 3, 3, 3, 3, 3, 3, 3, 3, 2],
    );
    for (const t of w.tiles)
      assert.equal(t.number === null, t.resource === "B");
    const barren = w.tiles.filter((t) => t.resource === "B").map((t) => t.id);
    assert.ok(barren.includes(w.pirate));
    pirates.add(barren.indexOf(w.pirate));
    assert.deepEqual(
      ["guardian", "roads", "plenty", "monopoly", "point"].map(
        (k) => w.deck.filter((c) => c === k).length,
      ),
      [20, 3, 3, 3, 5],
    );
    assert.equal(
      sorted(w.stations.map((s) => s.resource)),
      sorted(["any", "any", "any", "any", "any", ..."PMOOFW"]),
    );
    assert.equal(
      unique(
        w.stations.flatMap((s) => {
          assert.ok(big.graph.perimeter.includes(s.edge));
          return big.graph.edges.get(s.edge).ends;
        }),
      ),
      22,
    );
    for (const seats of [5, 6]) {
      const config = { seats, mode: "fixed" };
      const a = assignments(config, i % 6, rng);
      assert.equal(a.colors[0], i % 6);
      for (const ids of [a.colors, a.pairs]) {
        assert.equal(ids.length, seats);
        assert.equal(unique(ids), seats);
        assert.ok(ids.every((n) => n >= 0 && n < 6));
      }
      if (seats === 5)
        skipped.add(big.pairs.findIndex((_, j) => !a.pairs.includes(j)));
      assert.equal(
        assignments({ seats, mode: "variable" }, null, rng).pairs,
        undefined,
      );
    }
  }
  assert.equal(skipped.size, 6);
  assert.equal(pirates.size, 2);
  for (let start = 0; start < 6; start++) {
    const w = world(false, (n) => (n === 6 ? start : n - 1), big);
    const route = big.rings.flatMap((r, k) =>
      r.map((_, j) => r[(j + big.corners[k][start]) % r.length]),
    );
    starts.add(route[0]);
    assert.equal(unique(route), 30);
    for (let j = 1; j < 30; j++)
      assert.ok(
        big.graph.tiles[route[j]].sides.some((e) =>
          big.graph.tiles[route[j - 1]].sides.includes(e),
        ),
      );
    assert.deepEqual(
      route.map((j) => w.tiles[j].number).filter(Boolean),
      [
        2, 5, 4, 6, 3, 9, 8, 11, 11, 10, 6, 3, 8, 4, 8, 10, 11, 12, 10, 5, 4, 9,
        5, 9, 12, 3, 2, 6,
      ],
    );
  }
  assert.equal(starts.size, 6);
});
test("both ends of every v1 station retain their rates, with large games enabled only in the engine", () => {
  for (const seats of [3, 4]) {
    const s = create({ seats, mode: "fixed" }, seeded(42));
    s.phase = "action";
    s.players[0].hand.P = 4;
    for (const station of s.stations)
      for (const v of boardFor(seats).graph.edges.get(station.edge).ends) {
        s.buildings = { [v]: { owner: 0, kind: "habitat" } };
        const k = station.resource === "any" ? "P" : station.resource;
        s.players[0].hand[k] = 4;
        assert.ok(
          legal(s, 0).some(
            (a) =>
              a.type === "exchange" &&
              a.give === k &&
              a.rate === (station.resource === "any" ? 3 : 2),
          ),
        );
      }
  }
  for (const seats of [5, 6]) {
    assert.equal(create({ seats }, seeded(42)).players.length, seats);
    assert.equal(
      assignSeats({ seats }, null, seeded(42)).assignment.colors.length,
      seats,
    );
  }
  for (const seats of [2, 7, "5", null]) assert.throws(() => boardFor(seats));
});
