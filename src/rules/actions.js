import {progressActions,cannotEnd} from "./progress.js";
import {upgrades,pendingActions} from "./development.js";
import {unitActions,retreatActions,reserves} from "./units.js";
import {ledgerFor,rulesFor} from "../profiles.js";
import {usesProgress,v4Playable} from "../v4-profiles.js";
import {effectActions} from "./v4-effects.js";
import {dryTile,miningClaims,stationGuardian} from "./v4-pipeline.js";
import {encounterUpgrade} from "./v4-encounters.js";
import {occupiedTile,victimActions} from "./v4-outbreak.js";
import {projectActions} from "./projects.js";
import * as F from "./frontier.js";
import { boardFor, types, bag, count, costs, requireRule } from "./world.js";
export function validBundle(h, seats = 3, ledger) {
  return (
    h &&
    typeof h === "object" &&
    !Array.isArray(h) &&
    Object.keys(h).length > 0 &&
    Object.entries(h).every(
      ([k, n]) =>
        (ledger?.keys ?? types).includes(k) &&
        Number.isInteger(n) &&
        n > 0 &&
        n <= (ledger ? ledger.caps[k] : boardFor(seats).bank),
    )
  );
}
export const holds = (h, price) =>
  Object.entries(price).every(([k, n]) => h[k] >= n);
export function move(from, to, bundle, seats = 3, ledger) {
  requireRule(
    validBundle(bundle, seats, ledger) && holds(from, bundle) &&
    (!ledger || (from !== to && Object.entries(bundle).every(([key, amount]) =>
      Number.isInteger(from[key]) && Number.isInteger(to[key]) && to[key] >= 0 &&
      from[key] + to[key] <= ledger.caps[key] && to[key] + amount <= ledger.caps[key]))),
    "Invalid or unaffordable resources",
  );
  for (const [k, n] of Object.entries(bundle)) {
    from[k] -= n;
    to[k] += n;
  }
}
export function produce(s, total) {
  const graph = F.frontier(s) ? F.geometry(s) : boardFor(s.config.seats).graph;
  const extra=usesProgress(s)?{P:"electronics",O:"lifeSupport",W:"fuel"}:{};
  const due = s.players.map(() => bag());
  s.tiles.forEach((tile, i) => {
    if (tile.number !== total || tile.id === s.pirate || s.version===4&&(dryTile(s,tile.id)||occupiedTile(s,tile.id))) return;
    for (const v of graph.tiles[i].corners) {
      const b = s.buildings[v];
      if (b && b.owner !== null && tile.resource === "hub")
        F.request(s,b.owner,b.kind === "base" ? 2 : 1);
      else if (b && b.owner !== null) {
        const cards=due[b.owner], k=tile.resource;
        cards[k]++;
        if(b.kind==="base"){
          const second=extra[k]??k;
          cards[second]=(cards[second]??0)+1;
        }
      }
    }
  });
  if(s.version===4)miningClaims(s,total,F.request);
  if (s.claims) { s.claims.due = due; return; }
  settleClaims(s,due);
}
export function settleClaims(s,due) {
  const ledger=usesProgress(s)?ledgerFor(s.config):undefined;
  for (const k of ledger?.keys??types) {
    const demand = due.reduce((n, h) => n + (h[k]??0), 0);
    if (demand > s.bank[k] && due.filter((h) => h[k]).length > 1) continue;
    due.forEach((h, i) => {
      const n = Math.min(h[k] ?? 0, s.bank[k]);
      if (n) move(s.bank, s.players[i].hand, { [k]: n }, s.config.seats, ledger);
    });
  }
}
export function pirateTargets(s) {
  if(F.frontier(s)) return F.threats(s);
  const graph = F.frontier(s) ? F.geometry(s) : boardFor(s.config.seats).graph;
  const choices = [];
  for (const tile of graph.tiles) {
    if (tile.id === s.pirate) continue;
    const victims = new Set();
    for (const v of tile.corners) {
      const id = s.buildings[v]?.owner;
      if (Number.isInteger(id) && id !== s.active && count(s.players[id].hand))
        victims.add(id);
    }
    if (!victims.size) victims.add(null);
    for (const victim of victims)
      choices.push({ type: "pirate", tile: tile.id, victim });
  }
  const tally = (c) => s.players[c.victim]?.losses ?? Infinity;
  const min = Math.min(...choices.map(tally));
  return s.config.fair ? choices.filter((c) => tally(c) === min) : choices;
}
export function inventory(s, id) {
  const v4=s.version===4?rulesFor(s.config).capabilities:null;
  const left = { road: 15, habitat: 5, base: v4?.outposts??4 };
  if(s.fleet?.lanes[id].lairs)left.habitat--;
  if(F.frontier(s)||v4?.rovers) left.rover=15-Object.values(s.rovers).filter(x=>x===id).length;
  for (const owner of Object.values(s.roads)) if (owner === id) left.road--;
  for (const b of Object.values(s.buildings))
    if (b.owner === id) left[b.kind]--;
  if(usesProgress(s)||v4?.guardians) {
    Object.assign(left,reserves(s,id));
    for(const b of Object.values(s.buildings))if(b.owner===id && b.rebuild){
      left.habitat++;left.base--;
    }
  }
  return left;
}
export function roads(s, id) {
  if(F.frontier(s)) return [...F.placements(s,id,"road"),...F.placements(s,id,"rover")];
  const { incident, edges } = boardFor(s.config.seats);
  if (!inventory(s, id).road) return [];
  return edges
    .filter(
      (e) =>
        s.roads[e.id] === undefined &&
        e.ends.some((v) => {
          if (s.phase === "initialRoad") return v === s.anchor;
          if (s.units?.[v]) return s.units[v].owner===id;
          if (s.buildings[v]) return s.buildings[v].owner === id;
          return incident[v].some((link) => s.roads[link.id] === id);
        }),
    )
    .map((e) => ({ type: "road", edge: e.id }));
}
function habitats(s, id) {
  if(F.frontier(s)) return F.habitatSites(s,id);
  const { vertices, incident } = boardFor(s.config.seats);
  return vertices
    .filter(
      (v) =>
        !s.buildings[v] && !s.units?.[v] &&
        incident[v].every((e) => e.ends.every((w) => !s.buildings[w])) &&
        (s.phase === "initialHabitat" ||
          incident[v].some((e) => s.roads[e.id] === id)),
    )
    .map((vertex) => ({ type: usesProgress(s) && s.phase==="initialHabitat" &&
      s.queue.length<=s.players.length ? "base" : "habitat", vertex }));
}
// A player may inspect an affordable or unaffordable Habitat site, but
// never a structurally illegal vertex. Reuse the authoritative site rule
// against only public geometry and state; no private deck or rank data.
export function inspectableHabitat(s, id, vertex) {
  if (!vertex || !["action", "roll"].includes(s.phase)) return false;
  let state = s;
  if (s.version === 4 && !s.scenario) {
    const g = F.geometry(s);
    const region = {home:g.regions.home, remote:g.regions.remote};
    state = {...s, scenario:{
      ...(s.pipeline?{pipeline:region}:{}),
      ...(s.encounters?{encounters:region}:{}),
      ...(s.outbreak?{outbreak:{occupied:Object.fromEntries(
        Object.entries(s.outbreak.occupied).map(([k,n])=>[k,Array(n).fill(null)])
      )}}:{})
    }};
  }
  return habitats(state,id).some(a=>a.vertex===vertex);
}
function cards(s, p) {
  if (s.used) return [];
  const kinds = new Set(
    p.cards.filter((c) => c.turn < s.turn).map((c) => c.kind),
  );
  const out = [];
  if(kinds.has("guardian")&&s.version===4&&s.scenario.outbreak){
    for(const tile of Object.keys(s.scenario.outbreak.occupied))out.push({type:"guardian",tile});
  }else if (kinds.has("guardian")&&(!s.fleet||s.fleet.lanes[p.id].line.some(e=>!s.fleet.lanes[p.id].armour.includes(e)))) out.push({ type: "guardian" });
  if (kinds.has("roads") && roads(s, p.id).length) out.push({ type: "roads" });
  if (kinds.has("monopoly"))
    for (const resource of types) out.push({ type: "monopoly", resource });
  if (kinds.has("plenty"))
    for (const a of types)
      for (const b of types.slice(types.indexOf(a))) {
        const take = a === b ? { [a]: 2 } : { [a]: 1, [b]: 1 };
        if (holds(s.bank, take)) out.push({ type: "plenty", take });
      }
  return out;
}
function exchanges(s, p) {
  const graph = F.frontier(s) ? F.geometry(s) : boardFor(s.config.seats).graph;
  const out = [];
  const access = s.stations.filter((t) =>
    (F.frontier(s)?graph.edges[t.edge]:graph.edges.get(t.edge)).ends.some((v) => s.buildings[v]?.owner === p.id)||s.version===4&&stationGuardian(s,t.edge,p.id),
  );
  const keys=usesProgress(s)?ledgerFor(s.config).keys:types;
  for (const give of keys) {
    const rates = new Set([4]);
    if(usesProgress(s) && (p.tracks.commerce>=3 && !types.includes(give) || p.tradeContract===give || s.envoy?.owner===p.id && s.envoy.resource===give))rates.add(2);
    for (const t of access)
      if (t.resource === "any") rates.add(3);
      else if (t.resource === give) rates.add(2);
    for (const rate of rates)
      if (p.hand[give] >= rate)
        for (const take of keys)
          if (take !== give && s.bank[take])
            out.push({ type: "exchange", give, take, rate });
  }
  return out;
}
function resolved(s) {
  return s.players.every(({ id }) => id === s.active || s.offer.responses[id]);
}
export function tradeActions(s, p) {
  const { responses, want } = s.offer;
  if (p.id !== s.active) {
    if (responses[p.id]) return [];
    const out = [{ type: "reject" }];
    if (holds(p.hand, want)) out.push({ type: "accept" }, { type: "counter" });
    return out;
  }
  const out = [{ type: "cancel" }];
  if (!resolved(s)) return out;
  const originals = Object.values(responses).some((r) => r.type === "accept");
  for (const { id } of s.players) {
    const reply = responses[id];
    if (originals && reply?.type === "accept")
      out.push({ type: "settle", partner: id });
    if (!originals && reply?.type === "counter") {
      if (reply.request && holds(p.hand, reply.request))
        out.push({ type: "settle", partner: id });
      out.push({ type: "decline", partner: id });
    }
  }
  return out;
}
export function trade(s, id, c) {
  const ledger=usesProgress(s)?ledgerFor(s.config):undefined;
  const keys=ledger?.keys??types;
  const actor = s.players[s.active];
  function terms(give, want) {
    requireRule(
      validBundle(give, s.config.seats, ledger) &&
        validBundle(want, s.config.seats, ledger) &&
        !keys.some((k) => give[k] && want[k]),
      "Expected distinct positive trade bundles",
    );
  }
  function settle(partner) {
    const { responses, want } = s.offer;
    const other = s.players[partner];
    const reply = responses[partner];
    const give = reply.type === "counter" ? reply.request : s.offer.give;
    terms(give, want);
    const payment = want;
    requireRule(
      holds(other.hand, payment) && holds(actor.hand, give),
      "Trade no longer funded",
    );
    move(other.hand, actor.hand, payment, s.config.seats, ledger);
    move(actor.hand, other.hand, give, s.config.seats, ledger);
    // Only the executed bundles are public. Never copy pending responses.
    s.lastTrade = {
      revision: s.revision + 1,
      actor: s.active,
      partner,
      give,
      receive: payment,
    };
    s.offer = null;
    s.phase = "action";
  }
  if (c.type === "offer") {
    terms(c.give, c.want);
    requireRule(holds(actor.hand, c.give), "Insufficient offer");
    s.offer = { give: c.give, want: c.want, responses: {} };
    // A counter can change only the proposer's payment. Recipients who
    // cannot fund the whole request have no decision to make.
    for (const p of s.players)
      if (p.id !== s.active && !holds(p.hand, c.want))
        s.offer.responses[p.id] = { type: "reject" };
    if (resolved(s)) s.offer = null;
    else s.phase = "trade";
    return;
  }
  if (c.type === "cancel") {
    s.offer = null;
    s.phase = "action";
    return;
  }
  if (c.type === "settle") return settle(c.partner);
  const { responses, give, want } = s.offer;
  if (c.type === "counter") {
    // The responder can only change what they request from the proposer.
    terms(c.request, want);
    requireRule(
      keys.some((k) => c.request[k] !== give[k]),
      "Accept unchanged terms",
    );
    requireRule(holds(s.players[id].hand, want), "Insufficient counteroffer");
    responses[id] = { type: "counter", request: c.request };
  } else if (c.type === "decline") responses[c.partner] = { type: "reject" };
  else responses[id] = { type: c.type };
  if (resolved(s)) {
    const yes = s.players.filter((p) => responses[p.id]?.type === "accept");
    if (yes.length === 1) settle(yes[0].id);
    if (yes.length > 1) {
      for (const p of s.players)
        if (responses[p.id]?.type === "counter")
          responses[p.id] = { type: "reject" };
    }
    if (
      !yes.length &&
      !Object.values(responses).some((r) => r.type === "counter")
    ) {
      s.offer = null;
      s.phase = "action";
    }
  }
}
// Offer, counter and discard are parameterized by validated resource bundles.
export function legal(s, id) {
  if (s.version===4 && !v4Playable(s) && s.phase!=="start") return [];
  if (!Number.isInteger(id) || !s.players[id] || s.phase === "finished")
    return [];
  const p = s.players[id];
  if(s.version===4&&s.phase==="effect")return effectActions(s,id);
  if(s.version===4&&s.phase==="victim")return victimActions(s,id);
  if(s.phase==="progress" && usesProgress(s))return progressActions(s,id);
  if(s.phase==="decision" && usesProgress(s))return pendingActions(s,id);
  if(s.phase==="retreat" && usesProgress(s))return retreatActions(s,id);
  if(s.phase==="hub") return s.claims.owed[id]?types.filter(k=>s.bank[k]>0).map(resource=>({type:"hub",resource})):[];
  if (s.phase === "discard") return s.owed[id] ? [{ type: "discard" }] : [];
  if (s.phase === "trade") return tradeActions(s, p);
  if (id !== s.active) return [];
  switch (s.phase) {
    case "start":
      return [{ type: "start" }];
    case "station": return F.stationActions(s);
    case "recover": return F.recoveryActions(s);
    case "initialHabitat":
      return habitats(s, id);
    case "initialRoad":
    case "freeRoad":
      return roads(s, id);
    case "pirate":
      return pirateTargets(s);
    case "roll":
      return [{ type: "roll" }, ...(usesProgress(s)?progressActions(s,id):cards(s,p))];
    case "action": {
      const out = [...(cannotEnd(s)?[]:[{type:"end"}]), ...(usesProgress(s)?progressActions(s,id):cards(s,p)), ...exchanges(s, p)];
      if (out.some((a) => a.type === "exchange")) out.push({ type: "batch" });
      if(s.projects)out.push(...projectActions(s,F.geometry(s),p));
      const stock = inventory(s, id);
      if (s.role !== "secondary" && count(p.hand)) out.push({ type: "offer" });
      if(F.frontier(s)){
        if(holds(p.hand,costs.road)) out.push(...F.placements(s,id,"road"));
        if(holds(p.hand,F.roverCost)) out.push(...F.placements(s,id,"rover"));
        out.push(...F.movable(s,id));
      } else if (holds(p.hand, costs.road)) out.push(...roads(s, id));
      if (stock.habitat && holds(p.hand, costs.habitat))
        out.push(...habitats(s, id));
      if(usesProgress(s))out.push(...unitActions(s,p),...upgrades(s,p));
      const priority=usesProgress(s) && Object.values(s.buildings).some(b=>b.owner===id&&b.rebuild);
      if ((stock.base||priority) && holds(p.hand, costs.base))
        for (const [vertex, b] of Object.entries(s.buildings))
          if (b.owner === id && b.kind === "habitat" && (!priority||b.rebuild) && (s.version!==4||encounterUpgrade(s,vertex)))
            out.push({ type: "base", vertex });
      if (s.deck.length && holds(p.hand, costs.buy)) out.push({ type: "buy" });
      return out;
    }
    default:
      throw Error("Unknown phase");
  }
}
