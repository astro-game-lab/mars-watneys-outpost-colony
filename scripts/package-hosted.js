// Deterministic, local-only package of the exact hosted entrypoint and assets.
// No deployment, hosting configuration, account identifiers, tokens or secrets.
import {readFile,writeFile,lstat,mkdir,rm,readdir} from "node:fs/promises";
import {dirname,join,posix,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {assetType,hostedRoutes,staticPath} from "./hosted-static.js";
const root=fileURLToPath(new URL("../",import.meta.url));
const output=join(root,"packaged","hosted");
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const body=await readFile(join(root,"package.json"),"utf8");
const {version}=JSON.parse(body);
const args=process.argv.slice(2);
if(args.length&&!(args.length===2&&args[0]==="--channel-file"))throw Error("Usage: node scripts/package-hosted.js [--channel-file path]");
const channel=args.length?await readFile(resolve(args[1])):null;
if(channel&&!channel.length)throw Error("Empty channel module");
execFileSync(process.execPath,["scripts/package.js"],{cwd:root,stdio:"inherit"});
await rm(output,{recursive:true,force:true});
const files=async(dir,prefix="")=>{
 const found=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=posix.join(prefix,entry.name),abs=join(dir,entry.name);
  if(entry.isDirectory())found.push(...await files(abs,path));
  else if(entry.isFile())found.push(path);
  else throw Error("Unexpected nonregular asset "+path);
 }
 return found.sort();
};
async function materialize(part,path,bytes,type){
 const target=join(output,part,path);await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes);
 return {path,bytes:bytes.length,sha256:sha(bytes),contentType:type};
}
const assets=[];
for(const path of await files(join(root,"public"))){
 const route="/"+path,type=assetType(route);
 if(!staticPath(route)||!type)throw Error("Missing static route or MIME mapping: "+route);
 const bytes=channel&&path==="src/channel.js"?channel:await readFile(join(root,"public",path));
 assets.push(await materialize("assets",path,bytes,type));
}
// Discover the local ESM dependency closure. Imported JS is repository-owned;
// external imports are forbidden except the platform's cloudflare:workers.
// The real Worker-first integration test loads the packaged module tree.
const pending=["scripts/hosted-entry.js"],seen=new Set(),modules=[];
while(pending.length){
 const path=pending.shift();if(seen.has(path))continue;seen.add(path);
 if(!/^(?:server|src|scripts)\/.+\.js$/.test(path))throw Error("Invalid hosted module "+path);
 if(!(await lstat(join(root,path))).isFile())throw Error("Unexpected nonregular module "+path);
 const bytes=channel&&path==="src/channel.js"?channel:await readFile(join(root,path)),source=bytes.toString("utf8");
 if(/\bimport\s*\(/.test(source))throw Error("Dynamic import must be explicitly packaged: "+path);
 const imports=[...source.matchAll(/^\s*import\s+(?:[^;]*?\bfrom\s*)?["']([^"'\n]+)["']|^\s*export\s+(?:\*|\{[^}]*\})\s+from\s*["']([^"'\n]+)["']/gm)].map(m=>m[1]??m[2]);
 for(const name of imports){
  if(name==="cloudflare:workers")continue;
  if(!name.startsWith("."))throw Error("Unsupported platform import: "+name+" in "+path);
  const next=posix.normalize(posix.join(posix.dirname(path),name));pending.push(next);
 }
 modules.push(await materialize("worker",path,bytes,"application/javascript+module"));
}
modules.sort((a,b)=>a.path.localeCompare(b.path,"en"));
const manifest={version,entrypoint:"scripts/hosted-entry.js",assetBinding:"ASSETS",runWorkerFirst:hostedRoutes,
  channelOverlay:channel?sha(channel):null,assets,modules};
await writeFile(join(output,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
console.log("Hosted package",version,assets.length,"static assets",modules.length,"Worker modules",sha(await readFile(join(output,"manifest.json"))));
