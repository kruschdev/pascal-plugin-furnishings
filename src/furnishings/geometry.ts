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

import { createOrientedPrismY, extractNodeYawRad } from '@kruschdev/pascal-mep-kernel'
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
  resolveNodeLevelId,
} from '@kruschdev/pascal-mep-kernel/anatomy'
import {
  type BlueprintRoomFurnishingPlan,
  type BlueprintWallSide,
  ROOM_STAGING_KINDS,
  type RoomStagingKind,
  SQM_TO_SQFT,
  type OrientedPrismY,
  type SceneNodeLike,
  type Vec2,
  type XzBounds2D,
  round2,
  round3,
} from './types'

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
  readonly furnishingPlan?: BlueprintRoomFurnishingPlan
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

const VALID_ROOM_KINDS = new Set<string>(ROOM_STAGING_KINDS)

function parseRoomKindOverride(raw: unknown): RoomStagingKind | undefined {
  if (typeof raw !== 'string') return undefined
  const k = raw.trim().toLowerCase()
  return VALID_ROOM_KINDS.has(k) ? (k as RoomStagingKind) : undefined
}

function extractFurnishingPlan(node: SceneNodeLike | undefined): BlueprintRoomFurnishingPlan | undefined {
  if (!node) return undefined
  const meta = node.metadata as Record<string, unknown> | undefined
  if (!meta || typeof meta !== 'object') return undefined
  const rawPlan = meta.furnishingPlan as Record<string, unknown> | undefined
  const metaRoomKind = parseRoomKindOverride(meta.roomKind ?? meta.stagingKind)
  if (!rawPlan || typeof rawPlan !== 'object') {
    return metaRoomKind ? { roomKind: metaRoomKind } : undefined
  }
  const roomKind = parseRoomKindOverride(rawPlan.roomKind) ?? metaRoomKind
  const mode =
    rawPlan.mode === 'blueprint-only' || rawPlan.mode === 'blueprint-plus-auto' || rawPlan.mode === 'skip'
      ? rawPlan.mode
      : undefined
  const preferredAnchorWall =
    rawPlan.preferredAnchorWall === 'north' ||
    rawPlan.preferredAnchorWall === 'south' ||
    rawPlan.preferredAnchorWall === 'east' ||
    rawPlan.preferredAnchorWall === 'west' ||
    rawPlan.preferredAnchorWall === 'center' ||
    rawPlan.preferredAnchorWall === 'auto'
      ? rawPlan.preferredAnchorWall
      : undefined
  const bedSize =
    rawPlan.bedSize === 'king' ||
    rawPlan.bedSize === 'queen' ||
    rawPlan.bedSize === 'twin' ||
    rawPlan.bedSize === 'bunk'
      ? rawPlan.bedSize
      : undefined
  const items = Array.isArray(rawPlan.items) ? (rawPlan.items as BlueprintRoomFurnishingPlan['items']) : undefined
  return {
    ...(roomKind ? { roomKind } : {}),
    ...(mode ? { mode } : {}),
    ...(preferredAnchorWall ? { preferredAnchorWall } : {}),
    ...(bedSize ? { bedSize } : {}),
    ...(items ? { items } : {}),
  }
}

/**
 * Multilingual room name classifier for interior staging & exterior patios.
 *
 * Specific functional nouns (`bathroom`, `closet`/`W.I.C.`/`pantry`, `laundry`, `kitchen`,
 * `patio`/`balcony`, `office`, `dining`, `living`, `entryway`, `hallway`, `garage`) always
 * take precedence over generic prefixes (`master`, `primary`, `suite`, `guest`) so rooms
 * like "Master Bathroom" or "Master W.I.C." are never misclassified as bedrooms.
 */
export function classifyRoomStagingKind(name: string | undefined, category?: string): RoomStagingKind {
  const text = `${name ?? ''} ${category ?? ''}`.toLowerCase()
  if (/(\bbath\b|bathroom|salle\s*de\s*bain|\bw\.?c\.?\b|toilet|powder|\bpdr\.?\b|shower|\bbad\b)/.test(text)) {
    return 'bathroom'
  }
  // Distinguish a dedicated "Kitchen Pantry" (closet) from a compound "Kitchen & Pantry" (kitchen)
  if (/\bkitchen\s+pantry\b/.test(text)) return 'closet'
  if (/(kitchen|kitchenette|cuisine|k[üu]che|cocina)/.test(text)) return 'kitchen'
  if (/(laundry|washroom|\butility\b)/.test(text)) return 'laundry'
  if (/(\bw\.?\s*i\.?\s*c\.?\b|walk[-\s]*in|closet|wardrobe|dressing\s*room|linen|pantry|storage)/.test(text)) {
    return 'closet'
  }
  if (/(theater|cinema|media|home\s*theater|screening|game\s*room|gaming)/.test(text)) return 'media'
  if (/(living|salon|sejour|séjour|family|lounge|great\s*room|\bden\b|sitting|wohnzimmer|studio)/.test(text)) {
    return 'living'
  }
  if (/(dining|salle\s*[àa]\s*manger|breakfast|nook|esszimmer|comedor)/.test(text)) return 'dining'
  if (/(office|study|bureau|workspace|library|desk|arbeitszimmer|estudio)/.test(text)) return 'office'
  if (/(patio|deck|terrace|terrasse|balcony|balcon|porch|veranda|lanai|pool\s*deck|loggia)/.test(text)) return 'patio'
  if (/(yard|garden|jardin|lawn|courtyard|exterior|site|landscape)/.test(text)) return 'yard'
  if (/(entry|foyer|mudroom|vestibule|entr[ée]e|lobby)/.test(text)) return 'entryway'
  if (/(hall|corridor|couloir|passage|landing|stair)/.test(text)) return 'hallway'
  if (/(garage|carport|workshop|mechanical|boiler)/.test(text)) return 'garage'
  if (/(bed|chambre|master|primary|suite|guest\s*room|nursery|schlafzimmer|dormitorio)/.test(text)) return 'bedroom'
  return 'general'
}

const BATH_FIXTURE_RE = /(water-closet|toilet|lavatory|vanity|shower|bathtub|tub-shower|bidet|urinal)/i
const KITCHEN_FIXTURE_RE = /(kitchen-sink|dishwasher|garbage-disposal|range|cooktop)/i
const LAUNDRY_FIXTURE_RE = /(clothes-washer|\bwasher\b|dryer|laundry-sink|utility-sink)/i

function inferRoomKindFromFixtures(
  room: { levelId: string | null; polygon: readonly Vec2[] },
  nodes: Readonly<Record<string, SceneNodeLike>>,
): RoomStagingKind | null {
  let bathHits = 0
  let laundryHits = 0
  let kitchenHits = 0
  for (const n of Object.values(nodes)) {
    if (n.visible === false) continue
    if (n.type !== 'plumbing:fixture') continue
    if (room.levelId && !belongsToLevel(nodes, n, room.levelId)) continue
    const pos = Array.isArray(n.position) ? n.position : null
    if (!pos || typeof pos[0] !== 'number' || typeof pos[2] !== 'number') continue
    if (!pointInPolygon2D(pos[0], pos[2], room.polygon)) continue
    const fk = String(n.fixtureKind ?? n.kind ?? n.name ?? '')
    if (BATH_FIXTURE_RE.test(fk)) bathHits++
    else if (KITCHEN_FIXTURE_RE.test(fk)) kitchenHits++
    else if (LAUNDRY_FIXTURE_RE.test(fk)) laundryHits++
  }
  if (bathHits > 0) return 'bathroom'
  if (kitchenHits > 0) return 'kitchen'
  if (laundryHits > 0) return 'laundry'
  return null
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
        const furnishingPlan = extractFurnishingPlan(node)
        const nameKind = classifyRoomStagingKind(name, typeof node.category === 'string' ? node.category : undefined)
        const fixtureKind = inferRoomKindFromFixtures({ levelId, polygon: poly }, nodes)
        let kind: RoomStagingKind = furnishingPlan?.roomKind ?? nameKind
        // Evidence-based safety net: physical plumbing bath/laundry fixtures override misnamed/ambiguous rooms
        if (!furnishingPlan?.roomKind && fixtureKind) {
          if (fixtureKind === 'bathroom' || fixtureKind === 'laundry') {
            kind = fixtureKind
          } else if (fixtureKind === 'kitchen' && (kind === 'general' || kind === 'bedroom')) {
            kind = 'kitchen'
          }
        }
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
          ...(furnishingPlan ? { furnishingPlan } : {}),
        })
      }
    }

    for (const baseRoom of fp.roomPolygons) {
      if (seenRoomIds.has(baseRoom.id)) continue
      const bounds = polygonBounds2D(baseRoom.polygon)
      if (!bounds) continue
      const { areaSqM, centroid } = polygonAreaAndCentroid(baseRoom.polygon)
      if (areaSqM < 1.0) continue
      const alreadyCovered = rooms.some(
        (r) => r.levelId === levelId && pointInPolygon2D(centroid[0], centroid[1], r.polygon),
      )
      if (alreadyCovered) continue
      const srcNode = nodes[baseRoom.id]
      const furnishingPlan = extractFurnishingPlan(srcNode)
      const name =
        (typeof srcNode?.name === 'string' && srcNode.name.trim()) ||
        `Level Space ${rooms.length + 1}`
      const nameKind = classifyRoomStagingKind(
        name,
        typeof srcNode?.category === 'string' ? srcNode.category : undefined,
      )
      const fixtureKind = inferRoomKindFromFixtures({ levelId, polygon: baseRoom.polygon }, nodes)
      let kind: RoomStagingKind = furnishingPlan?.roomKind ?? nameKind
      if (!furnishingPlan?.roomKind && fixtureKind) {
        if (fixtureKind === 'bathroom' || fixtureKind === 'laundry') {
          kind = fixtureKind
        } else if (fixtureKind === 'kitchen' && (kind === 'general' || kind === 'bedroom')) {
          kind = 'kitchen'
        }
      } else if (!furnishingPlan?.roomKind && kind === 'general' && areaSqM >= 14) {
        kind = 'living'
      }
      seenRoomIds.add(baseRoom.id)
      rooms.push({
        id: baseRoom.id,
        levelId,
        name,
        kind,
        polygon: baseRoom.polygon,
        centroid: [round3(centroid[0]), round3(centroid[1])],
        bounds,
        widthM: round3(bounds.maxX - bounds.minX),
        depthM: round3(bounds.maxZ - bounds.minZ),
        areaSqm: round2(areaSqM),
        areaSqft: round2(areaSqM * SQM_TO_SQFT),
        isOutdoor: kind === 'patio' || kind === 'yard',
        ...(furnishingPlan ? { furnishingPlan } : {}),
      })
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

export type SolidWallAnchor = {
  readonly wall: FurnishingWallAnalysis
  readonly midX: number
  readonly midZ: number
  readonly inwardNx: number
  readonly inwardNz: number
  readonly yawRad: number
  readonly spanLenM: number
  readonly score: number
}

function cardinalAlignmentBonus(
  inwardNx: number,
  inwardNz: number,
  preferredSide?: BlueprintWallSide,
): number {
  if (!preferredSide || preferredSide === 'auto' || preferredSide === 'center') return 0
  // Pascal world axes: -Z = north (inward normal +Z), +Z = south (inward -Z), -X = west (inward +X), +X = east (inward -X)
  if (preferredSide === 'north' && inwardNz > 0.7) return 12
  if (preferredSide === 'south' && inwardNz < -0.7) return 12
  if (preferredSide === 'west' && inwardNx > 0.7) return 12
  if (preferredSide === 'east' && inwardNx < -0.7) return 12
  return 0
}

/**
 * Return all valid solid (opening-free) wall segments bordering a room, ranked best-first.
 * Supports optional cardinal preference (`north`/`south`/`east`/`west`) from blueprint plans
 * and enables multi-wall fallback when the top wall is obstructed by a door swing or fixture.
 */
export function findRankedSolidWallsForRoom(
  room: FurnishingRoomAnalysis,
  walls: readonly FurnishingWallAnalysis[],
  preferredSide?: BlueprintWallSide,
  options?: { readonly allowWindows?: boolean },
): SolidWallAnchor[] {
  const allowWindows = options?.allowWindows ?? false
  const candidates: SolidWallAnchor[] = []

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
    if (spanEndU - spanStartU < 1.1) continue

    // Compute longest uninterrupted span on this wall within the room's extent.
    // Floor-standing furniture (beds, desks, dressers) may back against windowed walls when
    // solid walls are obstructed by doors (`allowWindows: true`), while still preferring solid walls.
    const blockingIntervals = [...w.openingIntervals]
      .filter((iv) => !allowWindows || iv.kind === 'door')
      .sort((a, b) => a.startU - b.startU)
    let prevU = spanStartU
    let bestSpanLen = 0
    let bestSpanMidU = (spanStartU + spanEndU) / 2
    for (const iv of blockingIntervals) {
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
    if (bestSpanLen < 1.1) continue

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

    // Prefer longer spans; reward genuinely opening-free walls and blueprint preferred cardinal walls
    const hasAnyOpeningInSpan = w.openingIntervals.some((iv) => iv.endU > spanStartU && iv.startU < spanEndU)
    const hasDoorInSpan = w.openingIntervals.some(
      (iv) => iv.kind === 'door' && iv.endU > spanStartU && iv.startU < spanEndU,
    )
    const score =
      bestSpanLen +
      (hasAnyOpeningInSpan ? 0 : 0.8) +
      (hasDoorInSpan ? -0.4 : 0.4) +
      cardinalAlignmentBonus(inwardNx, inwardNz, preferredSide)
    const yawRad = Math.atan2(inwardNx, inwardNz)
    candidates.push({
      wall: w,
      midX: round3(spanMidX),
      midZ: round3(spanMidZ),
      inwardNx,
      inwardNz,
      yawRad: round3(yawRad),
      spanLenM: round3(bestSpanLen),
      score: round3(score),
    })
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates
}

/**
 * Find the longest solid (opening-free) wall segment bordering a room for anchoring TVs, beds, or sofas.
 */
export function findBestSolidWallForRoom(
  room: FurnishingRoomAnalysis,
  walls: readonly FurnishingWallAnalysis[],
  preferredSide?: BlueprintWallSide,
): { wall: FurnishingWallAnalysis; midX: number; midZ: number; inwardNx: number; inwardNz: number; yawRad: number } | null {
  const best = findRankedSolidWallsForRoom(room, walls, preferredSide)[0]
  if (!best) return null
  return {
    wall: best.wall,
    midX: best.midX,
    midZ: best.midZ,
    inwardNx: best.inwardNx,
    inwardNz: best.inwardNz,
    yawRad: best.yawRad,
  }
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

/**
 * Expand a wall-aligned door or window `OrientedPrismY` along its exact wall tangent (`alongPadM`)
 * and wall normal (`perpPadM`) axes, preserving diagonal wall orientation without AABB axis-swap bugs.
 */
export function expandOpeningPrism(
  p: OrientedPrismY,
  alongPadM: number,
  perpPadM: number,
): OrientedPrismY {
  const along = Math.max(0, Number.isFinite(alongPadM) ? alongPadM : 0)
  const perp = Math.max(0, Number.isFinite(perpPadM) ? perpPadM : 0)
  return createOrientedPrismY({
    centerX: p.centerX,
    centerZ: p.centerZ,
    cos: p.cos,
    sin: p.sin,
    lxMin: p.lxMin - along,
    lxMax: p.lxMax + along,
    lzMin: p.lzMin - perp,
    lzMax: p.lzMax + perp,
    yMin: p.yMin,
    yMax: p.yMax,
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

export type PlumbingFixtureKeepout = {
  readonly id: string
  readonly levelId: string | null
  readonly fixtureKind: string
  readonly label: string
  readonly bodyPrism: OrientedPrismY
  readonly accessPrism: OrientedPrismY
}

export type ArchitecturalObstaclePrism = {
  readonly id: string
  readonly levelId: string | null
  readonly obstacleKind: 'catalog-sku' | 'counter-slab'
  readonly label: string
  readonly isElevatedOnly: boolean
  readonly prism: OrientedPrismY
}

/**
 * Compute the oriented non-blocking clearance prism for a door opening.
 *
 * - Swinging hinged doors receive full swing / egress arc depth (`max(0.76m, 0.90 × openingWidth)`,
 *   clamped <= 1.05m) perpendicular to the wall face so furnishings never block door operation,
 *   with a tight `0.10m` jamb margin so adjacent wall furniture is not falsely rejected.
 * - Sliding, pocket, barn, bi-fold, and wide overhead garage doors receive a `0.65m` clear
 *   threshold approach zone on both sides.
 */
export function buildDoorClearancePrism(
  dp: OrientedPrismY,
  doorNode?: SceneNodeLike,
): OrientedPrismY {
  const openingWidth = Math.max(0.6, dp.lxMax - dp.lxMin)
  const metaText = `${String(doorNode?.doorType ?? '')} ${String(doorNode?.swingDirection ?? '')} ${String(doorNode?.name ?? '')}`
  const isNonSwinging =
    /(pocket|sliding|barn|bifold|bi-fold|overhead|o\.h\.d\.)/i.test(metaText) ||
    openingWidth >= 2.2
  const alongPad = 0.1
  const perpPad = isNonSwinging
    ? 0.65
    : Math.max(0.76, Math.min(1.05, openingWidth * 0.9))
  return expandOpeningPrism(dp, alongPad, perpPad)
}

const SKIP_PLUMBING_KEEPOUT_RE =
  /^(hose-bibb|cleanout|floor-drain|garbage-disposal|sump-pump|water-meter|backflow|prv|gas-meter)$/i

/**
 * Extract 3D body prisms AND front entry/access clearance zones (IPC 405.3.1 / IRC R307.1 / NKBA)
 * for all interior plumbing fixtures (showers, tubs, toilets, vanities, sinks, washers, dishwashers).
 *
 * - Showers & tubs: `0.61m` (24") front step-in / door clearance along `+localZ`
 * - Toilets, vanities, sinks, dishwashers, washers: `0.53m` (21") front access clearance along `+localZ`
 */
export function buildPlumbingFixtureKeepoutPrisms(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  targetLevelId?: string | null,
): readonly PlumbingFixtureKeepout[] {
  const out: PlumbingFixtureKeepout[] = []
  for (const n of Object.values(nodes)) {
    if (n.visible === false || n.type !== 'plumbing:fixture') continue
    const pos = Array.isArray(n.position) ? n.position : null
    if (!pos || typeof pos[0] !== 'number' || typeof pos[2] !== 'number') continue
    if (!Number.isFinite(pos[0]) || !Number.isFinite(pos[2])) continue
    const fk = String(n.fixtureKind ?? n.kind ?? '').toLowerCase()
    if (SKIP_PLUMBING_KEEPOUT_RE.test(fk)) continue
    const lv = resolveNodeLevelId(nodes, n)
    if (targetLevelId && lv && lv !== targetLevelId) continue

    const [defW, defD, defH, accessDepthM]: [number, number, number, number] =
      fk === 'bathtub'
        ? [1.62, 0.78, 0.65, 0.61]
        : fk === 'tub-shower-combo'
          ? [1.62, 0.78, 2.05, 0.61]
          : fk === 'shower'
            ? [1.15, 0.92, 2.05, 0.61]
            : fk === 'lavatory'
              ? [0.85, 0.56, 0.86, 0.53]
              : fk === 'water-closet'
                ? [0.46, 0.72, 0.78, 0.53]
                : fk === 'kitchen-sink' || fk === 'dishwasher' || fk === 'clothes-washer' || fk === 'laundry-sink'
                  ? [0.72, 0.66, 0.88, 0.53]
                  : [0.75, 0.75, 0.9, 0.45]

    const posDim = (v: unknown): number | undefined =>
      typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined
    const py = typeof pos[1] === 'number' && Number.isFinite(pos[1]) && pos[1] > 0 ? pos[1] : 0
    const fw = Math.max(0.01, posDim(n.widthM) ?? defW)
    const fd = Math.max(0.01, posDim(n.depthM) ?? defD)
    const fh = Math.max(0.01, posDim(n.heightM) ?? defH)
    const yawRad = extractNodeYawRad(n.rotation)

    const bodyPrism = createFurnishingPrismY({
      centerX: pos[0],
      centerZ: pos[2],
      yawRad,
      widthM: fw,
      depthM: fd,
      yMin: 0,
      yMax: py + fh,
    })
    const accessPrism = createOrientedPrismY({
      centerX: pos[0],
      centerZ: pos[2],
      cos: Math.cos(yawRad),
      sin: -Math.sin(yawRad),
      lxMin: -fw / 2,
      lxMax: fw / 2,
      lzMin: fd / 2,
      lzMax: fd / 2 + accessDepthM,
      yMin: 0,
      yMax: Math.max(py + fh, 2.0),
    })

    out.push({
      id: n.id,
      levelId: lv,
      fixtureKind: fk || 'fixture',
      label: typeof n.name === 'string' && n.name.trim() ? n.name.trim() : fk || 'Plumbing Fixture',
      bodyPrism,
      accessPrism,
    })
  }
  return out
}

/**
 * Extract 3D prisms for built-in architectural obstacles (`catalog:sku-item` appliances/cabinets/soundbars
 * and `surfaces:counter-slab` islands/counters/hearths) so furnishings never collide with millwork or appliances.
 */
export function buildArchitecturalObstaclePrisms(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  targetLevelId?: string | null,
): readonly ArchitecturalObstaclePrism[] {
  const out: ArchitecturalObstaclePrism[] = []
  for (const n of Object.values(nodes)) {
    if (n.visible === false) continue
    if (n.type !== 'catalog:sku-item' && n.type !== 'surfaces:counter-slab') continue
    const pos = Array.isArray(n.position) ? n.position : null
    if (!pos || typeof pos[0] !== 'number' || typeof pos[2] !== 'number') continue
    if (!Number.isFinite(pos[0]) || !Number.isFinite(pos[2])) continue
    const lv = resolveNodeLevelId(nodes, n)
    if (targetLevelId && lv && lv !== targetLevelId) continue

    const py = typeof pos[1] === 'number' && Number.isFinite(pos[1]) ? pos[1] : 0
    const yawRad = extractNodeYawRad(n.rotation)
    const posDim = (v: unknown): number | undefined =>
      typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined

    if (n.type === 'surfaces:counter-slab') {
      const fw = Math.max(0.01, posDim(n.widthM) ?? posDim(n.lengthM) ?? 1.2)
      const fd = Math.max(0.01, posDim(n.depthM) ?? 0.65)
      const thick = Math.max(0.02, posDim(n.thicknessM) ?? 0.04)
      out.push({
        id: n.id,
        levelId: lv,
        obstacleKind: 'counter-slab',
        label: typeof n.name === 'string' && n.name.trim() ? n.name.trim() : 'Counter / Hearth Slab',
        isElevatedOnly: false,
        prism: createFurnishingPrismY({
          centerX: pos[0],
          centerZ: pos[2],
          yawRad,
          widthM: fw,
          depthM: fd,
          yMin: 0,
          yMax: Math.max(py + thick, 0.36),
        }),
      })
    } else {
      const fw = Math.max(0.01, posDim(n.widthM) ?? 0.75)
      const fd = Math.max(0.01, posDim(n.depthM) ?? 0.65)
      const fh = Math.max(0.01, posDim(n.heightM) ?? 0.9)
      out.push({
        id: n.id,
        levelId: lv,
        obstacleKind: 'catalog-sku',
        label: typeof n.name === 'string' && n.name.trim() ? n.name.trim() : String(n.sku ?? 'Catalog Item'),
        isElevatedOnly: py >= 2.0,
        prism: createFurnishingPrismY({
          centerX: pos[0],
          centerZ: pos[2],
          yawRad,
          widthM: fw,
          depthM: fd,
          yMin: py,
          yMax: py + fh,
        }),
      })
    }
  }
  return out
}

export type { CanonicalWall }
