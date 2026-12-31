// Host-only entrypoint: preserve the exact qualified game worker and
// normalize static Content-Type when the content-addressed store disagrees.
const types = Object.freeze({
  ".js":"text/javascript; charset=utf-8",
  ".mjs":"text/javascript; charset=utf-8",
  ".css":"text/css; charset=utf-8",
  ".html":"text/html; charset=utf-8",
  ".svg":"image/svg+xml",
  ".webp":"image/webp",
  ".png":"image/png",
  ".jpg":"image/jpeg",
  ".jpeg":"image/jpeg",
  ".json":"application/json; charset=utf-8",
  ".md":"text/plain; charset=utf-8"
});
export function hostedStatic(game) {
  return {
  async fetch(request, env, ctx) {
    const path=new URL(request.url).pathname;
    if(path.startsWith("/api/") || !["GET","HEAD"].includes(request.method)) return game.fetch(request,env,ctx);
    const extension=path.slice(path.lastIndexOf(".")).toLowerCase();
    const type=path==="/"?"text/html; charset=utf-8":path==="/LICENSE"?"text/plain; charset=utf-8":types[extension];
    if(!type) return game.fetch(request,env,ctx);
    const headers=new Headers(request.headers);
    // Do not revalidate an earlier response with incorrect MIME metadata.
    headers.delete("If-None-Match"); headers.delete("If-Modified-Since");
    const asset=await env.ASSETS.fetch(new Request(request,{headers}));
    if(asset.status!==200 && asset.status!==206) return asset;
    const out=new Headers(asset.headers);
    out.set("Content-Type",type);
    out.set("X-Content-Type-Options","nosniff");
    out.set("Cache-Control","no-cache, max-age=0, must-revalidate");
    out.delete("Content-Disposition");
    return new Response(asset.body,{status:asset.status,statusText:asset.statusText,headers:out});
  }
  };
}
