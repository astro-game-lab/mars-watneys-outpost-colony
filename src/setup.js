// Internal setup utilities. The caller supplies its own frame in lattice order.
import { compileSlots } from "./board.js";
import { compileBoard } from "./profiles.js";
import { shuffle, record } from "./rules/world.js";

const red = n => n === 6 || n === 8;
const yields = t => !["open","barren"].includes(t);
const kind = t => "MPOFW".includes(t) ? "land" : t;

export function dealInventory(profile, source) {
  if (profile.gameType !== "frontier") throw Error("Expected Frontier");
  const { visible, concealed, stationRates } = profile.board;
  const tape = [], draw = record(source,tape);
  const mix = pool => ({
    terrain:shuffle(pool.terrain,draw), numbers:shuffle(pool.numbers,draw),
  });
  return {
    // Pool order alone never constitutes a fixed scenario layout.
    visible:profile.mode === "variable" ? mix(visible) : structuredClone(visible),
    concealed:concealed ? mix(concealed) : null,
    stationRates:[...stationRates], tape,
  };
}

export function coastOptions(graph, placed = []) {
  const land = new Set(graph.tiles.filter(t => !["open","unknown"].includes(t.kind)).map(t => t.id));
  const coast = Object.values(graph.edges).filter(e =>
    e.tiles.filter(id => land.has(id)).length === 1 &&
    !e.tiles.some(id => graph.tiles.find(t => t.id === id).kind === "unknown"));
  const used = new Set();
  for (const id of placed) {
    const edge = coast.find(e => e.id === id);
    if (!edge || edge.ends.some(v => used.has(v))) throw Error("Illegal station");
    edge.ends.forEach(v => used.add(v));
  }
  return coast.filter(e => e.ends.every(v => !used.has(v))).map(e => e.id);
}

export function generateLands(profile, slots, source) {
  if (profile.scenarioId !== "uncharted-lands" || profile.mode !== "variable" ||
      slots.length !== profile.board.size) throw Error("Wrong frame");
  const graph = compileSlots(slots);
  const index = new Map(graph.tiles.map((t,i) => [t.id,i]));
  const adjacent = graph.tiles.map(t => t.sides.flatMap(e =>
    graph.edges.get(e).tiles.filter(k => k !== t.id).map(k => index.get(k))));
  const {visible:{terrain,numbers},tape} = dealInventory(profile,source);
  const draw = record(source,tape);
  const regions = [], starts = [];
  for (let i=0;i<slots.length;i++) {
    if (regions[i]) continue;
    if (terrain[i] === "open") { regions[i]="open"; continue; }
    const id = "region-"+starts.length;
    starts.push(id);
    const queue = [i];
    regions[i]=id;
    for (const j of queue) for (const k of adjacent[j]) {
      if (!regions[k] && terrain[k] !== "open") {
        regions[k]=id;
        queue.push(k);
      }
    }
  }
  const productive = terrain.flatMap((t,i) => yields(t)?[i]:[]);
  if (productive.length !== numbers.length) throw Error("Unbalanced production");
  // Select separated red sites with bounded search. No discarded RNG tapes.
  const candidates = shuffle(productive.filter(i => terrain[i] !== "hub"),draw);
  const hot = numbers.filter(red), cold = numbers.filter(n => !red(n));
  const selected = new Set();
  function place(from) {
    if (selected.size === hot.length) return true;
    for (let i=from;i<=candidates.length-(hot.length-selected.size);i++) {
      const v = candidates[i];
      if (adjacent[v].some(k => selected.has(k))) continue;
      selected.add(v);
      if (place(i+1)) return true;
      selected.delete(v);
    }
    return false;
  }
  if (!place(0)) throw Error("No valid red sites");
  const cells = slots.map((slot,i) => ({slot,kind:kind(terrain[i]),region:regions[i]}));
  const board = compileBoard({cells,starts});
  const assignment = board.tiles.map(({id},i) => ({
    id, terrain:terrain[i],
    number:!yields(terrain[i]) ? null : (selected.has(i)?hot:cold).pop(),
  }));
  return { board, assignment, tape, stationSites:coastOptions(board) };
}

// Validate a proposed number on a tagged variable site. Fixed scenarios
// never pass through these variation-specific filters.
export function acceptsNumber(profile, resource, n, neighbors = [], tags = []) {
  if (profile.mode !== "variable" || profile.gameType !== "frontier")
    throw Error("Variable Frontier profile required");
  if (!profile.board.visible.numbers.includes(n) || !yields(resource) ||
      !profile.board.visible.terrain.includes(resource)) return false;
  switch (profile.scenarioId) {
    case "territories":
      return !(["P","O"].includes(resource) && [2,3,11,12].includes(n));
    case "across-the-barrens":
    case "uncharted-lands":
      if (resource === "hub" && red(n)) return false;
      return !(red(n) && neighbors.some(red));
    case "beyond-the-outpost":
      return !(red(n) && neighbors.some(red));
    case "lost-expedition":
      return !tags.includes("restricted") || ![5,6,8,9].includes(n);
    case "great-projects":
      return !tags.includes("barrier-neighbor") || !red(n);
    case "into-the-unknown":
    case "science-exchange":
      return true;
    default: throw Error("No variable policy");
  }
}
