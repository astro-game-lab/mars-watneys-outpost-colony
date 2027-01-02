// Host-only entrypoint: the route allowlist mirrors Workers Static Assets'
// run_worker_first routes. Static handling never changes the game worker.
const types=Object.freeze({
  ".js":"text/javascript; charset=utf-8", ".mjs":"text/javascript; charset=utf-8",
  ".css":"text/css; charset=utf-8", ".html":"text/html; charset=utf-8",
  ".svg":"image/svg+xml", ".webp":"image/webp", ".png":"image/png",
  ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".json":"application/json; charset=utf-8",
  ".md":"text/plain; charset=utf-8",
});
export const hostedRoutes=Object.freeze(["/api/*","/","/index.html","/style.css","/src/*","/assets/*","/LICENSE","/*.md"]);
export const staticPath=path=>path==="/"||path==="/index.html"||path==="/style.css"||path==="/LICENSE"||
  path.startsWith("/src/")||path.startsWith("/assets/")||/^\/[^/]+\.md$/.test(path);
export function assetType(path){
  if(path==="/")return "text/html; charset=utf-8";
  if(path==="/LICENSE")return "text/plain; charset=utf-8";
  return types[path.slice(path.lastIndexOf(".")).toLowerCase()];
}
export function hostedStatic(game) {
  return {
    async fetch(request,env,ctx){
      const path=new URL(request.url).pathname;
      if(!staticPath(path)||!["GET","HEAD"].includes(request.method))return game.fetch(request,env,ctx);
      const headers=new Headers(request.headers);
      // Avoid revalidating a previous response with incorrect MIME metadata.
      headers.delete("If-None-Match");headers.delete("If-Modified-Since");
      const asset=await env.ASSETS.fetch(new Request(request,{headers}));
      const out=new Headers(asset.headers);
      // Error/redirect representations and status are not rewritten.
      if(asset.status===200||asset.status===206){
        const type=assetType(path);
        if(type)out.set("Content-Type",type);
        out.delete("Content-Disposition");
      }
      out.set("X-Content-Type-Options","nosniff");out.set("Cache-Control","no-store");
      return new Response(request.method==="HEAD"?null:asset.body,{status:asset.status,statusText:asset.statusText,headers:out});
    }
  };
}
