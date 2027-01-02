import {usesProgress} from "./v4-profiles.js";
import {ledgerFor} from "./profiles.js";
import { create as initialize, project, step as apply } from "./rules/engine.js";
import { boardFor } from "./rules/world.js";
import { quote } from "./rules/exchange.js";
import { chooseBot, levels, botNames } from "./bot.js";
import { advance, decision, emptyTurn } from "./schedule.js";
import { colors } from "./art.js";

const pilots = Object.values(botNames).flat();
function validate(profile) {
  if (
    !profile ||
    typeof profile.name !== "string" ||
    !profile.name.trim() ||
    profile.name.length > 12 ||
    pilots.some((n) => n.toLowerCase() === profile.name.toLowerCase()) ||
    !colors.includes(profile.color) ||
    !levels.includes(profile.level)
  )
    throw Error("Invalid pilot");
}
const reports = {
  start: "rolled for first seat",
  depot:"built a Depot",buildDiscoveryRover:"built a Rover",buildColonist:"built a Colonist",buildCrew:"built a Crew",replaceDiscoveryRover:"replaced a Rover",discardDiscoveryCargo:"discarded cargo",discoverySelectRover:"selected a Rover",discoveryMove:"moved a Rover",discoveryReveal:"explored terrain",discoveryBoost:"spent Oxygen to move",discoveryFinishRover:"finished Rover movement",discoveryEndMovement:"finished movement",discoveryFound:"built a Habitat",discoveryTransfer:"transferred cargo",discoverySwap:"swapped cargo",discoveryDeployCrew:"deployed a Crew",discoveryRecoverCrew:"recovered a Crew",discoveryAssignCrew:"assigned a Crew",discoverySearch:"searched for Meteorites",discoveryCollectMeteorite:"collected a Meteorite",discoveryDeliverCargo:"delivered cargo",discoveryChasePirate:"attempted to chase Pirate",discoveryPirate:"moved the Pirate",
  sampleRedeem:"spent Samples",sampleReplace:"resolved a Sample choice",transferContamination:"transferred a Contaminated Sample",creditBuy:"bought a resource with Credits",creditExchange:"earned a Credit",bridge:"built a Bridge",carrierBid:"bid for a Carrier",carrierVote:"voted for a Carrier",carrierPlace:"placed a Carrier",invasionMove:"moved a Guardian",invasionFinish:"resolved Guardian movement",invasionDeploy:"deployed a Guardian",invasionDeployCard:"deployed a Guardian",invasionCapture:"captured a Marauder",invasionRelocate:"moved a Marauder",invasionRetreat:"retreated a Guardian",invasionTheft:"took a resource",invasionReady:"readied a Guardian",invasionPromote:"promoted a Guardian",freightUpgrade:"upgraded the Hauler",doubleShift:"played Double Shift",freightMove:"moved the Hauler",freightFinish:"finished Hauler movement",freightFood:"spent Food to move",freightChase:"attempted to drive off a Marauder",freightRelocateObstacle:"moved a Marauder",freightGuardianChase:"sent a Guardian to drive off a Marauder",freightObstacle:"moved a Marauder",
  effectChoose:"resolved a scenario choice",confront:"confronted a Sentinel",takeResource:"took a resource",
  roll: "rolled",
  ready:"readied a Guardian",promote:"promoted a Guardian",deploy:"deployed a Guardian",
  chase:"sent a Guardian on patrol",relocate:"moved a Guardian",retreat:"retreated",
  perimeter:"built a Perimeter",develop:"advanced development",choose:"made a choice",
  playProgress:"played a progress card",progressChoose:"made a choice",progressBundle:"selected cards",
  progressDiscard:"discarded a progress card",supplyExchange:"opened a supply exchange",
  end: "ended the turn",
  discard: "discarded",
  reserve:"reserved a Project",construct:"completed a Project level",
  pirate: "moved the Pirate",
  road: "built a Road",
  rover: "built a Rover",
  moveRover: "moved a Rover",
  recover: "placed a recovered station",
  station: "placed a Trading Station",
  hub: "selected a resource",
  habitat: "placed a Habitat",
  base: "upgraded to an Outpost",
  buy: "bought a card",
  exchange: "exchanged resources",
  batch: "exchanged resources",
  offer: "proposed a trade",
  counter: "countered",
  accept: "accepted",
  reject: "declined",
  decline: "declined a counter",
  cancel: "closed the offer",
  settle: "settled a trade",
  plenty: "played Year of Plenty",
  roads: "played Road Building",
  guardian: "played a Guardian",
  monopoly: "played Monopoly",
};

// This trusted adapter never returns another seat's view or a raw bot command.
export function solo({ profile, config }, draw) {
  validate(profile);
  if (colors.indexOf(profile.color) >= boardFor(config.seats).colors.length)
    throw Error("Invalid pilot colour");
  const create = draw ? config => initialize(config, draw) : initialize;
  const step = draw ? (state, command) => apply(state, command, draw) : apply;
  let state = create(config),
    memory = emptyTurn();
  function commit(command) {
    if (command.actor !== decision(state))
      throw Error("Waiting for another seat");
    state = step(state, command);
    memory = advance(memory, command.action);
    return project(state, 0);
  }
  return {
    view(seat = 0) {
      if (seat !== null && seat !== 0) throw Error("Private seat");
      return project(state, seat);
    },
    quote(seat, give, want) {
      if (seat !== 0) return null;
      const view = project(state, 0);
      const units = quote(
        view.actions,
        view.players[0].hand,
        give,
        want,
        view.config.seats,
        usesProgress(view)?ledgerFor(view.config):undefined,
      );
      return units && Object.entries(want).every(([k, n]) => state.bank[k] >= n)
        ? units
        : null;
    },
    submit(command) {
      if (command.actor !== 0) throw Error("Private seat");
      return commit(command);
    },
    tick() {
      const actor = decision(state);
      if (actor === 0 || state.phase === "finished") throw Error("No bot due");
      const view = project(state, actor);
      const action = chooseBot(view, actor, profile.level, memory);
      const next = commit({
        actor,
        id: "bot-" + view.revision,
        revision: view.revision,
        version: view.version,
        action,
      });
      return { view: next, actor, report: reports[action.type] };
    },
  };
}
