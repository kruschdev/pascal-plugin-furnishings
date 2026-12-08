/**
 * USGS 3DEP LiDAR Canopy Normalization, Allometric Crown Recovery & Landscape Staging Planner.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `node:*`, `@pascal-app/*`, or `next` imports.
 */

import { FEET_TO_METERS, METERS_TO_FEET, round2, round3 } from './types'

export const LIDAR_BIOMES = [
  'socal-coastal',
  'socal-hillside',
  'carolina-piedmont',
  'mountain-conifer',
  'temperate-suburban',
] as const

export type LidarBiome = (typeof LIDAR_BIOMES)[number]

export type UsgsLidarTreeRaw = {
  readonly id?: string
  readonly xM: number
  readonly zM: number
  readonly heightM: number
  readonly heightFt?: number
  readonly crownDiameterM?: number
  readonly crownDiameterFt?: number
  readonly insideParcel?: boolean
  readonly zone?: string
  readonly groundElevM?: number
}

export type UsgsLidarPayloadLike = {
  readonly trees?: readonly UsgsLidarTreeRaw[]
  readonly source?: {
    readonly sceneAlignment?: {
      readonly sceneDatumElevM?: number
    }
  }
  readonly groundDtmStats?: {
    readonly sceneDatumElevM?: number
    readonly housePadElevM?: number
  }
}

export type NormalizedLidarTree = {
  readonly id: string
  readonly xM: number
  readonly zM: number
  readonly baseYM: number
  readonly heightM: number
  readonly heightFt: number
  readonly crownDiameterM: number
  readonly crownRadiusM: number
  readonly crownWasEstimated: boolean
  readonly insideParcel: boolean
  readonly zone: string
  readonly plantKind: string
  readonly species: string
  readonly seed: number
  readonly isExistingCanopy: true
}

export type NormalizeLidarTreesOptions = {
  readonly biome?: LidarBiome
  readonly sampleElevationY?: (x: number, z: number) => number
  readonly minHeightM?: number
  readonly maxHeightM?: number
}

export type PlanLidarLandscapingInput = {
  readonly lidarPayload: unknown
  readonly parcelPolygon: readonly [number, number][]
  readonly buildingFootprints?: readonly (readonly [number, number][])[]
  readonly biome?: LidarBiome
  readonly sampleElevationY?: (x: number, z: number) => number
  readonly maxOnLotTrees?: number
  readonly maxContextTrees?: number
}

export type PlanLidarLandscapingResult = {
  readonly onLotTrees: NormalizedLidarTree[]
  readonly contextTrees: NormalizedLidarTree[]
  readonly summary: {
    readonly onLotCount: number
    readonly contextCount: number
    readonly tallestOnLotFt: number
    readonly estimatedCrownCount: number
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0 || 1
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function deriveDeterministicSeed(id: string | undefined, xM: number, zM: number, heightM: number): number {
  let h = 2166136261 >>> 0
  const key = `${id ?? ''}:${Math.round(xM * 100)}:${Math.round(zM * 100)}:${Math.round(heightM * 100)}`
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return (h % 999999) + 1
}

/**
 * Estimates realistic crown diameter (meters) via biome-calibrated dendrometric allometry
 * when sparse legacy USGS LAZ tiles hit the ~1.5m CHM watershed floor on tall trees.
 */
export function estimateAllometricCrownDiameterM(
  heightM: number,
  biome: LidarBiome = 'temperate-suburban',
  seed = 42,
): number {
  const safeH = isFiniteNumber(heightM) ? clamp(heightM, 1.5, 45) : 8.0
  const safeSeed = isFiniteNumber(seed) ? Math.trunc(Math.abs(seed)) || 42 : 42
  const jitter = 0.9 + mulberry32(safeSeed)() * 0.2 // ±10% organic variance

  let baseRatio = 0.56
  switch (biome) {
    case 'mountain-conifer':
      // Narrow spire / subalpine conifers (crown ~28-36% of height)
      baseRatio = safeH > 18 ? 0.29 : 0.34
      break
    case 'socal-coastal':
      // Mix of palms, Monterey cypress, coastal oaks & eucalyptus
      baseRatio = safeH > 16 ? 0.38 : 0.48
      break
    case 'socal-hillside':
      // Coast live oak, sycamore, Italian cypress & Mediterranean ornamentals
      baseRatio = safeH > 14 ? 0.52 : 0.56
      break
    case 'carolina-piedmont':
      // Tall loblolly pines + wide willow/red oaks & tulip poplars
      baseRatio = safeH > 20 ? 0.46 : 0.55
      break
    case 'temperate-suburban':
    default:
      // Classic deciduous shade canopy (crown ~50-62% of height, tapering slightly at extreme heights)
      baseRatio = safeH > 20 ? 0.5 : 0.58
      break
  }

  // Sub-linear power curve keeps 30m trees from inflating to unrealistic >22m widths
  const rawDiameter = Math.pow(safeH, 0.9) * baseRatio * 1.24 * jitter
  return round2(clamp(rawDiameter, 1.6, Math.min(24.0, safeH * 0.88)))
}

/**
 * Infers botanical catalog `plantKind` and scientific/common `species` from height, crown aspect ratio,
 * biome, and deterministic seed. Strictly maps onto existing procedural catalog tree kinds.
 */
export function inferLidarTreeSpecies(
  heightM: number,
  crownDiameterM: number,
  biome: LidarBiome = 'temperate-suburban',
  seed = 42,
): { plantKind: string; species: string } {
  const h = isFiniteNumber(heightM) ? clamp(heightM, 1.0, 45.0) : 8.0
  const d = isFiniteNumber(crownDiameterM) ? clamp(crownDiameterM, 0.5, 30.0) : 4.5
  const safeSeed = isFiniteNumber(seed) ? Math.trunc(Math.abs(seed)) || 42 : 42
  const roll = mulberry32(safeSeed)()
  const aspect = d / Math.max(1.0, h)

  // 1. Very slender columnar profile (e.g., Italian Cypress, Arborvitae, Incense Cedar)
  if (aspect <= 0.26 && h >= 4.5) {
    if (biome === 'mountain-conifer') {
      return {
        plantKind: 'tree-cypress-columnar',
        species: 'Calocedrus decurrens (Incense Cedar)',
      }
    }
    return {
      plantKind: 'tree-cypress-columnar',
      species: 'Cupressus sempervirens (Italian Cypress)',
    }
  }

  // 2. SoCal palm signature: tall slender crown on coastal/hillside parcels
  if ((biome === 'socal-coastal' || biome === 'socal-hillside') && h >= 8.5 && aspect <= 0.38) {
    if (biome === 'socal-coastal' || roll < 0.65) {
      return {
        plantKind: 'tree-palm-fan',
        species: 'Washingtonia robusta (Mexican Fan Palm)',
      }
    }
  }

  // 3. Small / understory ornamental trees (< 7.2m)
  if (h < 7.2) {
    if (biome === 'socal-coastal' || biome === 'socal-hillside') {
      return roll < 0.72
        ? { plantKind: 'tree-olive-ornamental', species: 'Olea europaea (Fruitless Olive)' }
        : { plantKind: 'tree-maple-japanese', species: 'Acer palmatum (Japanese Maple)' }
    }
    if (biome === 'mountain-conifer') {
      return { plantKind: 'tree-pine-evergreen', species: 'Pinus contorta (Shore / Lodgepole Pine)' }
    }
    return roll < 0.65
      ? { plantKind: 'tree-maple-japanese', species: 'Acer palmatum (Japanese Maple)' }
      : { plantKind: 'tree-olive-ornamental', species: 'Olea europaea (Ornamental Olive)' }
  }

  // 4. Mountain conifer biome dominance
  if (biome === 'mountain-conifer') {
    if (aspect > 0.58 && roll > 0.75) {
      return { plantKind: 'tree-oak-deciduous', species: 'Populus tremuloides (Quaking Aspen)' }
    }
    return { plantKind: 'tree-pine-evergreen', species: 'Pinus ponderosa (Ponderosa Pine)' }
  }

  // 5. Carolina Piedmont tall loblolly pine vs deciduous hardwood canopy
  if (biome === 'carolina-piedmont') {
    if (aspect < 0.46 || (h >= 18 && roll < 0.55)) {
      return { plantKind: 'tree-pine-evergreen', species: 'Pinus taeda (Loblolly Pine)' }
    }
    return { plantKind: 'tree-oak-deciduous', species: 'Quercus phellos (Willow Oak)' }
  }

  // 6. SoCal Coastal & Hillside medium/tall canopy
  if (biome === 'socal-coastal' || biome === 'socal-hillside') {
    if (h < 10.5 && aspect >= 0.5 && roll < 0.45) {
      return { plantKind: 'tree-olive-ornamental', species: 'Olea europaea (Mature Specimen Olive)' }
    }
    if (aspect < 0.44) {
      return { plantKind: 'tree-pine-evergreen', species: 'Pinus Torreyana (Torrey / Aleppo Pine)' }
    }
    return { plantKind: 'tree-oak-deciduous', species: 'Quercus agrifolia (Coast Live Oak)' }
  }

  // 7. Temperate Suburban general allometry
  if (aspect < 0.44 || (h >= 16 && roll < 0.35)) {
    return { plantKind: 'tree-pine-evergreen', species: 'Pinus strobus (Eastern White Pine)' }
  }

  return { plantKind: 'tree-oak-deciduous', species: 'Quercus rubra (Northern Red Oak)' }
}

function resolveDatumElevM(payload: UsgsLidarPayloadLike): number | undefined {
  const alignDatum = payload.source?.sceneAlignment?.sceneDatumElevM
  if (isFiniteNumber(alignDatum)) return alignDatum
  const statsDatum = payload.groundDtmStats?.sceneDatumElevM
  if (isFiniteNumber(statsDatum)) return statsDatum
  const padDatum = payload.groundDtmStats?.housePadElevM
  if (isFiniteNumber(padDatum)) return padDatum
  return undefined
}

/**
 * Normalizes raw USGS LiDAR tree detections into validated metric scene coordinates,
 * recovering sparse CHM crown floors, ground datum elevations, and biome-matched species.
 */
export function normalizeLidarTrees(
  payload: UsgsLidarPayloadLike,
  options?: NormalizeLidarTreesOptions,
): NormalizedLidarTree[] {
  if (!payload || !Array.isArray(payload.trees) || payload.trees.length === 0) {
    return []
  }

  const biome: LidarBiome = options?.biome ?? 'temperate-suburban'
  const minHeightM = isFiniteNumber(options?.minHeightM) ? Math.max(0.5, options.minHeightM) : 2.0
  const maxHeightM = isFiniteNumber(options?.maxHeightM) ? Math.min(45.0, Math.max(minHeightM, options.maxHeightM)) : 40.0
  const datumElevM = resolveDatumElevM(payload)
  const sampleElevationY = options?.sampleElevationY

  const normalized: NormalizedLidarTree[] = []
  const usedIds = new Set<string>()

  for (let idx = 0; idx < payload.trees.length; idx++) {
    const raw = payload.trees[idx]
    if (!raw || typeof raw !== 'object') continue
    if (!isFiniteNumber(raw.xM) || !isFiniteNumber(raw.zM)) continue

    const rawHeightM = isFiniteNumber(raw.heightM) && raw.heightM > 0
      ? raw.heightM
      : isFiniteNumber(raw.heightFt) && raw.heightFt > 0
        ? raw.heightFt * FEET_TO_METERS
        : NaN

    if (!Number.isFinite(rawHeightM) || rawHeightM < minHeightM) continue

    const heightM = round2(clamp(rawHeightM, minHeightM, maxHeightM))
    const heightFt = round2(heightM * METERS_TO_FEET)

    const rawBaseId = typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id.trim() : `lidar-tree-${idx + 1}`
    let baseId = rawBaseId
    let suffix = idx + 1
    while (usedIds.has(baseId)) {
      baseId = `${rawBaseId}-${suffix}`
      suffix++
    }
    usedIds.add(baseId)

    const seed = deriveDeterministicSeed(baseId, raw.xM, raw.zM, heightM)

    const rawCrownM = isFiniteNumber(raw.crownDiameterM) && raw.crownDiameterM > 0
      ? raw.crownDiameterM
      : isFiniteNumber(raw.crownDiameterFt) && raw.crownDiameterFt > 0
        ? raw.crownDiameterFt * FEET_TO_METERS
        : 0

    // Sparse legacy LAZ tiles frequently clamp crown diameter at the 1.5m CHM floor even on 15-30m trees
    const hitSparseChmFloor = heightM >= 6.0 && rawCrownM <= 1.65
    const missingCrown = rawCrownM <= 0.24

    let crownWasEstimated = false
    let crownDiameterM: number
    if (missingCrown || hitSparseChmFloor) {
      crownDiameterM = estimateAllometricCrownDiameterM(heightM, biome, seed)
      crownWasEstimated = true
    } else {
      crownDiameterM = round2(clamp(rawCrownM, 0.6, 30.0))
    }

    const crownRadiusM = round3(clamp(crownDiameterM * 0.5, 0.3, 15.0))

    let baseYM = 0
    const sampled = typeof sampleElevationY === 'function' ? sampleElevationY(raw.xM, raw.zM) : NaN
    if (isFiniteNumber(sampled)) {
      baseYM = round3(sampled)
    } else if (isFiniteNumber(raw.groundElevM) && isFiniteNumber(datumElevM)) {
      baseYM = round3(raw.groundElevM - datumElevM)
    }

    const { plantKind, species } = inferLidarTreeSpecies(heightM, crownDiameterM, biome, seed)
    const insideParcel = Boolean(raw.insideParcel)
    const zone = typeof raw.zone === 'string' && raw.zone.trim().length > 0
      ? raw.zone.trim()
      : insideParcel
        ? 'Yard'
        : 'Neighboring Canopy'

    normalized.push({
      id: baseId,
      xM: round3(raw.xM),
      zM: round3(raw.zM),
      baseYM,
      heightM,
      heightFt,
      crownDiameterM,
      crownRadiusM,
      crownWasEstimated,
      insideParcel,
      zone,
      plantKind,
      species,
      seed,
      isExistingCanopy: true,
    })
  }

  return normalized
}

/**
 * 2D point-in-polygon test (inclusive of boundary edges within 1mm tolerance).
 */
function pointInPolygon2D(px: number, pz: number, poly: readonly [number, number][]): boolean {
  if (!Array.isArray(poly) || poly.length < 3) return false
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!
    const [xj, zj] = poly[j]!
    if (!isFiniteNumber(xi) || !isFiniteNumber(zi) || !isFiniteNumber(xj) || !isFiniteNumber(zj)) continue

    if (distancePointToSegmentSq(px, pz, xi, zi, xj, zj) <= 1e-6) {
      return true
    }

    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function distancePointToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax
  const dz = bz - az
  const lenSq = dx * dx + dz * dz
  if (lenSq <= 1e-12) {
    const ex = px - ax
    const ez = pz - az
    return ex * ex + ez * ez
  }
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1)
  const cx = ax + t * dx
  const cz = az + t * dz
  const ox = px - cx
  const oz = pz - cz
  return ox * ox + oz * oz
}

function distancePointToPolygonEdges(px: number, pz: number, poly: readonly [number, number][]): number {
  if (!Array.isArray(poly) || poly.length < 2) return Infinity
  let minSq = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!
    const [xj, zj] = poly[j]!
    if (!isFiniteNumber(xi) || !isFiniteNumber(zi) || !isFiniteNumber(xj) || !isFiniteNumber(zj)) continue
    const dSq = distancePointToSegmentSq(px, pz, xi, zi, xj, zj)
    if (dSq < minSq) minSq = dSq
  }
  return Math.sqrt(minSq)
}

function isTrunkCollidingWithFootprints(
  xM: number,
  zM: number,
  footprints: readonly (readonly [number, number][])[] | undefined,
  clearanceM = 0.65,
): boolean {
  if (!footprints || footprints.length === 0) return false
  for (const fp of footprints) {
    if (!Array.isArray(fp) || fp.length < 3) continue
    if (pointInPolygon2D(xM, zM, fp)) return true
    if (clearanceM > 0 && distancePointToPolygonEdges(xM, zM, fp) < clearanceM) return true
  }
  return false
}

function extractUsgsPayload(raw: unknown): UsgsLidarPayloadLike | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (Array.isArray(obj.trees)) {
    return obj as unknown as UsgsLidarPayloadLike
  }
  // Support nested wrapper e.g. { lidar: { trees: [...] } } or { canopy: { trees: [...] } },
  // preserving sibling source / groundDtmStats metadata from the outer container as fallbacks.
  for (const key of ['lidar', 'canopy'] as const) {
    const sub = obj[key]
    if (sub && typeof sub === 'object' && Array.isArray((sub as Record<string, unknown>).trees)) {
      const subObj = sub as Record<string, unknown>
      const outerStats =
        obj.groundDtmStats && typeof obj.groundDtmStats === 'object'
          ? (obj.groundDtmStats as Record<string, unknown>)
          : null
      const innerStats =
        subObj.groundDtmStats && typeof subObj.groundDtmStats === 'object'
          ? (subObj.groundDtmStats as Record<string, unknown>)
          : null
      const mergedStats =
        outerStats && innerStats
          ? { ...outerStats, ...innerStats }
          : (innerStats ?? outerStats ?? undefined)
      return {
        ...(subObj as unknown as UsgsLidarPayloadLike),
        source: (subObj.source ?? obj.source) as UsgsLidarPayloadLike['source'],
        groundDtmStats: mergedStats as UsgsLidarPayloadLike['groundDtmStats'],
      }
    }
  }
  return null
}

/**
 * Spatial landscaping planner for USGS 3DEP LiDAR canopy payloads:
 * - Classifies trees against `parcelPolygon` (with fallback to `raw.insideParcel` if polygon omitted)
 * - Filters out false-positive LiDAR roof/chimney returns colliding with `buildingFootprints`
 * - Deduplicates sub-meter multi-peak returns, prioritizes tallest specimen canopy on-lot,
 *   and prioritizes closest/tallest perimeter context trees off-lot.
 */
export function planLidarLandscaping(input: PlanLidarLandscapingInput): PlanLidarLandscapingResult {
  const payload = extractUsgsPayload(input?.lidarPayload)
  if (!payload) {
    return {
      onLotTrees: [],
      contextTrees: [],
      summary: {
        onLotCount: 0,
        contextCount: 0,
        tallestOnLotFt: 0,
        estimatedCrownCount: 0,
      },
    }
  }

  const maxOnLot = isFiniteNumber(input.maxOnLotTrees) ? Math.max(0, Math.trunc(input.maxOnLotTrees)) : 48
  const maxContext = isFiniteNumber(input.maxContextTrees) ? Math.max(0, Math.trunc(input.maxContextTrees)) : 32
  const hasParcelPoly = Array.isArray(input.parcelPolygon) && input.parcelPolygon.length >= 3

  const normalized = normalizeLidarTrees(payload, {
    biome: input.biome,
    sampleElevationY: input.sampleElevationY,
  })

  // Sort tallest first so sub-meter duplicate CHM local maxima keep the dominant apex
  const byHeightDesc = [...normalized].sort((a, b) => b.heightM - a.heightM || a.id.localeCompare(b.id))
  const deduplicated: NormalizedLidarTree[] = []

  for (const candidate of byHeightDesc) {
    if (isTrunkCollidingWithFootprints(candidate.xM, candidate.zM, input.buildingFootprints, 0.65)) {
      continue
    }
    let tooClose = false
    for (const kept of deduplicated) {
      const minTrunkSpacingM = Math.max(
        1.1,
        Math.min(2.4, Math.max(candidate.crownRadiusM, kept.crownRadiusM) * 0.35),
      )
      const dx = candidate.xM - kept.xM
      const dz = candidate.zM - kept.zM
      if (dx * dx + dz * dz < minTrunkSpacingM * minTrunkSpacingM) {
        tooClose = true
        break
      }
    }
    if (!tooClose) {
      deduplicated.push(candidate)
    }
  }

  const onLotCandidates: NormalizedLidarTree[] = []
  const contextCandidates: Array<{ tree: NormalizedLidarTree; score: number }> = []

  for (const tree of deduplicated) {
    const inside = hasParcelPoly ? pointInPolygon2D(tree.xM, tree.zM, input.parcelPolygon) : tree.insideParcel
    const updatedTree: NormalizedLidarTree =
      inside === tree.insideParcel
        ? tree
        : {
            ...tree,
            insideParcel: inside,
            zone: inside ? (tree.zone === 'Neighboring Canopy' ? 'Yard' : tree.zone) : 'Neighboring Canopy',
          }

    if (inside) {
      onLotCandidates.push(updatedTree)
    } else {
      const distToParcel = hasParcelPoly
        ? distancePointToPolygonEdges(updatedTree.xM, updatedTree.zM, input.parcelPolygon)
        : Math.hypot(updatedTree.xM, updatedTree.zM)
      // Favor prominent tall trees close to the parcel boundary for realistic skyline framing
      const score = updatedTree.heightM * 1.4 - distToParcel * 0.65
      contextCandidates.push({ tree: updatedTree, score })
    }
  }

  onLotCandidates.sort((a, b) => b.heightM - a.heightM || a.id.localeCompare(b.id))
  contextCandidates.sort((a, b) => b.score - a.score || b.tree.heightM - a.tree.heightM || a.tree.id.localeCompare(b.tree.id))

  const onLotTrees = onLotCandidates.slice(0, maxOnLot)
  const contextTrees = contextCandidates.slice(0, maxContext).map((entry) => entry.tree)

  let tallestOnLotFt = 0
  for (const t of onLotTrees) {
    if (t.heightFt > tallestOnLotFt) tallestOnLotFt = t.heightFt
  }

  let estimatedCrownCount = 0
  for (const t of onLotTrees) {
    if (t.crownWasEstimated) estimatedCrownCount++
  }
  for (const t of contextTrees) {
    if (t.crownWasEstimated) estimatedCrownCount++
  }

  return {
    onLotTrees,
    contextTrees,
    summary: {
      onLotCount: onLotTrees.length,
      contextCount: contextTrees.length,
      tallestOnLotFt: round2(tallestOnLotFt),
      estimatedCrownCount,
    },
  }
}
