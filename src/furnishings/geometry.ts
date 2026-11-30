/**
 * Spatial Anatomy Adapter (`src/furnishings/geometry.ts`).
 *
 * Consumes `@kruschdev/pascal-mep-kernel/anatomy` (`compileBuildingAnatomy`) to extract:
 * - Room polygons, centroids, areas, bounding boxes, and multilingual `RoomStagingKind` classification
 * - Interior & exterior walls, solid wall segments (avoiding door/window openings), and door swing clearance zones
 * - Electrical receptacles (`electrical:device`) for plug-in AV/workstation outlet proximity coordination
 * - Building outer footprint bounds and exterior yard perimeter / foundation planting zones
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, or `next` imports.
 */

import { createOrientedPrismY } from '@kruschdev/pascal-mep-kernel'
import {
  type CanonicalWall,
  type TaggedOpeningPrism,
  belongsToLevel,
  compileBuildingAnatomy,
  distancePointToSegment2D,
  isPointEnclosedByWalls,
  pointInPolygon2D,
  polygonAreaAndCentroid,
  polygonBounds2D,
} from '@kruschdev/pascal-mep-kernel/anatomy'
import {
  SQM_TO_SQFT,
  type OrientedPrismY,
  type SceneNodeLike,
  type Vec2,
  type XzBounds2D,
  round2,
  round3,
} from './types'
import type { RoomStagingKind } from './types'

export type FurnishingRoomAnalysis = {
  readonly id: string
  readonly levelId: string | null
  readonly name: string
  readonly kind: RoomStagingKind
  readonly polygon: readonly Vec2[]
  readonly centroid: Vec2
  readonly bounds: XzBounds2D
  readonly widthM: number
  readonly depthM: number
  readonly areaSqm: number
  readonly areaSqft: number
  readonly isOutdoor: boolean
}

export type FurnishingWallAnalysis = {
  readonly id: string
  readonly levelId: string | null
  readonly start: Vec2
  readonly end: Vec2
  readonly lengthM: number
  readonly heightM: number
  readonly thicknessM: number
  readonly ux: number
  readonly uz: number
  readonly nx: number
  readonly nz: number
  readonly isExterior: boolean
  readonly exteriorNormalSign: -1 | 0 | 1
  readonly openingIntervals: readonly {
    readonly kind: 'door' | 'window'
    readonly startU: number
    readonly endU: number
  }[]
}

export type ElectricalOutletPoint = {
  readonly id: string
  readonly levelId: string | null
  readonly x: number
  readonly y: number
  readonly z: number
}

export type LevelDoorPrism = TaggedOpeningPrism & {
  readonly levelId: string
}

export type BuildingFurnishingsAnatomy = {
  readonly levelIds: readonly string[]
  readonly primaryLevelId: string | null
  readonly rooms: readonly FurnishingRoomAnalysis[]
  readonly walls: readonly FurnishingWallAnalysis[]
  readonly doorPrisms: readonly LevelDoorPrism[]
  readonly windowPrisms: readonly LevelDoorPrism[]
  readonly outlets: readonly ElectricalOutletPoint[]
  readonly footprintBounds: XzBounds2D | null
}

/**
 * Multilingual room name classifier for interior staging & exterior patios.
 */
export function classifyRoomStagingKind(name: string | undefined, category?: string): RoomStagingKind {
  const text = `${name ?? ''} ${category ?? ''}`.toLowerCase()
  if (/(theater|cinema|media|home\s*theater|screening|game\s*room|gaming)/.test(text)) return 'media'
  if (/(living|salon|sejour|séjour|family|lounge|great\s*room|den|sitting|wohnzimmer)/.test(text)) return 'living'
  if (/(bed|chambre|master|primary|suite|guest\s*room|nursery|schlafzimmer|dormitorio)/.test(text)) return 'bedroom'
  if (/(dining|salle\s*[àa]\s*manger|breakfast|nook|esszimmer|comedor)/.test(text)) return 'dining'
  if (/(office|study|bureau|workspace|library|desk|arbeitszimmer|estudio)/.test(text)) return 'office'
  if (/(patio|deck|terrace|terrasse|balcony|balcon|porch|veranda|lanai|pool\s*deck|loggia)/.test(text)) return 'patio'
  if (/(yard|garden|jardin|lawn|courtyard|exterior|site|landscape)/.test(text)) return 'yard'
  if (/(entry|foyer|mudroom|vestibule|entr[ée]e|lobby)/.test(text)) return 'entryway'
  if (/(hall|corridor|couloir|passage|landing)/.test(text)) return 'hallway'
  if (/(kitchen|cuisine|k[üu]che|cocina|pantry)/.test(text)) return 'kitchen'
  if (/(bath|salle\s*de\s*bain|wc|toilet|powder|shower|ensuite|bad)/.test(text)) return 'bathroom'
  if (/(garage|carport|workshop|utility|laundry|mechanical)/.test(text)) return 'garage'
  return 'general'
}

export function extractBuildingFurnishingsAnatomy(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  targetLevelId?: string | null,
): BuildingFurnishingsAnatomy {
  const anatomy = compileBuildingAnatomy(nodes)
  const activeLevelIds = targetLevelId
    ? anatomy.levelIds.filter((id) => id === targetLevelId)
    : anatomy.levelIds
  const primaryLevelId = activeLevelIds[0] ?? null

  const rooms: FurnishingRoomAnalysis[] = []
  const walls: FurnishingWallAnalysis[] = []
  const doorPrisms: LevelDoorPrism[] = []
  const windowPrisms: LevelDoorPrism[] = []
  const outlets: ElectricalOutletPoint[] = []

  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minZ = Number.POSITIVE_INFINITY
  let maxZ = Number.NEGATIVE_INFINITY

  const includeBounds = (b: XzBounds2D | null | undefined) => {
    if (!b) return
    if (b.minX < minX) minX = b.minX
    if (b.maxX > maxX) maxX = b.maxX
    if (b.minZ < minZ) minZ = b.minZ
    if (b.maxZ > maxZ) maxZ = b.maxZ
  }

  for (const levelId of activeLevelIds) {
    const levelWalls = anatomy.getWalls(levelId)
    const fp = anatomy.getFootprint(levelId)
    includeBounds(fp.bounds)

    for (const prism of anatomy.getOpeningPrisms(levelId)) {
      if (prism.kind === 'door') {
        doorPrisms.push({ ...prism, levelId })
      } else if (prism.kind === 'window') {
        windowPrisms.push({ ...prism, levelId })
      }
    }

    for (const w of levelWalls) {
      const dx = w.end[0] - w.start[0]
      const dz = w.end[1] - w.start[1]
      const len = Math.hypot(dx, dz)
      if (len < 0.15) continue
      const ux = dx / len
      const uz = dz / len
      const nx = -uz
      const nz = ux
      const midX = (w.start[0] + w.end[0]) / 2
      const midZ = (w.start[1] + w.end[1]) / 2
      const probeDist = Math.max(0.45, w.thicknessM + 0.35)
      const posInside = isPointEnclosedByWalls(midX + nx * probeDist, midZ + nz * probeDist, levelWalls)
      const negInside = isPointEnclosedByWalls(midX - nx * probeDist, midZ - nz * probeDist, levelWalls)
      const isExterior = posInside !== negInside || (!posInside && !negInside)
      const exteriorNormalSign: -1 | 0 | 1 = !posInside && negInside ? 1 : posInside && !negInside ? -1 : 0

      walls.push({
        id: w.id,
        levelId,
        start: w.start,
        end: w.end,
        lengthM: round3(len),
        heightM: round3(w.heightM),
        thicknessM: round3(w.thicknessM),
        ux,
        uz,
        nx,
        nz,
        isExterior,
        exteriorNormalSign,
        openingIntervals: w.openings.map((o) => ({
          kind: o.kind,
          startU: round3(o.startU),
          endU: round3(o.endU),
        })),
      })
    }

    // Collect explicit zone/room polygons first; fall back to base room polygons from kernel
    const seenRoomIds = new Set<string>()
    const hasExplicitZones = Object.values(nodes).some(
      (n) => belongsToLevel(nodes, n, levelId) && n.visible !== false && (n.type === 'zone' || n.type === 'room'),
    )
    for (const node of Object.values(nodes)) {
      if (!belongsToLevel(nodes, node, levelId)) continue
      if (node.visible === false) continue
      if (node.type === 'zone' || node.type === 'room' || node.type === 'slab') {
        const poly = node.polygon
        if (!Array.isArray(poly) || poly.length < 3) continue
        if (node.type === 'slab' && hasExplicitZones) continue
        const { areaSqM, centroid } = polygonAreaAndCentroid(poly)
        if (areaSqM < 1.0) continue
        const bounds = polygonBounds2D(poly)
        if (!bounds) continue
        const name = typeof node.name === 'string' && node.name.trim() ? node.name.trim() : `Room ${rooms.length + 1}`
        const kind = classifyRoomStagingKind(name, typeof node.category === 'string' ? node.category : undefined)
        const isOutdoor = kind === 'patio' || kind === 'yard'
        seenRoomIds.add(node.id)
        rooms.push({
          id: node.id,
          levelId,
          name,
          kind,
          polygon: poly,
          centroid: [round3(centroid[0]), round3(centroid[1])],
          bounds,
          widthM: round3(bounds.maxX - bounds.minX),
          depthM: round3(bounds.maxZ - bounds.minZ),
          areaSqm: round2(areaSqM),
          areaSqft: round2(areaSqM * SQM_TO_SQFT),
          isOutdoor,
        })
      }
    }

    if (rooms.filter((r) => r.levelId === levelId).length === 0) {
      for (const baseRoom of fp.roomPolygons) {
        if (seenRoomIds.has(baseRoom.id)) continue
        const bounds = polygonBounds2D(baseRoom.polygon)
        if (!bounds) continue
        const { areaSqM, centroid } = polygonAreaAndCentroid(baseRoom.polygon)
        if (areaSqM < 1.0) continue
        const srcNode = nodes[baseRoom.id]
        const name =
          (typeof srcNode?.name === 'string' && srcNode.name.trim()) ||
          `Level Space ${rooms.length + 1}`
        const kind = classifyRoomStagingKind(name, typeof srcNode?.category === 'string' ? srcNode.category : undefined)
        rooms.push({
          id: baseRoom.id,
          levelId,
          name,
          kind: kind === 'general' && areaSqM >= 14 ? 'living' : kind,
          polygon: baseRoom.polygon,
          centroid: [round3(centroid[0]), round3(centroid[1])],
          bounds,
          widthM: round3(bounds.maxX - bounds.minX),
          depthM: round3(bounds.maxZ - bounds.minZ),
          areaSqm: round2(areaSqM),
          areaSqft: round2(areaSqM * SQM_TO_SQFT),
          isOutdoor: kind === 'patio' || kind === 'yard',
        })
      }
    }

    // Extract electrical receptacles for outlet proximity checks
    for (const node of Object.values(nodes)) {
      if (!belongsToLevel(nodes, node, levelId)) continue
      if (node.visible === false) continue
      if (node.type === 'electrical:device') {
        const devKind = String(node.deviceKind ?? node.kind ?? '').toLowerCase()
        if (devKind.includes('receptacle') || devKind.includes('outlet') || devKind.includes('gfci') || devKind.includes('usb')) {
          const pos = Array.isArray(node.position) ? node.position : null
          if (pos && typeof pos[0] === 'number' && typeof pos[2] === 'number') {
            outlets.push({
              id: node.id,
              levelId,
              x: round3(pos[0]),
              y: round3(typeof pos[1] === 'number' && Number.isFinite(pos[1]) ? pos[1] : 0),
              z: round3(pos[2]),
            })
          }
        }
      }
    }
  }

  const footprintBounds: XzBounds2D | null =
    Number.isFinite(minX) && Number.isFinite(maxX) && Number.isFinite(minZ) && Number.isFinite(maxZ)
      ? { minX: round3(minX), maxX: round3(maxX), minZ: round3(minZ), maxZ: round3(maxZ) }
      : rooms.length > 0
        ? {
            minX: round3(Math.min(...rooms.map((r) => r.bounds.minX))),
            maxX: round3(Math.max(...rooms.map((r) => r.bounds.maxX))),
            minZ: round3(Math.min(...rooms.map((r) => r.bounds.minZ))),
            maxZ: round3(Math.max(...rooms.map((r) => r.bounds.maxZ))),
          }
        : null

  return {
    levelIds: activeLevelIds,
    primaryLevelId,
    rooms,
    walls,
    doorPrisms,
    windowPrisms,
    outlets,
    footprintBounds,
  }
}

/**
 * Determine whether a 2D XZ point sits inside any enclosed interior room polygon.
 */
export function findContainingRoom(
  x: number,
  z: number,
  rooms: readonly FurnishingRoomAnalysis[],
): FurnishingRoomAnalysis | null {
  for (const room of rooms) {
    if (pointInPolygon2D(x, z, room.polygon)) {
      return room
    }
  }
  return null
}

/**
 * Minimum horizontal distance from an XZ point to any exterior wall segment (foundation check).
 */
export function minDistanceToExteriorWallM(
  x: number,
  z: number,
  walls: readonly FurnishingWallAnalysis[],
): number {
  let minD = Number.POSITIVE_INFINITY
  for (const w of walls) {
    if (!w.isExterior) continue
    const d = distancePointToSegment2D(x, z, w.start[0], w.start[1], w.end[0], w.end[1])
    if (d < minD) minD = d
  }
  return minD
}

/**
 * Find the longest solid (opening-free) wall segment bordering a room for anchoring TVs, beds, or sofas.
 */
export function findBestSolidWallForRoom(
  room: FurnishingRoomAnalysis,
  walls: readonly FurnishingWallAnalysis[],
): { wall: FurnishingWallAnalysis; midX: number; midZ: number; inwardNx: number; inwardNz: number; yawRad: number } | null {
  let bestScore = -1
  let best: {
    wall: FurnishingWallAnalysis
    midX: number
    midZ: number
    inwardNx: number
    inwardNz: number
    yawRad: number
  } | null = null

  for (const w of walls) {
    if (room.levelId && w.levelId && w.levelId !== room.levelId) continue
    const distToCenter = distancePointToSegment2D(
      room.centroid[0],
      room.centroid[1],
      w.start[0],
      w.start[1],
      w.end[0],
      w.end[1],
    )
    const maxReach = Math.hypot(room.widthM, room.depthM) * 0.65
    if (distToCenter > maxReach) continue

    // Clip wall span to this room's projected extent so continuous multi-room walls
    // evaluate each room's own bordering span instead of landing on an interior partition.
    let minRoomU = Number.POSITIVE_INFINITY
    let maxRoomU = Number.NEGATIVE_INFINITY
    for (const [vx, vz] of room.polygon) {
      const proj = (vx - w.start[0]) * w.ux + (vz - w.start[1]) * w.uz
      if (proj < minRoomU) minRoomU = proj
      if (proj > maxRoomU) maxRoomU = proj
    }
    const spanStartU = Math.max(0, minRoomU)
    const spanEndU = Math.min(w.lengthM, maxRoomU)
    if (spanEndU - spanStartU < 1.4) continue

    // Compute longest uninterrupted solid span on this wall within the room's extent
    const intervals = [...w.openingIntervals].sort((a, b) => a.startU - b.startU)
    let prevU = spanStartU
    let bestSpanLen = 0
    let bestSpanMidU = (spanStartU + spanEndU) / 2
    for (const iv of intervals) {
      if (iv.endU <= spanStartU) continue
      if (iv.startU >= spanEndU) break
      const clampedStart = Math.max(spanStartU, iv.startU)
      const clampedEnd = Math.min(spanEndU, iv.endU)
      const span = clampedStart - prevU
      if (span > bestSpanLen) {
        bestSpanLen = span
        bestSpanMidU = prevU + span / 2
      }
      prevU = Math.max(prevU, clampedEnd)
    }
    if (spanEndU - prevU > bestSpanLen) {
      bestSpanLen = spanEndU - prevU
      bestSpanMidU = prevU + (spanEndU - prevU) / 2
    }
    if (bestSpanLen < 1.4) continue

    // Orient inward normal toward room centroid from the clipped span midpoint
    const spanMidX = w.start[0] + w.ux * bestSpanMidU
    const spanMidZ = w.start[1] + w.uz * bestSpanMidU
    const toCenterX = room.centroid[0] - spanMidX
    const toCenterZ = room.centroid[1] - spanMidZ
    const dot = toCenterX * w.nx + toCenterZ * w.nz
    const inwardNx = dot >= 0 ? w.nx : -w.nx
    const inwardNz = dot >= 0 ? w.nz : -w.nz

    // Verify a probe point 0.4m inside the wall lands inside this room
    const px = spanMidX + inwardNx * 0.4
    const pz = spanMidZ + inwardNz * 0.4
    if (!pointInPolygon2D(px, pz, room.polygon)) continue

    // Prefer longer solid spans; slightly reward opening-free spans for TVs/beds
    const hasOpeningInSpan = intervals.some((iv) => iv.endU > spanStartU && iv.startU < spanEndU)
    const score = bestSpanLen + (hasOpeningInSpan ? 0 : 0.5)
    if (score > bestScore) {
      bestScore = score
      // Yaw so local +Z faces inward into the room
      const yawRad = Math.atan2(inwardNx, inwardNz)
      best = {
        wall: w,
        midX: round3(spanMidX),
        midZ: round3(spanMidZ),
        inwardNx,
        inwardNz,
        yawRad: round3(yawRad),
      }
    }
  }

  return best
}

/**
 * Construct an `OrientedPrismY` aligned with Three.js right-handed Y-up rotation (`rotation.y = yawRad`).
 * Three.js maps local `(lx, lz)` to `(lx*cos + lz*sin, -lx*sin + lz*cos)`, whereas
 * `@kruschdev/pascal-mep-kernel`'s `createOrientedPrismY` uses `(lx*cos - lz*sin, lx*sin + lz*cos)`.
 * Passing `sin: -Math.sin(yawRad)` aligns collision OBBs 1:1 with 3D meshes and 2D floorplans.
 */
export function createFurnishingPrismY(params: {
  readonly centerX: number
  readonly centerZ: number
  readonly yawRad: number
  readonly widthM: number
  readonly depthM: number
  readonly yMin: number
  readonly yMax: number
}): OrientedPrismY {
  return createOrientedPrismY({
    centerX: params.centerX,
    centerZ: params.centerZ,
    cos: Math.cos(params.yawRad),
    sin: -Math.sin(params.yawRad),
    lxMin: -params.widthM / 2,
    lxMax: params.widthM / 2,
    lzMin: -params.depthM / 2,
    lzMax: params.depthM / 2,
    yMin: params.yMin,
    yMax: params.yMax,
  })
}

function prismXzCorners(p: OrientedPrismY, halfShrinkXZ: number): readonly (readonly [number, number])[] {
  const sx = p.lxMax - p.lxMin > halfShrinkXZ * 2 + 0.005 ? halfShrinkXZ : 0
  const sz = p.lzMax - p.lzMin > halfShrinkXZ * 2 + 0.005 ? halfShrinkXZ : 0
  const lx0 = p.lxMin + sx
  const lx1 = p.lxMax - sx
  const lz0 = p.lzMin + sz
  const lz1 = p.lzMax - sz
  const { centerX, centerZ, cos, sin } = p
  return [
    [centerX + lx0 * cos - lz0 * sin, centerZ + lx0 * sin + lz0 * cos],
    [centerX + lx1 * cos - lz0 * sin, centerZ + lx1 * sin + lz0 * cos],
    [centerX + lx1 * cos - lz1 * sin, centerZ + lx1 * sin + lz1 * cos],
    [centerX + lx0 * cos - lz1 * sin, centerZ + lx0 * sin + lz1 * cos],
  ]
}

/**
 * Exact symmetric OBB-vs-OBB overlap test (2D SAT in XZ on all 4 rotated axes + Y interval overlap).
 * Optional `shrinkXZ` / `shrinkY` specify total penetration tolerances split symmetrically across both prisms
 * while guarding thin prisms (`heightM <= 0.06` keeps full Y span so `minY < maxY` is never violated).
 */
export function orientedPrismsIntersect(
  a: OrientedPrismY,
  b: OrientedPrismY,
  shrinkXZ = 0,
  shrinkY = 0,
): boolean {
  const halfY = Math.max(0, shrinkY) / 2
  const ayShrink = a.yMax - a.yMin > 0.06 ? halfY : 0
  const byShrink = b.yMax - b.yMin > 0.06 ? halfY : 0
  const aMinY = a.yMin + ayShrink
  const aMaxY = a.yMax - ayShrink
  const bMinY = b.yMin + byShrink
  const bMaxY = b.yMax - byShrink
  if (!(aMinY < aMaxY) || !(bMinY < bMaxY)) return false
  if (aMaxY <= bMinY + 1e-9 || bMaxY <= aMinY + 1e-9) return false

  // Fast AABB XZ broadphase
  if (
    a.aabb.maxX <= b.aabb.minX + 1e-9 ||
    b.aabb.maxX <= a.aabb.minX + 1e-9 ||
    a.aabb.maxZ <= b.aabb.minZ + 1e-9 ||
    b.aabb.maxZ <= a.aabb.minZ + 1e-9
  ) {
    return false
  }

  const halfXZ = Math.max(0, shrinkXZ) / 2
  const cornersA = prismXzCorners(a, halfXZ)
  const cornersB = prismXzCorners(b, halfXZ)
  const axes: readonly (readonly [number, number])[] = [
    [a.cos, a.sin],
    [-a.sin, a.cos],
    [b.cos, b.sin],
    [-b.sin, b.cos],
  ]

  for (const [ax, az] of axes) {
    let minA = Number.POSITIVE_INFINITY
    let maxA = Number.NEGATIVE_INFINITY
    for (const [cx, cz] of cornersA) {
      const proj = cx * ax + cz * az
      if (proj < minA) minA = proj
      if (proj > maxA) maxA = proj
    }
    let minB = Number.POSITIVE_INFINITY
    let maxB = Number.NEGATIVE_INFINITY
    for (const [cx, cz] of cornersB) {
      const proj = cx * ax + cz * az
      if (proj < minB) minB = proj
      if (proj > maxB) maxB = proj
    }
    if (maxA <= minB + 1e-9 || maxB <= minA + 1e-9) return false
  }

  return true
}

export type { CanonicalWall }
