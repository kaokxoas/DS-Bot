# Memory classification + admission demo (issue #4127)

Standalone, pure-function prototype for the classification and write-admission
part of #4127. It does **not** touch the host, the disk, or the existing
`memory-entries.js` parser; the host integration (meta keys `kind` / `origin` /
`supersedes`, write gate in `memory.js` / `memory-review.js`, panel badges) is
described in `docs/plans/2026-12-17-memory-classification.md`.

## What it does

`classify(input)` takes a memory entry (`text`, optional `kind`, structured
`origin`, optional `meta.until` / `meta.supersedes`) and returns a decision:

| decision | when |
| --- | --- |
| `accept` | curated team core candidate: origin `owner`/`agent`, no volatile repo detail, not expired, not a transactional authorization |
| `stage` | to a project/episodic tier: origin `untrusted`/`system`, missing origin (conservative), expired, or text contains file:line / commit SHA / incident ID / absolute path |
| `reject` | transactional authorization ("授权你帮我推送…") — never long-term memory |

`inferKind(text)` gives a default of the six kinds (`user`, `rule`, `fact`,
`decision`, `pointer`, `incident`); a caller-supplied `kind` wins. `origin` is
never inferred from prose: missing or unknown becomes `untrusted`, never
`owner`.

A `pointer` entry that links a wiki page (`[[…]]` or a URL) is allowed to name
a file, but still may not carry line refs, commit SHAs, incident IDs or
absolute paths.

## Run

```sh
cd ds-bot
node dev/memory-classification/demo.mjs            # sample report
node dev/memory-classification/demo.mjs --today 2026-12-17
node --test test/memory-classification.test.js     # 14 cases
```

`sample-entries.json` is synthetic and de-identified (no real paths, SHAs or
internal names).

## Sample output

```
# memory classification demo — today=2026-12-18 entries=12
# accept=5 stage=6 reject=1

[demo-01] ACCEPT  kind=rule  origin=owner  expires=—  supersedes=—
   before: 团队规则：不擅自动别人的代码，发现遗留问题只报告不自行修。
   after : 团队规则：不擅自动别人的代码，发现遗留问题只报告不自行修。

[demo-04] STAGE  kind=fact  origin=agent  expires=—  supersedes=—
   before: 渲染已修：SQL 现在用模型 metrics[0].filter 渲 WHERE（firstMetricFilter，CodegenSql.java:5659）。
   after : (staged to project/episodic tier) volatile-file-line

[demo-10] REJECT  kind=fact  origin=owner  expires=—  supersedes=—
   before: 授权你帮我推送代码到 master。
   after : (rejected) transactional
```

## Open questions (for maintainers)

- Should an `agent`-origin rule be staged until a user confirms it, or accepted
  as today?
- Is the incident-ID pattern `S<digits>` too broad for non-project text?
- Should the admission gate live in the host write path only, or also in the
  `reviewSystem` prompt as a defence-in-depth rule?
