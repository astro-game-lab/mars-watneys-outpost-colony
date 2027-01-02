import { mkdir, copyFile, rm, readFile } from "node:fs/promises";
import { dirname } from "node:path";
const {version} = JSON.parse(await readFile("package.json", "utf8"));
const entry = await readFile("index.html", "utf8");
if (!entry.includes(`<small>ASTRO GAME LAB · ${version}</small>`)) {
  throw new Error("Home boot version must match package.json");
}
const files = [
  "index.html",
  "style.css",
  "LICENSE",
  "LICENSE-ASSETS.md",
  "ATTRIBUTIONS.md",
  "assets/chryse.webp",
  "assets/habitat.svg",
  "assets/ship.svg",
  "assets/pad.svg",
  "assets/base.webp",
  "assets/trading-cargo-packages.webp",
  "assets/pirate-a-helmet.svg",
  "assets/power.svg",
  "assets/materials.svg",
  "assets/oxygen.svg",
  "assets/food.svg",
  "assets/water.svg",
  "src/advanced.js", "src/advanced-art.js",
  ...["assembly","cargo-crate","carrier","components","contaminated","credits","foundry","guardian-post","hauler","logistics","mine","ore","panels","regolith","survey-basin","survey-site"].map(k=>"assets/prosperity/"+k+".png"),
  ...["colonist","crew","depot","meteorite-field","meteorite","mint","mission-control","pirate-outpost","prototype","research-station"].map(k=>"assets/discovery/"+k+".png"),
  "assets/prosperity/bridge.svg",
  ...[1,2,3].map(n=>"assets/prosperity/sample"+n+".svg"),
  "assets/ac-data.svg", "assets/ac-money.svg", "assets/ac-credentials.svg",
  ...["ac-base-research","ac-base-commerce","ac-base-security","marauder",...Array.from({length:3},(_,i)=>["guardian-"+(i+1)+"-ready","guardian-"+(i+1)+"-standby"]).flat()].map(k=>"assets/"+k+".webp"),
  ...["supply-pod","sentinel","armour","cache","convoy","data","hub","outpost","research","rover","travel",
      "project-0","project-1","project-2","project-3","project-4","project-5","project-6"]
    .map(name => "assets/" + name + ".svg"),
  ..."count-label channel mission atlas spatial discovery-profiles discovery-maps discovery-bot discovery-art discovery-render discovery-panels rules/discovery/state rules/discovery/core rules/discovery/geometry rules/discovery/movement rules/discovery/missions rules/discovery/pirate rules/discovery/mission-utils rules/discovery/crossover prosperity-profiles prosperity-maps prosperity-bot rules/prosperity/state rules/prosperity/phases rules/prosperity/survey rules/prosperity/credits rules/prosperity/carriers rules/prosperity/invasion rules/prosperity/freight v4-atlas v4-spatial v4-profiles board art bot preview selection camera local map schedule solo solo-home view online rules/topology rules/continuation rules/v4-state rules/v4-effects rules/v4-pods rules/v4-numbers rules/v4-pipeline rules/v4-encounters rules/v4-outbreak rules/development rules/card-stock rules/progress rules/decisions rules/units rules/actions rules/engine rules/exchange rules/world rules/frontier rules/research rules/territory rules/projects candidates profiles setup inventory"
    .split(" ")
    .map((x) => "src/" + x + ".js"),
];
await rm("public", { recursive: true, force: true });
for (const file of files) {
  const dest = "public/" + file;
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(file, dest);
}
