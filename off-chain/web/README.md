# web wallet (E06)

Owner console for WarpPact accounts. Owner E06, WP-PLAN-R2. Native semantic HTML and TypeScript, bundled with esbuild.

- `index.html`, `src/styles.css`: page shell and styles. Assets are served from `/assets/`.
- `src/main.ts`: browser production entry. Live owner and gateway adapters are wired at G7 (E06-T03). Until then every read fails closed with PROVIDER_UNAVAILABLE and no balance is shown.
- `src/app.ts`: shell, routing, CIP-30 wallet dialog and route views. Takes injected V1 ports.
- `src/routes.ts`: `/`, `/accounts/new`, `/accounts/:id`, `/accounts/:id/policy`, `/accounts/:id/activity`, `/connect-agent`.
- `src/owner.ts`, `src/policy.ts`, `src/activity.ts`: wallet discovery, account, policy, activity and receipt views.
- `src/ui.ts`: DOM helpers and exact ADA formatting/parsing (integer lovelace, at most six decimals).
- `src/index.ts`: package entry with injectable ports.
- `tests/fixture-entry.ts`: test-only browser entry backed by `@warppact/v1/testing`. It is never part of the production bundle.

Tests: `node --test verification/E06/E06-T01.test.mjs` from the repo root. It builds both bundles, serves them on `127.0.0.1:$WP_WEB_PORT` (default 8561) and drives Chromium at 1280px and 375px. Install the browser once with `npm exec -- playwright install chromium`.

Root manifests and dependency changes remain lead-owned.
