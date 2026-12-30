import { Miniflare, convertV4MiniflareOptions } from "miniflare";
export async function runtime(path, port = 0, script, testProfiles) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port,
      compatibilityDate: "2026-07-30",
      modules: [
            "server/worker",
            "src/channel","src/board","src/rules/frontier","src/rules/research","src/rules/territory",
            "src/rules/projects","src/candidates","src/atlas","src/spatial","src/profiles",
            "src/inventory","src/setup","src/v4-profiles","src/v4-spatial","src/v4-atlas",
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
            contents: i === 0 ? script : file === "src/profiles" ? testProfiles : undefined,
          })),
      resourcePersistencePath: path || undefined,
      cf: false,
      logRequests: false,
      durableObjects: {
        Directory: { className: "Directory", useSQLite: true },
        Match: { className: "Match", useSQLite: true },
      },
      assets: {
        directory: "public",
        routerConfig: { has_user_worker: true },
      },
    }),
  );
  console.log((await mf.ready).origin);
  return mf;
}
if (import.meta.main) await runtime(".live", 8787);
