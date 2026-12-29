import { resolveProfile } from "./profiles.js";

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
    ["Trade and build", "Trade with players, supply or stations. Build routes and Habitats, upgrade to Outposts or buy development cards."],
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
