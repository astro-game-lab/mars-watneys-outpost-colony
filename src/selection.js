import {preview} from "./preview.js";
import {scenarios,options,activeVersion,rulesFor} from "./profiles.js";
export function setupControls(root,count,multiplayer=false){
  if(!preview) return ()=>({});
  const layout=root.querySelector("#layout");
  const field=layout.closest(".field");
  field.insertAdjacentHTML("beforebegin",'<div class="field">Game type<select aria-label="Game type" id="gameType"><option value="base">Base</option><option value="frontier">Frontier</option></select></div><div class="field scenarioField" hidden>Scenario<select aria-label="Scenario" id="scenario"></select></div>');
  const game=root.querySelector("#gameType"), scenario=root.querySelector("#scenario");
  if(rulesFor({gameType:"ascendancy"}).enabled)game.add(new Option("Ascendancy","ascendancy"));
  const ready=scenarios;
  function sync(){
    const extended=activeVersion({gameType:game.value})===2, seats=Number(count.value)+(multiplayer?0:1);
    scenario.parentElement.hidden=!extended;
    const previous=scenario.value;
    scenario.replaceChildren(...ready.map(s=>new Option(s.id==="territories"&&seats>4?"Six Territories":s.name,s.id)));
    if(previous) scenario.value=previous;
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
  return ()=>game.value==="ascendancy"?{gameType:"ascendancy",rulesetVersion:1}:game.value==="frontier"?{gameType:"frontier",scenarioId:scenario.value,mapRevision:2025}:{};
}
