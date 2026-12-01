/**
 * Spatial Grounding, Right-Handed Interior Wall Elevation Projection, Camera-Relative
 * Render Prompt Compiler & 4-of-7 Structural Staging Axes Diversity Gate
 * (`src/furnishings/spatial-grounding.ts`).
 *
 * Adapted from harvested Roomsmith spatial-grounding & structural-diversity bricks and
 * aligned 1:1 with Pascal's 3D `(X, Y, Z)` scene conventions:
 * - Scene `+X` is East/right, `+Y` is vertical elevation up (`>= 0`), and `+Z` is South
 *   (`-Z` is North/up on 2D floor plans).
 * - Mapping scene `(x, z)` -> planar right-handed `[px, py] = [x, -z]` places `+px` East/right
 *   and `+py` North/forward so interior viewer elevation offsets (`interiorLeftOffsetM`) and
 *   camera-relative wall buckets (`LEFT`, `AHEAD`, `RIGHT`, `BEHIND`) share identical right-handed
 *   chirality with zero mirror inversion.
 *
 * Pure framework-free TypeScript (`./furnishings` purity gate):
 * zero `three`, `react`, `react-dom`, `@pascal-app/*`, `next`, `node:*`, `bun:*`, or `@krusch/toolkit` imports.
 */

import { extractNodeYawRad } from '@kruschdev/pascal-mep-kernel'
import {
  distancePointToSegment2D,
  pointInPolygon2D,
  resolveNodeLevelId,
} from '@kruschdev/pascal-mep-kernel/anatomy'
import { deriveDisplayDimensionsM, getFurnishingSpec } from './catalog'
import {
  type FurnishingRoomAnalysis,
  type FurnishingWallAnalysis,
  extractBuildingFurnishingsAnatomy,
} from './geometry'
import {
  BUDGET_TIERS,
  type BudgetTier,
  PLANT_MATURITY_SCALE,
  type PlantMaturity,
  type SceneNodeLike,
  type Vec2,
  round3,
} from './types'

export const FURNISHING_SPATIAL_GROUNDING_DEFAULTS = Object.freeze({
  minWallRunM: 0.05,
  wallProximityTolM: 0.12,
  tightRoomThresholdM: 4.0,
} as const)

export const DEFAULT_STAGING_DESIGN_AXES = Object.freeze([
  'plan',
  'ceiling',
  'floor',
  'seating',
  'storage',
  'lighting',
  'programme',
] as const)

export type StagingDesignAxis = (typeof DEFAULT_STAGING_DESIGN_AXES)[number]

export type ProjectRoomWallElevationsOptions = {
  readonly levelId?: string | null
  readonly minWallRunM?: number
  readonly wallProximityTolM?: number
  readonly excludeFloorCoverings?: boolean
}

export type RoomWallOpeningElevation = {
  readonly kind: 'door' | 'window'
  readonly startU: number
  readonly endU: number
  readonly widthM: number
  readonly interiorLeftOffsetM: number
  readonly interiorRightOffsetM: number
}

export type RoomWallElevationItem = {
  readonly nodeId: string
  readonly nodeType: 'furnishings:item' | 'furnishings:electronics' | 'furnishings:plant'
  readonly kind: string
  readonly label: string
  readonly wallId: string
  readonly wallUStartM: number
  readonly runM: number
  readonly centerPerpM: number
  readonly interiorLeftOffsetM: number
  readonly interiorRightOffsetM: number
  readonly elevationM: number
  readonly heightM: number
  readonly widthM: number
  readonly depthM: number
}

export type RoomWallElevationSummary = {
  readonly wallId: string
  readonly name: string
  readonly startXz: Vec2
  readonly endXz: Vec2
  readonly startPlan: Vec2
  readonly endPlan: Vec2
  readonly lengthM: number
  readonly heightM: number
  readonly thicknessM: number
  readonly tangentPlan: Vec2
  readonly inwardPlan: Vec2
  readonly inwardPlanX: number
  readonly inwardPlanY: number
  readonly isExterior: boolean
  readonly openingIntervals: readonly RoomWallOpeningElevation[]
  readonly items: readonly RoomWallElevationItem[]
}

export type RoomWallElevationProjectionResult = {
  readonly room: FurnishingRoomAnalysis
  readonly roomId: string
  readonly roomName: string
  readonly walls: readonly RoomWallElevationSummary[]
  readonly attributions: readonly RoomWallElevationItem[]
  readonly unattributedNodeIds: readonly string[]
}

export type RoomCameraViewInput = {
  readonly id: string
  readonly fromXz: Vec2
  readonly lookAtXz: Vec2
  readonly camera?: string
  readonly scene?: string
}

export type CompileRoomRenderPromptOptions = {
  readonly levelId?: string | null
  readonly tightRoomThresholdM?: number
  readonly mustAppear?: readonly string[]
  readonly shellNotes?: readonly string[]
  readonly includeStagedItemsInMustAppear?: boolean
}

export type RoomCameraWallSides = {
  readonly LEFT: readonly string[]
  readonly AHEAD: readonly string[]
  readonly RIGHT: readonly string[]
  readonly BEHIND: readonly string[]
}

export type RoomRenderPromptResult = {
  readonly viewId: string
  readonly roomId: string
  readonly roomName: string
  readonly prompt: string
  readonly shellBlock: string
  readonly solidClause: string
  readonly scaleBlock: string
  readonly orientationBlock: string
  readonly mustAppearBlock: string
  readonly sides: RoomCameraWallSides
  readonly solidWallIds: readonly string[]
  readonly visibleWindowWalls: readonly string[]
  readonly isTightRoom: boolean
  readonly sceneConflicts: readonly string[]
}

export type StagingDirectionCandidate = {
  readonly id: string
  readonly name?: string
  readonly budgetTier?: BudgetTier
  readonly axes: Readonly<Record<string, string>>
}

export type EvaluateStagingDirectionsOptions = {
  readonly axes?: readonly string[]
  readonly minDifferingAxes?: number
  readonly similarityThreshold?: number
  readonly requiredBudgetTiers?: readonly BudgetTier[]
}

export type StagingDirectionPairResult = {
  readonly a: string
  readonly b: string
  readonly differingAxes: readonly string[]
  readonly sharedAxes: readonly string[]
  readonly diffCount: number
  readonly distinct: boolean
}

export type StagingDirectionNearDuplicate = {
  readonly a: string
  readonly b: string
  readonly diffCount: number
  readonly sharedAxes: readonly string[]
}

export type StagingDirectionMissingAxis = {
  readonly id: string
  readonly axis: string
}

export type StagingDirectionsDiversityResult = {
  readonly valid: boolean
  readonly axes: readonly string[]
  readonly minDifferingAxes: number
  readonly candidateCount: number
  readonly pairResults: readonly StagingDirectionPairResult[]
  readonly nearDuplicates: readonly StagingDirectionNearDuplicate[]
  readonly missingAxes: readonly StagingDirectionMissingAxis[]
  readonly missingBudgetTiers: readonly BudgetTier[]
  readonly summary: string
}

const VALID_BUDGET_TIERS: ReadonlySet<string> = new Set<string>(BUDGET_TIERS)

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

function isStrictFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function assertStrictFiniteNumber(v: unknown, label: string): number {
  if (!isStrictFiniteNumber(v)) {
    throw new Error(`${label} must be a finite number.`)
  }
  return v
}

function parseStrictVec2(v: unknown, label: string): Vec2 {
  if (!Array.isArray(v) || v.length !== 2 || !isStrictFiniteNumber(v[0]) || !isStrictFiniteNumber(v[1])) {
    throw new Error(`${label} must be a [number, number] tuple of finite coordinates.`)
  }
  return [cleanZero(v[0]), cleanZero(v[1])]
}

function cleanZero(n: number): number {
  return n === 0 ? 0 : n
}

function round6(n: number): number {
  const r = Math.round(n * 1e6) / 1e6
  return r === 0 ? 0 : r
}

function safeNum(v: unknown, fallback = 0): number {
  return isStrictFiniteNumber(v) ? v : fallback
}

/**
 * Map Pascal 3D scene XZ `(x, z)` (`+X` East, `+Z` South) to planar right-handed `[px, py] = [x, -z]`
 * (`+px` East/right, `+py` North/up).
 */
function sceneXzToPlan(x: number, z: number): Vec2 {
  return [cleanZero(x), cleanZero(-z)]
}

type ResolvedRoomWall = {
  readonly wallId: string
  readonly name: string
  readonly cardinalSide: 'north' | 'south' | 'east' | 'west' | null
  readonly startXz: Vec2
  readonly endXz: Vec2
  readonly startPlan: Vec2
  readonly endPlan: Vec2
  readonly lengthM: number
  readonly heightM: number
  readonly thicknessM: number
  readonly ux: number
  readonly uz: number
  readonly inwardNx: number
  readonly inwardNz: number
  readonly tangentPlan: Vec2
  readonly inwardPlan: Vec2
  readonly inwardPlanX: number
  readonly inwardPlanY: number
  readonly isExterior: boolean
  readonly openingIntervals: readonly RoomWallOpeningElevation[]
}

function minDistancePointToPolygonEdgesM(
  px: number,
  pz: number,
  polygon: readonly Vec2[],
): number {
  if (pointInPolygon2D(px, pz, polygon)) return 0
  let minD = Number.POSITIVE_INFINITY
  for (let i = 0; i < polygon.length; i++) {
    const p0 = polygon[i]!
    const p1 = polygon[(i + 1) % polygon.length]!
    const d = distancePointToSegment2D(px, pz, p0[0], p0[1], p1[0], p1[1])
    if (d < minD) minD = d
  }
  return minD
}

/**
 * Compute the tangential `[minRoomU, maxRoomU]` span along wall `w` where `room.polygon`
 * actually borders `w` within perpendicular tolerance `maxBorderGap` (using 2D Liang-Barsky
 * clipping of each polygon edge against `w`'s near-wall box, plus interior wall-sample fallback
 * for freestanding fin walls enclosed inside `room.polygon`).
 *
 * Prevents distant wings of L-shaped or non-convex rooms (`perpDist >> maxBorderGap`) from
 * inflating `minRoomU..maxRoomU` and skipping shared/continuous wall clipping.
 */
function computeNearWallPolygonSpanU(
  w: FurnishingWallAnalysis,
  polygon: readonly Vec2[],
  maxBorderGap: number,
): { readonly minRoomU: number; readonly maxRoomU: number } | null {
  let minRoomU = Number.POSITIVE_INFINITY
  let maxRoomU = Number.NEGATIVE_INFINITY

  const includeU = (u: number): void => {
    if (u < minRoomU) minRoomU = u
    if (u > maxRoomU) maxRoomU = u
  }

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % polygon.length]!
    const uA = (a[0] - w.start[0]) * w.ux + (a[1] - w.start[1]) * w.uz
    const uB = (b[0] - w.start[0]) * w.ux + (b[1] - w.start[1]) * w.uz
    const nA = (a[0] - w.start[0]) * w.nx + (a[1] - w.start[1]) * w.nz
    const nB = (b[0] - w.start[0]) * w.nx + (b[1] - w.start[1]) * w.nz
    const du = uB - uA
    const dn = nB - nA

    let t0 = 0
    let t1 = 1
    const clip1D = (p: number, q: number): boolean => {
      if (Math.abs(p) <= 1e-12) return q >= -1e-9
      const r = q / p
      if (p < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
      return true
    }

    if (
      clip1D(-dn, nA + maxBorderGap) &&
      clip1D(dn, maxBorderGap - nA) &&
      clip1D(-du, uA + maxBorderGap) &&
      clip1D(du, w.lengthM + maxBorderGap - uA) &&
      t0 <= t1
    ) {
      includeU(uA + t0 * du)
      includeU(uA + t1 * du)
    }
  }

  // Fallback for freestanding interior fin walls enclosed inside a large room polygon
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const u = frac * w.lengthM
    const px = w.start[0] + w.ux * u
    const pz = w.start[1] + w.uz * u
    if (pointInPolygon2D(px, pz, polygon)) {
      includeU(u)
    }
  }

  if (!Number.isFinite(minRoomU) || !Number.isFinite(maxRoomU)) {
    return null
  }
  return { minRoomU, maxRoomU }
}

function minDistanceSegmentToPolygonM(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  polygon: readonly Vec2[],
): number {
  let minD = Number.POSITIVE_INFINITY
  for (let i = 0; i < polygon.length; i++) {
    const p0 = polygon[i]!
    const p1 = polygon[(i + 1) % polygon.length]!
    const d0 = distancePointToSegment2D(p0[0], p0[1], ax, az, bx, bz)
    if (d0 < minD) minD = d0
    const d1 = distancePointToSegment2D(ax, az, p0[0], p0[1], p1[0], p1[1])
    if (d1 < minD) minD = d1
    const d2 = distancePointToSegment2D(bx, bz, p0[0], p0[1], p1[0], p1[1])
    if (d2 < minD) minD = d2
    const mx = (ax + bx) / 2
    const mz = (az + bz) / 2
    const dm = distancePointToSegment2D(mx, mz, p0[0], p0[1], p1[0], p1[1])
    if (dm < minD) minD = dm
  }
  return minD
}

function findCrossWallProjectionU(
  wall: FurnishingWallAnalysis,
  allLevelWalls: readonly FurnishingWallAnalysis[],
  targetU: number,
  minU: number,
  maxU: number,
): number | null {
  let bestU: number | null = null
  let bestGap = Number.POSITIVE_INFINITY
  for (const other of allLevelWalls) {
    if (other.id === wall.id) continue
    // Require non-parallel crossing/abutting wall
    const cross = Math.abs(wall.ux * other.uz - wall.uz * other.ux)
    if (cross < 0.35) continue
    for (const pt of [other.start, other.end]) {
      const perp = Math.abs((pt[0] - wall.start[0]) * wall.nx + (pt[1] - wall.start[1]) * wall.nz)
      if (perp > Math.max(0.25, wall.thicknessM + other.thicknessM)) continue
      const u = (pt[0] - wall.start[0]) * wall.ux + (pt[1] - wall.start[1]) * wall.uz
      if (u >= minU && u <= maxU) {
        const gap = Math.abs(u - targetU)
        if (gap < bestGap) {
          bestGap = gap
          bestU = u
        }
      }
    }
    // Also check line-segment intersection between `wall` and `other`
    const rX = wall.end[0] - wall.start[0]
    const rZ = wall.end[1] - wall.start[1]
    const sX = other.end[0] - other.start[0]
    const sZ = other.end[1] - other.start[1]
    const denom = rX * sZ - rZ * sX
    if (Math.abs(denom) > 1e-9) {
      const qpX = other.start[0] - wall.start[0]
      const qpZ = other.start[1] - wall.start[1]
      const t = (qpX * sZ - qpZ * sX) / denom
      const uOther = (qpX * rZ - qpZ * rX) / denom
      if (t >= -0.02 && t <= 1.02 && uOther >= -0.05 && uOther <= 1.05) {
        const u = Math.max(0, Math.min(wall.lengthM, t * wall.lengthM))
        if (u >= minU && u <= maxU) {
          const gap = Math.abs(u - targetU)
          if (gap < bestGap) {
            bestGap = gap
            bestU = u
          }
        }
      }
    }
  }
  return bestU
}

function inferWallNameAndCardinal(
  wallId: string,
  rawNodeName: unknown,
  inwardNx: number,
  inwardNz: number,
  isExterior: boolean,
): { readonly name: string; readonly cardinalSide: 'north' | 'south' | 'east' | 'west' | null } {
  // Outward vector in Pascal world XZ: -Z = North, +Z = South, +X = East, -X = West
  const outX = -inwardNx
  const outZ = -inwardNz
  let cardinalSide: 'north' | 'south' | 'east' | 'west' | null = null
  let dirLabel = 'Angled'
  if (outZ <= -0.85) {
    cardinalSide = 'north'
    dirLabel = 'North'
  } else if (outZ >= 0.85) {
    cardinalSide = 'south'
    dirLabel = 'South'
  } else if (outX >= 0.85) {
    cardinalSide = 'east'
    dirLabel = 'East'
  } else if (outX <= -0.85) {
    cardinalSide = 'west'
    dirLabel = 'West'
  } else if (outZ < -0.25 && outX > 0.25) {
    dirLabel = 'Northeast'
  } else if (outZ < -0.25 && outX < -0.25) {
    dirLabel = 'Northwest'
  } else if (outZ > 0.25 && outX > 0.25) {
    dirLabel = 'Southeast'
  } else if (outZ > 0.25 && outX < -0.25) {
    dirLabel = 'Southwest'
  }

  if (typeof rawNodeName === 'string' && rawNodeName.trim().length > 0) {
    return { name: rawNodeName.trim(), cardinalSide }
  }
  const roleLabel = isExterior ? 'exterior wall' : 'partition wall'
  return { name: `${dirLabel} ${roleLabel}`, cardinalSide }
}

function computeOpeningInteriorOffsets(
  startU: number,
  endU: number,
  wallLengthM: number,
  tangentPlan: Vec2,
  inwardPlan: Vec2,
): { readonly interiorLeftOffsetM: number; readonly interiorRightOffsetM: number; readonly widthM: number } {
  const u0 = Math.max(0, Math.min(wallLengthM, startU))
  const u1 = Math.max(u0, Math.min(wallLengthM, endU))
  const run = round6(u1 - u0)
  const viewDir: Vec2 = [-inwardPlan[0], -inwardPlan[1]]
  const screenRight: Vec2 = [viewDir[1], -viewDir[0]]
  const dotRight = tangentPlan[0] * screenRight[0] + tangentPlan[1] * screenRight[1]
  const rawLeft = dotRight < 0 ? Math.max(0, wallLengthM - (u0 + (u1 - u0))) : Math.max(0, u0)
  const interiorLeftOffsetM = round6(rawLeft)
  const interiorRightOffsetM = round6(interiorLeftOffsetM + run)
  return { interiorLeftOffsetM, interiorRightOffsetM, widthM: run }
}

function resolveTargetRoomAndWalls(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  roomIdOrName: string,
  levelId?: string | null,
): {
  readonly anatomy: ReturnType<typeof extractBuildingFurnishingsAnatomy>
  readonly room: FurnishingRoomAnalysis
  readonly roomWalls: readonly ResolvedRoomWall[]
} {
  if (!isPlainRecord(nodes)) {
    throw new Error('Scene nodes must be a plain object record.')
  }
  if (typeof roomIdOrName !== 'string' || roomIdOrName.trim().length === 0) {
    throw new Error('roomIdOrName must be a non-empty string.')
  }
  if (levelId !== undefined && levelId !== null && (typeof levelId !== 'string' || levelId.trim().length === 0)) {
    throw new Error('options.levelId must be a non-empty string or null when provided.')
  }

  const query = roomIdOrName.trim()
  const queryLower = query.toLowerCase()
  const anatomy = extractBuildingFurnishingsAnatomy(nodes, levelId ?? null)

  const room =
    anatomy.rooms.find((r) => r.id === query) ??
    anatomy.rooms.find((r) => r.name.trim().toLowerCase() === queryLower) ??
    anatomy.rooms.find((r) => r.id.toLowerCase() === queryLower)

  if (!room) {
    throw new Error(`Room "${query}" not found in scene.`)
  }

  const levelWalls = anatomy.walls.filter(
    (w) => !room.levelId || !w.levelId || w.levelId === room.levelId,
  )

  const resolvedWalls: ResolvedRoomWall[] = []

  for (const w of levelWalls) {
    const maxBorderGap = Math.max(0.5, w.thicknessM + 0.35)
    const spanRange = computeNearWallPolygonSpanU(w, room.polygon, maxBorderGap)
    if (!spanRange) continue
    const { minRoomU, maxRoomU } = spanRange

    const rawStartU = Math.max(0, minRoomU)
    const rawEndU = Math.min(w.lengthM, maxRoomU)
    if (rawEndU - rawStartU < 0.15) continue

    const cornerSnapTol = Math.max(0.35, w.thicknessM * 2)
    let clipStartU = 0
    if (minRoomU > cornerSnapTol) {
      const crossStart = findCrossWallProjectionU(
        w,
        levelWalls,
        minRoomU,
        Math.max(0, minRoomU - cornerSnapTol),
        Math.min(w.lengthM, minRoomU + 0.08),
      )
      clipStartU = crossStart ?? Math.max(0, minRoomU)
    }

    let clipEndU = w.lengthM
    if (w.lengthM - maxRoomU > cornerSnapTol) {
      const crossEnd = findCrossWallProjectionU(
        w,
        levelWalls,
        maxRoomU,
        Math.max(0, maxRoomU - 0.08),
        Math.min(w.lengthM, maxRoomU + cornerSnapTol),
      )
      clipEndU = crossEnd ?? Math.min(w.lengthM, maxRoomU)
    }

    const segLen = clipEndU - clipStartU
    if (segLen < 0.15) continue

    const startX = w.start[0] + w.ux * clipStartU
    const startZ = w.start[1] + w.uz * clipStartU
    const endX = w.start[0] + w.ux * clipEndU
    const endZ = w.start[1] + w.uz * clipEndU

    const polyGapM = minDistanceSegmentToPolygonM(startX, startZ, endX, endZ, room.polygon)
    const midInside = pointInPolygon2D((startX + endX) / 2, (startZ + endZ) / 2, room.polygon)
    if (!midInside && polyGapM > maxBorderGap) continue

    // Probe along both candidate normal signs (+1 and -1) across sample fractions of the wall span.
    // Prefer the side whose closest probe distance lands strictly inside `room.polygon` so concave
    // chimney-breast returns and thin alcove partitions never flip toward an exterior cutout.
    const probeDists = [
      Math.max(0.04, w.thicknessM / 2 + 0.03),
      Math.max(0.14, w.thicknessM / 2 + 0.1),
      0.28,
      0.44,
    ]
    const sampleFracs = [0.5, 0.25, 0.75, 0.125, 0.875]

    let posHits = 0
    let negHits = 0
    let posMinDist = Number.POSITIVE_INFINITY
    let negMinDist = Number.POSITIVE_INFINITY

    for (const d of probeDists) {
      for (const frac of sampleFracs) {
        const sx = startX + (endX - startX) * frac
        const sz = startZ + (endZ - startZ) * frac
        if (pointInPolygon2D(sx + w.nx * d, sz + w.nz * d, room.polygon)) {
          posHits += 1
          if (d < posMinDist) posMinDist = d
        }
        if (pointInPolygon2D(sx - w.nx * d, sz - w.nz * d, room.polygon)) {
          negHits += 1
          if (d < negMinDist) negMinDist = d
        }
      }
    }

    if (posHits === 0 && negHits === 0) continue

    let sign: 1 | -1
    if (posMinDist !== negMinDist) {
      sign = posMinDist < negMinDist ? 1 : -1
    } else if (posHits !== negHits) {
      sign = posHits > negHits ? 1 : -1
    } else {
      const midX = (startX + endX) / 2
      const midZ = (startZ + endZ) / 2
      const dotCentroid = (room.centroid[0] - midX) * w.nx + (room.centroid[1] - midZ) * w.nz
      sign = dotCentroid >= 0 ? 1 : -1
    }

    const inwardNx = cleanZero(w.nx * sign)
    const inwardNz = cleanZero(w.nz * sign)
    const startXz: Vec2 = [round6(startX), round6(startZ)]
    const endXz: Vec2 = [round6(endX), round6(endZ)]
    const startPlan = sceneXzToPlan(startXz[0], startXz[1])
    const endPlan = sceneXzToPlan(endXz[0], endXz[1])
    const exactLengthM = clipStartU === 0 && clipEndU === w.lengthM ? w.lengthM : round6(segLen)
    const tangentPlan: Vec2 = [cleanZero(w.ux), cleanZero(-w.uz)]
    const inwardPlanX = cleanZero(inwardNx)
    const inwardPlanY = cleanZero(-inwardNz)
    const inwardPlan: Vec2 = [inwardPlanX, inwardPlanY]

    const openingIntervals: RoomWallOpeningElevation[] = []
    for (const iv of w.openingIntervals) {
      if (iv.endU <= clipStartU + 0.01 || iv.startU >= clipEndU - 0.01) continue
      const localStart = round6(Math.max(0, iv.startU - clipStartU))
      const localEnd = round6(Math.min(exactLengthM, iv.endU - clipStartU))
      if (localEnd - localStart <= 0.01) continue
      const offsets = computeOpeningInteriorOffsets(
        localStart,
        localEnd,
        exactLengthM,
        tangentPlan,
        inwardPlan,
      )
      openingIntervals.push({
        kind: iv.kind,
        startU: localStart,
        endU: localEnd,
        widthM: offsets.widthM,
        interiorLeftOffsetM: offsets.interiorLeftOffsetM,
        interiorRightOffsetM: offsets.interiorRightOffsetM,
      })
    }

    const rawWallNode = Object.hasOwn(nodes, w.id) ? nodes[w.id] : undefined
    const { name, cardinalSide } = inferWallNameAndCardinal(
      w.id,
      rawWallNode?.name,
      inwardNx,
      inwardNz,
      w.isExterior,
    )

    resolvedWalls.push({
      wallId: w.id,
      name,
      cardinalSide,
      startXz,
      endXz,
      startPlan,
      endPlan,
      lengthM: exactLengthM,
      heightM: w.heightM,
      thicknessM: w.thicknessM,
      ux: w.ux,
      uz: w.uz,
      inwardNx,
      inwardNz,
      tangentPlan,
      inwardPlan,
      inwardPlanX,
      inwardPlanY,
      isExterior: w.isExterior,
      openingIntervals,
    })
  }

  return { anatomy, room, roomWalls: resolvedWalls }
}

type PreparedRoomItem = {
  readonly nodeId: string
  readonly node: SceneNodeLike
  readonly nodeType: 'furnishings:item' | 'furnishings:electronics' | 'furnishings:plant'
  readonly kind: string
  readonly label: string
  readonly domain: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yawRad: number
  readonly widthM: number
  readonly depthM: number
  readonly heightM: number
  readonly isFloorCovering: boolean
  readonly isRetainOrHero: boolean
  readonly centerPlan: Vec2
  readonly cornersPlan: readonly Vec2[]
}

function extractRoomStagedItems(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  room: FurnishingRoomAnalysis,
  allRooms: readonly FurnishingRoomAnalysis[],
  roomWalls: readonly ResolvedRoomWall[],
): PreparedRoomItem[] {
  const roomNameLower = room.name.trim().toLowerCase()
  const roomIdLower = room.id.toLowerCase()
  const sameLevelOtherRooms: FurnishingRoomAnalysis[] = []
  const otherRoomNames = new Set<string>()
  for (const other of allRooms) {
    if (other.id === room.id) continue
    if (room.levelId && other.levelId && other.levelId !== room.levelId) continue
    sameLevelOtherRooms.push(other)
    otherRoomNames.add(other.name.trim().toLowerCase())
    otherRoomNames.add(other.id.toLowerCase())
  }

  // Precompute which room walls are true exterior walls with no room/zone on their backside
  const unsharedExteriorWallIds = new Set<string>()
  for (const rw of roomWalls) {
    if (!rw.isExterior) continue
    let hasBacksideRoom = false
    for (const frac of [0.25, 0.5, 0.75]) {
      const bx = rw.startXz[0] + (rw.endXz[0] - rw.startXz[0]) * frac
      const bz = rw.startXz[1] + (rw.endXz[1] - rw.startXz[1]) * frac
      for (const step of [rw.thicknessM / 2 + 0.05, rw.thicknessM / 2 + 0.25]) {
        const px = bx - rw.inwardNx * step
        const pz = bz - rw.inwardNz * step
        if (sameLevelOtherRooms.some((other) => pointInPolygon2D(px, pz, other.polygon))) {
          hasBacksideRoom = true
          break
        }
      }
      if (hasBacksideRoom) break
    }
    if (!hasBacksideRoom) {
      unsharedExteriorWallIds.add(rw.wallId)
    }
  }

  const out: PreparedRoomItem[] = []

  for (const node of Object.values(nodes)) {
    if (!node || node.visible === false) continue
    if (
      node.type !== 'furnishings:item' &&
      node.type !== 'furnishings:electronics' &&
      node.type !== 'furnishings:plant'
    ) {
      continue
    }

    const itemLevelId = resolveNodeLevelId(nodes, node)
    if (room.levelId && itemLevelId && itemLevelId !== room.levelId) continue

    const kind = String(node.itemKind ?? node.plantKind ?? '')
    const spec = getFurnishingSpec(kind)
    const pos = Array.isArray(node.position) ? node.position : [0, 0, 0]
    const x = safeNum(pos[0], 0)
    const y = Math.max(0, safeNum(pos[1], spec?.defaultElevationM ?? 0))
    const z = safeNum(pos[2], 0)
    const yawRad = extractNodeYawRad(node.rotation)

    let widthM = Math.max(0.01, safeNum(node.widthM, spec?.widthM ?? 0.8))
    let depthM = Math.max(0.01, safeNum(node.depthM, spec?.depthM ?? 0.8))
    let heightM = Math.max(0.01, safeNum(node.heightM, spec?.heightM ?? 0.8))

    if (node.type === 'furnishings:electronics' && typeof node.screenDiagonalIn === 'number') {
      const derived = deriveDisplayDimensionsM(kind, node.screenDiagonalIn)
      const usesCatalogDefaults =
        (node.widthM === undefined || node.widthM === spec?.widthM) &&
        (node.heightM === undefined || node.heightM === spec?.heightM)
      if (derived && usesCatalogDefaults) {
        widthM = Math.max(0.01, derived.widthM)
        heightM = Math.max(0.01, derived.heightM)
      }
    }

    if (node.type === 'furnishings:plant') {
      const matKey = typeof node.maturity === 'string' ? node.maturity.trim() : 'mature'
      const rawScale = Object.hasOwn(PLANT_MATURITY_SCALE, matKey)
        ? PLANT_MATURITY_SCALE[matKey as PlantMaturity]
        : undefined
      const scale =
        typeof rawScale === 'number' && Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1.0
      const canopyR = Math.max(0.01, safeNum(node.canopyRadiusM, (spec?.widthM ?? 1.0) / 2))
      widthM = Math.max(0.01, canopyR * 2 * scale)
      const isLinearPlant = kind === 'bush-hedge-row' || kind === 'plant-succulent-trough'
      depthM = Math.max(0.01, isLinearPlant ? (spec?.depthM ?? 0.5) * scale : canopyR * 2 * scale)
      heightM = Math.max(0.01, safeNum(node.heightM, spec?.heightM ?? 1.2) * scale)
    }

    // Check explicit room assignment vs geometric containment
    const rawAssigned =
      typeof node.roomName === 'string' && node.roomName.trim()
        ? node.roomName.trim()
        : typeof node.zoneName === 'string' && node.zoneName.trim()
          ? node.zoneName.trim()
          : ''
    const assignedLower = rawAssigned.toLowerCase()

    const explicitlyMatchesTarget =
      assignedLower.length > 0 && (assignedLower === roomNameLower || assignedLower === roomIdLower)
    const explicitlyMatchesOther =
      !explicitlyMatchesTarget &&
      assignedLower.length > 0 &&
      assignedLower !== 'unassigned' &&
      otherRoomNames.has(assignedLower)

    if (explicitlyMatchesOther) continue

    const centerPlan = sceneXzToPlan(x, z)
    const cosY = Math.cos(yawRad)
    const sinY = Math.sin(yawRad)
    // Right-handed Y-up rotation in Pascal maps local (lx, ly_plan=-lz) by CCW yawRad in (px, py)=(x, -z)
    const axisU: Vec2 = [cosY, sinY]
    const axisV: Vec2 = [-sinY, cosY]
    const hw = widthM / 2
    const hd = depthM / 2
    const cornersPlan: readonly Vec2[] = [
      [
        cleanZero(centerPlan[0] - hw * axisU[0] - hd * axisV[0]),
        cleanZero(centerPlan[1] - hw * axisU[1] - hd * axisV[1]),
      ],
      [
        cleanZero(centerPlan[0] + hw * axisU[0] - hd * axisV[0]),
        cleanZero(centerPlan[1] + hw * axisU[1] - hd * axisV[1]),
      ],
      [
        cleanZero(centerPlan[0] + hw * axisU[0] + hd * axisV[0]),
        cleanZero(centerPlan[1] + hw * axisU[1] + hd * axisV[1]),
      ],
      [
        cleanZero(centerPlan[0] - hw * axisU[0] + hd * axisV[0]),
        cleanZero(centerPlan[1] - hw * axisU[1] + hd * axisV[1]),
      ],
    ]

    if (!explicitlyMatchesTarget) {
      let inside = pointInPolygon2D(x, z, room.polygon)
      if (!inside) {
        // Reject unassigned items that lie inside another room polygon on the same level or are
        // strictly closer to a neighboring room's polygon / interior wall face than to `room`.
        const insideOtherRoom = sameLevelOtherRooms.some((other) =>
          pointInPolygon2D(x, z, other.polygon),
        )
        if (!insideOtherRoom) {
          const distToTargetPoly = minDistancePointToPolygonEdgesM(x, z, room.polygon)
          const closerToOtherRoom = sameLevelOtherRooms.some(
            (other) =>
              minDistancePointToPolygonEdgesM(x, z, other.polygon) < distToTargetPoly - 1e-6,
          )
          if (!closerToOtherRoom) {
            // Wall-mounted items placed flush with a wall face may sit inside the zone polygon's
            // wall-thickness inset ONLY within this room's clipped wall span and interior half-space.
            const nearRoomWall = roomWalls.some((rw) => {
              const u = (x - rw.startXz[0]) * rw.ux + (z - rw.startXz[1]) * rw.uz
              if (u < -0.01 || u > rw.lengthM + 0.01) return false
              const signedInward =
                (x - rw.startXz[0]) * rw.inwardNx + (z - rw.startXz[1]) * rw.inwardNz
              if (signedInward > rw.thicknessM / 2 + 0.16) return false
              if (unsharedExteriorWallIds.has(rw.wallId)) {
                return signedInward >= -0.005
              }
              return signedInward > 0
            })
            if (nearRoomWall) {
              inside = true
            }
          }
        }
      }
      if (!inside) continue
    }

    const meta = isPlainRecord(node.metadata) ? node.metadata : undefined
    const explicitRetain =
      node.retain === true ||
      node.hero === true ||
      node.mustAppear === true ||
      meta?.retain === true ||
      meta?.hero === true ||
      meta?.mustAppear === true

    const isHeroCategory =
      !spec?.isFloorCovering &&
      !kind.startsWith('vent-') &&
      (explicitRetain ||
        spec?.domain === 'seating' ||
        spec?.domain === 'tables-desks' ||
        spec?.domain === 'beds-storage' ||
        kind === 'tv-oled-wall' ||
        kind === 'tv-oled-stand' ||
        kind === 'projector-screen' ||
        node.type === 'furnishings:plant')

    const label =
      typeof node.name === 'string' && node.name.trim().length > 0
        ? node.name.trim()
        : (spec?.label ?? (kind || node.id))

    out.push({
      nodeId: node.id,
      node,
      nodeType: node.type,
      kind,
      label,
      domain: spec?.domain ?? 'seating',
      x,
      y,
      z,
      yawRad,
      widthM,
      depthM,
      heightM,
      isFloorCovering: Boolean(spec?.isFloorCovering),
      isRetainOrHero: explicitRetain || isHeroCategory,
      centerPlan,
      cornersPlan,
    })
  }

  return out
}

/**
 * Sutherland-Hodgman half-plane polygon clip keeping points where `(P · normal - offset) <= maxVal`.
 */
function clipPolygonHalfPlane(
  poly: readonly Vec2[],
  normalX: number,
  normalY: number,
  offset: number,
  maxVal: number,
): Vec2[] {
  if (poly.length === 0) return []
  const out: Vec2[] = []
  const evalDist = (pt: Vec2): number => pt[0] * normalX + pt[1] * normalY - offset - maxVal

  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i]!
    const next = poly[(i + 1) % poly.length]!
    const dCurr = evalDist(curr)
    const dNext = evalDist(next)
    const currIn = dCurr <= 1e-9
    const nextIn = dNext <= 1e-9

    if (currIn && nextIn) {
      out.push(next)
    } else if (currIn && !nextIn) {
      const denom = dCurr - dNext
      const t = Math.abs(denom) > 1e-15 ? dCurr / denom : 0
      out.push([curr[0] + t * (next[0] - curr[0]), curr[1] + t * (next[1] - curr[1])])
    } else if (!currIn && nextIn) {
      const denom = dCurr - dNext
      const t = Math.abs(denom) > 1e-15 ? dCurr / denom : 0
      out.push([curr[0] + t * (next[0] - curr[0]), curr[1] + t * (next[1] - curr[1])])
      out.push(next)
    }
  }
  return out
}

/**
 * Project every visible staged furnishing item inside a target room onto its nearest bordering
 * wall elevation in right-handed interior viewer coordinates.
 *
 * - Clips each item's rotated 4-corner 2D OBB polygon against the near-wall proximity band
 *   before projecting onto `[0, wall.lengthM]` so rotated items grazing a wall at one corner
 *   never project far interior corners onto the wall.
 * - Rejects grazing corner contacts with `runM < minWallRunM` (`0.05m`).
 * - Breaks multi-wall corner ties by `(round6(centerPerpM), -round6(runM))`.
 * - Computes `interiorLeftOffsetM` & `interiorRightOffsetM` from inside the room facing the wall
 *   square-on (`viewDir = [-inwardPlanX, -inwardPlanY]`, `screenRight = [viewDir[1], -viewDir[0]]`).
 */
export function projectRoomWallElevations(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  roomIdOrName: string,
  options?: ProjectRoomWallElevationsOptions,
): RoomWallElevationProjectionResult {
  if (options !== undefined && !isPlainRecord(options)) {
    throw new Error('projectRoomWallElevations options must be a plain object.')
  }
  const minWallRunM =
    options?.minWallRunM !== undefined
      ? assertStrictFiniteNumber(options.minWallRunM, 'options.minWallRunM')
      : FURNISHING_SPATIAL_GROUNDING_DEFAULTS.minWallRunM
  const wallProximityTolM =
    options?.wallProximityTolM !== undefined
      ? assertStrictFiniteNumber(options.wallProximityTolM, 'options.wallProximityTolM')
      : FURNISHING_SPATIAL_GROUNDING_DEFAULTS.wallProximityTolM

  if (minWallRunM < 0 || wallProximityTolM < 0) {
    throw new Error('Wall elevation tolerances (minWallRunM, wallProximityTolM) must be >= 0.')
  }
  const excludeFloorCoverings = options?.excludeFloorCoverings === true

  const { anatomy, room, roomWalls } = resolveTargetRoomAndWalls(
    nodes,
    roomIdOrName,
    options?.levelId,
  )
  const roomItems = extractRoomStagedItems(nodes, room, anatomy.rooms, roomWalls)

  const itemsByWallId = new Map<string, RoomWallElevationItem[]>()
  for (const rw of roomWalls) {
    itemsByWallId.set(rw.wallId, [])
  }

  const attributions: RoomWallElevationItem[] = []
  const unattributedNodeIds: string[] = []

  for (const item of roomItems) {
    if (excludeFloorCoverings && item.isFloorCovering) {
      unattributedNodeIds.push(item.nodeId)
      continue
    }

    type WallCandidate = {
      readonly wall: ResolvedRoomWall
      readonly wallIdx: number
      readonly u0: number
      readonly rawRun: number
      readonly uStartRounded: number
      readonly runRounded: number
      readonly cperpRounded: number
    }

    const candidates: WallCandidate[] = []

    for (let wIdx = 0; wIdx < roomWalls.length; wIdx++) {
      const wall = roomWalls[wIdx]!
      const nx = wall.inwardPlanX
      const ny = wall.inwardPlanY
      const tx = wall.tangentPlan[0]
      const ty = wall.tangentPlan[1]
      const wallOffsetN = wall.startPlan[0] * nx + wall.startPlan[1] * ny
      const halfThick = wall.thicknessM / 2

      // Clip 4-corner OBB polygon to near-wall slab [-max(0.02, halfThick), halfThick + wallProximityTolM]
      // along the room-interior normal so `wallProximityTolM` (0.12m) measures room-side distance
      // from the physical interior wall face while still accepting centerline-referenced test geometry.
      let bandPoly = clipPolygonHalfPlane(
        item.cornersPlan,
        nx,
        ny,
        wallOffsetN,
        halfThick + wallProximityTolM,
      )
      bandPoly = clipPolygonHalfPlane(
        bandPoly,
        -nx,
        -ny,
        -wallOffsetN,
        Math.max(0.02, halfThick),
      )
      if (bandPoly.length === 0) continue

      let minBandU = Number.POSITIVE_INFINITY
      let maxBandU = Number.NEGATIVE_INFINITY
      for (const pt of bandPoly) {
        const u = (pt[0] - wall.startPlan[0]) * tx + (pt[1] - wall.startPlan[1]) * ty
        if (u < minBandU) minBandU = u
        if (u > maxBandU) maxBandU = u
      }

      const u0 = Math.max(0, minBandU)
      const u1 = Math.min(wall.lengthM, maxBandU)
      const rawRun = u1 - u0
      if (rawRun <= 0) continue

      const runRounded = round6(rawRun)
      if (runRounded < minWallRunM) continue

      const signedCenterDist =
        (item.centerPlan[0] - wall.startPlan[0]) * nx +
        (item.centerPlan[1] - wall.startPlan[1]) * ny
      const centerPerpM = Math.abs(signedCenterDist - halfThick)

      candidates.push({
        wall,
        wallIdx: wIdx,
        u0,
        rawRun,
        uStartRounded: round6(u0),
        runRounded,
        cperpRounded: round6(centerPerpM),
      })
    }

    if (candidates.length === 0) {
      unattributedNodeIds.push(item.nodeId)
      continue
    }

    // Break multi-wall ties by (round6(centerPerpM), -round6(runM))
    candidates.sort((a, b) => {
      if (a.cperpRounded !== b.cperpRounded) {
        return a.cperpRounded - b.cperpRounded
      }
      if (a.runRounded !== b.runRounded) {
        return b.runRounded - a.runRounded
      }
      return a.wallIdx - b.wallIdx
    })

    const win = candidates[0]!
    const wall = win.wall
    const viewDir: Vec2 = [-wall.inwardPlanX, -wall.inwardPlanY]
    const screenRight: Vec2 = [viewDir[1], -viewDir[0]]
    const dotRight = wall.tangentPlan[0] * screenRight[0] + wall.tangentPlan[1] * screenRight[1]
    const rawLeft =
      dotRight < 0
        ? Math.max(0, wall.lengthM - (win.u0 + win.rawRun))
        : Math.max(0, win.u0)
    const interiorLeftOffsetM = round6(rawLeft)
    const interiorRightOffsetM = round6(interiorLeftOffsetM + win.runRounded)

    const projected: RoomWallElevationItem = {
      nodeId: item.nodeId,
      nodeType: item.nodeType,
      kind: item.kind,
      label: item.label,
      wallId: wall.wallId,
      wallUStartM: win.uStartRounded,
      runM: win.runRounded,
      centerPerpM: win.cperpRounded,
      interiorLeftOffsetM,
      interiorRightOffsetM,
      elevationM: round6(item.y),
      heightM: round6(item.heightM),
      widthM: round6(item.widthM),
      depthM: round6(item.depthM),
    }

    attributions.push(projected)
    itemsByWallId.get(wall.wallId)?.push(projected)
  }

  const walls: RoomWallElevationSummary[] = roomWalls.map((rw) => {
    const wallItems = [...(itemsByWallId.get(rw.wallId) ?? [])].sort(
      (a, b) => a.interiorLeftOffsetM - b.interiorLeftOffsetM || a.elevationM - b.elevationM,
    )
    return {
      wallId: rw.wallId,
      name: rw.name,
      startXz: rw.startXz,
      endXz: rw.endXz,
      startPlan: rw.startPlan,
      endPlan: rw.endPlan,
      lengthM: rw.lengthM,
      heightM: rw.heightM,
      thicknessM: rw.thicknessM,
      tangentPlan: rw.tangentPlan,
      inwardPlan: rw.inwardPlan,
      inwardPlanX: rw.inwardPlanX,
      inwardPlanY: rw.inwardPlanY,
      isExterior: rw.isExterior,
      openingIntervals: rw.openingIntervals,
      items: wallItems,
    }
  })

  return {
    room,
    roomId: room.id,
    roomName: room.name,
    walls,
    attributions,
    unattributedNodeIds,
  }
}

/**
 * Compile a spatially grounded architectural render prompt for a specific camera viewpoint
 * inside a Pascal room:
 * - Maps `fromXz` and `lookAtXz` into right-handed plan coordinates `[x, -z]`.
 * - Clips each room perimeter wall segment to the camera front plane `f >= 0` and classifies
 *   visible walls into `sides: { LEFT, AHEAD, RIGHT, BEHIND }`.
 * - Tracks `solidWallIds` and `visibleWindowWalls`, enforces tight-room `scaleBlock` when
 *   `Math.min(room.widthM, room.depthM) <= tightRoomThresholdM`, and audits `view.scene` prose
 *   for window/daylight contradictions (`sceneConflicts`).
 */
export function compileRoomRenderPrompt(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  roomIdOrName: string,
  view: RoomCameraViewInput,
  options?: CompileRoomRenderPromptOptions,
): RoomRenderPromptResult {
  if (!isPlainRecord(view)) {
    throw new Error('compileRoomRenderPrompt requires a view configuration object.')
  }
  if (options !== undefined && !isPlainRecord(options)) {
    throw new Error('compileRoomRenderPrompt options must be a plain object.')
  }
  if (typeof view.id !== 'string' || view.id.trim().length === 0) {
    throw new Error('view.id must be a non-empty string.')
  }
  const viewId = view.id.trim()
  const fromXz = parseStrictVec2(view.fromXz, 'view.fromXz')
  const lookAtXz = parseStrictVec2(view.lookAtXz, 'view.lookAtXz')

  const fromPlan = sceneXzToPlan(fromXz[0], fromXz[1])
  const lookAtPlan = sceneXzToPlan(lookAtXz[0], lookAtXz[1])

  const dx = lookAtPlan[0] - fromPlan[0]
  const dy = lookAtPlan[1] - fromPlan[1]
  const lookDist = Math.hypot(dx, dy)
  if (lookDist <= 1e-6) {
    throw new Error('view.fromXz and view.lookAtXz must be distinct coordinates.')
  }

  const tightRoomThresholdM =
    options?.tightRoomThresholdM !== undefined
      ? assertStrictFiniteNumber(options.tightRoomThresholdM, 'options.tightRoomThresholdM')
      : FURNISHING_SPATIAL_GROUNDING_DEFAULTS.tightRoomThresholdM
  if (tightRoomThresholdM <= 0) {
    throw new Error('options.tightRoomThresholdM must be > 0.')
  }

  if (options?.mustAppear !== undefined && !Array.isArray(options.mustAppear)) {
    throw new Error('options.mustAppear must be an array of strings when provided.')
  }
  if (options?.shellNotes !== undefined && !Array.isArray(options.shellNotes)) {
    throw new Error('options.shellNotes must be an array of strings when provided.')
  }

  const { anatomy, room, roomWalls } = resolveTargetRoomAndWalls(
    nodes,
    roomIdOrName,
    options?.levelId,
  )

  const forward: Vec2 = [dx / lookDist, dy / lookDist]
  const screenRight: Vec2 = [forward[1], -forward[0]]

  const leftWalls: string[] = []
  const aheadWalls: string[] = []
  const rightWalls: string[] = []
  const behindWalls: string[] = []
  const visibleWallBuckets = new Map<string, 'LEFT' | 'AHEAD' | 'RIGHT'>()

  const projectRel = (pt: Vec2): { readonly f: number; readonly r: number } => ({
    f: (pt[0] - fromPlan[0]) * forward[0] + (pt[1] - fromPlan[1]) * forward[1],
    r: (pt[0] - fromPlan[0]) * screenRight[0] + (pt[1] - fromPlan[1]) * screenRight[1],
  })

  for (const wall of roomWalls) {
    const p0 = wall.startPlan
    const p1 = wall.endPlan
    const mid: Vec2 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
    const pr0 = projectRel(p0)
    const pr1 = projectRel(p1)
    const prM = projectRel(mid)
    const maxF = Math.max(pr0.f, pr1.f, prM.f)

    if (maxF <= 0.05) {
      behindWalls.push(wall.wallId)
      continue
    }

    // Clip wall segment [p0, p1] to camera front plane f >= 0
    let v0: Vec2 = p0
    let v1: Vec2 = p1
    if (pr0.f < 0 && pr1.f >= 0) {
      const t = pr0.f / (pr0.f - pr1.f)
      v0 = [p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1])]
    } else if (pr1.f < 0 && pr0.f >= 0) {
      const t = pr0.f / (pr0.f - pr1.f)
      v1 = [p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1])]
    }

    if (Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) <= 0.05) {
      behindWalls.push(wall.wallId)
      continue
    }

    const visMid: Vec2 = [(v0[0] + v1[0]) / 2, (v0[1] + v1[1]) / 2]
    const vr0 = projectRel(v0)
    const vr1 = projectRel(v1)
    const vrM = projectRel(visMid)
    const straddlesAxis = (vr0.r <= 0.05 && vr1.r >= -0.05) || (vr1.r <= 0.05 && vr0.r >= -0.05)

    let bucket: 'LEFT' | 'AHEAD' | 'RIGHT'
    if (straddlesAxis || Math.abs(vrM.r) <= vrM.f * 0.55) {
      bucket = 'AHEAD'
      aheadWalls.push(wall.wallId)
    } else if (vrM.r < 0) {
      bucket = 'LEFT'
      leftWalls.push(wall.wallId)
    } else {
      bucket = 'RIGHT'
      rightWalls.push(wall.wallId)
    }
    visibleWallBuckets.set(wall.wallId, bucket)
  }

  const sides: RoomCameraWallSides = {
    LEFT: leftWalls,
    AHEAD: aheadWalls,
    RIGHT: rightWalls,
    BEHIND: behindWalls,
  }

  const solidWallIds = roomWalls
    .filter((w) => w.openingIntervals.length === 0)
    .map((w) => w.wallId)

  const visibleWindowWalls = roomWalls
    .filter(
      (w) =>
        visibleWallBuckets.has(w.wallId) &&
        w.openingIntervals.some((iv) => iv.kind === 'window'),
    )
    .map((w) => w.wallId)

  const narrowDimM = round3(Math.min(room.widthM, room.depthM))
  const longDimM = round3(Math.max(room.widthM, room.depthM))
  const ceilingHeightM =
    roomWalls.length > 0 ? round3(Math.max(...roomWalls.map((w) => w.heightM))) : 2.7
  const isTightRoom = narrowDimM > 0 && narrowDimM <= tightRoomThresholdM

  const wallSummaries = roomWalls.map((w) => {
    const doors = w.openingIntervals.filter((iv) => iv.kind === 'door')
    const windows = w.openingIntervals.filter((iv) => iv.kind === 'window')
    if (doors.length === 0 && windows.length === 0) {
      return `- ${w.name} [${w.wallId}] (${w.lengthM.toFixed(2)}m): solid unbroken wall`
    }
    const parts: string[] = []
    if (doors.length > 0) {
      const spans = doors
        .map((d) => `${d.widthM.toFixed(2)}m @ ${d.interiorLeftOffsetM.toFixed(2)}m..${d.interiorRightOffsetM.toFixed(2)}m L->R`)
        .join(', ')
      parts.push(`${doors.length} door${doors.length > 1 ? 's' : ''} (${spans})`)
    }
    if (windows.length > 0) {
      const spans = windows
        .map((win) => `${win.widthM.toFixed(2)}m @ ${win.interiorLeftOffsetM.toFixed(2)}m..${win.interiorRightOffsetM.toFixed(2)}m L->R`)
        .join(', ')
      parts.push(`${windows.length} window${windows.length > 1 ? 's' : ''} (${spans})`)
    }
    return `- ${w.name} [${w.wallId}] (${w.lengthM.toFixed(2)}m): ${parts.join('; ')}`
  })

  const shellNotes: string[] = []
  for (const s of options?.shellNotes ?? []) {
    if (typeof s !== 'string') {
      throw new Error('Every entry in options.shellNotes must be a string.')
    }
    const trimmed = s.trim()
    if (trimmed.length > 0) shellNotes.push(trimmed)
  }

  const shellBlock = [
    `ROOM SHELL (${room.name} [${room.id}]): ${narrowDimM.toFixed(2)}m x ${longDimM.toFixed(2)}m, ceiling ${ceilingHeightM.toFixed(2)}m.`,
    ...wallSummaries,
    ...(shellNotes.length > 0 ? [`Notes: ${shellNotes.join('; ')}`] : []),
  ].join('\n')

  const wallNameMap = new Map<string, string>(roomWalls.map((w) => [w.wallId, w.name]))
  const solidLabels = solidWallIds.map((id) => `${id} (${wallNameMap.get(id) ?? id})`)
  const solidClause =
    solidWallIds.length > 0
      ? `SOLID WALL INVARIANT: Walls [${solidLabels.join(', ')}] have zero openings; do not depict any windows, doors, or alcoves on them.`
      : 'SOLID WALL INVARIANT: Every wall opening must match its exact compiled position and span.'

  const scaleBlock = isTightRoom
    ? `SCALE LOCK (TIGHT ROOM ${narrowDimM.toFixed(2)}m <= ${tightRoomThresholdM.toFixed(2)}m): Preserve true compact architectural proportions; do not stretch wall spacing or exaggerate room depth with ultra-wide distortion.`
    : `SCALE LOCK: Maintain true ${narrowDimM.toFixed(2)}m x ${longDimM.toFixed(2)}m floor-plan proportions and ${ceilingHeightM.toFixed(2)}m ceiling height.`

  const cameraLine =
    typeof view.camera === 'string' && view.camera.trim().length > 0
      ? ` (${view.camera.trim()})`
      : ''
  const windowClause =
    visibleWindowWalls.length > 0
      ? `Visible window walls in frame: [${visibleWindowWalls.join(', ')}].`
      : 'No windows are visible in this camera orientation (any windows lie behind the camera or room is windowless).'

  const orientationBlock = [
    `CAMERA ORIENTATION [${viewId}]${cameraLine}: from XZ (${fromXz[0].toFixed(2)}, ${fromXz[1].toFixed(2)}) looking at XZ (${lookAtXz[0].toFixed(2)}, ${lookAtXz[1].toFixed(2)}).`,
    `AHEAD: [${sides.AHEAD.join(', ') || 'none'}] | LEFT: [${sides.LEFT.join(', ') || 'none'}] | RIGHT: [${sides.RIGHT.join(', ') || 'none'}] | BEHIND (out of frame): [${sides.BEHIND.join(', ') || 'none'}].`,
    windowClause,
  ].join('\n')

  // Combine explicit `options.mustAppear` + staged retain/hero items inside the room
  const mustAppearEntries: string[] = []
  const seenMustAppear = new Set<string>()
  const pushMustAppear = (raw: string): void => {
    const clean = raw.trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (!seenMustAppear.has(key)) {
      seenMustAppear.add(key)
      mustAppearEntries.push(clean)
    }
  }

  for (const entry of options?.mustAppear ?? []) {
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new Error('Every entry in options.mustAppear must be a non-empty string.')
    }
    pushMustAppear(entry)
  }

  if (options?.includeStagedItemsInMustAppear !== false) {
    const roomItems = extractRoomStagedItems(nodes, room, anatomy.rooms, roomWalls)
    for (const item of roomItems) {
      if (!item.isRetainOrHero) continue
      pushMustAppear(`${item.label} (${item.widthM.toFixed(2)}m x ${item.depthM.toFixed(2)}m)`)
    }
  }

  const mustAppearBlock =
    mustAppearEntries.length > 0 ? `MUST APPEAR: ${mustAppearEntries.join('; ')}.` : ''

  // Audit `view.scene` prose against compiled camera-relative window visibility & solid walls
  const sceneText = typeof view.scene === 'string' ? view.scene.trim() : ''
  const sceneConflicts: string[] = []

  if (sceneText.length > 0) {
    const deniesWindowRe =
      /\b(?:no\s+windows?(?:\s+(?:is|are))?(?:\s+visible|\s+in\s+(?:view|frame|sight|shot|this\s+room))?|windowless|without\s+(?:any\s+)?windows?|zero\s+windows?)\b/i

    let mentionsUnnegatedWindow = false
    for (const m of sceneText.matchAll(/\bwindows?\b/gi)) {
      const idx = m.index ?? 0
      const prefix = sceneText.slice(Math.max(0, idx - 32), idx).toLowerCase()
      const after = sceneText.slice(idx, Math.min(sceneText.length, idx + 36)).toLowerCase()
      const negatedBefore =
        /\b(?:no|not|without|zero|lack|lacks|lacking|absent|behind|off-camera)\s+(?:[a-z0-9_-]+\s+){0,3}$/.test(
          prefix,
        )
      const negatedAfter =
        /^windows?\s+(?:is\s+|are\s+)?(?:out\s+of\s+(?:shot|frame|view)|behind\s+the\s+camera|not\s+(?:in\s+(?:shot|frame|view)|visible))/.test(
          after,
        )
      if (!negatedBefore && !negatedAfter) {
        mentionsUnnegatedWindow = true
        break
      }
    }

    const daylightStream =
      /\b(?:sunlight|daylight|morning\s+light|afternoon\s+sun|sunbeams?)\s+(?:streams?|streaming|pouring|filtering|flooding|coming|through)\b/i.test(
        sceneText,
      ) ||
      /\b(?:streaming|pouring|filtering|flooding)\s+(?:[a-z0-9_-]+\s+){0,2}(?:sunlight|daylight|sunbeams?)\b/i.test(
        sceneText,
      )

    if (
      visibleWindowWalls.length === 0 &&
      !deniesWindowRe.test(sceneText) &&
      (mentionsUnnegatedWindow || daylightStream)
    ) {
      sceneConflicts.push(
        `View "${viewId}" scene description claims a visible window or streaming window daylight, but visibleWindowWalls is empty for this camera orientation.`,
      )
    }

    if (visibleWindowWalls.length > 0 && deniesWindowRe.test(sceneText)) {
      sceneConflicts.push(
        `View "${viewId}" scene description claims no windows are visible, contradicting visibleWindowWalls [${visibleWindowWalls.join(', ')}].`,
      )
    }

    const solidCardinals = new Set<string>()
    for (const rw of roomWalls) {
      if (rw.openingIntervals.length === 0 && rw.cardinalSide) {
        solidCardinals.add(rw.cardinalSide)
      }
    }
    for (const cardinal of solidCardinals) {
      const solidClaimRe = new RegExp(
        `\\b(?:window|door|doorway|archway)s?\\s+on\\s+the\\s+${cardinal}\\s+wall\\b`,
        'i',
      )
      if (solidClaimRe.test(sceneText)) {
        sceneConflicts.push(
          `View "${viewId}" scene description places an opening on the solid ${cardinal} wall.`,
        )
      }
    }
  }

  const promptParts = [
    shellBlock,
    solidClause,
    scaleBlock,
    orientationBlock,
    ...(mustAppearBlock ? [mustAppearBlock] : []),
    ...(sceneText ? [`SCENE: ${sceneText}`] : []),
  ]

  return {
    viewId,
    roomId: room.id,
    roomName: room.name,
    prompt: promptParts.join('\n\n'),
    shellBlock,
    solidClause,
    scaleBlock,
    orientationBlock,
    mustAppearBlock,
    sides,
    solidWallIds,
    visibleWindowWalls,
    isTightRoom,
    sceneConflicts,
  }
}

function tokenizeAxisDescription(text: string): ReadonlySet<string> {
  const matches = text.toLowerCase().match(/[a-z0-9]{2,}/g)
  return matches ? new Set<string>(matches) : new Set<string>()
}

/**
 * Evaluate pairwise structural $k$-of-$N$ axis differentiation across interior staging
 * direction candidates (default `4` of `7` structural axes: `plan`, `ceiling`, `floor`,
 * `seating`, `storage`, `lighting`, `programme`).
 *
 * - Deduplicates custom `options.axes` while preserving declaration order.
 * - Rejects cosmetic colourway clones via normalized equality + lexical token Jaccard
 *   (`similarityThreshold = 0.72`).
 * - Flags blank/missing axis entries in `missingAxes` and NEVER counts missing axes as differing.
 * - Verifies `requiredBudgetTiers` (`'value' | 'mid-tier' | 'designer'`).
 */
export function evaluateStagingDirectionsDiversity(
  candidates: readonly StagingDirectionCandidate[],
  options?: EvaluateStagingDirectionsOptions,
): StagingDirectionsDiversityResult {
  if (!Array.isArray(candidates)) {
    throw new Error('evaluateStagingDirectionsDiversity requires a candidates array.')
  }
  if (options !== undefined && !isPlainRecord(options)) {
    throw new Error('evaluateStagingDirectionsDiversity options must be a plain object.')
  }

  let axes: string[]
  if (options?.axes !== undefined) {
    if (!Array.isArray(options.axes) || options.axes.length === 0) {
      throw new Error('options.axes must be a non-empty array of axis names.')
    }
    const seenAxes = new Set<string>()
    axes = []
    for (let i = 0; i < options.axes.length; i++) {
      const rawAx = options.axes[i]
      if (typeof rawAx !== 'string' || rawAx.trim().length === 0) {
        throw new Error(`options.axes[${i}] must be a non-empty string.`)
      }
      const cleanAx = rawAx.trim()
      if (!seenAxes.has(cleanAx)) {
        seenAxes.add(cleanAx)
        axes.push(cleanAx)
      }
    }
  } else {
    axes = [...DEFAULT_STAGING_DESIGN_AXES]
  }

  const minDifferingAxes =
    options?.minDifferingAxes !== undefined
      ? assertStrictFiniteNumber(options.minDifferingAxes, 'options.minDifferingAxes')
      : Math.ceil(axes.length / 2)
  if (!Number.isInteger(minDifferingAxes) || minDifferingAxes < 1 || minDifferingAxes > axes.length) {
    throw new Error(`options.minDifferingAxes must be an integer between 1 and ${axes.length}.`)
  }

  const similarityThreshold =
    options?.similarityThreshold !== undefined
      ? assertStrictFiniteNumber(options.similarityThreshold, 'options.similarityThreshold')
      : 0.72
  if (similarityThreshold <= 0 || similarityThreshold > 1) {
    throw new Error('options.similarityThreshold must be in (0, 1].')
  }

  const requiredBudgetTiers: BudgetTier[] = []
  if (options?.requiredBudgetTiers !== undefined) {
    if (!Array.isArray(options.requiredBudgetTiers)) {
      throw new Error('options.requiredBudgetTiers must be an array of BudgetTier values.')
    }
    const seenReq = new Set<BudgetTier>()
    for (let i = 0; i < options.requiredBudgetTiers.length; i++) {
      const rawTier = options.requiredBudgetTiers[i]
      if (typeof rawTier !== 'string' || !VALID_BUDGET_TIERS.has(rawTier.trim())) {
        throw new Error(
          `options.requiredBudgetTiers[${i}] must be one of 'value' | 'mid-tier' | 'designer'.`,
        )
      }
      const cleanTier = rawTier.trim() as BudgetTier
      if (!seenReq.has(cleanTier)) {
        seenReq.add(cleanTier)
        requiredBudgetTiers.push(cleanTier)
      }
    }
  }

  const missingAxes: StagingDirectionMissingAxis[] = []
  const presentTiers = new Set<BudgetTier>()
  const seenCandidateIds = new Set<string>()

  type ParsedAxisEntry = {
    readonly normalized: string
    readonly tokens: ReadonlySet<string>
  }

  const parsedCandidates = candidates.map((cand, idx) => {
    if (!isPlainRecord(cand) || typeof cand.id !== 'string' || cand.id.trim().length === 0) {
      throw new Error(`candidates[${idx}] must be an object with a non-empty string "id".`)
    }
    const id = cand.id.trim()
    if (seenCandidateIds.has(id)) {
      throw new Error(`Duplicate candidate id "${id}".`)
    }
    seenCandidateIds.add(id)

    if (cand.budgetTier !== undefined) {
      if (typeof cand.budgetTier !== 'string' || !VALID_BUDGET_TIERS.has(cand.budgetTier.trim())) {
        throw new Error(
          `candidates[${idx}].budgetTier must be one of 'value' | 'mid-tier' | 'designer'.`,
        )
      }
      presentTiers.add(cand.budgetTier.trim() as BudgetTier)
    }

    if (!isPlainRecord(cand.axes)) {
      throw new Error(`candidates[${idx}].axes must be a plain object.`)
    }

    const axisData = new Map<string, ParsedAxisEntry | null>()
    for (const axis of axes) {
      const rawVal = Object.hasOwn(cand.axes, axis) ? cand.axes[axis] : undefined
      if (typeof rawVal !== 'string' || rawVal.trim().length === 0) {
        missingAxes.push({ id, axis })
        axisData.set(axis, null)
      } else {
        const normalized = rawVal.trim().toLowerCase().replace(/\s+/g, ' ')
        axisData.set(axis, {
          normalized,
          tokens: tokenizeAxisDescription(normalized),
        })
      }
    }
    return { id, axisData }
  })

  const pairResults: StagingDirectionPairResult[] = []
  const nearDuplicates: StagingDirectionNearDuplicate[] = []

  for (let i = 0; i < parsedCandidates.length; i++) {
    const cA = parsedCandidates[i]!
    for (let j = i + 1; j < parsedCandidates.length; j++) {
      const cB = parsedCandidates[j]!
      const differingAxes: string[] = []
      const sharedAxes: string[] = []

      for (const axis of axes) {
        const entryA = cA.axisData.get(axis) ?? null
        const entryB = cB.axisData.get(axis) ?? null
        if (!entryA || !entryB) {
          // Missing or blank axis entries never count as valid structural differentiation
          continue
        }
        let isSame = entryA.normalized === entryB.normalized
        if (!isSame && entryA.tokens.size > 0 && entryB.tokens.size > 0) {
          let inter = 0
          for (const tok of entryA.tokens) {
            if (entryB.tokens.has(tok)) inter += 1
          }
          const union = entryA.tokens.size + entryB.tokens.size - inter
          const jaccard = union > 0 ? inter / union : 0
          if (jaccard >= similarityThreshold) {
            isSame = true
          }
        }
        if (isSame) {
          sharedAxes.push(axis)
        } else {
          differingAxes.push(axis)
        }
      }

      const diffCount = differingAxes.length
      const distinct = diffCount >= minDifferingAxes
      pairResults.push({
        a: cA.id,
        b: cB.id,
        differingAxes,
        sharedAxes,
        diffCount,
        distinct,
      })
      if (!distinct) {
        nearDuplicates.push({
          a: cA.id,
          b: cB.id,
          diffCount,
          sharedAxes: [...sharedAxes],
        })
      }
    }
  }

  const missingBudgetTiers = requiredBudgetTiers.filter((tier) => !presentTiers.has(tier))

  const valid =
    parsedCandidates.length > 0 &&
    nearDuplicates.length === 0 &&
    missingAxes.length === 0 &&
    missingBudgetTiers.length === 0

  const summary = valid
    ? `Staging diversity gate PASSED across ${parsedCandidates.length} candidate(s) (${pairResults.length} pair(s) >= ${minDifferingAxes}/${axes.length} differing axes).`
    : `Staging diversity gate FAILED: ${nearDuplicates.length} near-duplicate pair(s), ${missingAxes.length} missing axis value(s), ${missingBudgetTiers.length} missing budget tier(s).`

  return {
    valid,
    axes,
    minDifferingAxes,
    candidateCount: parsedCandidates.length,
    pairResults,
    nearDuplicates,
    missingAxes,
    missingBudgetTiers,
    summary,
  }
}
