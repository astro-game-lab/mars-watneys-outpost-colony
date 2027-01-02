// Isolated real-browser visual contract, exercised before the v6 rules/UI
// shell is wired. This is a public projection fixture, not a claim of a
// completed game or production-ready rendering. Run using BROWSER_PATH and
// WEBKIT_PATH to select local executables; no network except a loopback server.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium,webkit} from "playwright";
const root=fileURLToPath(new URL("../",import.meta.url));
const types={".js":"application/javascript", ".png":"image/png", ".svg":"image/svg+xml", ".webp":"image/webp", ".css":"text/css"};
const html=`<!DOCTYPE html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><title>Discovery visual fixture</title><style>body{margin:0;display:block;background:#17232f url('/assets/chryse.webp') center/cover no-repeat;font:15px/1.4 system-ui,sans-serif;color:#fcf3e4}#visual-fixture{position:relative;width:100vw;height:100vh}#board-fixture{position:absolute;width:100%;height:100%;inset:0}#mission-fixture{position:absolute;right:28px;top:25%;width:298px;background:#172835;border:1px solid #607184;border-radius:14px;padding:13px;box-sizing:border-box}#mission-fixture h2{font-size:18px;margin:0 0 8px}#action-fixture{display:flex;align-items:center;gap:4px;position:absolute;top:16px;left:50%;transform:translateX(-50%);background:#1e2e39;padding:4px 12px;border-radius:7px}#action-fixture svg{display:block}#action-fixture .discovery-panel-chit{min-width:30px}#board-fixture text{text-anchor:middle;font-weight:800;pointer-events:none}</style><main id="visual-fixture"><svg xmlns="http://www.w3.org/2000/svg" id="board-fixture" viewBox="-960 -540 1920 1080"></svg><aside id="mission-fixture"><h2>Mission progress</h2><div></div></aside><div id="action-fixture">Move Rover · Choose a highlighted edge</div></main>`;
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://127.0.0.1");
  if(url.pathname==="/"){res.writeHead(200,{"content-type":"text/html"});res.end(html);return;}
  if(!/^\/(?:src\/|assets\/|style\.css$)/.test(url.pathname)){res.writeHead(404).end();return;}
  const path=resolve(root,"."+url.pathname);if(!path.startsWith(root)||!types[extname(path)]){res.writeHead(404).end();return;}
  try{const data=await readFile(path);res.writeHead(200,{"content-type":types[extname(path)]});res.end(data);}catch{res.writeHead(404).end();}
});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
const origin=`http://127.0.0.1:${server.address().port}`;
try{
 for(const engine of [chromium,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])){
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
    const page=await browser.newPage({viewport:{width:1920,height:1080}}),errors=[],failed=[];
    page.on("pageerror",e=>errors.push(e.message));page.on("response",r=>{if(r.status()>=400)failed.push(r.url());});
    await page.goto(origin);
    await page.evaluate(async()=>{
      const {compileSlots}=await import("/src/board.js"), {colors,terrains}=await import("/src/art.js"), {discoveryTileArt,discoveryOverlay,discoveryTerrain,discoveryDepotArt,missionProgressGuide}=await import("/src/discovery-render.js"), {discoveryPanelChit}=await import("/src/discovery-art.js");
      const coords=p=>[(p.x-1)*45*Math.sqrt(3),(p.y-3)*45];
      const slots=Array.from({length:4},(_,r)=>Array.from({length:6},(_,i)=>[2*i-5+(r%2),r])).flat();
      const graph=compileSlots(slots),t=graph.tiles;
      const crew=colors.map((color,i)=>({name:`Player ${i+1}`,color}));
      const known={0:["P",6],1:["M",8],2:["O",4],3:["open",null],4:["pirate-outpost",null],5:["unknown",null],6:["F",10],7:["W",3],8:["open",null],9:["open",null],10:["mint",9],11:["research-station",null],12:["W",4],13:["O",11],14:["mission-control",null],15:["meteorite-field",null],16:["research-station",null],17:["unknown",null],18:["P",9],19:["M",5],20:["open",null],21:["open",null],22:["research-station",null],23:["unknown",null]};
      const cargo=(kind,id)=>({kind,id}),dep=t[7].corners[1],edge=t[8].sides[1],roverEdge=t[20].sides[1];
      const sites=Object.fromEntries([[4,{kind:"pirate-outpost",crews:[{owner:0,id:"u1"},{owner:1,id:"u2"}]}],[10,{kind:"mint",number:9,crews:[{owner:0,id:"u3"}]}],[11,{kind:"research-station",benefit:"drive"}],[14,{kind:"mission-control"}],[15,{kind:"meteorite-field",index:3,meteorite:true}],[16,{kind:"research-station",benefit:"intelligence",crews:[{owner:1,id:"u4"}]}],[22,{kind:"research-station",benefit:"exchange"}]].map(([i,v])=>[t[i].id,v]));
      const s={tiles:t.map((x,i)=>({id:x.id,resource:known[i][0],number:known[i][1]})),actions:[{type:"selectRover",rover:"r0"}],buildings:{[dep]:{kind:"depot",owner:0}},discoveryGeometry:{missionControl:{tile:t[14].id,vertices:[t[14].corners[0],t[14].corners[3]]}},discovery:{rovers:{r0:{id:"r0",owner:0,edge,cargo:[cargo("crew","c1"),cargo("prototype","p1")]},r1:{id:"r1",owner:1,edge,cargo:[cargo("colonist","co1")]},r2:{id:"r2",owner:2,edge:roverEdge,cargo:[cargo("meteorite","m1")]},r3:{id:"r3",owner:3,edge:roverEdge,cargo:[cargo("crew","c2"),cargo("crew","c3")]}},depots:{[dep]:{owner:0,cargo:[cargo("crew","c4"),cargo("crew","c5")]}},sites,pirate:{owner:2,hex:t[9].id},missions:{liberation:{positions:[7,2,2,1,0,3],steps:7},recovery:{positions:[2,3,1,0,1,2],steps:7},innovation:{positions:[2,1,0,0,2,1],steps:7}},movement:{actor:0,selected:"r0"}}};
      let fills="",arts="",inspections="";
      for(const [i,def] of t.entries()){
        const [k,number]=known[i];const color=(terrains[k]??discoveryTerrain[k])?.[2]??(k==="unknown"?"white":"none");
        fills+=`<polygon points="${def.corners.map(v=>coords(graph.vertices.get(v)).join(",")).join(" ")}" class="terrain" fill="${color}" fill-opacity=".5" stroke="#e7c5a4" stroke-width="1.2"/>`;
        const site=discoveryTileArt(s,def.id,coords(def),v=>coords(graph.vertices.get(v)),crew);
        if(site){arts+=site.art;inspections+=site.inspections;}
        else if(number){const [x,y]=coords(def);arts+=`<g transform="translate(${x} ${y})"><circle r="24" fill="#fff1d0" stroke="#362423" stroke-width="2"/><text y="3" fill="#201a18" font-size="24">${number}</text></g>`;}
      }
      for(const v of graph.vertices.values()){const [x,y]=coords(v);arts+=v.id===dep?`<g transform="translate(${x} ${y})">${discoveryDepotArt(crew[0].color)}</g>`:`<circle cx="${x}" cy="${y}" r="6" fill="#322521" stroke="#efc69a" stroke-width="2"/>`;}
      const overlay=discoveryOverlay(s,crew,graph,coords,{seat:0,selection:"r0"});
      document.querySelector("#board-fixture").innerHTML=`<g pointer-events="none">${fills}${arts}${overlay.art}</g>${overlay.hits}${inspections}${overlay.inspections}`;
      document.querySelector("#mission-fixture div").innerHTML=missionProgressGuide(s,crew);
      document.querySelector("#action-fixture").insertAdjacentHTML("beforeend",discoveryPanelChit("rover",crew[0].color).repeat(3));
      document.querySelector("#board-fixture").addEventListener("click",e=>window.visualHit={id:e.target.dataset.id,chit:e.target.dataset.chit,label:e.target.getAttribute("aria-label")});
    });
    await page.waitForFunction(()=>document.querySelectorAll(".discovery-rover").length===4);
    await page.evaluate(async()=>{await Promise.all([...document.querySelectorAll("image")].map(e=>{const img=new Image();img.src=e.getAttribute("href");return img.decode();}));});
    const facts=await page.evaluate(()=>[...document.querySelectorAll(".discovery-rover")].map(e=>{const c=e.querySelector("circle"),r=c.getBoundingClientRect();return {w:r.width,h:r.height,sw:getComputedStyle(c).strokeWidth,art:e.querySelector("image").getBoundingClientRect().width};}));
    assert.ok(facts.every(f=>Math.abs(f.w-28.5)<.01&&Math.abs(f.h-28.5)<.01&&f.sw==="3px"&&Math.abs(f.art-27)<.01),JSON.stringify(facts));
    assert.equal(await page.locator(".discovery-facility").count(),7);assert.equal(await page.locator(".research-benefit").count(),3);assert.equal(await page.locator(".mission-delivery-arrow").count(),2);
    assert.equal(await page.locator(".mission-lane-start").count(),18);assert.equal(await page.locator(".mission-lane-complete").count(),1);
    const lanes=await page.locator(".discovery-mission-lane").first().boundingBox();assert.equal(lanes.height,15);assert.equal(lanes.width,252);
    const hit=page.locator('circle[data-chit="prototype"]').first();assert.equal(await hit.evaluate(e=>getComputedStyle(e).cursor),"help");
    await hit.click();assert.equal(await page.evaluate(()=>window.visualHit.chit),"prototype");
    await page.locator('[data-id="r0"]').click();assert.equal(await page.evaluate(()=>window.visualHit.id),"r0");
    assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
    if(process.env.DISCOVERY_VISUAL_SHOT)await page.screenshot({path:`${process.env.DISCOVERY_VISUAL_SHOT}-${engine.name()}.png`});
    console.log(`${engine.name()}: approved 1x Rover/cargo/facilities, 18 lanes, research badges, clickable map hit targets and PNG decode; no page or asset errors`);
  }finally{await browser.close();}
 }
}finally{await new Promise(resolve=>server.close(resolve));}
