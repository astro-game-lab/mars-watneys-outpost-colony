import {chooseDiscoveryBot} from "./discovery-bot.js";
import {chooseProsperityBot} from "./prosperity-bot.js";
import {trail} from "./rules/territory.js";
import {projects} from "./rules/projects.js";
import { geometry } from "./rules/frontier.js";
// No engine state, deck, history, storage, time or network access.
import { boardFor, types, count, costs, longest } from "./rules/world.js";
export const levels = ["Easy", "Medium", "Hard"];
// Indexed by the stable game seat, regardless of how many humans remain.
export const botNames = {
  Easy: ["Atlas", "Nova", "Luna", "Orion", "Cosmo", "Lyra"],
  Medium: ["Vega", "Titan", "Sirius", "Polaris", "Rigel", "Selene"],
  Hard: ["Ares", "Apollo", "Phoenix", "Helios", "Draco", "Nyx"],
};
const best = (items, score) => {
  let top,
    high = -Infinity;
  for (const item of items) {
    const n = score(item);
    if (n > high) {
      high = n;
      top = item;
    }
  }
  return top;
};
const pips = (t) => (t.number ? 6 - Math.abs(7 - t.number) : 0);
const byVertex = (view, v) =>
  boardFor(view.config.seats)
    .graph.vertices.get(v)
    .tiles.map((id) => view.tiles.find((t) => t.id === id));
const missing = (hand, goal) =>
  types.reduce((n, k) => n + Math.max(0, (goal[k] || 0) - hand[k]), 0);
const open = (s, v) =>
  !s.buildings[v] &&
  boardFor(s.config.seats).incident[v].every((e) =>
    e.ends.every((w) => !s.buildings[w]),
  );
const reachable = (s, id, v) =>
  boardFor(s.config.seats).incident[v].some((e) => s.roads[e.id] === id);

function economy(s, id, hard) {
  const { graph, incident } = boardFor(s.config.seats);
  const p = s.players[id],
    stock = p.inventory;
  const sites = Object.keys(s.buildings).filter(
    (v) => s.buildings[v].owner === id,
  );
  const production = sites.flatMap((v) => byVertex(s, v));
  const yieldAt = (v) => byVertex(s, v).reduce((n, t) => n + pips(t), 0);
  function site(v) {
    const tiles = byVertex(s, v);
    const unique = new Set(
      tiles.map((t) => t.resource).filter((k) => k !== "B"),
    );
    const diversity = [...unique].filter(
      (k) => !production.some((t) => t.resource === k),
    ).length;
    const station = s.stations.some((t) =>
      graph.edges.get(t.edge).ends.includes(v),
    );
    return yieldAt(v) + 2 * diversity + unique.size + (hard && station ? 3 : 0);
  }
  const ready =
    stock.habitat &&
    Object.keys(s.roads).some(
      (e) =>
        s.roads[e] === id && graph.edges.get(e).ends.some((v) => open(s, v)),
    );
  const goals = [];
  if (ready) goals.push(costs.habitat);
  if (stock.base && sites.some((v) => s.buildings[v].kind === "habitat"))
    goals.push(costs.base);
  if (!ready && stock.habitat && stock.road) goals.push(costs.road);
  if (s.deckSize) goals.push(costs.buy);
  const priority = (goal) =>
    goal === costs.habitat
      ? 4
      : goal === costs.base
        ? 3.5
        : goal === costs.road
          ? 1.5
          : 1;
  const goal =
    best(goals, (g) => priority(g) - missing(p.hand, g) * 2) || costs.habitat;
  function value(hand) {
    const score = goals.map((g) => priority(g) - missing(hand, g) * 2);
    return (
      Math.max(-10, ...score) +
      types.reduce(
        (n, k) =>
          n +
          Math.min(hand[k], goal[k] || 0) * 0.7 +
          Math.min(hand[k], 2) * 0.2,
        0,
      )
    );
  }
  // Project only public construction. Search at most two links beyond this edge.
  function openingScore(v) {
    if (!hard) return site(v);
    // Value the best unblocked two-road expansion from this placement.
    let future = 0;
    for (const first of incident[v]) {
      if (s.roads[first.id] !== undefined) continue;
      const mid = first.ends.find((w) => w !== v);
      if (s.buildings[mid]) continue;
      for (const second of incident[mid]) {
        if (first === second || s.roads[second.id] !== undefined) continue;
        const end = second.ends.find((w) => w !== mid);
        if (open(s, end)) future = Math.max(future, site(end));
      }
    }
    const spread = new Set(
      [...production, ...byVertex(s, v)].map((t) => t.number).filter(Boolean),
    ).size;
    return site(v) + future * 0.35 + spread * 1.2;
  }
  function road(a) {
    const edge = graph.edges.get(a.edge);
    const start = edge.ends.filter(
      (v) => !s.buildings[v] && !reachable(s, id, v),
    );
    function expansion(v, depth, previous) {
      if (s.buildings[v]) return 0;
      if (open(s, v)) return site(v);
      if (!depth) return 0;
      return (
        0.64 *
        Math.max(
          0,
          ...incident[v]
            .filter((e) => e.id !== previous && s.roads[e.id] === undefined)
            .map((e) =>
              expansion(
                e.ends.find((w) => w !== v),
                depth - 1,
                e.id,
              ),
            ),
        )
      );
    }
    const growth = Math.max(
      0,
      ...start.map((v) => expansion(v, hard ? 2 : 1, a.edge)),
    );
    if (!hard) return growth;
    const length = longest({ ...s, roads: { ...s.roads, [a.edge]: id } }, id);
    const threshold = s.route === null ? 5 : longest(s, s.route) + 1;
    return (
      growth + length * 0.65 + (s.route !== id && length >= threshold ? 35 : 0)
    );
  }
  return { openingScore, yieldAt, goal, value, road, ready };
}

function response(s, id, level, model) {
  const p = s.players[id],
    o = s.offer;
  const legal = (t) => s.actions.find((a) => a.type === t);
  const rate = (gain, pay, other) => {
    const after = { ...p.hand };
    for (const k of types) after[k] += (gain[k] || 0) - (pay[k] || 0);
    const advantage = count(gain) - count(pay);
    const risk = level === "Hard" && s.players[other].points >= 8 ? 3 : 0;
    return model.value(after) - model.value(p.hand) + advantage * 2 - risk;
  };
  if (id === s.active) {
    const matches = s.actions.filter((a) => a.type === "settle");
    const utility = (a) =>
      rate(o.want, o.responses[a.partner].request || o.give, a.partner);
    const pick = best(matches, utility);
    if (pick && utility(pick) >= 0) return pick;
    return legal("decline") || legal("cancel");
  }
  const gain = rate(o.give, o.want, s.active);
  if (legal("accept") && gain >= (level === "Easy" ? 0 : 0.25))
    return legal("accept");
  if (legal("counter")) {
    // Ask for a different resource or an extra unit, without peeking at stock.
    const choices = types
      .filter((k) => !o.want[k])
      .map((k) => ({ [k]: count(o.give) === 1 && o.give[k] ? 2 : 1 }));
    const score = (request) => rate(request, o.want, s.active);
    const request = best(choices, score);
    if (request && score(request) >= 0) return { type: "counter", request };
  }
  return legal("reject");
}

// Only use disjoint take types in batches. Availability then proves stock
// suffices without inspecting any private supply counts.
function exchange(s, id, model, hard) {
  const hand = s.players[id].hand;
  const units = s.actions.filter((a) => a.type === "exchange");
  const candidates = [];
  for (const a of units) {
    const give = { [a.give]: a.rate },
      want = { [a.take]: 1 };
    candidates.push({ action: a, give, want });
    for (const b of units) {
      if (a.take >= b.take || a.give === b.take || a.take === b.give) continue;
      const payment = { ...give, [b.give]: (give[b.give] || 0) + b.rate };
      if (hand[b.give] < payment[b.give]) continue;
      const bundle = { ...want, [b.take]: 1 };
      candidates.push({
        action: { type: "batch", give: payment, want: bundle },
        give: payment,
        want: bundle,
      });
    }
  }
  const score = ({ give, want }) => {
    const after = { ...hand };
    for (const k of types) after[k] += (want[k] || 0) - (give[k] || 0);
    const improved = missing(hand, model.goal) - missing(after, model.goal);
    const next = hard ? model.value(after) - model.value(hand) : 0;
    return improved * 2 + next - count(give) * 0.15;
  };
  const top = best(candidates, score);
  return top && score(top) > 0 ? top.action : null;
}

export function chooseBot(
  s,
  id,
  level,
  { steps = 0, offered = false } = {},
  random = Math.random,
) {
  if (!levels.includes(level) || !s.players[id]?.hand || !s.actions.length)
    throw Error("Missing bot decision");
  if(s.version===6)return chooseDiscoveryBot(s,id,level,{steps,offered},random);
  if(s.version===5)return chooseProsperityBot(s,id,level,steps,random);
  if (s.version === 2 || s.version===4) return frontierChoice(s, id, level, steps);
  const p = s.players[id],
    hand = p.hand,
    hard = level === "Hard",
    easy = level === "Easy";
  const { graph } = boardFor(s.config.seats);
  const all = (t) => s.actions.filter((a) => a.type === t);
  const first = (t) => s.actions.find((a) => a.type === t);
  const pick = (list, score) =>
    best(list, (a) => (easy ? random() : score(a) + random() * 0.01));
  if (s.phase === "start") return first("start");
  if(s.version===3){
    const bundle=first("progressBundle");
    if(bundle){
      const pay={};
      let left=s.progressChoice.quantity;
      for(const [key,n] of Object.entries(hand)){
        if(n&&left){pay[key]=Math.min(n,left);left-=pay[key];}
      }
      return {...bundle,pay};
    }
    if(s.phase==="progress")return s.actions.find(a=>a.target!=="done")??s.actions[0];
    if(first("progressDiscard")&&!first("end")&&!first("playProgress"))return first("progressDiscard");
    if(steps<12&&first("playProgress"))return first("playProgress");
  }
  if(s.phase==="retreat"||s.phase==="decision")return s.actions[0];
  const m = economy(s, id, hard);
  if (s.phase === "trade") return response(s, id, level, m);
  if (s.phase === "discard") {
    const pay = {},
      left = { ...hand };
    for (let n = 0; n < s.owed[id]; n++) {
      const k = best(
        (s.version===3 ? Object.keys(left) : types).filter((k) => left[k]),
        (k) => left[k] - (m.goal[k] || 0) + (easy ? random() : 0),
      );
      pay[k] = (pay[k] || 0) + 1;
      left[k]--;
    }
    return { type: "discard", pay };
  }
  if (s.phase === "pirate")
    return pick(
      s.actions.filter((a) => a.victim !== null).length
        ? s.actions.filter((a) => a.victim !== null)
        : s.actions,
      (a) => {
        const tile = s.tiles.find((t) => t.id === a.tile);
        const around = graph.tiles
          .find((t) => t.id === a.tile)
          .corners.map((v) => s.buildings[v])
          .filter((b) => b && b.owner !== null);
        return (
          pips(tile) *
            around.reduce(
              (n, b) =>
                n + (b.owner === id ? -3 : 1) * (b.kind === "base" ? 2 : 1),
              0,
            ) +
          (hard ? (s.players[a.victim]?.points || 0) * 2 : 0)
        );
      },
    );
  if (s.phase === "initialHabitat")
    return best(s.actions, (a) =>
      easy
        ? m.yieldAt(a.vertex) + random() * 7
        : m.openingScore(a.vertex) + random() * 0.2,
    );
  if (["initialRoad", "freeRoad"].includes(s.phase))
    return pick(s.actions, m.road);
  if (s.phase === "roll") {
    if (s.version===3) return first("roll");
    const blocked = graph.tiles
      .find((t) => t.id === s.pirate)
      .corners.some((v) => s.buildings[v]?.owner === id);
    if (first("guardian") && blocked) return first("guardian");
    return first("roll");
  }
  if (steps >= 16) return first("end");
  if(s.version===3){
    const urgent=s.raid.position>=5;
    const upgrade=pick(all("develop"),a=>a.vertex?10:p.tracks[a.track]+(a.track==="research"?1:0));
    const force=Object.values(s.units).filter(g=>g.owner===id);
    const defended=force.reduce((sum,g)=>sum+(g.ready?g.rank:0),0);
    const goal=Math.max(1,Object.values(s.buildings).filter(b=>b.owner===id&&b.kind==="base").length);
    const reserve=defended>=goal&&!urgent;
    const build=(urgent && !easy ? first("ready") : null)??upgrade??
      (reserve?null:first("ready")??first("promote")??first("deploy"))??
      (hand.M>2?first("perimeter"):null)??(reserve&&defended>goal?first("chase"):null);
    if(build)return build;
  }
  if (first("base")) return pick(all("base"), (a) => m.yieldAt(a.vertex));
  if (first("habitat"))
    return pick(all("habitat"), (a) => m.openingScore(a.vertex));
  if (first("guardian")) return first("guardian");
  if (first("roads")) return first("roads");
  if (first("plenty"))
    return pick(all("plenty"), (a) =>
      m.value(
        Object.fromEntries(types.map((k) => [k, hand[k] + (a.take[k] || 0)])),
      ),
    );
  if (first("monopoly"))
    return pick(all("monopoly"), (a) => {
      const k = a.resource;
      const exposure = s.tiles
        .filter((t) => t.resource === k)
        .reduce(
          (n, t) =>
            n +
            pips(t) *
              graph.tiles
                .find((x) => x.id === t.id)
                .corners.filter(
                  (v) =>
                    s.buildings[v] &&
                    s.buildings[v].owner !== null &&
                    s.buildings[v].owner !== id,
                ).length,
          0,
        );
      return (hand[k] < (m.goal[k] || 0) ? 6 : 0) + exposure * (hard ? 1 : 0.2);
    });
  if (hard && first("road") && s.route !== id) {
    const winning = all("road").find(
      (a) =>
        longest({ ...s, roads: { ...s.roads, [a.edge]: id } }, id) >=
        (s.route === null ? 5 : longest(s, s.route) + 1),
    );
    if (winning) return winning;
  }
  if (first("buy") && (s.army !== id || !m.ready || p.points >= 8))
    return first("buy");
  if (first("road") && !m.ready && p.inventory.habitat)
    return pick(all("road"), m.road);
  if(s.version===3){
    const outposts=Object.values(s.buildings).some(b=>b.owner===id&&b.kind==="base");
    const target=!outposts?costs.base:m.goal;
    const trade=best(all("exchange").filter(a=>hand[a.take]<(target[a.take]??0)&&
      hand[a.give]-a.rate>=(target[a.give]??0)),a=>-a.rate);
    if(trade)return trade;
  }
  const swap = exchange(s, id, m, hard);
  if (swap) return swap;
  if (first("buy")) return first("buy");
  if (
    !offered &&
    first("offer") &&
    (Math.floor(s.turn / s.players.length) + id) % 3 === 0 &&
    missing(hand, m.goal) <= 2 &&
    s.players.some((q) => q.id !== id && q.resources)
  ) {
    const take = types.find((k) => hand[k] < (m.goal[k] || 0));
    const pay = best(
      types.filter((k) => hand[k] > (m.goal[k] || 0) && k !== take),
      (k) => hand[k] - (m.goal[k] || 0),
    );
    if (pay && take && hand[pay] >= 2)
      return { type: "offer", give: { [pay]: 1 }, want: { [take]: 1 } };
  }
  return first("end");
}

// Projection only. Hard considers one additional visible intersection.
function frontierChoice(s,id,level,steps) {
  const g=geometry(s),easy=level==="Easy",hard=level==="Hard";
  const actions=s.actions, hand=s.players[id].hand;
  const advanced=s.version===4&&!!s.progress;
  const encounterRemote=v=>g.vertices[v].tiles.some(k=>g.tiles.find(t=>t.id===k)?.region==="remote");
  const needsSafe=!!s.outbreak&&!Object.entries(s.buildings).some(([v,b])=>b.owner===id&&encounterRemote(v));
  const encounterRoute=(s.encounters&&!s.encounters.crossed[id]||needsSafe)?(()=>{
    const distance={},queue=[];
    for(const v of Object.keys(g.vertices))if(encounterRemote(v)&&g.incident[v].some(k=>
      g.edges[k].tiles.length===1||g.edges[k].tiles.some(t=>s.tiles.find(x=>x.id===t).resource==="open"))){distance[v]=0;queue.push(v);}
    for(let j=0;j<queue.length;j++){
      const v=queue[j];
      for(const k of g.incident[v]){
        const e=g.edges[k],w=e.ends.find(x=>x!==v);
        if(s.roads[k]!==undefined||s.rovers[k]!==undefined&&s.rovers[k]!==id||
          !e.tiles.some(t=>s.tiles.find(x=>x.id===t).resource==="open")&&e.tiles.length!==1)continue;
        const occupant=s.buildings[w]??s.units?.[w];
        if(occupant&&occupant.owner!==id)continue;
        const n=distance[v]+Number(s.rovers[k]!==id);
        if(n<(distance[w]??Infinity)){distance[w]=n;queue.push(w);}
      }
    }
    const owned=new Set(Object.entries(s.buildings).filter(([_,b])=>b.owner===id).map(([v])=>v));
    for(const e of Object.keys(s.rovers).filter(k=>s.rovers[k]===id))for(const v of g.edges[e].ends)owned.add(v);
    const best=Math.min(...[...owned].map(v=>distance[v]??Infinity));
    const connected=new Set(Object.keys(distance).filter(v=>distance[v]===0)),connectedQueue=[...connected];
    for(const v of connectedQueue)for(const e of g.incident[v]){
      if(s.roads[e]!==id&&s.rovers[e]!==id)continue;const w=g.edges[e].ends.find(x=>x!==v);
      const occupant=s.buildings[w]??s.units?.[w];
      if(!connected.has(w)&&(!occupant||occupant.owner===id)){connected.add(w);connectedQueue.push(w);}
    }
    return {distance,best,connected};
  })():null;
  const first=t=>actions.find(a=>a.type===t);
  const best=(list,value)=>list.reduce((a,b)=>!a||value(b)>value(a)?b:a,null);
  if(advanced){
    if(s.phase==="effect"&&s.effect?.kind==="pod-choice"){
      const secured=s.supplyPods?.secured[id]??0;
      if(secured<4&&(s.effect.reward!=="routes"||secured===3))return actions.find(a=>a.target==="secure")??actions[0];
    }
    const bundle=first("progressBundle");
    if(bundle){const pay={};let n=s.progressChoice.quantity;
      for(const [k,count] of Object.entries(hand)){if(n&&count){pay[k]=Math.min(count,n);n-=pay[k];}}
      return {...bundle,pay};}
    if(s.phase==="progress")return actions.find(a=>a.target!=="done")??actions[0];
    if(s.phase==="retreat"||s.phase==="decision")return actions[0];
    if(first("progressDiscard")&&!first("end")&&!first("playProgress"))return first("progressDiscard");
    if(steps<12&&first("playProgress"))return first("playProgress");
  }
  const value=v=>g.vertices[v].tiles.reduce((n,key)=>{
    const t=s.tiles.find(t=>t.id===key);
    return n+(t.number&&!s.outbreak?.occupied[t.id]?(6-Math.abs(t.number-7))*(t.resource==="hub"?2:1):0);
  },0);
  const laneRisk=v=>s.fleet&&!easy&&g.markers.some(m=>m.type==="convoy"&&!m.skip&&g.vertices[v].tiles.includes(m.at))?2:0;
  const site=v=>{
    const tiles=g.vertices[v].tiles.map(k=>g.tiles.find(t=>t.id===k));
    const foreign=s.bonusValue && tiles.some(t=>{
      const region=s.version===4?g.tiles.find(x=>x.id===t.id)?.region:t.region;
      return ![".","?","open","X"].includes(region)&&
        !s.territories[id].home.includes(region)&&!s.territories[id].bonus.includes(region);
    });
    const port=s.stations.some(t=>g.edges[t.edge].ends.includes(v));
    const risk=laneRisk(v);
    const production=value(v)-risk;
    if(easy) return production;
    return production+(foreign && s.phase!=="initialHabitat"?12:0)+(port?3:0)+(needsSafe&&encounterRemote(v)?25:0)+
      (encounterRoute&&s.phase==="initialHabitat"?Math.max(0,9-(encounterRoute.distance[v]??Infinity)):0);
  };
  if(s.phase==="trade"){
    if(id===s.active) return first("settle")??first("cancel");
    const useful=Object.keys(s.offer.give).some(k=>hand[k]===0);
    return (useful && first("accept")) || first("reject");
  }
  const lane=s.fleet?.lanes[id];
  if(lane&&s.phase==="pirate")return best(actions,a=>a.victim===null?-1:s.players[a.victim].points);
  if(s.projects&&s.phase==="action"){
    const claim=best(actions.filter(a=>a.type==="reserve"),a=>Object.entries(projects[a.project].cost).reduce((sum,[k,n])=>sum+Math.min(hand[k],n),0));
    if(claim)return claim;
    if(first("construct"))return first("construct");
    if(s.projects[id]){
      const cost=projects[s.projects[id].id].cost;
      const trade=best(actions.filter(a=>a.type==="exchange"&&hand[a.give]-a.rate>=(cost[a.give]??0)&&hand[a.take]<(cost[a.take]??0)),a=>-a.rate);
      return first("plenty")??first("monopoly")??trade??first("end");
    }
    if(first("base"))return first("base");
  }
  if(lane&&s.phase==="action"){
    const path=trail(g,lane),next=actions.find(a=>a.type==="rover"&&path.next.includes(a.edge));
    const upgrade=first("base");
    if(first("guardian"))return first("guardian");
    if(first("roads")&&path.tip!==lane.fort)return first("roads");
    if(next)return next;
    if(lane.lairs&&first("buy")&&lane.armour.length<7)return first("buy");
    if(upgrade)return upgrade;
    const habitat=actions.find(a=>a.type==="habitat"&&a.vertex===lane.beach);
    if(habitat)return habitat;
    if(lane.lairs){
      const cost=lane.armour.length<Math.min(lane.line.length,7)?costs.buy:{P:1,O:1};
      const trade=best(actions.filter(a=>a.type==="exchange"&&hand[a.give]-a.rate>=(cost[a.give]??0)&&hand[a.take]<(cost[a.take]??0)),a=>-a.rate);
      return first("plenty")??first("monopoly")??trade??first("end");
    }
  }
  if(s.phase==="recover")return actions[0];
  const reward=a=>s.expedition?.rewards[a.edge];
  if(s.expedition){
    const capture=best(actions.filter(a=>["rover","moveRover"].includes(a.type)&&reward(a)),a=>reward(a).kind==="point"?3:reward(a).kind==="card"?2:1);
    if(capture)return capture;
  }
  if(s.phase==="station") return easy?actions[0]:best(actions,a=>
    g.edges[a.edge].ends.reduce((n,v)=>n+value(v),0));
  if(advanced&&s.phase==="initialHabitat"&&first("base"))return best(actions.filter(a=>a.type==="base"),a=>site(a.vertex));
  if(s.outbreak&&first("guardian")){
    return best(actions.filter(a=>a.type==="guardian"),a=>{
      const t=g.tiles.find(t=>t.id===a.tile),count=s.outbreak.occupied[a.tile];
      return ((t.number?8:1)+4*t.corners.filter(v=>s.buildings[v]?.owner===id).length+
        t.sides.filter(e=>s.roads[e]===id&&s.outbreak.blockedRoads.includes(e)).length*3)/count;
    });
  }
  const build=first("habitat");
  if(build) return best(actions.filter(a=>a.type==="habitat"),a=>site(a.vertex));
  if(s.phase==="discard"){
    const copy={...hand},pay={};
    for(let j=0;j<s.owed[id];j++){
      const k=best(advanced?Object.keys(copy):types,k=>copy[k]);
      copy[k]--; pay[k]=(pay[k]??0)+1;
    }
    return {type:"discard",pay};
  }
  if(s.phase==="hub") return best(actions,a=>-hand[a.resource]);
  if(s.phase==="pirate") return best(actions,a=>{
    if(a.tile==="frame") return 0;
    const t=g.tiles.find(t=>t.id===a.tile);
    return (a.takeData?13:a.victim===null?0:10)-(t.corners.some(v=>s.buildings[v]?.owner===id)?30:0);
  });
  if(s.phase==="action" && steps>=24) return advanced?first("end")??actions[0]:first("end");
  if(needsSafe&&s.phase==="action"&&Number.isFinite(encounterRoute.best)&&encounterRoute.best>0){
    const a=best(actions.filter(x=>x.type==="rover"),x=>-Math.min(...g.edges[x.edge].ends.map(v=>encounterRoute.distance[v]??Infinity)));
    if(a&&Math.min(...g.edges[a.edge].ends.map(v=>encounterRoute.distance[v]??Infinity))<encounterRoute.best)return a;
    const trade=best(actions.filter(a=>a.type==="exchange"&&["P","O"].includes(a.take)&&hand[a.take]===0&&
      !["P","O"].includes(a.give)&&hand[a.give]-a.rate>=1),a=>-a.rate);
    if(trade)return trade;
  }
  if(advanced&&s.phase==="action"){
    const p=s.players[id],units=Object.values(s.units).filter(u=>u.owner===id);
    if(s.encounters){
      if(first("confront"))return first("confront");
      const remote=encounterRemote;
      const moveOptions=actions.filter(a=>a.type==="relocate");
      const crossing=moveOptions.find(a=>!remote(a.vertex)&&remote(a.to));
      if(crossing)return crossing;
      if(encounterRoute){
        if(encounterRoute.best===0){
          const near=actions.find(a=>a.type==="ready"&&encounterRoute.connected.has(a.vertex));
          if(near)return near;
          const reachableUnits=Object.entries(s.units).some(([v,u])=>u.owner===id&&encounterRoute.connected.has(v));
          if(!reachableUnits){const deploy=actions.find(a=>a.type==="deploy"&&encounterRoute.connected.has(a.vertex));if(deploy)return deploy;}
        }else if(Number.isFinite(encounterRoute.best)){
          const toCoast=best(actions.filter(a=>a.type==="rover"),a=>-Math.min(...g.edges[a.edge].ends.map(v=>encounterRoute.distance[v]??Infinity)));
          if(toCoast&&Math.min(...g.edges[toCoast.edge].ends.map(v=>encounterRoute.distance[v]??Infinity))<encounterRoute.best)return toCoast;
          const trade=best(actions.filter(a=>a.type==="exchange"&&["P","O"].includes(a.take)&&hand[a.take]===0&&
            !["P","O"].includes(a.give)&&hand[a.give]-a.rate>=Number(types.includes(a.give))),a=>-a.rate);
          if(trade)return trade;
        }
      }
      const location=s.encounters.locations;
      const remoteUnit=Object.entries(s.units).find(([v,u])=>u.owner===id&&remote(v));
      if(remoteUnit){const [v,u]=remoteUnit,site=location.find(x=>x.vertex===v);
        if(site?.rank>u.rank){const promotion=actions.find(a=>a.type==="promote"&&a.vertex===v);if(promotion)return promotion;}
        if(site&&(!site.rank||site.rank<=u.rank)){const ready=actions.find(a=>a.type==="ready"&&a.vertex===v);if(ready)return ready;}
        const distance=w=>Math.min(...location.map(t=>Math.hypot(g.vertices[w].x-g.vertices[t.vertex].x,(g.vertices[w].y-g.vertices[t.vertex].y)/1.73)));
        const travel=best(moveOptions.filter(a=>a.vertex===v),a=>-distance(a.to));
        if(travel&&distance(travel.to)<distance(v))return travel;
        if(!site&&location.length){const ready=actions.find(a=>a.type==="ready"&&a.vertex===v);if(ready)return ready;}
      }
    }
    if(s.pipeline&&!s.pipeline.complete){
      const pending=Object.entries(s.pipeline.sites).filter(([_,done])=>!done).map(([k])=>g.tiles.find(t=>t.id===k));
      const opportunity=v=>pending.filter(t=>t.corners.includes(v)).reduce((n,t)=>
        n+3+20*Number(t.corners.some(w=>w!==v&&s.units[w]?.ready)),0);
      const ready=best(actions.filter(a=>a.type==="ready"),a=>opportunity(a.vertex));
      if(ready&&opportunity(ready.vertex)>20)return ready;
      const relocate=best(actions.filter(a=>a.type==="relocate"),a=>opportunity(a.to)-opportunity(a.vertex));
      if(relocate&&opportunity(relocate.to)-opportunity(relocate.vertex)>20&&hand.F>0)return relocate;
      const deploy=best(actions.filter(a=>a.type==="deploy"),a=>opportunity(a.vertex));
      if(deploy&&units.length<2&&opportunity(deploy.vertex)>20)return deploy;
      if(ready&&opportunity(ready.vertex)>0&&hand.F>=2)return ready;
    }
    const strength=units.reduce((n,u)=>n+(u.ready?u.rank:0),0);
    const goal=Math.max(1,Object.values(s.buildings).filter(b=>b.owner===id&&b.kind==="base").length);
    const upgrade=best(actions.filter(a=>a.type==="develop"),a=>a.vertex?100:p.tracks[a.track]+(a.track==="research"?1:0));
    if(s.raid.position>=5&&strength<goal&&first("ready"))return first("ready");
    if(upgrade)return upgrade;
    if(first("base"))return best(actions.filter(a=>a.type==="base"),a=>site(a.vertex));
    if(strength<goal&&first("ready"))return first("ready");
    if(units.length<Math.min(2,goal)&&first("deploy"))return first("deploy");
    if(strength<goal&&first("promote"))return first("promote");
  }
  if(!lane&&s.phase==="action" && !easy && first("moveRover")) {
    const utility=e=>Math.max(...g.edges[e].ends.map(v=>s.buildings[v]?0:site(v)));
    const gain=a=>utility(a.edge)-utility(a.from);
    const move=best(actions.filter(a=>a.type==="moveRover"),gain);
    if(gain(move)>3) return move;
  }
  const routes=actions.filter(a=>["road","rover"].includes(a.type));
  function route(){
    return best(routes,a=>Math.max(...g.edges[a.edge].ends.map(v=>{
      if(s.buildings[v]) return -50;
      const free=g.incident[v].every(e=>g.edges[e].ends.every(w=>!s.buildings[w]));
      const next=g.incident[v].map(e=>g.edges[e].ends.find(w=>w!==v));
      const fog=g.vertices[v].tiles.some(key=>s.tiles.find(t=>t.id===key).resource==="unknown");
      const future=hard?Math.max(...next.map(w=>s.buildings[w]?0:site(w))):0;
      const targets=s.research?.sites.filter(r=>!r.linked.includes(id)&&r.supply).map(r=>r.at)
        ?? s.encounters?.locations.map(t=>t.vertex)
        ?? Object.keys(s.expedition?.rewards??{}).flatMap(e=>g.edges[e].ends);
      const dist=targets.length?Math.min(...targets.map(w=>Math.hypot(g.vertices[v].x-g.vertices[w].x,(g.vertices[v].y-g.vertices[w].y)/1.73))):Infinity;
      const interest=a.type==="rover"?Math.max(0,(easy?15:24)-dist*3):0;
      return interest+site(v)+(free?10:0)+future+(fog&&!easy?12:0)-
        g.incident[v].filter(k=>k in s.roads||k in s.rovers).length*15;
    })));
  }

  if(lane&&s.phase==="initialRoad")return first("road")??route();
  if(lane&&s.phase==="freeRoad")return routes.find(a=>a.type==="rover"&&trail(g,lane).next.includes(a.edge))??first("road")??route();
  if(["initialRoad","freeRoad"].includes(s.phase)) return route();
  if(s.phase!=="action") return actions[0];
  if(!easy && first("plenty")) return best(actions.filter(a=>a.type==="plenty"),
    a=>Object.entries(a.take).reduce((sum,[k,n])=>sum+n/(hand[k]+n),0));
  for(const k of ["base","plenty","guardian","roads","monopoly"]) if(first(k))return first(k);
  const owned=Object.values(s.buildings).filter(b=>b.owner===id);
  const n=Object.values(s.roads).concat(Object.values(s.rovers)).filter(o=>o===id).length;
  if(routes.length && n<Math.min(12,2*owned.length+2)) return route();
  if(first("buy"))return first("buy");
  const want=owned.some(b=>b.kind==="habitat") && (advanced?!!s.players[id].inventory.base:owned.filter(b=>b.kind==="base").length<4) ?
    costs.base : n<6 ? costs.road : costs.habitat;
  const exchange=best(actions.filter(a=>a.type==="exchange"&&
    hand[a.give]-a.rate>=(want[a.give]??0)&&hand[a.take]<(want[a.take]??0)),a=>-a.rate);
  return exchange??(routes.length && n<14?route():first("end"));
}
