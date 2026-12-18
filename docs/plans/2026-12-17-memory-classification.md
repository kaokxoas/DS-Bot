# Memory classification + admission gate (issue #4127) — prototype

Date: 2026-12-17
Related: #4127, #3478, discussion #4128

## Problem

On `dev` (73c82bf) team memory already supports structured `until` expiry and
prompt-level review rules against saving repo details, but it still lacks:

1. `kind` / `origin` / `supersedes` metadata on entries (`memory-entries.js`
   `KNOWN_META_KEYS` only has id, source, by, added, updated, until, pinned,
   merged);
2. a deterministic host-side admission filter for volatile repo details
   (file:line, commit SHA, incident ID, absolute path) — today only the
   review prompt asks the model not to write them;
3. panel badges for kind / origin / stale / project-scoped entries.

## Prototype scope (this branch)

`ds-bot/dev/memory-classification/` is a standalone, pure-function demo that
does not touch the host:

- `admission.mjs`: `classify(entry)` → `{ decision: accept|stage|reject, kind,
  origin, expires, supersedes, reasons }`; `inferKind`; `normalizeOrigin`.
- `sample-entries.json`: 12 synthetic, de-identified entries (durable rules,
  user preference, repo details with file:line/SHA/incident ID, untrusted /
  system origins, an expired entry, a transactional authorization, a pointer
  to a wiki page).
- `demo.mjs`: prints a before/after report.
- `ds-bot/test/memory-classification.test.js`: 14 node:test cases.

Decision rules:

| decision | condition |
| --- | --- |
| `reject` | transactional authorization text (never long-term memory) |
| `stage` | origin `untrusted`/`system` or missing (defaults to untrusted), expired `until < today`, or volatile repo detail |
| `accept` | origin `owner`/`agent`, not expired, no volatile repo detail |

`origin` is structured input only (never parsed from prose); a missing or
unknown origin is `untrusted`. `kind` defaults from text heuristics; an explicit
`kind` wins. A `pointer` that links a wiki page (`[[…]]` or a URL) is allowed
to name a file but still may not carry line refs, SHAs, incident IDs or
absolute paths.

## Host integration (proposed, not in this demo)

1. `memory-entries.js`: add `kind`, `origin`, `supersedes` to
   `KNOWN_META_KEYS` and `formatEntry` output (keep bracket metadata, backward
   compatible: entries without `kind`/`origin` stay neutral/legacy).
2. `memory.js` / `memory-review.js`: run `classify()` on every write — foreground
   `bot_remember`, background `memoryReview` (`reviewSystem`), and panel edits.
   `stage` writes to a project/episodic tier (not the curated team core);
   `reject` returns a refusal to the caller.
3. `memory-panel.js`: render `kind` / `origin` / expiry badges and mark
   project-scoped or stale entries.
4. `memory-copy.js`: keep the review prompt rule as defence-in-depth (the
   deterministic host gate is authoritative).

## Open questions

- Should `agent`-origin rules be staged until a user confirms them?
- Is `S<digits>` too broad an incident-ID pattern for non-project text?
- Does the gate belong only in the host write path, or also in the review
  prompt?
