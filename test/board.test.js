import { stationIndex } from "../src/fixture.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { topology } from "../src/board.js";
import { layout, terrains, numbers, stations, pieces } from "../src/fixture.js";
const graph = topology();
const { tiles, vertices, edges, perimeter } = graph;

test("stable connected board with canonical shared sides", () => {
  assert.deepEqual(graph, topology());
  assert.deepEqual(
    [-6, -3, 0, 3, 6].map((y) => tiles.filter((t) => t.y === y).length),
    [3, 4, 5, 4, 3],
  );
  assert.equal(new Set(tiles.map((t) => t.id)).size, 19);
  assert.equal(vertices.size, 54);
  assert.equal(edges.size, 72);
  assert.equal(
    new Set([...edges.values()].map((e) => e.ends.slice().sort().join("/")))
      .size,
    72,
  );
  for (const a of tiles) {
    assert.equal(new Set(a.corners).size, 6);
    for (const id of a.corners)
      assert.ok(vertices.get(id).tiles.includes(a.id));
    for (const b of tiles) {
      const dx = a.x - b.x,
        dy = a.y - b.y;
      if (3 * dx * dx + dy * dy !== 12) continue;
      const common = a.sides.filter((s) => b.sides.includes(s));
      assert.equal(common.length, 1);
      assert.deepEqual(
        edges.get(common[0]).ends,
        a.corners.filter((v) => b.corners.includes(v)).sort(),
      );
    }
  }
});
test("nine disjoint stations on a closed 30-edge rim", () => {
  assert.equal(perimeter.length, 30);
  perimeter.forEach((id, i) => {
    const edge = edges.get(id);
    assert.equal(edge.tiles.length, 1);
    assert.ok(
      edge.ends.some((v) =>
        edges.get(perimeter[(i + 1) % 30]).ends.includes(v),
      ),
    );
  });
  assert.equal(stations.length, 9);
  assert.equal(
    new Set(
      stations.flatMap((_, i) => edges.get(perimeter[stationIndex(i)]).ends),
    ).size,
    18,
  );
  assert.equal(stations.filter(Boolean).sort().join(""), "FMOPW");
});
test("terrain supply, production tokens and sample pieces", () => {
  assert.deepEqual(
    Object.keys(terrains).map((k) => [
      terrains[k][1],
      layout.split(k).length - 1,
    ]),
    [
      ["Power", 4],
      ["Materials", 3],
      ["Oxygen", 4],
      ["Food", 4],
      ["Water", 3],
      [null, 1],
    ],
  );
  assert.equal(layout.indexOf("B"), numbers.indexOf(null));
  assert.deepEqual(
    numbers.filter(Boolean).sort((a, b) => a - b),
    [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  );
  for (const p of pieces(graph))
    assert.ok(edges.get(p.road).ends.includes(p.vertex));
});
