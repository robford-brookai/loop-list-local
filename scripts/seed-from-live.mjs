#!/usr/bin/env node
// Build a committed seed catalog from a live Loop Library `catalog.json`.
//
// The public catalog exposes almost every field but omits `summary` and
// `seoTitle` (both required by the loop schema) and nests `category`,
// `verification`, and `related`. This script un-nests those, synthesizes the
// missing required fields, validates every record with the real
// `normalizeLoopDocument`, and writes seed/catalog.seed.json.
//
// It refuses to write a partial seed: a skipped loop would break the
// related-loop references that activation integrity checks require.
//
// Env:
//   SEED_SOURCE_URL  source catalog.json (default: live Loop Library)
//   SEED_SITE_NAME   name used when synthesizing seoTitle (default: "Loop List")

import { mkdir, writeFile } from "node:fs/promises";
import process from "node:process";

import { normalizeLoopDocument } from "../worker/src/loop-schema.js";

const SOURCE_URL =
  process.env.SEED_SOURCE_URL ||
  "https://signals.forwardfuture.com/loop-library/catalog.json";
const SITE_NAME = process.env.SEED_SITE_NAME || "Loop List";
const OUT_DIR = new URL("../seed/", import.meta.url);
const OUT_FILE = new URL("catalog.seed.json", OUT_DIR);

function truncate(text, max) {
  const value = String(text ?? "").trim();
  if (value.length <= max) return value;
  const slice = value.slice(0, max);
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? slice.slice(0, lastSpace) : slice).trim();
}

function toRecord(loop) {
  const record = {
    number: loop.number,
    slug: loop.slug,
    title: loop.title,
    // Not exposed by catalog.json — synthesize within schema length caps.
    summary: truncate(loop.description ?? loop.title, 240),
    seoTitle: truncate(`${loop.title} | ${SITE_NAME}`, 160),
    description: loop.description,
    category: loop.category?.slug ?? loop.category,
    featured: loop.featured === true,
    categoryLabel: loop.category?.label ?? "AI agent workflow",
    author: loop.author,
    published: loop.published,
    modified: loop.modified,
    prompt: loop.prompt,
    verifyTitle: loop.verification?.title ?? loop.verifyTitle,
    verifyDetail: loop.verification?.detail ?? loop.verifyDetail,
    useWhen: loop.useWhen,
    steps: loop.steps,
    why: loop.why,
    note: loop.implementationNote ?? loop.note,
    keywords: loop.keywords,
    related: (loop.related ?? []).map((item) =>
      typeof item === "string" ? item : item.slug,
    ),
  };
  if (loop.contributorPlaybook) {
    record.contributorPlaybook = loop.contributorPlaybook;
  }
  return record;
}

const response = await fetch(SOURCE_URL);
if (!response.ok) {
  console.error(`Failed to fetch ${SOURCE_URL}: HTTP ${response.status}.`);
  process.exit(1);
}

const catalog = await response.json();
const rawLoops = Array.isArray(catalog) ? catalog : catalog.loops;
if (!Array.isArray(rawLoops) || rawLoops.length === 0) {
  console.error("Source catalog contained no loops.");
  process.exit(1);
}

const records = [];
const failures = [];
for (const raw of rawLoops) {
  try {
    records.push(normalizeLoopDocument(toRecord(raw)));
  } catch (error) {
    failures.push({ slug: raw?.slug ?? "(unknown)", message: error.message });
  }
}

if (failures.length > 0) {
  console.error(`${failures.length} record(s) failed validation:`);
  for (const failure of failures) {
    console.error(`  - ${failure.slug}: ${failure.message}`);
  }
  console.error(
    "Refusing to write a partial seed (a skipped loop would break related-loop references).",
  );
  process.exit(1);
}

await mkdir(OUT_DIR, { recursive: true });
await writeFile(OUT_FILE, `${JSON.stringify(records, null, 2)}\n`);
console.log(
  `Wrote ${records.length} loops from ${SOURCE_URL} to seed/catalog.seed.json.`,
);
