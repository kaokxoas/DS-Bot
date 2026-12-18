// Standalone prototype for issue #4127: classify memory entries and stage
// volatile repo details before they reach the curated team memory.
//
// Pure functions only; nothing here writes to disk or touches the host.
// The host integration (write admission gate, panel badges, reviewSystem
// policy) is described in docs/plans/2026-12-17-memory-classification.md.

export const KINDS = ['user', 'rule', 'fact', 'decision', 'pointer', 'incident']
export const ORIGINS = ['owner', 'agent', 'untrusted', 'system']

const DAY = /^\d{4}-\d{2}-\d{2}$/

// Volatile repo details go stale as the code moves; they belong in project
// docs (or a project-scoped/episodic tier), not the curated team core.
export const VOLATILE_PATTERNS = [
  { id: 'file-line', re: /[\w./\\-]+\.(?:java|kt|js|mjs|cjs|ts|tsx|py|go|rs|cs|cpp|c|h|sql|yml|yaml|json|md):\d+(?::\d+)?\b/i },
  { id: 'commit-sha', re: /\b(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/i },
  { id: 'incident-id', re: /\bS\d{1,3}\b/ },
  { id: 'absolute-path', re: /(?:[A-Za-z]:[\\/]|(?:^|\s)\/(?:home|Users|var|opt|etc|tmp|data)\/)/ },
]

const TRANSACTIONAL = /\b(?:authoriz\w*|approv\w*|go ahead and (?:push|delete|merge|publish))\b|授权|批准|允许你|帮我(?:改|推|删|发布|合并)/i
const INCIDENT = /(?:事故|复盘|故障|教训|incident|postmortem)/i
const POINTER = /(?:\[\[|https?:\/\/|wiki)/i
const USER = /(?:用户|偏好|习惯|喜欢|不喜欢|零基础)/i
const RULE = /(?:团队规则|规则|必须|不许|不得|禁止|不要|一律|只能|绝不|永不|务必|must not|never|do not|don't)/i
const DECISION = /(?:口径|决定|定案|定了|方向|约定)/i

export function isTransactional(text) {
  return TRANSACTIONAL.test(String(text ?? ''))
}

export function inferKind(text) {
  const t = String(text ?? '')
  if (INCIDENT.test(t)) return 'incident'
  if (POINTER.test(t)) return 'pointer'
  if (USER.test(t)) return 'user'
  if (RULE.test(t)) return 'rule'
  if (DECISION.test(t)) return 'decision'
  return 'fact'
}

// origin is structured input, never parsed from prose; missing/unknown is
// conservative (untrusted), never owner.
export function normalizeOrigin(origin) {
  return ORIGINS.includes(origin) ? origin : 'untrusted'
}

export function classify(input = {}) {
  const text = String(input.text ?? '').trim()
  const meta = input.meta ?? {}
  const today = input.today ?? new Date().toISOString().slice(0, 10)
  const reasons = []

  const hasOrigin = ORIGINS.includes(input.origin)
  const origin = normalizeOrigin(input.origin)
  if (!hasOrigin) reasons.push('origin-missing')

  const kind = KINDS.includes(input.kind) ? input.kind : inferKind(text)

  const until = DAY.test(String(meta.until ?? '')) ? meta.until : undefined
  const expired = Boolean(until && until < today)
  const supersedes = typeof meta.supersedes === 'string' && meta.supersedes.trim() !== '' ? meta.supersedes.trim() : null

  const hits = VOLATILE_PATTERNS.filter(p => p.re.test(text)).map(p => p.id)
  // Documented escape hatch: a pointer entry may name a wiki page/file, but
  // still may not carry line refs or absolute paths.
  const pointerLink = kind === 'pointer' && /(?:\[\[[^\]]+\]\]|https?:\/\/)/i.test(text)
  const volatile = pointerLink ? hits.filter(h => h !== 'file-line' && h !== 'absolute-path') : hits

  let decision = 'accept'
  if (isTransactional(text)) {
    decision = 'reject'
    reasons.push('transactional')
  } else if (expired) {
    decision = 'stage'
    reasons.push('expired')
  } else if (origin === 'untrusted' || origin === 'system') {
    decision = 'stage'
    reasons.push(`origin-${origin}`)
  } else if (volatile.length > 0) {
    decision = 'stage'
    reasons.push(...volatile.map(h => `volatile-${h}`))
  }

  return {
    text,
    kind,
    origin,
    expires: until ?? null,
    supersedes,
    decision,
    reasons,
    volatile: hits,
    expired,
  }
}
