#!/usr/bin/env node
/**
 * Progress counter for docs/project-roadmap/FEATURE_STATUS_MATRIX.md
 *
 * Prints requirement counts by status and priority. Deferred product families
 * (section 6) are excluded because they are out of scope, not incomplete.
 *
 * Usage: node scripts/progress-report.mjs
 */

import { readFileSync } from 'node:fs'

const MATRIX = 'docs/project-roadmap/FEATURE_STATUS_MATRIX.md'
const STATUSES = ['A', 'B', 'C', 'D']
const DEFERRED_SECTION = /^\d+\.\s+Deliberately deferred/i

/** Rows look like: | Name | Status | Evidence | Priority | Next work | */
function parseRows(markdown) {
  const rows = []
  let section = ''
  for (const line of markdown.split(/\r?\n/)) {
    if (/^##\s+/.test(line)) {
      section = line.replace(/^##\s+/, '').trim()
      continue
    }
    if (!line.startsWith('|')) continue
    const cells = line.split('|').map((cell) => cell.trim())
    const [, name, status, evidence, priority, next] = cells
    if (!STATUSES.includes(status)) continue
    rows.push({ section, name, status, evidence, priority, next })
  }
  return rows
}

function countBy(rows, key) {
  const counts = Object.create(null)
  for (const row of rows) counts[row[key]] = (counts[row[key]] ?? 0) + 1
  return counts
}

function summary(label, rows) {
  const counts = countBy(rows, 'status')
  const cells = STATUSES.map((status) => `${status}=${counts[status] ?? 0}`)
  console.log(`${label.padEnd(42)} total=${String(rows.length).padStart(3)}  ${cells.join('  ')}`)
}

const markdown = readFileSync(MATRIX, 'utf8')
const all = parseRows(markdown)
if (all.length === 0) {
  console.error(`No requirement rows found in ${MATRIX}. Did the table format change?`)
  process.exit(1)
}

const inScope = all.filter((row) => !DEFERRED_SECTION.test(row.section))
const launch = inScope.filter((row) => row.priority.startsWith('L'))
const deferred = all.filter((row) => DEFERRED_SECTION.test(row.section))

console.log(`Progress snapshot — ${MATRIX}\n`)
summary('In scope (sections 1-5)', inScope)
summary('Launch-essential (L...)', launch)
summary('Deferred (excluded, section 6)', deferred)

console.log('\nBy area:')
for (const section of [...new Set(inScope.map((row) => row.section))]) {
  summary(`  ${section}`, inScope.filter((row) => row.section === section))
}

console.log('\nLaunch-essential gaps still absent (D):')
const gaps = launch.filter((row) => row.status === 'D')
if (gaps.length === 0) console.log('  none')
for (const gap of gaps) {
  console.log(`  - [${gap.section.split('.')[0]}] ${gap.name} (${gap.priority})`)
}

console.log(
  `\n${launch.length - gaps.length}/${launch.length} launch-essential requirements have some implementation; ` +
    'none of this replaces live/device acceptance.',
)
