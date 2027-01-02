import { preview } from "./preview.js";
export const terrains = {
  P: ["Solar plains", "Power", "#bc722d"],
  M: ["Mineral deposits", "Materials", "#a14c39"],
  O: ["Atmospheric processing zones", "Oxygen", "#7091ab"],
  F: ["Agricultural zones", "Food", "#58704c"],
  W: ["Ice fields", "Water", "#287982"],
  B: ["Barren ground", null, "#292929"],
};
export const colors = [
  "#3385ed",
  "#ff961e",
  "#ee3947",
  "#ffffff",
  "#54db80",
  "#c197ff",
];
export const colorNames = ["Blue", "Orange", "Red", "White", "Green", "Purple"];
export const cards = {
  guardian: [
    "Mars Guardian",
    "M0 -14 L12 -9 V0 Q12 8 0 14 Q-12 8 -12 0 V-9 Z M-6 -4 H6 L0 4 Z",
  ],
  roads: ["Road Building", "M-14 9 L-4 -13 H4 L14 9 L3 13 L0 -10 L-3 13 Z"],
  plenty: [
    "Year of Plenty",
    "M0 14 Q-19 9 -12 -6 Q0 -5 0 10 Q0 -6 12 -6 Q19 9 0 14 M0 -3 Q-8 -9 0 -15 Q8 -9 0 -3",
  ],
  monopoly: [
    "Monopoly",
    "M-13 -6 L0 -14 L13 -6 V7 L0 14 L-13 7 Z M-13 -6 L0 2 L13 -6 M0 2 V14",
  ],
  doubleShift: ["Double Shift","M-13 -8H-4V-12L6 -4-4 4V0H-13ZM-2 4H7V0L17 8 7 16V12H-2Z"],
  point: [
    "Victory Point",
    "M0 -14 L4 -5 L14 -4 L7 3 L9 13 L0 8 L-9 13 L-7 3 L-14 -4 L-4 -5 Z",
  ],
};
// Display names and sprite paths are separate from stable ledger/replay keys.
export const commodityArt=Object.freeze({
  electronics:Object.freeze({label:"Data",file:"assets/ac-data.svg"}),
  lifeSupport:Object.freeze({label:"Money",file:"assets/ac-money.svg"}),
  fuel:Object.freeze({label:"Credentials",file:"assets/ac-credentials.svg"}),
});
// Drawing order only: never alter the authoritative resource bundle or its
// quantities. Commodities follow the ordinary P/M/O/F/W hand order.
const displayResourceOrder=Object.freeze(["P","M","O","F","W",...Object.keys(commodityArt),"credits"]);
const displayRank=k=>{const n=displayResourceOrder.indexOf(k);return n<0?displayResourceOrder.length:n;};
export const orderedResourceEntries=bundle=>Object.entries(bundle).sort(([a],[b])=>displayRank(a)-displayRank(b));
export const orderedResourceKeys=keys=>[...keys].sort((a,b)=>displayRank(a)-displayRank(b));
export const creditExchangeIcon=()=>'<svg class="credit-exchange-coin" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M15.2 7.6a5.5 5.5 0 1 0 0 8.8M10.8 5v14M13.2 5v14"/></svg>';
export const label = (k) =>
  (k==="credits"?"Credits":null) || commodityArt[k]?.label || terrains[k]?.[1] || cards[k]?.[0] || "Barren ground";
export const advancedSprites = [...Object.values(commodityArt).map(a=>a.file),...["ac-base-research","ac-base-commerce","ac-base-security","marauder",...Array.from({length:3},(_,i)=>["guardian-"+(i+1)+"-ready","guardian-"+(i+1)+"-standby"]).flat()].map(k=>"assets/"+k+".webp")];
export const resourceFile = k => k==="credits"?"assets/prosperity/credits.png":commodityArt[k]?.file ?? "assets/"+label(k).toLowerCase().replaceAll(" ","")+".svg";
// A redraw replaces the SVG and card nodes. WebKit may evict their HTTP
// cache entries offline. Keep a single object URL per sprite until unload.
const sprites = new Map();
export const sprite = (file) => sprites.get(file) ?? file;
export async function retainSprites() {
  const files = [
    ...(preview?["assets/sentinel.svg","assets/supply-pod.svg","assets/armour.svg","assets/convoy.svg","assets/outpost.svg",...Array.from({length:7},(_,i)=>"assets/project-"+i+".svg"),"assets/data.svg","assets/research.svg","assets/cache.svg","assets/hub.svg","assets/rover.svg","assets/travel.svg"]:[]),
    ...advancedSprites,
    ...["colonist","crew","depot","meteorite-field","meteorite","mint","mission-control","pirate-outpost","prototype","research-station"].map(k=>"assets/discovery/"+k+".png"),
    ...["assembly","carrier","components","contaminated","credits","foundry","guardian-post","hauler","logistics","mine","ore","panels","regolith","survey-basin","survey-site"].map(k=>"assets/prosperity/"+k+".png"),
    "assets/prosperity/bridge.svg",...Array.from({length:3},(_,i)=>"assets/prosperity/sample"+(i+1)+".svg"),
    ...Object.keys(terrains)
      .filter((k) => terrains[k][1])
      .map(resourceFile),
    "assets/pirate-a-helmet.svg",
    "assets/habitat.svg",
    "assets/pad.svg",
    "assets/ship.svg",
    "assets/base.webp",
    "assets/trading-cargo-packages.webp",
  ];
  await Promise.allSettled(
    files.map(async (file) => {
      const response = await fetch(file);
      if (
        response.ok &&
        response.headers.get("content-type")?.startsWith("image/")
      )
        sprites.set(file, URL.createObjectURL(await response.blob()));
    }),
  );
}
export const image = (k) => `<svg aria-hidden="true" viewBox="-16 -16 32 32">
  <path d="${cards[k][1]}" fill="#ffc77e" stroke="#16232b" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

// One instance per card. Keep the leading edges visible even in large bundles.
export function stack(k, n, held = n, file = resourceFile(k)) {
  const step = n <= 5 ? 5 : 3;
  const faces = Array.from(
    { length: n },
    (_, i) =>
      `<span class="face${i < n - held ? " missing" : ""}" style="left:${i * step}px;--offset:${n > 1 ? i * Math.min(step, 14 / (n - 1)) : 0}px"><img alt="" draggable="false" src="${sprite(file)}"></span>`,
  );
  return n
    ? `<span class="stack" data-resource="${k}" aria-hidden="true" style="--spread:${(n - 1) * step}px">${faces.join("")}</span>`
    : "";
}

// Player holdings and selected cards share a 32×44 face and compact fan.
export const holdingFace=(palette,art,reserved=false,missing=false)=>({palette,art,reserved,missing});
export function holdingStack(key,faces){
  if(!faces.length)return "";
  const spread=Math.min((faces.length-1)*5,14);
  const offset=i=>faces.length>1?i*spread/(faces.length-1):0;
  return '<span class="stack holdings-stack" data-resource="'+key+'" aria-hidden="true" style="--spread:'+spread+'px">'+
    faces.map((f,i)=>'<span class="face holding-face'+(f.reserved?' reserved-face':'')+(f.missing?' missing':'')+'" data-palette="'+f.palette+'" style="--offset:'+offset(i)+'px;left:'+offset(i)+'px"><span class="holding-art">'+f.art+'</span></span>').join("")+'</span>';
}
export function resourceHolding(k,n,held=n){
  const palette=commodityArt[k]?"commodity":k==="supply-pod"?"pod":k;
  const file=k==="supply-pod"?"assets/supply-pod.svg":resourceFile(k);
  return holdingStack(k,Array.from({length:Math.max(0,n)},(_,i)=>holdingFace(palette,'<img alt="" draggable="false" src="'+sprite(file)+'">',false,i<n-held)));
}
