// Owner-acceptance regression: real packaged UI, delayed first paint, route,
 // reference cards and commodity faces, on both browser engines.
import {runtime} from "../scripts/runtime.js";
import {chromium,webkit} from "playwright";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const worker=await runtime(false);
const fixture=`
window.rc2Fixture=(kind)=>{
  clearTimeout(timer); clear(); seat=0; s.active=0; s.phase="action"; s.revision++;
  s.players[0].tracks={research:2,commerce:4,security:3};
  Object.assign(s.players[0].hand,{P:3,M:2,O:1,F:1,W:1,electronics:3,lifeSupport:3,fuel:3});
  s.actions=[{type:"end"},{type:"offer"}]; previousMap="";
  const tile=s.tiles.find(t=>t.number);s.envoy={owner:0,tile:tile.id,resource:tile.resource};
  const vs=[...boardFor(s.config.seats).graph.vertices.keys()];s.buildings={[vs[0]]:{owner:0,kind:"habitat"}};s.units=Object.fromEntries([1,2,3].map((rank,i)=>[vs[i+1],{owner:0,rank,ready:rank%2===1}]));
  if(kind==="arrival"){s.raid.position=0;s.raid.arrivals++;s.lastRoll={actor:0,dice:[3,4],event:"marauder",raid:{attack:1,defense:2,force:[2,0,0,0,0,0],defended:true}};}
  if(kind==="notice")message="Marauders arrived · Attack 4 · Defence 5 · Colony defended successfully";
  if(kind==="clear"){s.lastRoll=null;raidArrivalShown=false;currentNotice="";clearTimeout(noticeTimer);}
  if(kind==="trade")mode="trade";
  if(kind==="discard"){s.phase="discard";s.owed=[5,0,0,0,0,0];s.actions=[{type:"discard"}];}
  if(kind==="disruption"||kind==="gift"){
    s.phase="progress";s.progressChoice={id:"bundle1",actor:0,kind:"bundle",card:kind==="disruption"?"disruption":"gift",mode:kind==="gift"?"give":"discard",quantity:2};
    s.actions=[{type:"progressBundle",choiceId:"bundle1"}];
  }
  render(); clearTimeout(timer);
};
window.rc2Visit=index=>crop.visit(index);
`;
const close=(actual,expected,msg)=>assert.ok(Math.abs(actual-expected)<1.5,msg+": "+actual+" != "+expected);
try{
 for(const engine of [chromium,webkit]){
  const b=await engine.launch({executablePath:engine===webkit?process.env.WEBKIT_PATH:process.env.BROWSER_PATH});
  try{
   const p=await b.newPage({viewport:{width:1920,height:1080},hasTouch:true});
   const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(()=>{localStorage.setItem("colony.guestName","Nova123")});
   let releaseModule;const gate=new Promise(r=>releaseModule=r);
   let delayed=true;
   await p.route("**/src/view.js",async r=>{
    if(delayed)await gate;
    return r.fulfill({contentType:"text/javascript",body:readFileSync("public/src/view.js","utf8")+fixture});
   });
   await p.goto((await worker.ready).origin,{waitUntil:"commit"});
   await p.locator("#home form").waitFor();
   const measure=()=>p.evaluate(()=>{const h=document.querySelector("body > header"),title=h.querySelector("strong"),home=document.querySelector("#home");return [h.getBoundingClientRect().height,title.getBoundingClientRect().left,home.getBoundingClientRect().height,document.querySelector("#crew").textContent.trim()]});
   const before=await measure();assert.ok(before[0]>=58);assert.equal(before[1],12);assert.ok(before[2]>900);assert.equal(before[3],"Nova123");
   delayed=false;releaseModule();await p.locator("#solo").waitFor();const after=await measure();
   close(before[0],after[0],"initial header height");close(before[1],after[1],"initial header title");
   close(before[2],after[2],"initial home height");
   for(const [width,height,seats] of [[1920,1080,3],[1280,730,6],[390,730,3],[390,730,6]]){
    await p.setViewportSize({width,height});await p.goto((await worker.ready).origin);
    await p.click("#solo");await p.selectOption("#gameType","ascendancy");await p.selectOption("#opponents",String(seats-1));await p.selectOption("#layout","fixed");await p.click("#home .primary");await p.waitForSelector("#map .terrain");
    await p.evaluate(()=>window.rc2Fixture("clear"));
    const geometry=()=>p.evaluate(()=>{
      const map=document.querySelector("#map"),route=map.querySelector(".raid-route"), picture=map.firstElementChild.getBBox();
      const r=route.getBBox(), g=[...document.querySelectorAll("#guides .guide")], bounds=g.map(el=>el.getBoundingClientRect());
      const m=map.getScreenCTM(), transform=x=>x*m.a+m.e;
      const c=g[2].querySelector(".guide-copy"), face=[...document.querySelectorAll('#hand [data-resource="electronics"] .face,#hand [data-resource="lifeSupport"] .face,#hand [data-resource="fuel"] .face')].map(f=>{
        const a=f.getBoundingClientRect(), i=f.querySelector("img").getBoundingClientRect();
        return {background:getComputedStyle(f).backgroundImage,margin:Math.min(i.left-a.left,a.right-i.right,i.top-a.top,a.bottom-i.bottom)};
      });
      // The arrival triangle now also has a decorative Marauder group. Measure
      // only the eight actual route-stop circles and their translated parents.
      const routeCenters=[...route.querySelectorAll(".raid-stop")].map(t=>{let [,x,y]=t.parentElement.getAttribute("transform").match(/translate\(([^ ]+) ([^)]+)\)/);return [Number(x),Number(y)]});
      return {gaps:[bounds[2].left-bounds[0].right,transform(r.x)-bounds[2].right,bounds[1].left-transform(picture.x+picture.width)],height:c.clientHeight,scroll:c.scrollHeight,face,routeCenters,view:map.getAttribute("viewBox"),scale:m.a,button:document.querySelector('button[title^="Commerce"] svg')?.getAttribute("viewBox")};
    });
    const above=await p.evaluate(()=>{
      const envoy=document.querySelector(".trade-envoy");
      const tile=document.querySelector("#map .token");
      return envoy&&tile&&!!(tile.compareDocumentPosition(envoy)&Node.DOCUMENT_POSITION_FOLLOWING);
    });
    assert.ok(above,"Trade Envoy should follow resource artwork in SVG paint order");
    const smaller=await p.evaluate(()=>{
      const habitat=document.querySelector('image[data-art="assets/habitat.svg"]').getBoundingClientRect().width;
      const guards=[...document.querySelectorAll(".guardian-chit")];
      return guards.length===3 && guards.every(g=>g.getBoundingClientRect().width<habitat);
    });
    assert.ok(smaller,"Guardian chits should be smaller than Habitat artwork");
    const a=await geometry();
    const reference=await p.evaluate(()=>{
      const guides=[...document.querySelectorAll(".track")];
      const cost=document.querySelector(".costRow .face");
      const price=[...document.querySelectorAll(".track-cost .face")];
      const rects=price.map(f=>[f.offsetWidth,f.offsetHeight]);
      const labels=[...document.querySelectorAll(".track-cost>span:last-child")].map(x=>x.textContent);
      const max=guides[1].querySelector(".track-cost");
      return {size:[cost.offsetWidth,cost.offsetHeight],rects,labels,steps:document.querySelectorAll(".track-steps").length,levels:guides.map(x=>x.querySelector("header b:last-child").textContent),maxCount:max.querySelectorAll(".face").length,maxFits:max.scrollWidth<=max.clientWidth+1};
    });
    assert.equal(reference.steps,0);assert.deepEqual(reference.levels,["Level 2/5","Level 4/5","Level 3/5"]);assert.deepEqual(reference.labels,["3 Data","5 Money","4 Credentials"]);assert.equal(reference.maxCount,5);assert.ok(reference.maxFits);
    assert.deepEqual(reference.size,[23,32]);assert.ok(reference.rects.every(r=>r[0]===23&&r[1]===32));
    for(const name of ["Data","Money","Credentials"])assert.equal(await p.locator('#hand button[aria-label^="'+name+' "]').count(),1);
    await p.waitForFunction(()=>[...document.querySelectorAll('#hand [data-resource="electronics"] img,#hand [data-resource="lifeSupport"] img,#hand [data-resource="fuel"] img')].every(img=>img.complete&&img.naturalWidth>0));
    for(const file of ["ac-data.svg","ac-money.svg","ac-credentials.svg","data.svg"]){const response=await p.request.get((await worker.ready).origin+"/assets/"+file);assert.ok(response.ok());assert.match(response.headers()["content-type"],/image\/svg/);}
    a.gaps.forEach(v=>close(v,42,"guide spacing")); assert.equal(a.routeCenters.length,8);
    for(let i=1;i<8;i++)close(Math.hypot(a.routeCenters[i][0]-a.routeCenters[i-1][0],a.routeCenters[i][1]-a.routeCenters[i-1][1]),90,"adjacent stops");
    if(width===1920){
      const location=()=>p.evaluate(()=>{
        const stops=[...document.querySelectorAll(".raid-route .raid-stop")];
        return {positions:stops.map(x=>x.parentElement.getAttribute("transform")),marker:document.querySelector(".marauder").parentElement.getAttribute("transform")};
      });
      await p.evaluate(()=>window.rc2Fixture("arrival"));
      const position=await location();assert.equal(position.marker,position.positions[7]);
      close((await geometry()).scale,a.scale,"raid notice scale");
      await p.waitForFunction(()=>document.querySelector(".marauder").parentElement.getAttribute("transform")===document.querySelector(".raid-route .raid-stop").parentElement.getAttribute("transform"),undefined,{timeout:7000,polling:100});
      assert.equal((await location()).marker,position.positions[0]);
      await p.evaluate(()=>window.rc2Fixture("clear"));
    }
    assert.equal(a.button,"0 0 64 64");
    assert.equal(a.face.length,9);assert.ok(a.face.every(f=>f.background.includes("linear-gradient")&&f.margin>=1.5));
    await p.evaluate(()=>window.rc2Fixture("notice"));const n=await geometry();
    await p.evaluate(()=>window.rc2Fixture("clear"));const c=await geometry();
    if(width>700){assert.equal(a.height,a.scroll);assert.equal(n.height,a.height);assert.equal(n.scroll,n.height);assert.equal(c.height,a.height);}
    close(a.scale,n.scale,"notice/map scale");close(a.scale,c.scale,"cleared/map scale");
    await p.evaluate(()=>window.rc2Visit(2));
    const dev=await p.locator("#guides .guide:nth-child(3)").boundingBox();assert.ok(dev.x>=-1&&dev.x+dev.width<=width+1);
    await p.locator("#guides .guide:nth-child(3) article button").click();
    await p.locator("#guides .guide:nth-child(3) > button").click();
    await p.evaluate(()=>window.rc2Fixture("trade"));assert.ok((await geometry()).face.length>0);
    await p.getByRole("button",{name:"Request",exact:true}).click();
    for(const name of ["Data","Money","Credentials"])assert.equal(await p.getByRole("button",{name:"Request "+name,exact:true}).count(),1);
    await p.evaluate(()=>window.rc2Fixture("discard"));assert.ok((await geometry()).face.length>0);
    for(const [kind,verb] of [["disruption","Discard"],["gift","Give"]]){
      await p.evaluate(k=>window.rc2Fixture(k),kind);
      assert.equal(await p.locator("#panel .bundle-count").innerText(),verb+" 0 / 2");
      assert.equal(await p.locator("#panel button:enabled").count(),0);
      await p.locator('#hand button[aria-label^="Power "]').click();
      assert.equal(await p.locator("#panel .bundle-count").innerText(),verb+" 1 / 2");
      await p.locator('#hand button[aria-label^="Data "]').click();
      assert.equal(await p.locator("#panel .bundle-count").innerText(),verb+" 2 / 2");
      assert.equal(await p.getByRole("button",{name:verb+" 2 / 2",exact:true}).count(),1);
    }
    assert.deepEqual(errors,[]);
    console.log(engine.name(),width,seats,"RC4 compact route, guide layout, notices, renames and assets passed");
   }
  }finally{await b.close()}
 }
}finally{await worker.dispose()}
