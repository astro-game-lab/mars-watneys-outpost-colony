import assert from "node:assert/strict";
import { test } from "node:test";
import { hostedStatic } from "../scripts/hosted-static.js";

const game = { fetch: (req) => new Response(new URL(req.url).pathname, {status: 418}) };
const worker = hostedStatic(game);
const origin = "https://colony.example.invalid";
const cases = [
  ["/", "text/html; charset=utf-8"], ["/index.html","text/html; charset=utf-8"],
  ["/src/rules/actions.js","text/javascript; charset=utf-8"],
  ["/src/channel.js","text/javascript; charset=utf-8"],
  ["/style.css","text/css; charset=utf-8"], ["/assets/test.svg","image/svg+xml"],
  ["/assets/test.webp","image/webp"], ["/assets/test.png","image/png"],
  ["/assets/test.jpg","image/jpeg"], ["/assets/test.jpeg","image/jpeg"],
  ["/LICENSE","text/plain; charset=utf-8"], ["/ATTRIBUTIONS.md","text/plain; charset=utf-8"],
  ["/src/module.mjs","text/javascript; charset=utf-8"], ["/src/data.json","application/json; charset=utf-8"],
];

test("static MIME overrides corrupt upload metadata for every supported asset type", async () => {
  for (const [path,type] of cases) {
    const req = new Request(origin+path, {headers:{"If-None-Match":"stale","If-Modified-Since":"Wed, 30 Dec 2026 18:00:00 GMT"}});
    const env = {ASSETS:{fetch:async request=>{
      assert.equal(request.headers.get("If-None-Match"),null);
      assert.equal(request.headers.get("If-Modified-Since"),null);
      return new Response("unchanged bytes",{headers:{"content-type":"application/octet-stream","content-disposition":"attachment","etag":"test"}});
    }}};
    const result=await worker.fetch(req,env,{});
    assert.equal(result.status,200);
    assert.equal(result.headers.get("content-type"),type);
    assert.equal(result.headers.get("content-disposition"),null);
    assert.equal(result.headers.get("x-content-type-options"),"nosniff");
    assert.equal(result.headers.get("etag"),"test");
    assert.equal(await result.text(),"unchanged bytes");
  }
});

test("API, unsupported requests and missing assets retain original responses",async()=>{
  for (const [path,method] of [["/api/v1/home","POST"],["/api/spectator/v1/stream","GET"],["/unknown","GET"],["/src/actions.js","POST"]]) {
    const r=await worker.fetch(new Request(origin+path,{method}),{},{});
    assert.equal(r.status,418);assert.equal(await r.text(),path);
  }
  const r=await worker.fetch(new Request(origin+"/src/missing.js"),{ASSETS:{fetch:()=>new Response("missing",{status:404,headers:{"content-type":"text/plain"}})}},{});
  assert.equal(r.status,404);assert.equal(await r.text(),"missing");
});

test("HEAD and partial asset responses retain status and range metadata",async()=>{
  const head=await worker.fetch(new Request(origin+"/src/rules/actions.js",{method:"HEAD"}),{ASSETS:{fetch:req=>{assert.equal(req.method,"HEAD");return new Response(null,{headers:{"content-type":"application/octet-stream"}})}}},{});
  assert.equal(head.headers.get("content-type"),"text/javascript; charset=utf-8");
  assert.equal(await head.text(),"");
  const partial=await worker.fetch(new Request(origin+"/assets/test.webp",{headers:{range:"bytes=0-3"}}),{ASSETS:{fetch:req=>{assert.equal(req.headers.get("range"),"bytes=0-3");return new Response("test",{status:206,headers:{"content-range":"bytes 0-3/10"}})}}},{});
  assert.equal(partial.status,206);assert.equal(partial.headers.get("content-range"),"bytes 0-3/10");assert.equal(partial.headers.get("content-type"),"image/webp");
});
