import {researchProduction,researchResult,stealData} from "./research.js";
import {territory,convoy,siege,extend} from "./territory.js";
import {projects} from "./projects.js";
import * as F from "./frontier.js";
import { quote } from "./exchange.js";
import {
  world,
  boardFor,
  assignments,
  placePreset,
  grant,
  score,
  bag,
  count,
  types,
  uniform,
  record,
  costs,
  requireRule,
} from "./world.js";
import {
  legal,
  roads,
  produce, settleClaims,
  move,
  trade,
  inventory,
  validBundle,
} from "./actions.js";
export { legal, inventory };
const version = 1;
const clone = (x) => JSON.parse(JSON.stringify(x));

// Store public seat assignments once. Absence means legacy seat order.
export function assignSeats(config, preferred = null, draw = uniform) {
  requireRule([3, 4, 5, 6].includes(config.seats), "Invalid seat preference");
  return { ...config, assignment: assignments(config.gameType==="frontier"?{...config,mode:"variable"}:config, preferred, draw) };
}

export function create(
  input = {},
  source = uniform,
) {
  const extended=input.gameType==="frontier";
  const {seats=3,mode="variable",fair=extended,assignment:given}=input;
  let assignment=given;
  requireRule(extended || ((input.gameType===undefined || input.gameType==="base") &&
    input.scenarioId===undefined && input.profileId===undefined &&
    (input.rulesetVersion===undefined || input.rulesetVersion===1)),"Invalid game profile");
  requireRule(
    [3, 4, 5, 6].includes(seats) &&
      ["fixed", "variable"].includes(mode) &&
      typeof fair === "boolean",
    "Invalid configuration",
  );
  const initial = [];
  const prepared=extended?F.initialize(input,record(source,initial)):null;
  const config = prepared?.config ?? { seats, mode, fair };
  const profile = boardFor(seats);
  // Large games always store seat assignments in the replay config. Small
  // games without assignments keep the original fixed ordering.
  if (seats > 4 && assignment === undefined)
    assignment = assignments(extended?{...config,mode:"variable"}:config, null, record(source, []));
  if (assignment !== undefined) {
    const valid = (items, limit) =>
      Array.isArray(items) &&
      items.length === seats &&
      new Set(items).size === seats &&
      Array.from(items).every(
        (i) => Number.isInteger(i) && i >= 0 && i < limit,
      );
    requireRule(
      assignment?.version === 1 &&
        valid(assignment.colors, profile.colors.length) &&
        (!extended && mode === "fixed"
          ? valid(assignment.pairs, seats === 3 ? 3 : profile.pairs.length)
          : assignment.pairs === undefined),
      "Invalid seat assignment",
    );
    config.assignment = { version: 1, colors: [...assignment.colors] };
    if (!extended && mode === "fixed") config.assignment.pairs = [...assignment.pairs];
  }
  const players = Array.from({ length: seats }, (_, id) => ({
    id,
    hand: bag(),
    cards: [],
    played: [],
    points: 0,
    losses: 0,
  }));
  const s = {
    version: extended?2:version,
    config,
    initial,
    revision: 0,
    log: [],
    players,
    ...(prepared ?? world(mode === "fixed", record(source, initial), profile)),
    bank: bag(profile.bank),
    buildings: {},
    roads: {},
    active: 0,
    phase: "start",
    contenders: players.map((p) => p.id),
    rolls: {},
    dice: null,
    lastRoll: null,
    lastTrade: null,
    lastAward: null,
    turn: 0,
    ...(seats > 4 ? { primary: null, role: null, cycle: 0 } : {}),
    route: null,
    army: null,
    winner: null,
    used: false,
    offer: null,
    owed: {},
  };
  if(config.scenarioId==="pirate-territory"){territory(s,F.geometry(s));score(s,F.geometry(s));}
  if(config.scenarioId==="great-projects")s.projects=Array(seats).fill(null);
  if (!extended && mode === "fixed") {
    placePreset(s);
    score(s);
  }
  return s;
}
const dice = (draw) => [draw(6) + 1, draw(6) + 1];
function start(s, draw) {
  s.rolls[s.active] = dice(draw);
  // Keep the final roll visible even when a tie clears the round.
  s.lastRoll = {
    revision: s.revision + 1,
    actor: s.active,
    opening: true,
    dice: s.rolls[s.active],
  };
  const next = s.contenders.find((id) => !s.rolls[id]);
  if (next !== undefined) {
    s.active = next;
    return;
  }
  const high = Math.max(...Object.values(s.rolls).map(count));
  s.contenders = s.contenders.filter((id) => count(s.rolls[id]) === high);
  s.active = s.contenders[0];
  if (s.contenders.length > 1) {
    s.rolls = {};
    return;
  }
  if (s.config.seats > 4) {
    s.primary = s.active;
    if (!F.frontier(s) && s.config.mode === "fixed") s.role = "primary";
  }
  const order = s.players.map((_, i) => (s.active + i) % s.players.length);
  s.queue =
    F.frontier(s) || s.config.mode === "variable" ? [...order, ...order.slice().reverse()] : [];
  if(s.research)s.queue.push(...order);
  s.phase = s.stationBag?.length ? "station" : s.queue.length ? "initialHabitat" : "roll";
}
function roll(s, draw) {
  s.dice = dice(draw);
  s.lastRoll = {
    revision: s.revision + 1,
    actor: s.active,
    opening: false,
    blockedTile: s.pirate,
    dice: s.dice,
  };
  if(s.fleet){
    convoy(s,F.geometry(s),draw,F.request);
    if(s.claims){s.phase="distribution";return;}
  }
  distribute(s);
}
function distribute(s){
  const total = count(s.dice);
  if (total !== 7) {
    produce(s, total);
    if(s.research)s.research=researchProduction(s.research,total).next;
    s.phase = "action";
    return;
  }
  for (const p of s.players) {
    const n = count(p.hand);
    if (n > 7) s.owed[p.id] = Math.floor(n / 2);
  }
  s.resume = "action";
  s.phase = Object.keys(s.owed).length ? "discard" : "pirate";
}
function activate(s, p, c, draw) {
  if(c.takeData){
    stealData(s,F.geometry(s),s.research,c);
    s.phase=s.resume;
    delete s.resume;
    return;
  }
  if(c.piece==="travel") s.travel=c.tile;
  else if(!s.fleet)s.pirate = c.tile;
  if (c.victim !== null) {
    const victim = s.players[c.victim];
    let index = draw(count(victim.hand));
    const resource = types.find((k) => (index -= victim.hand[k]) < 0);
    move(victim.hand, p.hand, { [resource]: 1 }, s.config.seats);
    victim.losses++;
  }
  s.phase = s.resume;
  delete s.resume;
}
function play(s, p, c) {
  const index = p.cards.findIndex(
    (card) => card.kind === c.type && card.turn < s.turn,
  );
  p.cards.splice(index, 1);
  if(s.fleet&&c.type==="guardian"){
    const l=s.fleet.lanes[p.id];
    l.armour.push(l.line.find(e=>!l.armour.includes(e)));s.used=true;return;
  }
  p.played.push(c.type);
  s.used = true;
  if (c.type === "plenty") move(s.bank, p.hand, c.take, s.config.seats);
  if (c.type === "monopoly")
    for (const other of s.players) {
      const n = other.hand[c.resource];
      if (other !== p && n)
        move(other.hand, p.hand, { [c.resource]: n }, s.config.seats);
    }
  if (c.type === "guardian" || c.type === "roads") {
    s.resume = s.phase;
    s.phase = c.type === "guardian" ? "pirate" : "freeRoad";
    if (c.type === "roads") s.remaining = 2;
  }
}
function apply(s, id, c, draw) {
  const p = s.players[id];
  if (s.phase === "trade" || c.type === "offer") return trade(s, id, c);
  if (s.phase === "action" && Object.hasOwn(costs, c.type))
    move(p.hand, s.bank, costs[c.type], s.config.seats);
  switch (c.type) {
    case "hub": {
      const due=F.choose(s,id,c.resource);
      if(due){settleClaims(s,due);if(s.phase==="distribution")distribute(s);}
      return;
    }
    case "recover": return F.recover(s,c);
    case "station":
      s.stations.push({edge:c.edge,resource:s.stationBag.pop()});
      if(s.stationBag.length) s.active=(id+1)%s.players.length;
      else {s.active=s.queue[0];s.phase="initialHabitat";}
      return;
    case "start":
      return start(s, draw);
    case "roll":
      return roll(s, draw);
    case "reserve":s.projects[id]={id:c.project,level:0};return;
    case "construct":
      move(p.hand,s.bank,projects[c.project].cost,s.config.seats);
      s.projects[id].level++;return;
    case "end":
      if(s.fleet&&siege(s,F.geometry(s),draw)){
        score(s,F.geometry(s));if(s.phase==="finished")return;
      }
      // E3 allows either player to end the game before passing control.
      if(s.research&&s.research.sites.filter(t=>!t.supply).length>=5){
        const totals=s.players.map(p=>p.points+p.cards.filter(c=>c.kind==="point").length);
        const raw=totals.map((score,id)=>score-Math.floor(s.research.data[id]/2));
        const {winners}=researchResult(s.research,raw,id,true);
        s.players.forEach((p,j)=>p.points=totals[j]);
        s.winners=winners;
        s.winner=winners.length===1?winners[0]:null;
        s.phase="finished";
        return;
      }
      // turn counts card-play opportunities. cycle counts primary rolls.
      if(F.frontier(s)){s.fresh=[];s.moved=false;}
      s.turn++;
      s.used = false;
      if (s.role === "primary") {
        s.active = (s.primary + 3) % s.players.length;
        s.role = "secondary";
        return;
      }
      if (s.role === "secondary") {
        s.primary = (s.primary + 1) % s.players.length;
        s.active = s.primary;
        s.role = "primary";
        s.cycle++;
        s.dice = null;
      } else s.active = (s.active + 1) % s.players.length;
      s.phase = "roll";
      return;
    case "habitat":
    case "base":
      if(F.frontier(s) && c.type==="habitat") F.settleRegion(s,id,c.vertex);
      s.buildings[c.vertex] = { owner: id, kind: c.type };
      if (s.phase === "initialHabitat") {
        if (s.queue.length <= s.players.length) (F.frontier(s)?F.startingYield:grant)(s, id, c.vertex);
        s.anchor = c.vertex;
        s.phase = "initialRoad";
      }
      return;
    case "moveRover":
      if(s.fleet)extend(s,F.geometry(s),id,c.edge,c.from);
      delete s.rovers[c.from];
      s.rovers[c.edge]=id;
      s.moved=true;
      F.discover(s,id,c.edge);
      return;
    case "rover":
    case "road":
      if(c.type==="rover"){
        if(s.phase==="action") move(p.hand,s.bank,F.roverCost,s.config.seats);
        if(s.fleet)extend(s,F.geometry(s),id,c.edge);
        s.rovers[c.edge]=id;
        if(s.phase!=="initialRoad") s.fresh.push(c.edge);
      } else s.roads[c.edge] = id;
      if(F.frontier(s)) F.discover(s,id,c.edge);
      if (s.phase === "initialRoad") {
        delete s.anchor;
        s.queue.shift();
        if (s.queue.length) {
          s.active = s.queue[0];
          s.phase = "initialHabitat";
        } else {
          s.phase = "roll";
          if(s.research)s.active=(s.active+1)%s.players.length;
          if (s.config.seats > 4) s.role = "primary";
        }
      } else if (
        s.phase === "freeRoad" &&
        (--s.remaining === 0 || !roads(s, id).length)
      ) {
        s.phase = s.resume;
        delete s.resume;
        delete s.remaining;
      }
      return;
    case "batch": {
      const plan = quote(legal(s, id), p.hand, c.give, c.want, s.config.seats);
      requireRule(plan && plan.length > 1, "Invalid exchange group");
      requireRule(
        Object.entries(c.want).every(([k, n]) => s.bank[k] >= n),
        "Not enough cards in supply",
      );
      move(p.hand, s.bank, c.give, s.config.seats);
      move(s.bank, p.hand, c.want, s.config.seats);
      return;
    }
    case "exchange":
      move(p.hand, s.bank, { [c.give]: c.rate }, s.config.seats);
      move(s.bank, p.hand, { [c.take]: 1 }, s.config.seats);
      return;
    case "buy":
      p.cards.push({ kind: s.deck.pop(), turn: s.turn });
      return;
    case "guardian":
    case "roads":
    case "plenty":
    case "monopoly":
      return play(s, p, c);
    case "discard":
      requireRule(
        validBundle(c.pay, s.config.seats) && count(c.pay) === s.owed[id],
        "Incorrect discard",
      );
      move(p.hand, s.bank, c.pay, s.config.seats);
      delete s.owed[id];
      if (!Object.keys(s.owed).length) s.phase = "pirate";
      return;
    case "pirate":
      return activate(s, p, c, draw);
    default:
      throw Error("Unsupported action");
  }
}
function matches(pattern, c, seats) {
  const extra =
    {
      batch: ["give", "want"],
      offer: ["give", "want"],
      counter: ["request"],
      discard: ["pay"],
    }[pattern.type] ?? [];
  return (
    Object.keys(c).length === Object.keys(pattern).length + extra.length &&
    extra.every((k) => Object.hasOwn(c, k)) &&
    Object.entries(pattern).every(([k, v]) =>
      k === "take" && pattern.type === "plenty"
        ? validBundle(c.take, seats) &&
          count(c.take) === 2 &&
          types.every((t) => v[t] === c.take[t])
        : v === c[k],
    )
  );
}
export function step(state, command, source = uniform) {
  requireRule(
    state.version === (state.config.gameType==="frontier"?2:version) && command?.version === state.version,
    "Unsupported version",
  );
  if(F.frontier(state)) F.geometry(state);
  const { id, actor, revision, action } = command;
  requireRule(
    typeof id === "string" && id.length > 0 && id.length <= 128,
    "Invalid command id",
  );
  requireRule(!state.log.some((e) => e.command.id === id), "Duplicate command");
  requireRule(state.revision === revision, "Stale revision");
  requireRule(state.phase !== "finished", "Game finished");
  const c = clone(action ?? {});
  requireRule(
    legal(state, actor).some((pattern) =>
      matches(pattern, c, state.config.seats),
    ),
    "Illegal action or target for seat and phase",
  );
  const { log, ...data } = state;
  const s = clone(data),
    random = [];
  apply(s, actor, c, record(source, random));
  if(F.frontier(s)){
    if(s.claims && !types.some(k=>s.bank[k])){
      if(s.phase==="hub") s.phase=s.claims.after;
      delete s.claims;
    }
    if(s.claims && s.phase!=="hub"){
      s.claims.after=s.phase;
      s.phase="hub";
    }
    if(s.expedition)F.expeditionStep(s,c,actor);
    if(s.research&&["rover","moveRover","habitat"].includes(c.type))F.linkResearch(s,actor);
    if(s.phase!=="finished")score(s,F.geometry(s));
    if(s.phase==="finished"){
      delete s.claims;
      delete s.remaining;
    }
  } else if (["road", "base", "habitat", "guardian", "buy", "end"].includes(c.type))
    score(s);
  s.revision++;
  for (const award of ["route", "army"]) {
    if (state[award] !== s[award])
      s.lastAward = {
        revision: s.revision,
        award,
        previous: state[award],
        holder: s[award],
      };
  }
  s.log = log.concat({
    command: { version:s.version, id, actor, revision, action: c },
    random,
  });
  return s;
}
export function replay({ version: v, config, initial, log }) {
  requireRule(v === (config?.gameType==="frontier"?2:version), "Unsupported replay");
  function consume(tape, fn) {
    let cursor = 0;
    const result = fn(() => tape[cursor++]);
    requireRule(cursor === tape.length, "Extra random outcomes");
    return result;
  }
  requireRule(
    config.seats <= 4 || config.assignment,
    "Missing seat assignment",
  );
  let s = consume(initial, (draw) => create(config, draw));
  if (v===2) requireRule(config.profileId===s.config.profileId &&
    config.rulesetVersion===s.config.rulesetVersion, "Unpinned Frontier replay");
  for (const { command, random } of log)
    s = consume(random, (draw) => step(s, command, draw));
  return s;
}
// Allowlist only. Never serialize authoritative history, random inputs or deck.
export function project(s, viewer = null) {
  const {
    config,
    revision,
    phase,
    tiles,
    stations,
    roads,
    buildings,
    pirate,
    active,
    turn,
    dice,
    army,
    route,
    winner,
    owed,
    rolls,
    remaining,
    used,
  } = s;
  const players = s.players.map((p) => {
    const { id, points, played, losses } = p;
    const own = id === viewer ? { hand: p.hand, cards: p.cards } : {};
    const revealed =
      (id === winner || s.winners?.includes(id)) ? p.cards.filter((c) => c.kind === "point").length : 0;
    return {
      id,
      points,
      played,
      losses,
      resources: count(p.hand),
      development: p.cards.length,
      inventory: inventory(s, id),
      revealed,
      ...own,
    };
  });
  const offer = s.offer && {
    give: s.offer.give,
    want: s.offer.want,
    responses: {},
  };
  if (offer)
    for (const [id, reply] of Object.entries(s.offer.responses))
      offer.responses[id] =
        viewer === active || viewer === Number(id)
          ? reply
          : { type: reply.type };
  return clone({
    version:s.version,
    ...(F.frontier(s)?F.extras(s,viewer):{}),
    config,
    revision,
    phase,
    tiles,
    stations,
    roads,
    buildings,
    pirate,
    active,
    turn,
    dice,
    army,
    route,
    winner,
    owed,
    rolls,
    remaining,
    used,
    players,
    offer,
    lastTrade: s.lastTrade,
    lastRoll: s.lastRoll,
    lastAward: s.lastAward,
    available: types.filter((k) => s.bank[k] > 0),
    deckSize: s.deck.length,
    ...(config.seats > 4
      ? { primary: s.primary, role: s.role, cycle: s.cycle }
      : {}),
    actions: legal(s, viewer),
  });
}
