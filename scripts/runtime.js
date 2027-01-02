import { Miniflare, convertV4MiniflareOptions } from "miniflare";
export async function runtime(path, port = 0, script, testProfiles, nativeTest=false, testAuth=undefined, testHub=undefined) {
  const worker={
      name:"web",
      compatibilityDate: "2026-07-30",
      modules: [
            "server/worker","server/turn-timer","server/spectator-auth","server/spectator-directory","server/spectator-gateway","server/spectator-projection","server/spectator-hub",
            "src/channel","src/board","src/rules/frontier","src/rules/research","src/rules/territory",
            "src/rules/projects","src/candidates","src/atlas","src/spatial","src/profiles",
            "src/inventory","src/setup","src/discovery-profiles","src/discovery-maps","src/discovery-bot",
            ...["state","core","geometry","movement","missions","pirate","mission-utils","crossover"].map(k=>"src/rules/discovery/"+k),"src/prosperity-profiles","src/prosperity-maps","src/prosperity-bot",
            ...["state","phases","survey","credits","carriers","invasion","freight"].map(k=>"src/rules/prosperity/"+k), "src/v4-profiles","src/v4-spatial","src/v4-atlas",
            ...["topology","continuation","v4-state","v4-effects","v4-pods","v4-numbers","v4-pipeline","v4-encounters","v4-outbreak"].map(k=>"src/rules/"+k),
            "src/schedule",
            "src/bot",
            "src/rules/engine",
            "src/rules/units", "src/rules/development", "src/rules/decisions", "src/rules/card-stock", "src/rules/progress",
            "src/rules/world",
            "src/rules/actions",
            "src/rules/exchange",
          ].map((file, i) => ({
            type: "ESModule",
            path: file + ".js",
            contents: i === 0 ? script : file === "src/profiles" ? testProfiles : file==="server/spectator-auth"?testAuth:file==="server/spectator-hub"?testHub:undefined,
          })),
      bindings:{SPECTATOR_ENABLED:"1",...(nativeTest?{NATIVE_TESTERS:"tester@example.invalid",ACCESS_ISSUER:"https://test.cloudflareaccess.com",ACCESS_AUDIENCE:"test-app",NATIVE_APPROVAL_URL:"https://colony.example.invalid/api/spectator/v1/device/pair"}:{})},
      durableObjects: {
        Directory: { className: "Directory", useSQLite: true },
        Match: { className: "Match", useSQLite: true },
        ...(!script||script.includes("SpectatorHub")?{SpectatorHub:{className:"SpectatorHub",useSQLite:true}}:{}),
      },
      assets: {
        directory: "public",
        routerConfig: { has_user_worker: true },
      },
    };
  const workers=[worker];
  if(nativeTest)workers.push({name:"native",compatibilityDate:"2026-07-30",modules:["server/native","server/spectator-gateway","server/spectator-auth"].map(file=>({type:"ESModule",path:file+".js"})),
    bindings:{SPECTATOR_ENABLED:"1",NATIVE_APPROVAL_URL:"https://colony.example.invalid/api/spectator/v1/device/pair"},durableObjects:{Directory:{className:"Directory",scriptName:"web"},SpectatorHub:{className:"SpectatorHub",scriptName:"web"}}});
  const mf=new Miniflare(convertV4MiniflareOptions({host:"127.0.0.1",port,resourcePersistencePath:path||undefined,cf:false,logRequests:false,workers}));
  console.log((await mf.ready).origin);
  return mf;
}
if (import.meta.main) await runtime(".live", 8787);
