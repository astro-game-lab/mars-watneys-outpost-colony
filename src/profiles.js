import { discoverySpec, discoveryScenarios } from "./discovery-profiles.js";
export {discoveryScenarios} from "./discovery-profiles.js";
import { inventoryFor } from "./inventory.js";
// Supported seat counts, setup options and board validation.
import { boardFor, types } from "./rules/world.js";
import { compileSlots } from "./board.js";
import { prosperitySpec, prosperityScenarios } from "./prosperity-profiles.js";
export {prosperityScenarios} from "./prosperity-profiles.js";
import { v4Spec, v4Scenarios } from "./v4-profiles.js";
export {v4Scenarios,dominionScenarios} from "./v4-profiles.js";

function freeze(x) {
  if (x && typeof x === "object" && !Object.isFrozen(x)) {
    for (const child of Object.values(x)) freeze(child);
    Object.freeze(x);
  }
  return x;
}

const both = ["fixed", "variable"], fixed = ["fixed"], variable = ["variable"];
export const scenarios = freeze([
  ["beyond-the-outpost", "Beyond the Outpost", both, variable, "main"],
  ["territories", "Four Territories", both, fixed, "home"],
  ["into-the-unknown", "Into the Unknown", both, fixed, "visible"],
  ["across-the-barrens", "Across the Barrens", both, fixed, "near"],
  ["lost-expedition", "Lost Expedition", both, fixed, "main"],
  ["science-exchange", "Science Exchange", both, fixed, "large"],
  ["pirate-territory", "Pirate Territory", fixed, fixed, "east"],
  ["great-projects", "Great Projects", both, fixed, "main"],
  ["uncharted-lands", "Uncharted Lands", variable, variable, "home"],
].map(([id, name, small, large, start]) => ({ id, name, small, large, start })));

// New profiles can be inspected by tests before either runtime can start them.
const modes = freeze({
  base: { version: 1, enabled: true },
  frontier: { version: 2, enabled: true },
  ascendancy: { version: 3, enabled: true },
});
let v4Enabled=false, v5Enabled=false, v6Enabled=false;
export const installV6=()=>{v6Enabled=true;};
// Activation remains trusted and disabled until integrated RC qualification.
export const installV5=()=>{v5Enabled=true;};
// Trusted runtime activation; never read from a request or URL parameter.
export const installV4=()=>{v4Enabled=true;};
export function rulesFor(config = {}) {
  const {gameType = "base"}=config;
  const p6=discoverySpec(config);
  if(p6)return freeze({version:6,enabled:v6Enabled,capabilities:p6.capabilities});
  if(gameType==="discovery")throw Error("Unknown Discovery scenario");
  const p5=prosperitySpec(config);
  if(p5)return freeze({version:5,enabled:v5Enabled,capabilities:p5.capabilities});
  if(gameType==="prosperity")throw Error("Unknown Prosperity scenario");
  const spec=v4Spec(config);
  if(spec)return freeze({version:4,enabled:v4Enabled,capabilities:spec.capabilities});
  if(gameType==="dominion") throw Error("Unknown Dominion scenario");
  if (typeof gameType !== "string" || !Object.hasOwn(modes, gameType))
    throw Error("Unknown game type");
  return modes[gameType];
}
export function activeVersion(config) {
  const rules = rulesFor(config);
  if (!rules.enabled) throw Error("Unsupported version");
  return rules.version;
}
// Keep the original five-key hand and bag functions independent of new modes.
export const commodities = freeze(["electronics", "lifeSupport", "fuel"]);
export function ledgerFor(config) {
  const { seats } = resolveProfile(config);
  const rules = rulesFor(config);
  const advanced = rules.version === 3 || rules.capabilities?.commodities;
  const keys = advanced ? [...types, ...commodities] : [...types];
  const basic = boardFor(seats).bank;
  const caps = Object.fromEntries(keys.map(key =>
    [key, types.includes(key) ? basic : seats > 4 ? 18 : 12]));
  return freeze({ keys, caps });
}
const cache = new Map();
export function options(gameType, seats, scenarioId) {
  if (![3,4,5,6].includes(seats)) throw Error("Unsupported seats");
  const p6=discoverySpec({gameType,scenarioId});
  if(p6)return p6.modes;
  const p5=prosperitySpec({gameType,scenarioId});
  if(p5)return p5.modes;
  const spec=v4Spec({gameType,scenarioId});
  if(spec){if(seats>spec.maxSeats)throw Error("Unsupported seats");return seats>4?spec.large:spec.small;}
  if ((gameType === "base" || gameType === "ascendancy") && scenarioId === undefined) return both;
  const item = scenarios.find(x => x.id === scenarioId);
  if (gameType !== "frontier" || !item) throw Error("Unsupported scenario");
  return seats > 4 ? item.large : item.small;
}

export function resolveProfile(config) {
  const { gameType = "base", scenarioId, seats, mode, fair, rulesetVersion, profileId } = config;
  const p6=discoverySpec(config);
  if(p6){
    if(!options(gameType,seats,scenarioId).includes(mode)||(fair!==undefined&&typeof fair!=="boolean"))throw Error("Invalid Discovery setup");
    const id=[gameType,scenarioId,seats,mode,"v1"].join("/");
    if((profileId!==undefined&&profileId!==id)||(rulesetVersion!==undefined&&rulesetVersion!==1)||
       (config.mapRevision!==undefined&&config.mapRevision!==p6.mapRevision)||(config.version!==undefined&&config.version!==6))throw Error("Unknown Discovery revision");
    if(!cache.has(id))cache.set(id,freeze({gameType,scenarioId,seats,mode,profileId:id,rulesetVersion:1,version:6,
      mapRevision:p6.mapRevision,label:p6.name,goal:p6.goal,capabilities:p6.capabilities,board:{source:scenarioId,ready:false,roverSupply:3},
      placement:{automatic:false,region:"home",rounds:2,yieldRound:2,preplaced:0,types:p6.capabilities.progress?["base","depot"]:["depot","habitat"],
        order:[Array.from({length:seats},(_,i)=>i),Array.from({length:seats},(_,i)=>seats-1-i)]}}));
    return cache.get(id);
  }
  const p5=prosperitySpec(config);
  if(p5){
    if(!options(gameType,seats,scenarioId).includes(mode)||(fair!==undefined&&typeof fair!=="boolean"))throw Error("Invalid Prosperity setup");
    const id=[gameType,scenarioId,seats,mode,"v1"].join("/");
    if((profileId!==undefined&&profileId!==id)||(rulesetVersion!==undefined&&rulesetVersion!==1)||
       (config.mapRevision!==undefined&&config.mapRevision!==p5.mapRevision)||(config.version!==undefined&&config.version!==5))throw Error("Unknown Prosperity revision");
    if(!cache.has(id))cache.set(id,freeze({gameType,scenarioId,seats,mode,profileId:id,rulesetVersion:1,version:5,
      mapRevision:p5.mapRevision,label:p5.name,goal:p5.goal,capabilities:p5.capabilities,
      board:{source:p5.source,ready:false,roverSupply:p5.capabilities.rovers?15:0},
      placement:{automatic:false,region:p5.region,rounds:2,yieldRound:2,preplaced:0,
        types:["habitat",p5.capabilities.initialOutpost?"base":"habitat"],
        order:[Array.from({length:seats},(_,i)=>i),Array.from({length:seats},(_,i)=>seats-1-i)]}}));
    return cache.get(id);
  }
  const spec=v4Spec(config);
  if(spec){
    if(!options(gameType,seats,scenarioId).includes(mode) ||
       (fair!==undefined && typeof fair!=="boolean")) throw Error("Invalid setup");
    const id=[gameType,scenarioId,seats,mode,"v1"].join("/");
    if((profileId!==undefined&&profileId!==id)||(rulesetVersion!==undefined&&rulesetVersion!==1)||
       (config.mapRevision!==undefined&&config.mapRevision!==spec.mapRevision)||
       (config.version!==undefined&&config.version!==4))throw Error("Unknown revision");
    if(!cache.has(id)){
      const ix=seats===3?0:1;
      const board=spec.legacyIndex?inventoryFor(spec.legacyIndex,seats):
        {source:spec.sources[ix],size:spec.sizes[ix],ready:false,roverSupply:15};
      const advanced=spec.capabilities.progress;
      const rounds=spec.rounds;
      cache.set(id,freeze({gameType,scenarioId,seats,mode,profileId:id,rulesetVersion:1,
        mapRevision:spec.mapRevision,version:4,label:spec.name,board,
        goal:spec.goal[ix],capabilities:spec.capabilities,
        placement:{automatic:false,region:spec.region,rounds,yieldRound:rounds,preplaced:0,
          types:Array.from({length:rounds},(_,i)=>advanced&&i===1?"base":"habitat"),
          order:Array.from({length:rounds},(_,i)=>Array.from({length:seats},(_,j)=>i===1?seats-j-1:j)),
          coastal:spec.capabilities.coastalStart??null},
      }));
    }
    return cache.get(id);
  }
  const base = gameType === "base", advanced = gameType === "ascendancy";
  if (advanced && config.mapRevision !== undefined) throw Error("Invalid map revision");
  if (!options(gameType, seats, scenarioId).includes(mode) ||
      (fair !== undefined && typeof fair !== "boolean")) throw Error("Invalid setup");
  const id = [gameType, scenarioId, seats, mode, "v1"].filter(x => x !== undefined).join("/");
  if ((profileId !== undefined && profileId !== id) ||
      (rulesetVersion !== undefined && rulesetVersion !== 1)) throw Error("Unknown revision");
  if (!cache.has(id)) {
    const item = scenarios.find(x => x.id === scenarioId);
    const rounds = scenarioId === "science-exchange" ? 3 : 2;
    const automatic = base && mode === "fixed";
    cache.set(id, freeze({
      gameType, scenarioId, seats, mode, profileId: id, rulesetVersion: 1,
      label: advanced ? "Ascendancy" : base ? "Base" : scenarioId === "territories" && seats > 4
        ? "Six Territories" : item.name,
      board: base || advanced ? boardFor(seats) : inventoryFor(scenarios.indexOf(item)+1, seats),
      placement: {
        automatic, region: item?.start ?? "all", rounds, yieldRound: rounds,
        preplaced: scenarioId === "pirate-territory" ? 1 : 0,
        order: automatic ? [] : Array.from({length: rounds}, (_, i) =>
          Array.from({length: seats}, (_, j) => i === 1 ? seats - j - 1 : j)),
      },
    }));
  }
  return cache.get(id);
}

// Compile plain data. Never expose mutable Map methods through cached profiles.
export function compileBoard({ cells, markers = [], starts, exclude = [] }) {
  const graph = compileSlots(cells.map(c => c.slot));
  const vertices = Object.fromEntries(graph.vertices);
  const edges = Object.fromEntries(graph.edges);
  const regions = new Map(), incident = new Map();
  const tiles = graph.tiles.map((tile, i) => {
    const { region, kind } = cells[i];
    if (typeof region !== "string" || !region ||
        !["land","open","unknown","barren","hub"].includes(kind))
      throw Error("Invalid cell");
    if (!regions.has(region)) regions.set(region, []);
    regions.get(region).push(tile.id);
    return { ...tile, region, kind, neighbors: tile.sides.map(id =>
      edges[id].tiles.find(t => t !== tile.id) ?? null) };
  });
  const byId = new Map(tiles.map(t => [t.id,t]));
  for (const e of Object.values(edges)) {
    for (const id of e.ends) {
      if (!incident.has(id)) incident.set(id, []);
      incident.get(id).push(e.id);
    }
  }
  const targets = new Map([["vertex",graph.vertices],["edge",graph.edges],["tile",byId]]);
  const names = new Set(), occupied = new Set();
  for (const {id, type, target, at, rate} of markers) {
    if (typeof id !== "string" || !id || names.has(id) || !type ||
        !targets.get(target)?.has(at)) throw Error("Invalid marker");
    names.add(id);
    if (type === "station") {
      if (target !== "edge" || ![2,3].includes(rate)) throw Error("Invalid station");
      const e = edges[at], kinds = e.tiles.map(k => byId.get(k).kind);
      if (kinds.filter(k => ["land","barren","hub"].includes(k)).length !== 1 ||
          kinds.includes("unknown") || e.ends.some(v => occupied.has(v)))
        throw Error("Invalid station site");
      e.ends.forEach(v => occupied.add(v));
    }
  }
  if (!Array.isArray(starts) || starts.some(r => !regions.has(r)) ||
      exclude.some(v => !graph.vertices.has(v))) throw Error("Unknown placement target");
  const initial = Object.keys(vertices).filter(id => !exclude.includes(id) &&
    vertices[id].tiles.some(key => {
      const t = byId.get(key);
      return starts.includes(t.region) && !["open","unknown"].includes(t.kind);
    }));
  if (!initial.length) throw Error("No initial placements");
  const values = Object.values(vertices);
  const bounds = {};
  for (const k of ["x","y"]) {
    const coords = values.map(v => v[k]);
    bounds[k] = [Math.min(...coords), Math.max(...coords)];
  }
  return freeze({ tiles, vertices, edges, bounds, initial,
    incident: Object.fromEntries(incident), regions: Object.fromEntries(regions),
    boundaries: graph.boundaries, perimeter: graph.perimeter,
    markers: structuredClone(markers) });
}

// Keep random assignments outside immutable geometry. Pools are disjoint and
// identify their own slots so terrain cannot drift across region boundaries.
export function assignPools(graph, pools, draw) {
  const available = new Set(graph.tiles.map(t => t.id));
  const result = {};
  for (const { slots, values } of pools) {
    if (!Array.isArray(slots) || !Array.isArray(values) || slots.length !== values.length)
      throw Error("Pool size mismatch");
    const bag = structuredClone(values);
    for (const id of slots) {
      if (!available.delete(id)) throw Error("Unknown or repeated pool slot");
      const i = bag.length === 1 ? 0 : draw(bag.length);
      if (!Number.isInteger(i) || i < 0 || i >= bag.length) throw Error("Invalid draw");
      result[id] = bag.splice(i, 1)[0];
    }
  }
  return result;
}
