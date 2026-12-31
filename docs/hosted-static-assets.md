# Optional hosted static asset safeguards

The local package and local service remain the supported public distribution. This optional entry point makes hosted deployment resilient to incorrectly typed content-addressed assets. It requires no credentials, hostnames, account identifiers or hosting configuration in the repository.

For a Workers Static Assets deployment, use `scripts/hosted-entry.js` as the hosted entry point and bundle it as ES modules, preserving the Directory, Match and SpectatorHub exports and existing bindings. The game worker remains unmodified. Bind static assets as `ASSETS` and run the Worker first for these routes (or equivalent paths covering the published manifest):

```json
["/api/*", "/", "/index.html", "/style.css", "/src/*", "/assets/*", "/LICENSE", "/*.md"]
```

Preserve the current Access policy and use no unauthenticated preview that exposes restricted assets. Upload all published files with their explicit correct content type; the entry point normalizes it on successful static responses independently of the asset store, removes attachment disposition, and forces fresh responses instead of revalidating old MIME metadata. All API requests, non-GET/HEAD requests, unknown extensions and non-success asset responses retain original handling. This is deployment-specific, not a change to game rules or to a previously published archive.

Before declaring a hosted release ready:

1. Run `node --test test/hosted-static.test.js` and the normal local qualification.
2. Verify actual hosted response headers after the existing Access authentication: root HTML, CSS, all JavaScript modules, SVG and WebP assets. Require JavaScript-compatible MIME for every module (including newly uploaded files). Ensure no attachment disposition. Keep Access unchanged.
3. In a browser's authenticated home page, perform a hard reload, check zero module errors, and confirm Play solo, Start multiplayer and Watch buttons initialize. Verify hosted native spectator endpoint access protections as applicable.
4. If the asset configuration changes, rerun the checks even when the game sources are byte-for-byte unchanged.

The extra Worker invocations for static requests are a hosting tradeoff: the safeguards prioritize correct rendering and maintain strict MIME checks, while leaving gameplay APIs, game state, and live streams unchanged.
