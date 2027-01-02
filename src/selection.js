import {preview} from "./preview.js";
import {scenarios,options,rulesFor,dominionScenarios,v4Scenarios,prosperityScenarios,discoveryScenarios} from "./profiles.js";
export function setupControls(root,count,multiplayer=false){
  if(!preview) return ()=>({});
  const layout=root.querySelector("#layout");
  const field=layout.closest(".field");
  field.insertAdjacentHTML("beforebegin",'<div class="field">Game type<select aria-label="Game type" id="gameType"><option value="base">Base</option><option value="frontier">Frontier</option></select></div><div class="field scenarioField" hidden>Scenario<select aria-label="Scenario" id="scenario"></select></div>');
  const game=root.querySelector("#gameType"), scenario=root.querySelector("#scenario");
  if(rulesFor({gameType:"ascendancy"}).enabled)game.add(new Option("Ascendancy","ascendancy"));
  const enabled=rulesFor({gameType:"dominion",scenarioId:"beyond-the-outpost"}).enabled;
  if(enabled)game.add(new Option("Dominion","dominion"));
  if(rulesFor({gameType:"prosperity",scenarioId:"field-survey"}).enabled)game.add(new Option("Prosperity","prosperity"));
  if(rulesFor({gameType:"discovery",scenarioId:"new-horizons"}).enabled)game.add(new Option("Discovery","discovery"));
  const frontier=[...scenarios,...(enabled?v4Scenarios.filter(s=>s.gameType==="frontier"):[])];
  function sync(){
    const extended=["frontier","dominion","prosperity","discovery"].includes(game.value);
    const ready=game.value==="discovery"?discoveryScenarios:game.value==="prosperity"?prosperityScenarios:game.value==="dominion"?dominionScenarios:frontier;
    const previous=scenario.value;
    const selected=ready.find(s=>s.id===previous);
    for(const o of count.options)o.disabled=extended&&!!selected?.maxSeats&&Number(o.value)+(multiplayer?0:1)>selected.maxSeats;
    let seats=Number(count.value)+(multiplayer?0:1);
    if(extended&&selected?.maxSeats&&seats>selected.maxSeats){
      // When switching to a smaller-only scenario, select its maximum seats.
      count.value=String(selected.maxSeats-(multiplayer?0:1));seats=selected.maxSeats;count.dispatchEvent(new Event("change"));return;
    }
    scenario.parentElement.hidden=!extended;
    scenario.replaceChildren(...ready.map(s=>new Option(s.id==="territories"&&seats>4?"Six Territories":s.name,s.id)));
    if(ready.some(s=>s.id===previous))scenario.value=previous;
    const spec=ready.find(s=>s.id===scenario.value);
    for(const o of count.options)o.disabled=extended&&!!spec?.maxSeats&&Number(o.value)+(multiplayer?0:1)>spec.maxSeats;
    const modes=options(game.value,seats,extended?scenario.value:undefined);
    const current=layout.value;
    layout.replaceChildren(...modes.map(k=>new Option(k==="fixed"?"Standard layout":"Random layout",k)));
    if(modes.includes(current))layout.value=current;
    layout.disabled=modes.length===1;
    root.querySelector("#layout-help").textContent=game.value==="ascendancy"?"Place a Habitat and Road, then an Outpost and Road.":extended?
      "Choose your own starting sites.":
      "Standard uses preset starting positions. Random lets you choose where to start.";
  }
  for(const el of [count,game,scenario])el.addEventListener("change",sync);
  sync();
  return ()=>{
    const spec=[...v4Scenarios,...prosperityScenarios,...discoveryScenarios].find(s=>s.gameType===game.value&&s.id===scenario.value);
    return spec?{gameType:game.value,scenarioId:scenario.value,rulesetVersion:1,mapRevision:spec.mapRevision}:
      game.value==="ascendancy"?{gameType:"ascendancy",rulesetVersion:1}:game.value==="frontier"?{gameType:"frontier",scenarioId:scenario.value,mapRevision:2025}:{};
  };
}
