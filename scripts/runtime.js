import { Miniflare, convertV4MiniflareOptions } from "miniflare";
export async function runtime(path, port = 0, script) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port,
      compatibilityDate: "2026-07-30",
      modules: [
            "server/worker",
            "src/channel","src/board","src/rules/frontier","src/rules/research","src/rules/territory",
            "src/rules/projects","src/candidates","src/atlas","src/spatial","src/profiles",
            "src/inventory","src/setup",
            "src/schedule",
            "src/bot",
            "src/rules/engine",
            "src/rules/world",
            "src/rules/actions",
            "src/rules/exchange",
          ].map((file, i) => ({
            type: "ESModule",
            path: file + ".js",
            contents: i === 0 ? script : undefined,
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
