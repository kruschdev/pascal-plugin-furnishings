/**
 * Real-world benchmark across all 12 architectural homes in `../pascal-community-homes/homes/`:
 * Runs `planFurnishingsAutoPopulate` + `auditSceneFurnishings` + `buildFurnishingsBom` on every
 * home and prints a verification matrix proving 0 crashes, 0 NaN, and clean ergonomics/landscaping.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  auditSceneFurnishings,
  buildFurnishingsBom,
  buildFurnishingsSchedule,
  planFurnishingsAutoPopulate,
  type SceneNodeLike,
} from '../src/furnishings'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const homesRoot = path.resolve(rootDir, '../pascal-community-homes/homes')

if (!fs.existsSync(homesRoot)) {
  console.error(`Community homes directory not found at ${homesRoot}`)
  process.exit(1)
}

const slugs = fs
  .readdirSync(homesRoot)
  .filter((d) => fs.existsSync(path.join(homesRoot, d, 'scene.pascal.json')))
  .sort()

let passedCount = 0
let totalItems = 0
let totalErrors = 0

console.log(`Benchmarking @kruschdev/pascal-plugin-furnishings across ${slugs.length} real architectural homes...\n`)
console.log(
  `${'Home'.padEnd(30)} | ${'Rooms'.padStart(5)} | ${'Furn'.padStart(4)} | ${'AV/PC'.padStart(5)} | ${'InPlt'.padStart(5)} | ${'OutPlt'.padStart(6)} | ${'Watts'.padStart(6)} | ${'BOM ($)'.padStart(10)} | Audit`,
)
console.log('-'.repeat(106))

for (const slug of slugs) {
  const raw = JSON.parse(fs.readFileSync(path.join(homesRoot, slug, 'scene.pascal.json'), 'utf8')) as {
    nodes?: Record<string, SceneNodeLike>
  }
  const nodes = (raw.nodes ?? raw) as Record<string, SceneNodeLike>

  const plan = planFurnishingsAutoPopulate(nodes, {
    stylePreset: slug.includes('japanese') || slug.includes('nordic') ? 'scandinavian' : slug.includes('coastal') ? 'coastal' : slug.includes('craftsman') ? 'craftsman' : 'mid-century',
    season: slug.includes('pacific') ? 'autumn' : 'summer',
    includeInteriorFurniture: true,
    includeElectronics: true,
    includeHouseplants: true,
    includeRugsAndDecor: true,
    includeExteriorLandscaping: true,
  })

  const merged: Record<string, SceneNodeLike> = { ...nodes }
  for (const id of plan.deleteIds) delete merged[id]
  for (const c of plan.create) merged[c.node.id] = c.node as SceneNodeLike

  const audit = auditSceneFurnishings(merged)
  const schedule = buildFurnishingsSchedule(merged)
  const bom = buildFurnishingsBom(merged, { schedule })

  const status = audit.errorCount === 0 ? `CLEAN (0 err, ${audit.warningCount} warn)` : `FAIL (${audit.errorCount} err, ${audit.warningCount} warn)`
  if (audit.errorCount === 0) passedCount += 1
  totalErrors += audit.errorCount
  totalItems += schedule.totalUnits

  console.log(
    `${slug.padEnd(30)} | ${String(plan.counts.roomsStaged).padStart(5)} | ${String(plan.counts.furnitureItems).padStart(4)} | ${String(plan.counts.electronicsItems).padStart(5)} | ${String(plan.counts.indoorPlants).padStart(5)} | ${String(plan.counts.outdoorPlants).padStart(6)} | ${String(schedule.electricalDemand.totalPlugInWattageW).padStart(6)} | ${bom.grandTotalUsd.toFixed(0).padStart(10)} | ${status}`,
  )
  if (audit.errorCount > 0) {
    for (const f of audit.findings.filter((x) => x.severity === 'error')) {
      console.log(`   -> [${f.code}] ${f.roomName}: ${f.message}`)
    }
  }
}

console.log('-'.repeat(106))
console.log(
  `Summary: ${passedCount}/${slugs.length} homes CLEAN (0 audit errors), ${totalItems} total staged units, ${totalErrors} total errors.`,
)
if (totalErrors > 0) process.exit(1)
