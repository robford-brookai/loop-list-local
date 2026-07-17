# loop-list-local

A fully local Loop Library catalog: the same Cloudflare Worker +
`LoopCatalog` Durable Object (SQLite) stack as
[Forward Future's Loop Library](https://signals.forwardfuture.com/loop-library/),
but with the catalog database **included in the repo** as committed seed data
and runnable entirely offline via `wrangler dev`.

Upstream deliberately keeps its catalog only in the deployed Durable Object.
This repo inverts that: `seed/catalog.seed.json` is tracked, and the catalog is
rebuilt from it on demand.

## Layout

- `worker/` — the Cloudflare Worker. `src/catalog-store.js` is the `LoopCatalog`
  Durable Object (SQLite tables `loops`, `loop_revisions`, `catalog_settings`).
  `src/loop-schema.js` validates records; `bin/*.mjs` are the admin CLIs.
- `site/` — static shell used for homepage rendering.
- `scripts/seed-from-live.mjs` — builds `seed/catalog.seed.json` from a live
  `catalog.json`.
- `seed/catalog.seed.json` — the committed catalog (generated; safe to
  regenerate).

Voting/auth and the suggestion/signup forms are copied over but disabled
locally (they need GitHub OAuth, `SESSION_SECRET`, Turnstile, and here.now
credentials). `VOTING_UI_ENABLED` is `false` in `worker/wrangler.jsonc`.

## Prerequisites

- Node.js 22+
- Python 3 (to serve the static shell)

## Build the seed

Pull the live public catalog and transform it into importable records:

```bash
node scripts/seed-from-live.mjs
```

The live `catalog.json` omits two schema-required fields (`summary`,
`seoTitle`); the script synthesizes them and validates every record with the
Worker's own `normalizeLoopDocument`. To seed from a different source or brand
the synthesized titles:

```bash
SEED_SOURCE_URL=https://example.com/catalog.json SEED_SITE_NAME="My Loops" \
  node scripts/seed-from-live.mjs
```

## Seed and activate locally

Activation reuses the upstream digest gate, regenerated for your bundle:

```bash
cd worker
npm ci

# 1. Compute the digest + count for the seed you generated.
LOOP_LIBRARY_ENDPOINT=http://localhost:8787 \
  npm run loops:import -- ../seed/catalog.seed.json --print-digest
```

Copy the printed hash into `BOOTSTRAP_CATALOG_DIGEST` and the loop count into
`BOOTSTRAP_LOOP_COUNT` in `worker/wrangler.jsonc`, then run the stack in two
terminals from the repo root (the shell **must** be served from `site/`):

```bash
# Terminal A — the Worker
npm run dev            # http://localhost:8787

# Terminal B — the static shell (serves site/, not the repo root)
npm run shell          # http://localhost:4173
```

Import and activate the catalog (the importer requires the seed file be
owner-only):

```bash
chmod 600 seed/catalog.seed.json
npm run import
```

Then open the app at its base path — **not** the bare root:

```
http://localhost:8787/loop-library/
```

The Durable Object persists under `worker/.wrangler/state`, so the catalog
survives restarts. To rebuild from scratch, delete that directory and re-import.

## Verify

```bash
curl -s http://localhost:8787/loop-library/api/loops | head        # initialized:true, all loops
curl -s http://localhost:8787/loop-library/catalog.json | head     # round-trips the seed
open http://localhost:8787/loop-library/                            # homepage with rows
```

## Publish or edit a single loop

```bash
cd worker
LOOP_PUBLISH_TOKEN=local-dev-publish-token \
LOOP_LIBRARY_ENDPOINT=http://localhost:8787 \
  npm run loop:publish -- ../seed/one-loop.json
```

Each write appends a `loop_revisions` row. See `worker/examples/loop.json` for
the full record template.
