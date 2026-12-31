// The native listener uses only Directory and SpectatorHub bindings. No player endpoint.
import {digest,secret,accessIdentity,accessContextIdentity,error,missing} from "./spectator-auth.js";
const prefix="/api/spectator/v1/";

const token=(req,scope)=>scope==="native"?(/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization")||"")?.[1]||""):
 (req.headers.get("Cookie")||"").split(/; */).find(c=>c.startsWith((new URL(req.url).protocol==="https:"?"__Host-colony":"colony")+"="))?.split("=")[1]||"";
const response=(data)=>Response.json(data,{status:data.status||200,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const local=url=>url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname);
export const enabled=(env,url)=>env.SPECTATOR_ENABLED==="1"||local(url);
async function body(req){
  if(req.method!=="POST"||req.headers.get("Content-Type")!=="application/json"||req.headers.has("Content-Encoding"))throw Error();
  const n=Number(req.headers.get("Content-Length"));if(!n||n>4096)throw Error();
  const b=await req.json();if(b?.constructor!==Object)throw Error();return b;
}
const html=(status,code="",proof="")=>new Response(status===200? `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Colony TV authorization</title></head><body style="font:18px system-ui;color:#fff;background:#182935;max-width:420px;margin:3em auto;padding:20px"><h1>Authorize Colony TV</h1><p>Sign in with your approved email address. Confirm the eight-digit pairing code displayed on your TV to authorize this device to watch games. If you scanned the QR code, it is already entered.</p><form id="pair"><input id="code" value="${code}" aria-label="Pairing code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required${proof?" readonly":""}><button>Authorize TV</button></form><p id="status" role="status"></p><script>document.getElementById('pair').onsubmit=async e=>{e.preventDefault();const r=await fetch('/api/spectator/v1/device/approve',{method:'POST',headers:{'Content-Type':'application/json','X-Colony':'1'},body:JSON.stringify({code:document.getElementById('code').value,...(${JSON.stringify(proof)}?{proof:${JSON.stringify(proof)}}:{})})});document.getElementById('status').textContent=r.ok?'TV authorized. Return to your TV.':'Unable to authorize. Check the email and code.';};</script></body></html>`:"Unavailable",{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'","Referrer-Policy":"no-referrer"}});
export async function spectatorFetch(req,env,ctx,scope="web"){
  const url=new URL(req.url),op=url.pathname.slice(prefix.length);
  if(!enabled(env,url)||!url.pathname.startsWith(prefix)||(!local(url)&&url.protocol!=="https:"))return response(missing());
  if(scope==="approval"&&(!["device/pair","device/approve"].includes(op)||!env.ACCESS_AUDIENCE||ctx.access?.aud!==env.ACCESS_AUDIENCE))return response(missing());
  if((scope==="web"||scope==="approval")&&op==="device/pair"&&req.method==="GET"){
    const code=url.searchParams.get("code")||"",proof=url.searchParams.get("proof")||"";
    return html(200,/^\d{8}$/.test(code)?code:"",/^[a-f0-9]{64}$/.test(proof)?proof:"");
  }
  if((scope==="web"||scope==="approval")&&(req.headers.get("Origin")!==url.origin||op!=="stream"&&req.headers.get("X-Colony")!=="1"))return response(error(403,"Same origin required"));
  if(scope==="native"&&req.headers.has("Cookie"))return response(error(403,"Native credentials required"));
  const directory=(env.Directory||ctx.exports.Directory).getByName("v1");
  const ip=await digest(req.headers.get("CF-Connecting-IP")||"local");
  try{
    if(op==="stream"){
      if(req.method!=="GET"||req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return response(error(400,"WebSocket required"));
      const protocols=(req.headers.get("Sec-WebSocket-Protocol")||"").split(",").map(x=>x.trim());
      const t=protocols.find(x=>/^ticket\.[a-f0-9]{64}$/.test(x))?.slice(7);
      const id=url.searchParams.get("id"), raw=token(req,scope);
      if(!t||!id||!raw||!protocols.includes("colony.v1"))return response(missing());
      const grant=await directory.observer("stream",{id,ticket:await digest(t)},await digest(raw),scope,ip);
      if(grant.error)return response(grant);
      const cursor=Number(url.searchParams.get("since")||0);
      const hub=(env.SpectatorHub||ctx.exports.SpectatorHub).getByName(id);
      // Never forward client-supplied internal metadata.
      return hub.fetch(new Request("https://hub.invalid/stream",{headers:{"Upgrade":"websocket",
        "Sec-WebSocket-Protocol":"colony.v1","X-Colony-Grant":JSON.stringify(grant),"X-Colony-Since":String(Number.isSafeInteger(cursor)&&cursor>=0?cursor:0)}}));
    }
    let b;try{b=await body(req);}catch{return response(error(400,"Invalid request"));}
    if((scope==="web"||scope==="approval")&&op==="device/approve"){
      const identity=scope==="approval"?await accessContextIdentity(ctx,env):await accessIdentity(req,env);
      if(scope==="approval"&&!identity)console.warn("Colony device approval: authenticated context rejected");
      if(!identity||typeof b.code!=="string"||!/^\d{8}$/.test(b.code))return response(missing());
      if(b.proof!==undefined&&(typeof b.proof!=="string"||!/^[a-f0-9]{64}$/.test(b.proof)))return response(missing());
      return response(await directory.device("device/approve",{code:b.code,identity,...(b.proof?{proof:await digest(b.proof)}:{})},ip));
    }
    if(scope==="native"&&op.startsWith("auth/")){
      const action=op.slice(5);
      if(action==="device/start"){
        if(typeof env.NATIVE_APPROVAL_URL!=="string"||(!local(url)&&!env.NATIVE_APPROVAL_URL.startsWith("https://")))return response(error(503,"Device authorization unavailable"));
        const qr=b.mode==="qr";
        if(b.mode!==undefined&&!qr||qr&&b.email!==undefined)return response(error(400,"Unable to start authorization"));
        const device=secret(),proof=qr?secret():"",email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
        const r=await directory.device(action,{email,emailKey:await digest(email),device:await digest(device),...(qr?{mode:"qr",proof:await digest(proof)}:{}),...(typeof b.resume==="string"&&/^[a-f0-9]{64}$/.test(b.resume)?{resume:await digest(b.resume)}:{})},ip);
        if(r.error)return response(r);
        const complete=new URL(env.NATIVE_APPROVAL_URL);
        complete.searchParams.set("code",r.code);
        if(qr)complete.searchParams.set("proof",proof);
        return response({...r,device,verificationUrl:env.NATIVE_APPROVAL_URL,verificationUrlComplete:complete.href});
      }
      if(action==="device/status"){
        if(typeof b.device!=="string"||!/^\d{8}$/.test(b.code||""))return response(missing());
        const access=secret(),refresh=secret();
        const r=await directory.device(action,{code:b.code,device:await digest(b.device),access:await digest(access),refresh:await digest(refresh)},ip);
        return response(r.pending||r.error?r:{...r,access,refresh});
      }
      if(action==="refresh"){
        if(typeof b.refresh!=="string")return response(missing());
        const access=secret(),refresh=secret();
        const r=await directory.device(action,{prior:await digest(b.refresh),access:await digest(access),refresh:await digest(refresh)},ip);
        return response(r.error?r:{...r,access,refresh});
      }
      if(action==="revoke"){
        const raw=token(req,scope);if(!raw)return response(missing());
        const r=await directory.device(action,{token:await digest(raw)},ip);
        // End connections for this identity promptly; no Match calls.
        if(r.identity){const rooms=await directory.observerRooms();await Promise.all(rooms.map(id=>(env.SpectatorHub||ctx.exports.SpectatorHub).getByName(id).revoke(r.identity).catch(()=>{})));}
        return response({revoked:true});
      }
      return response(missing());
    }
    if(!["home","admit","reject","leave"].includes(op))return response(missing());
    const raw=token(req,scope);if(!raw)return response(error(401,"Session expired"));
    const t=op==="admit"?secret():null;
    const r=await directory.observer(op,{id:b.id,...(t?{ticket:await digest(t)}:{})},await digest(raw),scope,ip);
    return response(r.error||!t?r:{...r,ticket:t});
  }catch{return response(error(503,"Service unavailable"));}
}
