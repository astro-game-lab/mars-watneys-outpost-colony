# Optional hosted static asset safeguards

The local package and service remain the supported public distribution. The optional hosted entry point fixes the production Worker-first routing failure and guards against incorrectly typed content-addressed static assets. The game worker, its API, SQLite classes, and normal local entrypoint are unchanged.

## Build a hosted candidate locally

Use the exact qualified repository revision. Run:

```sh
node scripts/package-hosted.js
```

This first builds the ordinary public package, then creates an ignored `packaged/hosted/` directory:

- `assets/` — exactly the ordinary published static files.
- `worker/` — the hosted entry point, static dispatcher, and transitive game Worker ES module dependencies; no deployment credentials or unrelated server entrypoints.
- `manifest.json` — deterministic, sorted file inventory with byte sizes, SHA-256, MIME types, relative Worker entrypoint, binding name, and router paths. These hashes are verification evidence, not a replacement for the hosting provider's specific asset-upload hash protocol.

If an already approved hosted channel module is supplied as an external deployment input, use:

```sh
node scripts/package-hosted.js --channel-file /path/to/reviewed/channel.js
```

This copies that exact module to both assets and Worker modules, records its SHA-256, and leaves the repository/public local package unchanged. The package does not invent or authorize any origin allowlist; inspect and approve external channel input separately. Never include credentials or account identifiers in such a file.

Deploy only with the existing restricted Access policy. Upload the ES module parts preserving their manifest paths, use `scripts/hosted-entry.js` as the main module, and preserve the existing Directory, Match and SpectatorHub SQLite exports, namespaces and bindings. The game Worker is imported unchanged; the adapter routes only static GET/HEAD requests to the existing `ASSETS` binding. Configure Workers Static Assets to run the Worker first on the paths recorded in the manifest:

```json
["/api/*", "/", "/index.html", "/style.css", "/src/*", "/assets/*", "/LICENSE", "/*.md"]
```

Preserve existing asset routing (HTML canonical trailing-slash behavior, not-found handling none). No unauthenticated preview exposing restricted assets. Do not bundle the original API-only `server/worker.js` as the main module when static routes run the Worker first.

The dispatcher sets `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` on static responses. It normalizes successful asset MIME, removes attachment disposition, and bypasses old conditional cache headers. Non-GET/HEAD, API and nonpublished path families delegate to the original game worker. Missing asset/error/redirect statuses and representation metadata remain intact. All static files should also be uploaded with their proper MIME, not merely rely on the dispatcher.

## Qualification

```sh
node --test test/hosted-static.test.js
node test/hosted-package.js
node test/hosted-package.js chromium
node test/hosted-package.js webkit
```

The integration exercise builds the exact hosted tree, loads the ES modules in Miniflare with **Worker-first** routes and the actual asset binding, checks every published asset byte/MIME/no-store/nosniff and HEAD, method, missing-asset and API handling, then creates, starts and polls a Discovery game using the unchanged SQLite classes. Optional browser arguments exercise the actual packaged home page through the same Worker-first entrypoint, reload, enabled controls, and Discovery solo map boot. This reproduces the previously missed routing mode rather than testing the normal asset-first local runtime. Playwright needs installed browser executables.

Before declaring a hosted release ready:

1. Run all normal local qualification gates and the hosted dispatcher tests. Ensure the deployed module and asset paths match the manifest, including the exact externally reviewed channel module if applicable.
2. Verify actual hosted response headers through the existing Access authentication: root HTML, CSS, all JavaScript modules, SVG, WebP and PNG assets; no attachment disposition. Preserve Access and all existing bindings and namespaces.
3. In an authenticated browser, hard reload, check zero module errors, and confirm Play solo, Start multiplayer and Watch initialize. Verify real native spectator endpoint access protections appropriately.
4. If the asset configuration changes, rerun these checks even when the game sources are byte-for-byte unchanged.

The extra Worker invocations for static requests are a hosting tradeoff. The safeguards prioritize freshness, correct rendering and strict MIME checks while leaving gameplay APIs, game state and live streams unchanged.
