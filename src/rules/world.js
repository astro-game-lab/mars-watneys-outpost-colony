import {freightPoints} from "./prosperity/freight.js";
import {invasionPoints,conqueredBuilding} from "./prosperity/invasion.js";
import {carrierWeight,carrierBuildingPoints} from "./prosperity/carriers.js";
import {wealthPoints} from "./prosperity/credits.js";
import {prosperity,caps5,targetFor5} from "../prosperity-profiles.js";
import { topology, smallRows, largeRows } from "../board.js";
import {usesProgress,v4Spec} from "../v4-profiles.js";
import {podPoints} from "./v4-pods.js";
import {pipelinePoints} from "./v4-pipeline.js";
import {encounterPoints,encounterWon} from "./v4-encounters.js";
import {blockedRoad,blockedBuilding} from "./v4-outbreak.js";
export const types = [..."PMOFW"];
export const bag = (n = 0) => Object.fromEntries(types.map((k) => [k, n]));
export const count = (h) => Object.values(h).reduce((a, b) => a + b, 0);
// Wire keys are part of the original command and replay contracts.
export const structureNames = Object.freeze({ habitat: "Habitat", base: "Outpost" });
export function structureLabel(piece) {
  return piece.kind === "base" && piece.baseTrack != null ? "Base" : structureNames[piece.kind];
}
export const buildingPoints = { habitat: 1, base: 2 };
export const costs = {
  road: { P: 1, M: 1 },
  habitat: { P: 1, M: 1, O: 1, F: 1 },
  base: { F: 2, W: 3 },
  buy: { O: 1, F: 1, W: 1 },
};
export function requireRule(ok, message) {
  if (!ok) throw new Error(message);
}

export function uniform(
  n,
  word = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0],
) {
  requireRule(Number.isInteger(n) && n > 0 && n <= 2 ** 32, "Invalid range");
  const limit = 2 ** 32 - (2 ** 32 % n);
  let x;
  do {
    x = word();
  } while (x >= limit);
  return x % n;
}
export function record(source, tape) {
  return (n) => {
    const x = source(n);
    requireRule(
      Number.isInteger(x) && x >= 0 && x < n,
      "Random outcome out of bounds",
    );
    tape.push(x);
    return x;
  };
}
export function shuffle(items, draw) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = draw(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// Row-major tile indices. Walk both rings counterclockwise from the same corner.
const rings = [
  [0, 3, 7, 12, 16, 17, 18, 15, 11, 6, 2, 1],
  [4, 8, 13, 14, 10, 5],
  [9],
];
const letters = [5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11];
const preset = [
  null,
  8,
  11,
  6,
  3,
  4,
  9,
  10,
  5,
  12,
  11,
  5,
  2,
  9,
  4,
  8,
  6,
  3,
  10,
];
const frames = [
  ["any", "O"],
  ["any"],
  ["any", "M"],
  ["P"],
  ["any", "F"],
  ["W"],
];
// Geometry is shared by games. Never expose mutators on the cached indexes.
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function index(map) {
  for (const item of map.values()) freeze(item);
  return Object.freeze({
    size: map.size,
    get: map.get.bind(map),
    has: map.has.bind(map),
    keys: map.keys.bind(map),
    values: map.values.bind(map),
    entries: map.entries.bind(map),
    [Symbol.iterator]: map.entries.bind(map),
  });
}
function profile(spec) {
  const graph = topology(spec.rows);
  graph.vertices = index(graph.vertices);
  graph.edges = index(graph.edges);
  const edges = [...graph.edges.values()],
    vertices = [...graph.vertices.keys()];
  const incident = Object.fromEntries(
    vertices.map((v) => [v, edges.filter((e) => e.ends.includes(v))]),
  );
  const copies = spec.rows === largeRows ? 3 : 2;
  const deck = [
    ...Array(copies === 3 ? 20 : 14).fill("guardian"),
    ...Array(5).fill("point"),
    ...["roads", "plenty", "monopoly"].flatMap((k) => Array(copies).fill(k)),
  ];
  const pairs = spec.starts.map((pair) =>
    pair.map(([tile, corner, side]) => ({
      vertex: graph.tiles[tile].corners[corner],
      edge: graph.tiles[tile].sides[side],
    })),
  );
  return freeze({ ...spec, graph, edges, vertices, incident, deck, pairs });
}
const colors = ["blue", "orange", "red", "white"];
const small = profile({
  rows: smallRows,
  colors,
  bank: 19,
  terrain: "BFOMOPWPFMPOFMWPWFO",
  preset,
  letters,
  rings,
  corners: [
    [0, 2, 4, 6, 8, 10],
    [0, 1, 2, 3, 4, 5],
    [0, 0, 0, 0, 0, 0],
  ],
  frames,
  extensions: [],
  origin: 26,
  starts: [
    [10, 13],
    [12, 1],
    [5, 3],
    [14, 8],
  ].map((pair) => pair.map((i) => [i, 2, i === 5 ? 1 : 2])),
});
export const { graph, edges, vertices, incident, deck } = small;

// 2025 fixed setup. Row-major tile, clockwise corner and side from north.
// Pair order follows the palette. The second site grants starting resources.
function largeProfile() {
  return profile({
    rows: largeRows,
    colors: [...colors, "green", "purple"],
    bank: 24,
    terrain: ["MOB", "MFWM", "PWPFO", "BOFWOF", "PWOMP", "PFPF", "MOW"].join(
      "",
    ),
    preset: [
      10,
      6,
      null,
      6,
      2,
      9,
      11,
      3,
      11,
      5,
      10,
      4,
      null,
      5,
      4,
      6,
      3,
      8,
      12,
      10,
      2,
      4,
      11,
      8,
      3,
      9,
      5,
      9,
      12,
      8,
    ],
    starts: [
      [
        [17, 3, 3],
        [15, 2, 1],
      ],
      [
        [23, 3, 2],
        [14, 2, 2],
      ],
      [
        [3, 4, 3],
        [13, 2, 2],
      ],
      [
        [6, 2, 2],
        [9, 2, 1],
      ],
      [
        [0, 1, 1],
        [8, 2, 1],
      ],
      [
        [26, 3, 3],
        [21, 4, 3],
      ],
    ],
    letters: [
      2, 5, 4, 6, 3, 9, 8, 11, 11, 10, 6, 3, 8, 4, 8, 10, 11, 12, 10, 5, 4, 9,
      5, 9, 12, 3, 2, 6,
    ],
    rings: [
      [2, 1, 0, 3, 7, 12, 18, 23, 27, 28, 29, 26, 22, 17, 11, 6],
      [5, 4, 8, 13, 19, 24, 25, 21, 16, 10],
      [9, 14, 20, 15],
    ],
    corners: [
      [0, 2, 5, 8, 10, 13],
      [0, 1, 3, 5, 6, 8],
      [0, 0, 1, 2, 2, 3],
    ],
    frames,
    extensions: [null, "O", "any", null],
    origin: 34,
  });
}
let large;
export function boardFor(seats) {
  requireRule([3, 4, 5, 6].includes(seats), "Invalid board size");
  return seats <= 4 ? small : (large ??= largeProfile());
}

export function assignments({ seats, mode }, preferred, draw) {
  const p = boardFor(seats);
  const palette = p.colors.map((_, i) => i);
  requireRule(
    preferred === null || palette.includes(preferred),
    "Invalid seat preference",
  );
  const order = shuffle(
    palette.filter((i) => i !== preferred),
    draw,
  );
  if (preferred !== null) order.unshift(preferred);
  const assignment = { version: 1, colors: order.slice(0, seats) };
  if (mode === "fixed") {
    // Three-seat v1 games always excluded the fourth pair before shuffling.
    const pool = seats === 3 ? palette.slice(0, 3) : palette;
    assignment.pairs = shuffle(pool, draw).slice(0, seats);
  }
  return assignment;
}
function stationLayout(p, fixed, draw) {
  const sides = fixed ? p.frames : shuffle(p.frames, draw);
  const inserts = fixed ? p.extensions : shuffle(p.extensions, draw);
  let start = p.origin;
  const result = [];
  const add = (resource, offset) =>
    result.push({
      resource,
      edge: p.graph.perimeter[(start + offset) % p.graph.perimeter.length],
    });
  sides.forEach((side, i) => {
    side.forEach((resource, j) =>
      add(resource, side.length === 1 ? 3 : 1 + 3 * j),
    );
    start += 5;
    // The four short frame pieces extend the sloping sides. Keep a free
    // boundary edge between a short station and the next double frame.
    if (inserts.length && [1, 2, 4, 5].includes(i)) {
      const resource = inserts[i < 3 ? i - 1 : i - 2];
      if (resource) add(resource, sides[(i + 1) % 6].length === 2 ? 1 : 2);
      start += 2;
    }
  });
  return result;
}
export function world(fixed, draw, p = small, withDeck = true) {
  const terrain = [...p.terrain];
  const land = fixed ? terrain : shuffle(terrain, draw);
  const markers = p.preset.slice();
  if (!fixed) {
    const start = draw(6);
    let cursor = 0;
    p.rings.forEach((ring, k) => {
      for (let i = 0; i < ring.length; i++) {
        const index = ring[(i + p.corners[k][start]) % ring.length];
        markers[index] = land[index] === "B" ? null : p.letters[cursor++];
      }
    });
  }
  const stations = stationLayout(p, fixed, draw);
  const tiles = p.graph.tiles.map(({ id }, i) => ({
    id,
    resource: land[i],
    number: markers[i],
  }));
  const barren = tiles.filter((t) => t.resource === "B");
  return {
    tiles,
    stations,
    pirate: barren[fixed || barren.length === 1 ? 0 : draw(barren.length)].id,
    deck: withDeck ? shuffle(p.deck, draw) : [],
  };
}
export function placePreset(s) {
  const { pairs, colors } = boardFor(s.config.seats);
  if (s.config.seats === 5) {
    const a = s.config.assignment;
    const unused = pairs.find((_, i) => !a.pairs.includes(i));
    const color = colors.findIndex((_, i) => !a.colors.includes(i));
    for (const { vertex } of unused)
      s.buildings[vertex] = { kind: "habitat", owner: null, color };
  }
  s.players.forEach((p, i) =>
    pairs[s.config.assignment?.pairs?.[i] ?? i].forEach(
      ({ vertex, edge }, j) => {
        s.buildings[vertex] = { owner: i, kind: "habitat" };
        s.roads[edge] = i;
        if (j) grant(s, i, vertex);
      },
    ),
  );
}
export function grant(s, id, v) {
  const { graph } = boardFor(s.config.seats);
  for (const t of s.tiles)
    if (t.resource !== "B" && graph.vertices.get(v).tiles.includes(t.id)) {
      s.bank[t.resource]--;
      s.players[id].hand[t.resource]++;
    }
}
export function longest(s, id, graph) {
  if (graph) {
    const used = new Set();
    function visit(v, previous) {
      let best=prosperity(s)?[...used].reduce((sum,edge)=>sum+carrierWeight(s,edge),0):used.size;
      const building=s.buildings[v];
      const occupant=building??(s.version===4?s.units?.[v]:null);
      if(best && occupant && occupant.owner!==id) return best;
      for(const edge of graph.incident[v]){
        const kind=s.roads[edge]===id&&(s.version!==4||!blockedRoad(s,edge,graph))?"road":s.rovers[edge]===id?"rover":null;
        if(!kind || used.has(edge) || (previous && previous!==kind && !building)) continue;
        used.add(edge);
        best=Math.max(best,visit(graph.edges[edge].ends.find(w=>w!==v),kind));
        used.delete(edge);
      }
      return best;
    }
    const starts=new Set([...Object.keys(s.roads),...Object.keys(s.rovers)]
      .filter(k=>s.roads[k]===id||s.rovers[k]===id).flatMap(k=>graph.edges[k].ends));
    return Math.max(0,...[...starts].map(v=>visit(v,null)));
  }
  const { vertices, incident } = boardFor(s.config.seats);
  // Edge-simple trails may revisit vertices. A rival building ends this branch.
  const used = new Set();
  function walk(v) {
    let best = used.size;
    const occupant=s.buildings[v]??s.units?.[v];
    if (best && occupant && occupant.owner !== id) return best;
    for (const e of incident[v])
      if (s.roads[e.id] === id && !used.has(e.id)) {
        used.add(e.id);
        best = Math.max(best, walk(e.ends.find((w) => w !== v)));
        used.delete(e.id);
      }
    return best;
  }
  return Math.max(...vertices.map(walk));
}
function award(values, min, holder) {
  const max = Math.max(...values);
  if (max < min) return null;
  if (values[holder] === max) return holder;
  return values.indexOf(max) === values.lastIndexOf(max)
    ? values.indexOf(max)
    : null;
}
export function boardPoints(s,p,graph) {
  let points = 2 * Number(s.route === p.id) + 2 * Number(s.army === p.id);
  if(usesProgress(s))points+=p.defender+(s.progressStock?.players[p.id].awards.length??0)+Number(s.envoy?.owner===p.id);
  if(s.research)points+=Math.floor(s.research.data[p.id]/2);
  if(prosperity(s))points+=wealthPoints(s,p.id)+carrierBuildingPoints(s,p.id,graph)+invasionPoints(s,p.id)+freightPoints(s,p.id);
  if(s.version===4)points+=podPoints(s,p.id)+pipelinePoints(s,p.id)+encounterPoints(s,p.id);
  if(graph&&s.expedition)points+=s.expedition.points[p.id];
  if(graph) points+=s.territories[p.id].bonus.length*s.bonusValue;
  for (const [vertex,b] of Object.entries(s.buildings))
    if (b.owner === p.id && (s.version!==4||!blockedBuilding(s,vertex,graph))&&(!prosperity(s)||!s.scenario.invasion||!conqueredBuilding(s,vertex,graph))) points += buildingPoints[b.kind]+(usesProgress(s) && b.baseTrack ? 2 : 0);
  return points;
}
export function score(s, graph) {
  s.route = s.research||s.fleet||caps5(s)?.longest===false ? null : award(
    s.players.map((p) => longest(s, p.id, graph)),
    5,
    s.route,
  );
  s.army = s.fleet || usesProgress(s) || caps5(s)?.largestArmy===false || s.version===4&&!v4Spec(s.config).capabilities.largestArmy ? null : award(
    s.players.map((p) => p.played.filter((k) => k === "guardian").length),
    3,
    s.army,
  );
  for (const p of s.players) p.points=boardPoints(s,p,graph);
  const p = s.players[s.active];
  const hidden = p.cards.filter((c) => c.kind === "point").length;
  const level=s.projects?.[p.id]?.level??0;
  const lead=!s.projects||s.projects.every((a,i)=>i===p.id||level>(a?.level??0));
  if (usesProgress(s) && s.phase!=="action" || prosperity(s)&&s.phase==="prosperity") return;
  if (level===4||s.version===4&&encounterWon(s,p.id)||(lead&&!s.fleet?.lanes[p.id].lairs&&p.points + hidden >= (prosperity(s)?targetFor5(s,p.id):s.goal??10))) {
    p.points += hidden;
    s.phase = "finished";
    s.winner = p.id;
    if(s.research)s.winners=[p.id];
  }
}
