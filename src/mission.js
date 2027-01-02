import {caps6} from "./discovery-profiles.js";
import {prosperitySpec} from "./prosperity-profiles.js";
import { resolveProfile } from "./profiles.js";

const ordinaryDevelopment = "Play one development card per turn, starting the turn after purchase. VP cards count automatically.";
const outpostUpgrade = "An Outpost replaces a Habitat.";

const guides = {
  "beyond-the-outpost": ["Expand", "Connect to distant territories with Rovers and establish new Habitats."],
  territories: ["Explore", "Choose starting territories carefully. Reach others by Rover."],
  "into-the-unknown": ["Discover terrain", "Extend a route into fog to reveal terrain. A productive discovery grants a resource."],
  "across-the-barrens": ["Cross the barrens", "Build across barren ground or travel around it by Rover."],
  "lost-expedition": ["Recover caches", "Reach marked paths for victory points, development cards or a Trading Station."],
  "science-exchange": ["Research", "Link Research Stations with Rovers. Each pair of Research data earns 1 VP. The travel Pirate can take data."],
  "pirate-territory": ["Reclaim your outpost", "The Pirate moves by the lower die. Convert Rovers with Guardians and attack your assigned outpost to remove its three defences."],
  "great-projects": ["Projects", "Meet the requirements to reserve one Project for free. Pay its recipe for each level."],
  "uncharted-lands": ["Trading Stations", "Place your Trading Station on a highlighted edge during setup."],
};

export function mission(s) {
  const profile = resolveProfile(s.config);
  if(s.version===6){
    const c=caps6(s),rows=[
      ["Opening",c.progress?"Place an Outpost, then a Depot, Road and Rover with a Colonist.":"Place a Depot, then a Habitat, Road and Rover with a Colonist."],
      ["Production","Habitats and Depots produce on matching rolls. Receive a Credit if you receive no normal resource."],
      ["Credits","Exchange three identical resources for one resource or Credit. Spend two Credits for one resource, up to twice per turn."+(c.innovation?" An Exchange License permits one additional sale of an eligible card for one Credit per turn.":"")],
      ["Exploration","Move Rovers along open edges to reveal terrain. Gain a resource from productive terrain or two Credits otherwise."],
      ["Move Rovers","After building and trading, move one Rover at a time. Each has four movement points. Spend one Oxygen for two more points once per Rover."],
      ["Cargo","Transfer cargo at your own Depot. Carry one large Colonist or Meteorite, or two small Crew or Prototypes. Found Habitats with Colonists."],
    ];
    if(c.pirate)rows.push(["Space Pirate","On a seven, move the pirate and take a resource or a Credit. Passing its tile costs one Credit; chase it away using your Rover."]);
    if(c.liberation)rows.push(["Liberation","Deploy Crew at Pirate Outposts. Three Crew capture an outpost, turning it into a Mint and awarding mission progress."]);
    if(c.recovery)rows.push(["Recovery","Search once per Rover movement phase, before or between Rovers. Collect Meteorites from Fields and deliver them to Mission Control."]);
    if(c.innovation)rows.push(["Innovation","Assign Crew to Research Stations for benefits. Carry Prototypes to Mission Control for mission progress."]);
    if(c.samples)rows.push(["Samples","Collect Samples at Survey Sites and the Basin. Spend 3/4/5/7 for resources, a free Road or Rover, or an extra Rover movement. Hold up to seven tokens."]);
    if(c.progress)rows.push(["Development","Develop tracks, play progress cards and ready Guardians to defend against the Marauder raid."]);
    if(s.config.seats>4)rows.push(["Paired turns","The secondary player builds, trades with supply and moves Rovers without rolling again or trading with other players."]);
    return {title:"Discovery · "+profile.label,objective:"Reach "+s.goal+" VP on your turn."+(c.samples?" Contaminated Sample requires one extra VP.":""),rows};
  }
  if(s.version===5){
    const c=prosperitySpec(s.config).capabilities,rows=[
      ["Opening",c.initialOutpost?"Place a Habitat, then an Outpost, with connected routes.":"Place two Habitats and connected routes."],
      ["Resources","Ordinary numbered resource terrain produces as normal. Build and trade using existing rules."+(c.progress?"":" "+outpostUpgrade)]];
    if(!c.progress)rows.push(["Development cards",c.invasion?"Development cards resolve immediately when purchased.":ordinaryDevelopment]);
    if(c.samples)rows.push(["Samples","Survey Sites and Basins grant valued Samples. Spend 2/3/4/5/7 for special rewards. Hold up to seven tokens; contamination adds one required VP."]);
    if(c.canyons)rows.push(["Canyons","Only edges crossed by a Canyon accept Bridges. Build a Bridge for 2 Materials and 1 Power; earn Credits from canyon construction."],["Wealth","The unique richest earns 1 VP. Every poorest player loses 2 VP."]);
    if(c.credits)rows.push(["Credits","Exchange resources for Credits at trading rates, or spend 2 Credits for a resource up to twice per turn."]);
    if(c.carriers)rows.push(["Trade Routes","Building triggers a vote at turn end. Bid Food or Oxygen; the winning placement extends a neutral Carrier route. Shared route edges count twice."]);
    if(c.invasion)rows.push(["Invasion","New buildings trigger occupation. Three Marauders conquer a coastal hex. Move Guardians at turn end to overpower occupying Marauders and earn capture VP."]);
    if(c.freight)rows.push(["Freight","Upgrade your Hauler and move at turn end. Deliver cargo to its destination facility for VP and Credits. Pay route tolls and avoid Marauders."]);
    if(c.progress)rows.push(["Development","Develop tracks and play progress cards. "+(c.raid?"Prepare for periodic Marauder raids.":"Guardians defend against territorial occupation.")]);
    if(c.regionAwards)rows.push(["Territories","Settle a new territory for "+s.bonusValue+" extra VP."]);
    if(s.config.seats>4)rows.push(["Paired turns","The secondary player builds and resolves scenario-specific end phases without rolling or trading with other players."]);
    return {title:"Prosperity · "+profile.label,objective:"Reach "+s.goal+" VP on your turn."+ (c.samples?" Contaminated Sample requires one extra VP.":""),rows};
  }
  if(s.version===4){
    const advanced=s.config.gameType==="dominion", rows=[
      ["Opening",advanced?"Place a Habitat, then an Outpost in reverse order"+(profile.placement.rounds===3?", then a Habitat":"")+". Connect each with a legal Road or Rover.":"Place two Habitats with legal Roads or Rovers."],
      ["Routes","Connect Roads and Rovers through your own structures. Move one eligible Rover per turn."],
      ...(advanced?[["Development","Outposts yield commodities on matching rolls. Upgrade tracks, play progress cards and ready Guardians."],["Defence","Prepare for the seventh Marauder advance. Perimeters increase your discard limit."]]:[["Sentinels","New buildings deploy Sentinels; after 18 have deployed, they spread and suppress production. Play Guardian cards to clear them. On a seven take a resource directly from an eligible player."],["Building and development",outpostUpgrade+" "+ordinaryDevelopment]]),
    ];
    const extra={
      "beyond-the-outpost":"Settle other territories for bonus victory points.",
      "across-the-barrens":"Cross the barrens to establish remote Habitats.",
      "uncharted-lands":"Place your own Trading Station during setup.",
      "lost-expedition":"Recover edge rewards, including a choice of progress deck.",
      "science-exchange":"Connect Research Stations. Two Research data earn 1 VP. Five empty stations trigger the final score comparison; Research data breaks ties.",
      "salvage-fields":"Discover fog, recover Supply Pods and settle newly discovered territories.",
      "deep-frontier":"Choose to open a discovered Supply Pod or secure it for lasting benefits.",
      "dwindling-reserves":"Supply production numbers to newly reached land; when reserve runs out transfer a number from home.",
      "water-lifeline":"Ready two Guardians at a pipeline site to complete it. Completing the network restores dry Food production.",
      "forbidden-zone":"Send a Guardian across once, explore and confront hidden-rank Sentinels. Six successful encounters also win.",
    };
    if(extra[profile.scenarioId])rows.push(["Scenario",extra[profile.scenarioId]]);
    if(s.config.seats>4)rows.push(["Paired play","The secondary player acts without rolling again."]);
    return {title:(advanced?"Dominion":"Frontier")+" · "+profile.label,objective:"Reach "+s.goal+" VP on your turn."+(s.encounters?" Or clear six Sentinels.":""),rows};
  }
  if(s.version===3)return {title:"Ascendancy",objective:"Reach "+s.goal+" VP on your turn.",rows:[
    ["Opening","Place a Habitat and Road. In reverse order place an Outpost and Road."],
    ["Industry","Outposts can produce commodities. Invest in development to unlock abilities and claim Bases."],
    ["Defence","Ready Guardians before the seventh Marauder advance. Defend every Outpost and Base together."],
    ["Perimeters","Each protects two additional cards from discard on a seven."],
    ...(s.config.seats>4?[["Paired play","The secondary player acts without a new roll."]]:[])]};
  const frontier = s.version === 2;
  const target = (s.goal ?? 10) + " VP";
  const objective = s.fleet ? "Reclaim your outpost and reach " + target + "." :
    s.projects ? "Complete level 4 or reach " + target + " with a strictly higher Project level than everyone else." :
    s.research ? "Reach " + target + ". If at least five stations are empty at turn end, most VP wins. Research data breaks ties. Remaining ties share victory." :
    "Be first to reach " + target + ".";
  const rows = [
    ["Collect resources", "Matching rolls produce 1 resource per Habitat and 2 per Outpost." +
      (s.tiles.some(t=>t.resource==="hub") ? " Choose the resource at a hub." : "")],
    ["Trade and build", "Trade with players, supply or stations. Build routes and Habitats, replace Habitats with Outposts or buy development cards."],
    ["Development cards",ordinaryDevelopment],
  ];
  if (frontier) rows.push(guides[profile.scenarioId]);
  if (s.bonusValue) rows.push(["New territory", "+" + s.bonusValue + " VP for each new territory you settle outside your starting regions."]);
  rows.push(["On a 7", "With more than 7 resources, discard half rounded down. " +
    (s.fleet ? "You may take a resource from another player." : "Move the Space Pirate and take from an eligible player.")]);
  if (frontier) rows.push(["Rover routes", "Join Roads and Rovers at your own buildings." +
    (s.fleet ? " Follow your assigned path." : " You may move one eligible Rover per turn.")]);
  rows.push(["Awards", s.fleet ? "No route or army awards." : s.research ? "Largest Army earns 2 VP. No Longest route." :
    (frontier ? "Longest route" : "Longest Road") + " and Largest Army earn 2 VP each."]);
  if (profile.seats > 4) rows.push(["Paired turns", "The secondary player can build, play a card and trade with supply or stations, without rolling."]);
  return { title: frontier ? "Frontier · " + profile.label : "Base", objective, rows };
}
