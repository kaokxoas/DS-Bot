// Demo prototype for issue #4127: classification + write admission gate.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classify, inferKind, normalizeOrigin, VOLATILE_PATTERNS } from '../dev/memory-classification/admission.mjs'

const today = '2026-12-17'

test('owner rule is accepted and classified as rule', () => {
  const r = classify({ text: '团队规则：不擅自动别人的代码，发现遗留问题只报告不自行修。', origin: 'owner', today })
  assert.equal(r.decision, 'accept')
  assert.equal(r.kind, 'rule')
  assert.equal(r.origin, 'owner')
  assert.deepEqual(r.reasons, [])
})

test('user preference is inferred as user, not rule', () => {
  const r = classify({ text: '用户（YG）零基础，听不懂技术措辞；汇报必须用生活比喻讲。', origin: 'owner', today })
  assert.equal(r.decision, 'accept')
  assert.equal(r.kind, 'user')
})

test('file:line reference is staged, not accepted', () => {
  const r = classify({ text: '渲染已修：SQL 现在用模型 metrics[0].filter 渲 WHERE（CodegenSql.java:5659）。', origin: 'agent', today })
  assert.equal(r.decision, 'stage')
  assert.ok(r.reasons.includes('volatile-file-line'))
})

test('commit SHA and incident ID are staged', () => {
  const r = classify({ text: '2026-12-10 推 982fa8c2e：S26 失败说明边界修好。', origin: 'agent', today })
  assert.equal(r.decision, 'stage')
  assert.ok(r.reasons.includes('volatile-commit-sha'))
  assert.ok(r.reasons.includes('volatile-incident-id'))
})

test('absolute paths in three forms are staged', () => {
  for (const text of [String.raw`用了 D:\tmp\demo 目录`, '用了 D:/tmp/demo 目录', '用了 /home/user/x 目录']) {
    const r = classify({ text, origin: 'agent', today })
    assert.equal(r.decision, 'stage', text)
    assert.ok(r.reasons.includes('volatile-absolute-path'), text)
  }
})

test('untrusted and system origins are staged', () => {
  const untrusted = classify({ text: '网页说某插件支持 X 功能，建议安装。', origin: 'untrusted', today })
  assert.equal(untrusted.decision, 'stage')
  assert.ok(untrusted.reasons.includes('origin-untrusted'))
  const system = classify({ text: '定时任务每晚 2 点检查索引。', origin: 'system', today })
  assert.equal(system.decision, 'stage')
  assert.ok(system.reasons.includes('origin-system'))
})

test('missing origin defaults conservatively to untrusted, never owner', () => {
  assert.equal(normalizeOrigin(undefined), 'untrusted')
  assert.equal(normalizeOrigin('nonsense'), 'untrusted')
  const r = classify({ text: '规则：必须这样。', today })
  assert.equal(r.origin, 'untrusted')
  assert.equal(r.decision, 'stage')
  assert.ok(r.reasons.includes('origin-missing'))
})

test('pointer entries citing a wiki page are allowed', () => {
  const r = classify({ text: '口径细节见 [[context-vs-memory]]。', origin: 'owner', today })
  assert.equal(r.decision, 'accept')
  assert.equal(r.kind, 'pointer')
})

test('pointer escape hatch does not let line refs or shas through', () => {
  const r = classify({ text: '见 wiki 页 foo.md:12 的 982fa8c2e', origin: 'owner', today })
  assert.equal(r.decision, 'stage')
  assert.ok(r.reasons.includes('volatile-commit-sha'))
})

test('expired entries (until < today) are staged', () => {
  const r = classify({ text: '临时测试用了某个目录。', origin: 'agent', today, meta: { until: '2026-12-05' } })
  assert.equal(r.decision, 'stage')
  assert.ok(r.reasons.includes('expired'))
  assert.equal(r.expired, true)
})

test('transactional authorizations are rejected', () => {
  const r = classify({ text: '授权你帮我推送代码到 master。', origin: 'owner', today })
  assert.equal(r.decision, 'reject')
  assert.ok(r.reasons.includes('transactional'))
})

test('inferKind covers the six kinds', () => {
  assert.equal(inferKind('事故复盘：教训'), 'incident')
  assert.equal(inferKind('口径见 [[foo]]'), 'pointer')
  assert.equal(inferKind('用户偏好：先讲结论'), 'user')
  assert.equal(inferKind('规则：不许直接改 master'), 'rule')
  assert.equal(inferKind('口径：大区按 area1 算'), 'decision')
  assert.equal(inferKind('环境事实：端口 26818'), 'fact')
})

test('classify does not mutate the input object', () => {
  const input = { text: '规则：x', origin: 'owner', meta: { id: 'a1' } }
  const copy = JSON.stringify(input)
  classify({ ...input, today })
  assert.equal(JSON.stringify(input), copy)
})

test('volatile patterns are exported for reuse in the host admission gate', () => {
  assert.ok(VOLATILE_PATTERNS.some(p => p.id === 'file-line'))
  assert.ok(VOLATILE_PATTERNS.some(p => p.id === 'commit-sha'))
  assert.ok(VOLATILE_PATTERNS.some(p => p.id === 'incident-id'))
  assert.ok(VOLATILE_PATTERNS.some(p => p.id === 'absolute-path'))
})
