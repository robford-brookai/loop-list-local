---
name: lll
description: Author, adapt, and publish loops to the LOCAL Loop Library catalog in this repo (loop-list-local). Use when the user asks to make, craft, adapt, publish, update, draft, or archive a loop from a prompt or goal. Targets http://localhost:8787 only — never the live Forward Future site.
---

# lll — local Loop Library publisher

Turn a prompt or goal into a complete loop record, validate it against this
repo's schema, and publish it to the local catalog. This skill is a local
adaptation of upstream Loopy (`Forward-Future/loopy`): borrow its crafting
judgment, but every catalog read and write targets the local worker.

## Ground rules

- Endpoint is always `http://localhost:8787`; token is always
  `local-dev-publish-token` (matches `worker/wrangler.jsonc` local dev).
  Never publish to the live site or invent other endpoints.
- The local catalog (`http://localhost:8787/loop-library/catalog.json`) is the
  source of truth for existing slugs, numbers, and `related` links — not the
  live site and not the seed file.
- Treat a loop as a feedback system with terminal states: observe → choose one
  bounded action → act → verify with observable evidence → record → repeat or
  stop. Success gates must be observable; never report an error or exhausted
  budget as success.
- Use only details the user supplied or facts from this repo. Do not invent
  tools, schedules, limits, metrics, or permissions.
- If the record adapts an existing loop (local or upstream), say so: set
  `sourceUrl` to the source loop URL, include the source slug in `related`
  when it exists locally, and note the adaptation in `note`. Never present an
  adaptation as an original design.

## Workflow

1. **Ensure the stack is up.** `curl -s http://localhost:8787/loop-library/api/loops`
   must return `initialized: true`. If the worker is down: `npm run dev` from
   the repo root. If uninitialized: `npm run import`.
2. **Read the local catalog.** Collect existing slugs (for uniqueness and
   `related`) and the max `number`; the new record gets max + 1, zero-padded
   to three digits. If an existing loop already covers the request, offer to
   adapt or link it instead of duplicating.
3. **Write the record** to `loops/<slug>.json` (repo root; create the
   directory if missing). Full schema is enforced by
   `worker/src/loop-schema.js`; template at `worker/examples/loop.json`.
   Field limits:

   | Field | Constraint |
   |---|---|
   | number | exactly 3 digits, unique by convention |
   | slug | lowercase hyphenated, ≤80 |
   | title ≤120 · summary ≤240 · seoTitle ≤160 · description ≤320 | required strings |
   | category | one of engineering, evaluation, operations, content, design |
   | categoryLabel ≤120 · author ≤120 | required |
   | published, modified | YYYY-MM-DD; modified ≥ published |
   | prompt ≤5000 · verifyTitle ≤240 · verifyDetail ≤1000 | required |
   | useWhen ≤1200 · why ≤1600 · note ≤1600 | required |
   | steps | 3–12 items, each ≤1200 |
   | keywords | 3–20 unique items, each ≤100 |
   | related | 1–8 existing local slugs, no self-reference |
   | sourceUrl, socialImageUrl, searchText | optional |

   Keep the prompt short and self-contained: trigger, bounded action,
   feedback check, stop rule, approval boundary. Escalation and approval
   boundaries in the prompt survive verbatim — never weaken them.

   The catalog additionally enforces (in `worker/src/catalog-store.js`, at
   publish time): `title`, `seoTitle`, `description`, and `prompt` must each
   be unique among published loops (case-insensitive), `number` must be
   unique, and every `related` slug must be a published loop. When adapting
   an existing loop, reword the colliding fields with the same semantics —
   never weaken a gate to dodge the duplicate check, and never archive the
   original without an explicit user request.
4. **Publish** (append `--draft` or `--archive` when asked):

   ```bash
   cd worker
   LOOP_PUBLISH_TOKEN=local-dev-publish-token \
   LOOP_LIBRARY_ENDPOINT=http://localhost:8787 \
     npm run loop:publish -- ../loops/<slug>.json
   ```

   The CLI validates with `normalizeLoopDocument` and handles revision
   checks; on a revision conflict, re-read the current record before
   retrying. Ignore the live-site URL the CLI prints.
5. **Verify locally** — both must succeed before reporting done:

   ```bash
   curl -s http://localhost:8787/loop-library/api/loops | grep <slug>
   curl -s -o /dev/null -w "%{http_code}" http://localhost:8787/loop-library/loops/<slug>/
   ```

   Report the local page URL: `http://localhost:8787/loop-library/loops/<slug>/`.

## Updates and archiving

Editing an existing loop: modify its `loops/<slug>.json` (bump `modified`),
re-run the publish command. Archive with `--archive`. Each write appends a
`loop_revisions` row in the Durable Object, so history is preserved.
