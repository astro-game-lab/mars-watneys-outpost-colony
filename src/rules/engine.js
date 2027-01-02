import {discovery,caps6} from "../discovery-profiles.js";
import {createDiscoveryState} from "./discovery/state.js";
import {applyDiscovery,discoveryDistribute,scoreDiscovery,points6,projection6,missionVP6} from "./discovery/core.js";
import {freightStart,freightStep,beginFreightEnd,beginFreightObstacle,freightView} from "./prosperity/freight.js";
import {invasionAfterBuild,invasionBuy,invasionStep,beginInvasionEnd,beginDirectTheft,invasionView} from "./prosperity/invasion.js";
import {collectCarrier,beginCarrierRound,carrierStep,carrierView} from "./prosperity/carriers.js";
import {creditStep,creditView,canyonAward,resetCreditTurn} from "./prosperity/credits.js";
import {surveyStarting,surveyProduction,replaceSample,surveyStep,surveyView} from "./prosperity/survey.js";
import {phaseProjection} from "./prosperity/phases.js";
import {prosperityMap} from "../prosperity-maps.js";
import {createV5State} from "./prosperity/state.js";
import {prosperity,caps5} from "../prosperity-profiles.js";
import {initializeProgress,drainDraws,progressView,playProgress,resolveProgress,resumeSupply,clearProgressTurn} from "./progress.js";
import {initializeDevelopment, develop, event, fallback, resolve} from "./development.js";
import {choiceView} from "./decisions.js";
import {createV4State} from "./v4-state.js";
import {usesProgress,v4Playable} from "../v4-profiles.js";
import {effectAction,effectProjection} from "./v4-effects.js";
import {podHandBonus,podView,maybePodPort} from "./v4-pods.js";
import {numberView} from "./v4-numbers.js";
import {pipelineUpdate,pipelineView} from "./v4-pipeline.js";
import {encounterView} from "./v4-encounters.js";
import {gather,spread,clearSentinel,victimActions,outbreakView} from "./v4-outbreak.js";
import {unitStep,reserves} from "./units.js";
import { rulesFor, ledgerFor, resolveProfile, commodities } from "../profiles.js";
import {researchProduction,researchResult,stealData} from "./research.js";
import {territory,convoy,siege,extend} from "./territory.js";
import {projects} from "./projects.js";
import * as F from "./frontier.js";
import { quote } from "./exchange.js";
import {
  world,
  boardFor,
  boardPoints,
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
// Explicit isolated fixture entry point; ordinary create is gated.
export const createIsolatedV6 = (input,source)=>createDiscoveryState(input,source);
export const createIsolatedV5 = (input,source)=>createV5State(input,source);
export const createIsolatedV4 = (input,source,prepare=F.mapForV4)=>createV4State(input,source,prepare);
const clone = (x) => JSON.parse(JSON.stringify(x));

// Store public seat assignments once. Absence means legacy seat order.
export function assignSeats(config, preferred = null, draw = uniform) {
  requireRule([3, 4, 5, 6].includes(config.seats), "Invalid seat preference");
  return { ...config, assignment: assignments(rulesFor(config).version !== 1 ? {...config,mode:"variable"}:config, preferred, draw) };
}

export function create(
  input = {},
  source = uniform,
) {
  const extended=input.gameType==="frontier", advanced=input.gameType==="ascendancy";
  const version=rulesFor(input).version;
  if(version===6){requireRule(rulesFor(input).enabled,"Unsupported version");return createIsolatedV6(input,source);}
  if(version===5){requireRule(rulesFor(input).enabled,"Unsupported version");return createIsolatedV5(input,source);}
  if(version===4){requireRule(rulesFor(input).enabled,"Unsupported version");return createIsolatedV4(input,source);}
  if (advanced) requireRule(input.rulesetVersion===1 && (input.version===undefined || input.version===3),"Unpinned rules");
  const {seats=3,mode="variable",fair=extended || advanced,assignment:given}=input;
  let assignment=given;
  requireRule(extended || advanced || ((input.gameType===undefined || input.gameType==="base") &&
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
  if(advanced){
    const {profileId,rulesetVersion}=resolveProfile(input);
    Object.assign(config,{gameType:"ascendancy",profileId,rulesetVersion});
  }
  const ledger=advanced?ledgerFor(config):null;
  // Large games always store seat assignments in the replay config. Small
  // games without assignments keep the original fixed ordering.
  if (seats > 4 && assignment === undefined)
    assignment = assignments(extended || advanced?{...config,mode:"variable"}:config, null, record(source, []));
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
        (version === 1 && mode === "fixed"
          ? valid(assignment.pairs, seats === 3 ? 3 : profile.pairs.length)
          : assignment.pairs === undefined),
      "Invalid seat assignment",
    );
    config.assignment = { version: 1, colors: [...assignment.colors] };
    if (version === 1 && mode === "fixed") config.assignment.pairs = [...assignment.pairs];
  }
  const players = Array.from({ length: seats }, (_, id) => ({
    id,
    hand: ledger ? Object.fromEntries(ledger.keys.map(k=>[k,0])) : bag(),
    cards: [],
    played: [],
    points: 0,
    losses: 0,
  }));
  const s = {
    version,
    config,
    initial,
    revision: 0,
    log: [],
    players,
    ...(prepared ?? world(mode === "fixed", record(source, initial), profile, !advanced)),
    bank: ledger ? {...ledger.caps} : bag(profile.bank),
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
  if(advanced){
    s.units={};
    initializeDevelopment(s);
    initializeProgress(s,record(source,initial));
    s.goal=13;
    s.pirate=null;
  }
  if(config.scenarioId==="pirate-territory"){territory(s,F.geometry(s));score(s,F.geometry(s));}
  if(config.scenarioId==="great-projects")s.projects=Array(seats).fill(null);
  if (version === 1 && mode === "fixed") {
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
    if (s.version===1 && s.config.mode === "fixed") s.role = "primary";
  }
  const order = s.players.map((_, i) => (s.active + i) % s.players.length);
  s.queue =
    s.version!==1 || s.config.mode === "variable" ? [...order, ...order.slice().reverse()] : [];
  if(s.research || s.version===4&&resolveProfile(s.config).placement.rounds===3)s.queue.push(...order);
  s.phase = s.stationBag?.length ? "station" : s.queue.length ? "initialHabitat" : "roll";
}
function roll(s, draw, selected=null) {
  s.dice = selected ?? dice(draw);
  if(prosperity(s)&&s.scenario.freight&&s.config.seats<=4&&s.config.scenarioId!=="badlands-cargo"&&[2,12].includes(count(s.dice))){const choices=Array.from({length:36},(_,i)=>[Math.floor(i/6)+1,i%6+1]).filter(d=>![2,12].includes(count(d)));s.dice=choices[draw(choices.length)];}
  s.lastRoll = {
    revision: s.revision + 1,
    actor: s.active,
    opening: false,
    blockedTile: s.pirate,
    dice: s.dice,
  };
  if(usesProgress(s) && (event(s,draw)||drainDraws(s)))return;
  if(s.fleet){
    convoy(s,F.geometry(s),draw,F.request);
    if(s.claims){s.phase="distribution";return;}
  }
  distribute(s,draw);
}
function distribute(s,draw){
  if(discovery(s))return discoveryDistribute(s,draw);
  const total = count(s.dice);
  if (total !== 7) {
    const before=usesProgress(s)?s.players.map(p=>count(p.hand)):null;
    produce(s, total);
    if(prosperity(s)&&s.scenario.survey&&surveyProduction(s,total,draw))return;
    if(s.version===4){
      if(s.claims){s.productionBefore=before;s.productionPending=true;s.phase="distribution";return;}
      finishV4Production(s,before);return;
    }
    if(before && fallback(s,before))return;
    if(s.research)s.research=researchProduction(s.research,total).next;
    s.phase = "action";
    return;
  }
  for (const p of s.players) {
    const n = count(p.hand);
    if (n > 7 + (usesProgress(s) ? 2*(3-reserves(s,p.id).perimeter) : 0)+(s.version===4?podHandBonus(s,p.id):0)) s.owed[p.id] = Math.floor(n / 2);
  }
  s.resume = "action";
  if(Object.keys(s.owed).length) s.phase="discard";
  else afterDiscard(s);
}
function finishV4Production(s,before){
 const total=count(s.dice);
 if(s.research)s.research=researchProduction(s.research,total).next;
 if(s.scenario.outbreak)spread(s,total);
 if(before&&fallback(s,before))return;
 s.phase="action";
}
function afterDiscard(s){
  if(prosperity(s)&&s.scenario.freight){if(!beginFreightObstacle(s,s.active,s.resume)){s.phase=s.resume;delete s.resume;}return;}
  if(prosperity(s)&&s.scenario.invasion){if(!beginDirectTheft(s,s.active)){s.phase=s.resume;delete s.resume;}return;}
  if(s.version===4&&s.scenario.outbreak){
    if(victimActions(s,s.active).length)s.phase="victim";
    else{s.phase=s.resume;delete s.resume;}
    return;
  }
  if(usesProgress(s) && (s.version===4?!s.raid.arrivals:s.pirate===null)){
    s.phase=s.resume;
    delete s.resume;
  }else s.phase="pirate";
}
function activate(s, p, c, draw) {
  if(c.takeData){
    stealData(s,F.geometry(s),s.research,c);
    s.phase=s.resume;
    delete s.resume;
    if(s.version===4)delete s.chasePiece;
    return;
  }
  if(c.piece==="travel") s.travel=c.tile;
  else if(!s.fleet&&c.type!=="takeResource")s.pirate = c.tile;
  if (c.victim !== null) {
    const victim = s.players[c.victim];
    let index = draw(count(victim.hand));
    const resource = (usesProgress(s)?ledgerFor(s.config).keys:types).find((k) => (index -= victim.hand[k]) < 0);
    move(victim.hand, p.hand, { [resource]: 1 }, s.config.seats, usesProgress(s)?ledgerFor(s.config):undefined);
    victim.losses++;
  }
  s.phase = s.resume;
  delete s.resume;
  if(s.version===4)delete s.chasePiece;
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
  if(s.version===4&&s.scenario.outbreak&&c.type==="guardian"){clearSentinel(s,c.tile);return;}
  if (c.type === "plenty") move(s.bank, p.hand, c.take, s.config.seats);
  if (c.type === "monopoly")
    for (const other of s.players) {
      const n = other.hand[c.resource];
      if (other !== p && n)
        move(other.hand, p.hand, { [c.resource]: n }, s.config.seats);
    }
  if(prosperity(s)&&s.scenario.freight&&c.type==="guardian"){beginFreightObstacle(s,p.id,s.phase);return;}
  if (c.type === "guardian" || c.type === "roads") {
    s.resume = s.phase;
    s.phase = c.type === "guardian" ? "pirate" : "freeRoad";
    if (c.type === "roads") s.remaining = 2;
  }
}
function advanceTurn(s,id){
  // turn counts card-play opportunities. cycle counts primary rolls.
      if(F.frontier(s)){s.fresh=[];s.moved=false;}
      if(usesProgress(s))clearProgressTurn(s,id);
      if(prosperity(s))resetCreditTurn(s,id);
      s.turn++;
      s.used = false;
      if (s.role === "primary") {
        s.active = (s.primary + 3) % s.players.length;
        s.role = "secondary";
        if(prosperity(s))s.phase="action";
        return;
      }
      if (s.role === "secondary") {
        s.primary = (s.primary + 1) % s.players.length;
        s.active = s.primary;
        s.role = "primary";
        s.cycle++;
        s.dice = null;
        if(usesProgress(s))s.lastRoll=null;
      } else {s.active = (s.active + 1) % s.players.length;if(usesProgress(s))s.lastRoll=null;}
      s.phase = "roll";
}
function apply(s, id, c, draw) {
  if(discovery(s)&&applyDiscovery(s,id,c,draw,{start,roll}))return;
  const p = s.players[id];
  const ledger = usesProgress(s) ? ledgerFor(s.config) : undefined;
  if (s.phase === "trade" || c.type === "offer") return trade(s, id, c);
  if (s.phase === "action" && Object.hasOwn(costs, c.type))
    move(p.hand, s.bank, costs[c.type], s.config.seats);
  switch (c.type) {
    case "freightUpgrade":case "doubleShift":case "freightGuardianChase":case "freightFood":case "freightMove":case "freightChase":case "freightRelocateObstacle":case "freightObstacle":case "freightFinish":{if(freightStep(s,id,c,draw)){score(s,F.geometry(s));if(s.phase!=="finished")return advanceTurn(s,s.active);}return;}
    case "invasionRetreat":case "invasionTheft":case "invasionCapture":case "invasionDeployCard":case "invasionRelocate":case "invasionMove":case "invasionFinish":case "invasionDeploy":case "invasionReady":case "invasionPromote":{if(invasionStep(s,id,c,draw)){s.phase="action";score(s,F.geometry(s));if(s.phase!=="finished")return advanceTurn(s,s.active);}return;}
    case "carrierBid":case "carrierVote":case "carrierPlace":{if(carrierStep(s,id,c)){s.phase="action";score(s,F.geometry(s));if(s.phase!=="finished")return advanceTurn(s,s.active);}return;}
    case "creditBuy":case "creditExchange":case "bridge":return creditStep(s,id,c);
    case "sampleReplace":return replaceSample(s,id,c,draw);
    case "sampleRedeem":case "transferContamination":return surveyStep(s,id,c,draw);
    case "effectChoose":return effectAction(s,id,c);
    case "playProgress":case "progressDiscard":
      return playProgress(s,id,c);
    case "supplyExchange":return resumeSupply(s,id);
    case "progressChoose":case "progressBundle":{
      const result=resolveProgress(s,id,c,draw);
      if(result.dice)return roll(s,draw,result.dice);
      if(result.resume==="production")distribute(s,draw);
      return;
    }
    case "develop":
      return develop(s,p,c,cost=>move(p.hand,s.bank,cost,s.config.seats,ledger));
    case "choose":
      resolve(s,p,c);
      if(s.phase==="production"&&!drainDraws(s))distribute(s,draw);
      return;
    case "deploy":case "perimeter":case "promote":case "ready":
    case "relocate":case "chase":case "retreat":case "confront":
      return unitStep(s,p,c,cost=>move(p.hand,s.bank,cost,s.config.seats,ledger));
    case "hub": {
      const due=F.choose(s,id,c.resource);
      if(due){settleClaims(s,due);if(s.phase==="distribution"){
        if(s.version===4&&s.productionPending){const before=s.productionBefore;delete s.productionBefore;delete s.productionPending;
          finishV4Production(s,before);
        }else distribute(s,draw);
      }}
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
        const {winners}=researchResult(s.research,raw,id,true,s.version===4?s.goal:14);
        s.players.forEach((p,j)=>p.points=totals[j]);
        s.winners=winners;
        s.winner=winners.length===1?winners[0]:null;
        s.phase="finished";
        return;
      }
      if(prosperity(s)&&s.scenario.carriers&&beginCarrierRound(s,id))return;
      if(prosperity(s)&&s.scenario.freight&&beginFreightEnd(s,id))return;
      if(prosperity(s)&&s.scenario.invasion){if(beginInvasionEnd(s,id,draw))return;score(s,F.geometry(s));if(s.phase==="finished")return;}
      return advanceTurn(s,id);
    case "habitat":
    case "base":
      if(F.customGraph(s) && (c.type==="habitat"||[4,5].includes(s.version)&&s.phase==="initialHabitat")) F.settleRegion(s,id,c.vertex);
      s.buildings[c.vertex] = { owner: id, kind: c.type };
      if (s.phase === "initialHabitat") {
        if (s.queue.length <= s.players.length) {
          (F.customGraph(s)?F.startingYield:grant)(s, id, c.vertex);
          if(prosperity(s)&&s.scenario.survey)surveyStarting(s,id,c.vertex,draw);
          if(prosperity(s)&&s.scenario.freight)freightStart(s,id,c.vertex);
        }
        s.anchor = c.vertex;
        s.phase = "initialRoad";
      }
      return;
    case "moveRover":
      if(s.version===4){F.commitRoute(s,id,c);return;}
      if(s.fleet)extend(s,F.geometry(s),id,c.edge,c.from);
      delete s.rovers[c.from];
      s.rovers[c.edge]=id;
      s.moved=true;
      F.discover(s,id,c.edge);
      return;
    case "rover":
    case "road":
      if(s.version===4){
        if(c.type==="rover"&&s.phase==="action")move(p.hand,s.bank,F.roverCost,s.config.seats,ledger);
        F.commitRoute(s,id,c);
      }else if(c.type==="rover"){
        if(s.phase==="action") move(p.hand,s.bank,F.roverCost,s.config.seats);
        if(s.fleet)extend(s,F.geometry(s),id,c.edge);
        s.rovers[c.edge]=id;
        if(s.phase!=="initialRoad") s.fresh.push(c.edge);
      } else s.roads[c.edge] = id;
      if(F.frontier(s)&&s.version!==4) F.discover(s,id,c.edge);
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
      const plan = quote(legal(s, id), p.hand, c.give, c.want, s.config.seats, ledger);
      requireRule(plan && plan.length > 1, "Invalid exchange group");
      requireRule(
        Object.entries(c.want).every(([k, n]) => s.bank[k] >= n),
        "Not enough cards in supply",
      );
      move(p.hand, s.bank, c.give, s.config.seats, ledger);
      move(s.bank, p.hand, c.want, s.config.seats, ledger);
      return;
    }
    case "exchange":
      move(p.hand, s.bank, { [c.give]: c.rate }, s.config.seats, ledger);
      move(s.bank, p.hand, { [c.take]: 1 }, s.config.seats, ledger);
      return;
    case "buy":
      if(prosperity(s)&&s.scenario.invasion&&!usesProgress(s))return invasionBuy(s,id,draw);
      p.cards.push({ kind: s.deck.pop(), turn: s.turn });
      return;
    case "guardian":
    case "roads":
    case "plenty":
    case "monopoly":
      return play(s, p, c);
    case "discard":
      requireRule(
        validBundle(c.pay, s.config.seats, ledger) && count(c.pay) === s.owed[id],
        "Incorrect discard",
      );
      move(p.hand, s.bank, c.pay, s.config.seats, ledger);
      delete s.owed[id];
      if (!Object.keys(s.owed).length) afterDiscard(s);
      return;
    case "pirate":case "takeResource":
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
      progressBundle: ["pay"],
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
function pinnedDiscoveryState(state){
 if(state.version!==6)return;
 const p=resolveProfile(state.config);
 requireRule(p.version===6&&state.config.profileId===p.profileId&&state.config.rulesetVersion===p.rulesetVersion&&state.config.mapRevision===p.mapRevision,"Unpinned v6 state");
}
export function step(state, command, source = uniform) {
  requireRule(
    state.version === rulesFor(state.config).version && command?.version === state.version,
    "Unsupported version",
  );
  pinnedDiscoveryState(state);
  if(F.customGraph(state)) F.geometry(state);
  if(state.version===4){
    const p=resolveProfile(state.config);
    requireRule(state.config.profileId===p.profileId&&state.config.rulesetVersion===p.rulesetVersion&&
      state.config.mapRevision===p.mapRevision,"Unpinned v4 state");
    requireRule(v4Playable(state)||state.phase==="start","V4 fixture only supports opening rolls");
  }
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
  if(prosperity(s)&&s.scenario.canyons)canyonAward(s,actor,c,state.phase);
  if(prosperity(s)&&s.scenario.carriers)collectCarrier(s,c,state.phase);
  if(prosperity(s)&&s.scenario.invasion)invasionAfterBuild(s,c,state.phase,record(source,random));
  if(s.version===4){F.flushRouteCommits(s);pipelineUpdate(s);
    if(s.scenario.outbreak&&["habitat","base"].includes(c.type)&&state.phase==="action")gather(s);
    if(s.scenario.pods&&["habitat","base","road","rover","moveRover"].includes(c.type))maybePodPort(s,actor);
  }
  if(discovery(s)){
    if(s.phase!=="finished")scoreDiscovery(s,["action","movement"].includes(s.phase)&&!s.discovery.pendingReveal&&!s.discovery.rovers[s.discovery.movement?.selected]?.inTransit&&!Object.values(s.discovery.sites).some(t=>t.kind==="pirate-outpost"&&t.crews.length===3));
  } else if(F.customGraph(s)){
    if(s.claims && !types.some(k=>s.bank[k])){
      if(s.phase==="hub") s.phase=s.claims.after;
      delete s.claims;
    }
    if(s.claims && s.phase!=="hub"){
      s.claims.after=s.phase;
      s.phase="hub";
    }
    if(s.expedition&&(s.version!==4||!["rover","moveRover","road"].includes(c.type)))F.expeditionStep(s,c,actor);
    if(s.research&&(s.version===4?["habitat","base"].includes(c.type):["rover","moveRover","habitat"].includes(c.type)))F.linkResearch(s,actor);
    if(s.phase!=="finished")score(s,F.geometry(s));
    if(s.phase==="finished"){
      delete s.claims;
      delete s.remaining;
    }
  } else if (usesProgress(s) || ["road", "base", "habitat", "guardian", "buy", "end"].includes(c.type))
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
export function replay({ version: v, config, initial, log }, isolatedMap) {
  requireRule(v === rulesFor(config).version, "Unsupported replay");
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
  requireRule(v!==4||rulesFor(config).enabled||typeof isolatedMap==="function","Isolated replay required");
  let s = consume(initial, (draw) => v===4?createIsolatedV4(config,draw,isolatedMap):v===5?createIsolatedV5(config,draw):v===6?createIsolatedV6(config,draw):create(config, draw));
  if (v>=2) requireRule(config.profileId===s.config.profileId &&
    config.rulesetVersion===s.config.rulesetVersion, "Unpinned replay");
  for (const { command, random } of log)
    s = consume(random, (draw) => step(s, command, draw));
  return s;
}
// Allowlist only. Never serialize authoritative history, random inputs or deck.
export function project(s, viewer = null) {
  pinnedDiscoveryState(s);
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
  const progressive=usesProgress(s);
  // The authoritative replay still stores the historical board score (plus
  // legacy terminal reveals). Publish the complete score without mutating it.
  const finalGraph=phase==="finished"&&F.customGraph(s)?F.geometry(s):undefined;
  const players = s.players.map((p) => {
    const { id, played, losses } = p;
    const own = id === viewer ? { hand: p.hand, cards: p.cards } : {};
    const developmentVP=p.cards.filter(c=>c.kind==="point").length;
    const progressVP=progressive?(s.progressStock?.players[id].awards.length??0):0;
    const vpCards=developmentVP+progressVP;
    // Recalculate terminal board points: older winner/research endings already
    // folded VP cards into p.points. Never add those cards twice.
    const points=(discovery(s)?points6(s,p):phase==="finished"?boardPoints(s,p,finalGraph):p.points)+developmentVP;
    const revealed=(id===winner||s.winners?.includes(id))?developmentVP:0;
    return {
      id,
      points,
      vpCards,
      played,
      losses,
      resources: count(p.hand),
      ...(progressive?{tracks:p.tracks,defender:p.defender,basic:types.reduce((n,k)=>n+p.hand[k],0),
        commodities:commodities.reduce((n,k)=>n+p.hand[k],0)}:{}),
      development: progressive?s.progressStock.players[id].privateIds.length:p.cards.length,
      inventory: inventory(s, id),
      revealed,
      ...(discovery(s)?{missionVP:missionVP6(s,id)}:{}),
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
    ...(discovery(s)?projection6(s,viewer):F.customGraph(s)?F.extras(s,viewer):{}),
    ...(prosperity(s)?{prosperityGeometry:prosperityMap(config,s.layout).public,prosperityPhase:phaseProjection(s.prosperityFlow,viewer),...(s.scenario.survey?{survey:surveyView(s,viewer)}:{}),...(s.scenario.credits?{creditStatus:creditView(s)}:{}),...(s.scenario.canyons?{bridges:s.scenario.canyons.bridges}:{} ),...(s.scenario.carriers?{carriers:carrierView(s)}:{}),...(s.scenario.invasion?{invasion:invasionView(s)}:{}),...(s.scenario.freight?{freight:freightView(s)}:{})}:{}),
    ...(s.version===4&&!F.frontier(s)?{layout:s.layout,rovers:s.rovers,travel:s.travel,goal:s.goal}:{}),
    ...(s.version===4?{effect:effectProjection(s,viewer),...(s.scenario.pods?{supplyPods:podView(s)}:{}),...(s.scenario.numbers?{productionNumbers:numberView(s)}:{}),...(s.scenario.pipeline?{pipeline:pipelineView(s)}:{}),...(s.scenario.encounters?{encounters:encounterView(s,viewer)}:{}),...(s.scenario.outbreak?{outbreak:outbreakView(s)}:{})}:{}),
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
    ...(progressive?{...progressView(s,viewer),goal:s.goal,units:s.units,retreat:s.retreat,raid:s.raid,claimsByTrack:s.claimsByTrack,choice:choiceView(s.decisions,viewer)}:{}),
    available: (progressive?ledgerFor(config).keys:types).filter((k) => s.bank[k] > 0),
    deckSize: s.deck.length,
    ...(config.seats > 4
      ? { primary: s.primary, role: s.role, cycle: s.cycle }
      : {}),
    actions: legal(s, viewer),
  });
}
