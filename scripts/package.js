import { mkdir, copyFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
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
  "assets/ac-data.svg", "assets/ac-money.svg", "assets/ac-credentials.svg",
  ...["ac-base-research","ac-base-commerce","ac-base-security","marauder",...Array.from({length:3},(_,i)=>["guardian-"+(i+1)+"-ready","guardian-"+(i+1)+"-standby"]).flat()].map(k=>"assets/"+k+".webp"),
  ...["supply-pod","sentinel","armour","cache","convoy","data","hub","outpost","research","rover","travel",
      "project-0","project-1","project-2","project-3","project-4","project-5","project-6"]
    .map(name => "assets/" + name + ".svg"),
  ..."channel mission atlas spatial v4-atlas v4-spatial v4-profiles board art bot preview selection camera local map schedule solo solo-home view online rules/topology rules/continuation rules/v4-state rules/v4-effects rules/v4-pods rules/v4-numbers rules/v4-pipeline rules/v4-encounters rules/v4-outbreak rules/development rules/card-stock rules/progress rules/decisions rules/units rules/actions rules/engine rules/exchange rules/world rules/frontier rules/research rules/territory rules/projects candidates profiles setup inventory"
    .split(" ")
    .map((x) => "src/" + x + ".js"),
];
await rm("public", { recursive: true, force: true });
for (const file of files) {
  const dest = "public/" + file;
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(file, dest);
}
