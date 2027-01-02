// Render the real Discovery map + camera for every profile and seat count,
// using actual projected states. Scripted pirate/rover positions isolate the
// visual regression; they are not game commands or claims of completed games.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium,webkit} from "playwright";
import {createIsolatedV6,project,legal,step} from "../src/rules/engine.js";
import {graph6} from "../src/rules/discovery/geometry.js";
import {placeRover,beginMovement,cargoToken} from "../src/rules/discovery/movement.js";
import {seeded} from "./scenario.js";
// Actual scenario state with legal Found, Depot, Crew, Rover and cargo
// transfer commands. Stock tile/initial loaded cargo and later turn resources
// are staged to exercise this uncommon but legal outer-edge arrangement.
function depotFixture(){
 let s=createIsolatedV6({gameType:"discovery",scenarioId:"research-partnerships",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027},seeded(18));
 const g=graph6(s),v="v17,5",e="ev17,5/v17,7",t=g.vertices[v].tiles[0],pool=s.discovery.privateFog.north,tile=s.tiles.find(x=>x.id===t);
 tile.resource=pool.faces.splice(pool.faces.findIndex(x=>x.resource==="P"),1)[0].resource;tile.number=pool.numbers.pop();
 s.phase="action";s.active=0;s.turn=5;let r=placeRover(s,0,e,[cargoToken(s.discovery,"colonist")]);beginMovement(s,0);
 const send=(type,match=()=>true)=>{const action=legal(s,0).find(a=>a.type===type&&match(a));assert.ok(action,type);s=step(s,{version:6,actor:0,id:"browser-guide-"+s.revision,revision:s.revision,action},seeded(100+s.revision));};
 send("discoverySelectRover",a=>a.rover===r);send("discoveryFound",a=>a.vertex===v);
 s.phase="action";s.discovery.movement=null;s.turn+=3;for(const k of ["F","W","O","P"]){s.players[0].hand[k]+=4;s.bank[k]-=4;}
 send("depot",a=>a.vertex===v);send("buildCrew",a=>a.vertex===v);send("buildDiscoveryRover",a=>a.vertex===v&&a.edge===e);
 r=Object.keys(s.discovery.rovers)[0];s.discovery.rovers[r].cargo.push(cargoToken(s.discovery,"prototype"));s.discovery.prototypeSupply--;beginMovement(s,0);
 send("discoverySelectRover",a=>a.rover===r);send("discoveryTransfer",a=>a.vertex===v&&a.from==="rover");return project(s,0);
}
const outerDepot=depotFixture();
const root=fileURLToPath(new URL("../",import.meta.url));
const types={".js":"application/javascript",".png":"image/png",".svg":"image/svg+xml",".webp":"image/webp",".css":"text/css"};
const html=`<!DOCTYPE html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><body data-discovery><main><svg id="map" tabindex="0"></svg><div id="guides"></div></main></body>`;
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://127.0.0.1");
  if(url.pathname==="/"){res.writeHead(200,{"content-type":"text/html"}).end(html);return;}
  if(!/^\/(?:src\/|assets\/|style\.css$)/.test(url.pathname)){res.writeHead(404).end();return;}
  const file=resolve(root,"."+url.pathname);
  if(!file.startsWith(root)||!types[extname(file)]){res.writeHead(404).end();return;}
  try{res.writeHead(200,{"content-type":types[extname(file)]}).end(await readFile(file));}catch{res.writeHead(404).end();}
});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
try{
 for(const engine of [chromium,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({viewport:{width:1920,height:1080},hasTouch:true}),errors=[];
   page.on("pageerror",e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}/`);
   await page.evaluate(async()=>{
    const {createIsolatedV6,project}=await import("/src/rules/engine.js"),{discoveryScenarios}=await import("/src/discovery-profiles.js"),{renderMap}=await import("/src/map.js"),{camera}=await import("/src/camera.js"),{colors}=await import("/src/art.js"),{missionProgressGuide}=await import("/src/discovery-render.js");
    const map=document.querySelector("#map"),guides=document.querySelector("#guides"),crop=camera(map,()=>{});
    const near=(a,b,message)=>{if(Math.abs(a-b)>0.02)throw Error(message+": "+a+" vs "+b);};
    const require=(yes,message)=>{if(!yes)throw Error(message);};
    const overlap=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
    const rng=()=>{let seed=1123;return n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/2**32);};};
    const results=[];
    function assertNoGuideOverlap(bounds,id){
      crop(true,bounds);
      const m=map.getBoundingClientRect(),vb=map.viewBox.baseVal,f=m.width/vb.width;
      const left=m.left+(bounds.guides.left-42-vb.x)*f,right=m.left+(bounds.guides.right+42-vb.x)*f;
      for(const el of map.querySelectorAll(".discovery-rover,.discovery-cargo")){
        const rect=el.getBoundingClientRect(),stroke=el.classList.contains("discovery-cargo")?.75:1.5;
        require(rect.left-stroke*f>=left-.05&&rect.right+stroke*f<=right+.05,id+" mobile art crosses fixed guide: "+el.outerHTML.slice(0,100));
      }
    }
    window.outerDepotGeometry=view=>{
      const crew=colors.slice(0,3).map((color,i)=>({color,name:"Player "+(i+1)}));
      guides.innerHTML=["Building costs","Mission","Mission progress"].map(label=>`<div class="guide" aria-label="${label}"><article><h2>${label}</h2><div class="guide-copy">${label==="Mission progress"?missionProgressGuide(view,crew):"Reference content"}</div></article></div>`).join("");
      const bounds=renderMap(map,view,crew,"","",0);assertNoGuideOverlap(bounds,"legal outer Depot");
      const hits=[...map.querySelectorAll("[data-chit='crew'],[data-chit='prototype']")];
      require(hits.length===2,"Both actual transferred cargo hit targets required");
      for(const hit of hits){
        hit.focus({preventScroll:true});
        const b=hit.getBoundingClientRect();require(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)===hit,"Actual Cargo inspection hit not reachable above the guide");
      }
    };
    window.runGeometry=()=>{
     for(const spec of discoveryScenarios)for(const seats of spec.seats){
      const cfg={gameType:"discovery",scenarioId:spec.id,seats,mode:"variable",rulesetVersion:1,mapRevision:2027};
      const s=project(createIsolatedV6(cfg,rng()),0),crew=colors.slice(0,seats).map((color,i)=>({color,name:"Player "+(i+1)})),labels=["Building costs","Mission",...(spec.capabilities.progress?["Development"]:[]),...(Object.keys(s.discovery.missions).length?["Mission progress"]:[])];
      guides.innerHTML=labels.map(label=>`<div class="guide" aria-label="${label}"><article><h2>${label}</h2><div class="guide-copy">${label==="Mission progress"?missionProgressGuide(s,crew):"Reference content"}</div></article></div>`).join("");
      const id=spec.id+" "+seats;
      const frames=s.discoveryGeometry.pirateFrame?[null,...s.tiles.filter(t=>t.resource==="open"&&!s.discoveryGeometry.pirateExcluded.includes(t.id)).map(t=>t.id)]:[undefined];
      let original;
      for(const hex of frames){
       const view=structuredClone(s);if(hex!==undefined)view.discovery.pirate={owner:hex===null?null:0,hex};
       const bounds=renderMap(map,view,crew,"","",0);
       const fixed=[...map.querySelectorAll(".terrain,.survey-hex,.raid-envelope")].map(el=>el.getBBox());
       const left=Math.min(...fixed.map(b=>b.x)),right=Math.max(...fixed.map(b=>b.x+b.width));
       near(bounds.guides.left,left,id+" static left");near(bounds.guides.right,right,id+" static right");
       if(original){near(bounds.guides.left,original.left,id+" left stable");near(bounds.guides.right,original.right,id+" right stable");}else original={...bounds.guides};
       crop(true,bounds);
       const mapRect=map.getBoundingClientRect(),vb=map.viewBox.baseVal,scale=mapRect.width/vb.width;
       const x=p=>mapRect.left+(p-vb.x)*scale;
       const card=name=>guides.querySelector(`.guide[aria-label="${name}"]`).getBoundingClientRect();
       const nearLeft=card(spec.capabilities.progress?"Development":"Building costs"),nearRight=card(labels.includes("Mission progress")?"Mission progress":"Mission");
       near(x(left)-nearLeft.right,42*scale,id+" left gap");near(nearRight.left-x(right),42*scale,id+" right gap");
       if(labels.includes("Mission progress"))near(card("Mission").left-nearRight.right,42*scale,id+" progress-to-mission gap");
       if(spec.capabilities.progress)near(nearLeft.left-card("Building costs").right,42*scale,id+" costs-to-development gap");
       if(hex===null){
        const pirate=map.querySelector(".discovery-pirate"),hit=map.querySelector("[data-chit='pirate']");
        require(pirate&&hit,id+" parked Pirate missing");
        require([...guides.children].every(g=>!overlap(g.getBoundingClientRect(),pirate.getBoundingClientRect())),id+" parked Pirate overlaps a guide");
        hit.focus({preventScroll:true});const p=hit.getBoundingClientRect(),m=map.getBoundingClientRect();
        require(p.left>=m.left-.1&&p.right<=m.right+.1&&p.top>=m.top-.1&&p.bottom<=m.bottom+.1,id+" parked Pirate cannot be panned into view "+JSON.stringify({p:p.toJSON(),m:m.toJSON(),bounds,viewBox:map.getAttribute("viewBox"),active:document.activeElement?.getAttribute("data-chit")}));
        map.focus({preventScroll:true});
        if(spec.id==="pirate-outposts"&&seats===3){
          const guideHTML=guides.innerHTML;
          window.parkedForPan=()=>{guides.innerHTML=guideHTML;const fixed=renderMap(map,view,crew,"","",0);crop(true,fixed);map.focus({preventScroll:true});};
        }
       }
      }
      // Mobile pieces and selection rings may enlarge only the pan safety
      // rectangle. Cover a settled pair and cargo at an outer board edge.
      const v=structuredClone(s),g=v.geometry;
      const rightEdge=Object.entries(g.edges).sort(([,a],[,b])=>Math.max(...b.ends.map(k=>g.vertices[k].x))-Math.max(...a.ends.map(k=>g.vertices[k].x)))[0][0];
      v.discovery.rovers={r0:{id:"r0",owner:0,edge:rightEdge,cargo:[{id:"c1",kind:"crew"},{id:"c2",kind:"crew"}]},r1:{id:"r1",owner:1,edge:rightEdge,cargo:[{id:"c3",kind:"colonist"}]},r2:{id:"r2",owner:2,edge:rightEdge,inTransit:true,cargo:[{id:"c4",kind:"crew"},{id:"c5",kind:"prototype"}]}};
      const moved=renderMap(map,v,crew,"r0","",0);near(moved.guides.left,original.left,id+" moving left stable");near(moved.guides.right,original.right,id+" moving right stable");
      assertNoGuideOverlap(moved,id);
      results.push({id,placements:frames.length});
     }
     return results.splice(0);
    };
   });
   for(const width of process.env.WIDTH?[Number(process.env.WIDTH)]:[1920,390]){
    await page.setViewportSize({width,height:width===1920?1080:844});
    const results=await page.evaluate(()=>window.runGeometry());
    assert.equal(results.length,28);assert.deepEqual(errors,[]);
    await page.evaluate(view=>window.outerDepotGeometry(view),outerDepot);
    console.log(engine.name(),width,results.length,"actual rendered board/count configurations",results.reduce((n,r)=>n+r.placements,0),"parked/placed Pirate variants, 42-unit guide gaps and reachability");
    if(width===390){
      const locate=()=>page.evaluate(()=>{const m=document.querySelector("#map").getBoundingClientRect(),p=document.querySelector("[data-chit='pirate']").getBoundingClientRect();return {visible:p.left>=m.left&&p.right<=m.right&&p.top>=m.top&&p.bottom<=m.bottom,x:p.left<m.left?-1:p.right>m.right?1:0,y:p.top<m.top?-1:p.bottom>m.bottom?1:0};});
      await page.evaluate(()=>window.parkedForPan());
      for(let i=0;i<30;i++){const p=await locate();if(p.visible)break;if(p.x)await page.keyboard.press(p.x>0?"ArrowRight":"ArrowLeft");if(p.y)await page.keyboard.press(p.y>0?"ArrowDown":"ArrowUp");}
      assert.ok((await locate()).visible,"Parked Pirate must be reachable with actual arrow keys");
      await page.evaluate(()=>window.parkedForPan());
      const cdp=engine===chromium?await page.context().newCDPSession(page):null;
      try{
        for(let i=0;i<30;i++){
          const p=await locate();if(p.visible)break;
          const start=await page.evaluate(({x,y})=>{const map=document.querySelector("#map");for(const px of [195,310,80])for(const py of [420,620,220]){const hit=document.elementFromPoint(px,py);if(map.contains(hit)&&px-100*x>0&&px-100*x<390&&py-100*y>0&&py-100*y<844)return [px,py];}return null;},p);
          assert.ok(start,"Map must offer visible drag surface");
          const [x,y]=start,end=[x-100*p.x,y-100*p.y];
          if(cdp){await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:7}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:end[0],y:end[1],id:7}]});await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
          else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(...end,{steps:4});await page.mouse.up();}
        }
        assert.ok((await locate()).visible,"Parked Pirate must be reachable with actual pointer pan");
      }finally{await cdp?.detach();}
      console.log(engine.name(),"actual mobile arrow-key and "+(cdp?"touch":"mouse")+" pan reaches parked Pirate");
    }
   }
  }finally{await browser.close();}
 }
}finally{await new Promise(resolve=>server.close(resolve));}
