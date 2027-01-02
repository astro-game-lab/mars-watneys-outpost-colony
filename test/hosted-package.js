// Real Workers Static Assets router + packaged ES module entrypoint regression.
// Intentionally runs Worker first on the same paths as hosted deployment.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {Miniflare,convertV4MiniflareOptions} from "miniflare";
const root=resolve("packaged/hosted");
execFileSync(process.execPath,["scripts/package-hosted.js"],{stdio:"inherit"});
const manifest=JSON.parse(await readFile(join(root,"manifest.json"),"utf8"));
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const assets=Object.fromEntries(manifest.assets.map(a=>[a.path,a]));
for(const part of ["assets","modules"])for(const file of manifest[part]){
 const data=await readFile(join(root,part==="modules"?"worker":"assets",file.path));
 assert.equal(data.length,file.bytes,file.path);assert.equal(hash(data),file.sha256,file.path);
}
assert.equal(manifest.modules.find(m=>m.path==="src/channel.js").sha256,assets["src/channel.js"].sha256);
const modulePaths=[manifest.entrypoint,...manifest.modules.map(m=>m.path).filter(p=>p!==manifest.entrypoint)];
const worker={name:"web",compatibilityDate:"2026-07-30",modulesRoot:join(root,"worker"),
 modules:modulePaths.map(path=>({type:"ESModule",path:join(root,"worker",path)})),
 bindings:{SPECTATOR_ENABLED:"1"},
 durableObjects:Object.fromEntries(["Directory","Match","SpectatorHub"].map(className=>[className,{className,useSQLite:true}])),
 assets:{directory:join(root,"assets"),binding:"ASSETS",run_worker_first:manifest.runWorkerFirst,
   routerConfig:{has_user_worker:true},assetConfig:{html_handling:"auto-trailing-slash",not_found_handling:"none"}}
};
const mf=new Miniflare(convertV4MiniflareOptions({host:"127.0.0.1",port:0,cf:false,logRequests:false,workers:[worker]}));
try{
 const origin=(await mf.ready).origin;
 async function asset(path,name,method="GET"){
  const r=await fetch(origin+path,{method,redirect:"manual",headers:{"If-None-Match":"stale","If-Modified-Since":"Wed, 30 Dec 2026 18:00:00 GMT"}});
  const file=assets[name];assert.ok(file,name);assert.equal(r.status,200,path);
  assert.equal(r.headers.get("content-type"),file.contentType,path);
  assert.equal(r.headers.get("cache-control"),"no-store",path);
  assert.equal(r.headers.get("x-content-type-options"),"nosniff",path);
  assert.equal(r.headers.get("content-disposition"),null,path);
  const body=Buffer.from(await r.arrayBuffer());
  if(method==="HEAD")assert.equal(body.length,0,path);else assert.equal(hash(body),file.sha256,path);
 }
 await asset("/","index.html");await asset("/","index.html","HEAD");
 // /index.html may be canonically redirected to / by the asset router.
 const html=await fetch(origin+"/index.html",{redirect:"follow"});assert.equal(html.status,200);assert.equal(hash(Buffer.from(await html.arrayBuffer())),assets["index.html"].sha256);
 for(const name of Object.keys(assets).filter(p=>p!=="index.html"))await asset("/"+name,name);
 await asset("/src/channel.js","src/channel.js","HEAD");
 for(const [path,method,status] of [["/api/v1/home","GET",403],["/src/channel.js","POST",404],["/src/missing.js","GET",404],["/server/worker.js","GET",404],["/unknown","GET",404]]){
  const r=await fetch(origin+path,{method,redirect:"manual"});assert.equal(r.status,status,path);
 }
 let cookie="";const page=crypto.randomUUID(),proof=crypto.randomUUID();
 async function api(op,input={}){
  const r=await fetch(origin+"/api/v1/"+op,{method:"POST",headers:{origin,cookie,"content-type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof},body:JSON.stringify(input)});
  const result=await r.json();assert.equal(r.status,200,op+" "+JSON.stringify(result));
  assert.equal(r.headers.get("cache-control"),"no-store");if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
  return result;
 }
 const home=await api("home");assert.ok(home.name);assert.ok(cookie);
 const cfg={gameType:"discovery",scenarioId:"new-horizons",seats:3,bots:["Easy","Easy"],mode:"variable",rulesetVersion:1,mapRevision:2027,fair:true,private:false};
 const {room:{id}}=await api("create",cfg);await api("start",{id});
 const game=await api("poll",{id});assert.equal(game.view.version,6);assert.equal(game.view.config.scenarioId,"new-horizons");
 // Native spectator routes should still be handled by the game API and not the asset binding.
 const spectator=await fetch(origin+"/api/spectator/v1/games");assert.notEqual(spectator.status,200);
 console.log("PASS real Worker-first packaged static assets",manifest.assets.length,"modules",manifest.modules.length,"Discovery API started",game.view.phase);
 if(process.argv[2]){
  const {chromium,webkit}=await import("playwright");
  const engine={chromium,webkit}[process.argv[2]];assert.ok(engine,"Expected chromium or webkit");
  const browser=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   page.on("response",r=>{if(r.url().startsWith(origin+"/src/")&&(r.status()>=400||!r.headers()["content-type"]?.includes("javascript")))errors.push("Module "+r.status()+" "+r.url());});
   await page.goto(origin);await page.locator("#solo").waitFor();
   await page.reload();await page.locator("#solo").waitFor();
   assert.equal(await page.locator("#home .landing small").textContent(),"ASTRO GAME LAB · "+manifest.version);
   for(const id of ["solo","create","join","watch"])assert.ok(await page.locator("#"+id).isEnabled(),id);
   await page.click("#solo");await page.selectOption("#gameType","discovery");await page.selectOption("#scenario","new-horizons");
   await page.selectOption("#opponents","2");await page.click("#home .primary");
   await page.waitForSelector("#map .terrain");assert.equal(await page.locator("body[data-discovery]").count(),1);
   assert.deepEqual(errors,[]);
   console.log("PASS",engine.name(),"actual hosted-dispatcher hard reload, enabled home controls, Discovery solo board");
  }finally{await browser.close();}
 }
}finally{await mf.dispose();}
