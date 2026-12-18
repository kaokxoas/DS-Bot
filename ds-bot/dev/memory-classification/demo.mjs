#!/usr/bin/env node
// Demo for issue #4127: run classification + admission gate over a sample of
// de-identified team-memory entries and print a before/after report.
//
//   node dev/memory-classification/demo.mjs [sample-entries.json] [--today YYYY-MM-DD]

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classify } from './admission.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const todayFlag = args.indexOf('--today')
const today = todayFlag >= 0 ? args[todayFlag + 1] : new Date().toISOString().slice(0, 10)
const samplePath = args.find(a => !a.startsWith('--') && a !== today) ?? join(here, 'sample-entries.json')

const sample = JSON.parse(readFileSync(samplePath, 'utf8'))
const results = sample.map(item => ({ id: item.id, ...classify({ ...item, today }) }))

const counts = { accept: 0, stage: 0, reject: 0 }
for (const r of results) counts[r.decision] += 1

console.log(`# memory classification demo — today=${today} entries=${results.length}`)
console.log(`# accept=${counts.accept} stage=${counts.stage} reject=${counts.reject}\n`)
for (const r of results) {
  console.log(`[${r.id}] ${r.decision.toUpperCase()}  kind=${r.kind}  origin=${r.origin}  expires=${r.expires ?? '—'}  supersedes=${r.supersedes ?? '—'}`)
  console.log(`   before: ${r.text}`)
  if (r.decision === 'accept') {
    console.log(`   after : ${r.text}`)
  } else if (r.decision === 'stage') {
    console.log(`   after : (staged to project/episodic tier) ${r.reasons.join(', ')}`)
  } else {
    console.log(`   after : (rejected) ${r.reasons.join(', ')}`)
  }
  console.log('')
}
