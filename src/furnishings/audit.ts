/**
 * Ergonomics, Clearance, AV Acoustics, Electrical Coordination & Botanical Audit Engine
 * (`src/furnishings/audit.ts`).
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, or `next` imports.
 */

import {
  extractNodeYawRad,
  type OrientedPrismY,
} from '@kruschdev/pascal-mep-kernel'
import {
  type CanonicalWall,
  compileBuildingAnatomy,
  findNearestWallToPoint,
  isPointEnclosedByWalls,
  resolveNodeLevelId,
} from '@kruschdev/pascal-mep-kernel/anatomy'
import { deriveDisplayDimensionsM, getFurnishingSpec } from './catalog'
import {
  type FurnishingWallAnalysis,
  buildArchitecturalObstaclePrisms,
  buildDoorClearancePrism,
  buildPlumbingFixtureKeepoutPrisms,
  createFurnishingPrismY,
  expandOpeningPrism,
  extractBuildingFurnishingsAnatomy,
  findContainingRoom,
  minDistanceToExteriorWallM,
  orientedPrismsIntersect,
} from './geometry'
import {
  PLANT_MATURITY_SCALE,
  type PlantMaturity,
  type SceneNodeLike,
  round2,
} from './types'

export type AuditSeverity = 'error' | 'warning' | 'info'

export type FurnishingAuditFinding = {
  readonly code: string
  readonly severity: AuditSeverity
  readonly category: 'clearance' | 'ergonomics' | 'av-acoustics' | 'electrical' | 'botanical'
  readonly nodeId: string
  readonly relatedNodeId?: string
  readonly roomName: string
  readonly message: string
  readonly recommendation: string
}

export type FurnishingAuditResult = {
  readonly passed: boolean
  readonly errorCount: number
  readonly warningCount: number
  readonly infoCount: number
  readonly totalItemsAudited: number
  readonly totalElectricalDemandW: number
  readonly findings: readonly FurnishingAuditFinding[]
}

type AuditedItem = {
  readonly node: SceneNodeLike
  readonly levelId: string | null
  readonly kind: string
  readonly label: string
  readonly roomName: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  readonly widthM: number
  readonly depthM: number
  readonly heightM: number
  readonly wattageW: number
  readonly isFloorCovering: boolean
  readonly isDeskTopItem: boolean
  readonly isWallMounted: boolean
  readonly isCeilingMounted: boolean
  readonly isHardwiredLight: boolean
  readonly indoorOnly: boolean
  readonly outdoorOnly: boolean
  readonly minFoundationClearanceM: number
  readonly prism: OrientedPrismY
}

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function sameLevel(a: string | null, b: string | null): boolean {
  return !a || !b || a === b
}

function roomLevelKey(levelId: string | null, roomName: string): string {
  return `${levelId ?? ''}::${roomName}`
}

function extractAuditedItems(nodes: Readonly<Record<string, SceneNodeLike>>): AuditedItem[] {
  const out: AuditedItem[] = []
  for (const node of Object.values(nodes)) {
    if (node.visible === false) continue
    if (
      node.type !== 'furnishings:item' &&
      node.type !== 'furnishings:electronics' &&
      node.type !== 'furnishings:plant'
    ) {
      continue
    }
    const kind = String(node.itemKind ?? node.plantKind ?? '')
    const spec = getFurnishingSpec(kind)
    const pos = Array.isArray(node.position) ? node.position : [0, 0, 0]
    const x = safeNum(pos[0])
    const y = safeNum(pos[1], spec?.defaultElevationM ?? 0)
    const z = safeNum(pos[2])
    const yaw = extractNodeYawRad(node.rotation)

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
      const matKey = String(node.maturity ?? 'mature') as PlantMaturity
      const scale = PLANT_MATURITY_SCALE[matKey] ?? 1.0
      const canopyR = Math.max(0.01, safeNum(node.canopyRadiusM, (spec?.widthM ?? 1.0) / 2))
      widthM = Math.max(0.01, canopyR * 2 * scale)
      const isLinearPlant = kind === 'bush-hedge-row' || kind === 'plant-succulent-trough'
      depthM = Math.max(0.01, isLinearPlant ? (spec?.depthM ?? 0.5) * scale : canopyR * 2 * scale)
      heightM = Math.max(0.01, safeNum(node.heightM, spec?.heightM ?? 1.2) * scale)
    }

    const qty = Math.max(1, Math.round(safeNum(node.quantity, 1)))
    const unitW = Math.max(0, safeNum(node.wattageW, spec?.wattageW ?? 0))

    const prism = createFurnishingPrismY({
      centerX: x,
      centerZ: z,
      yawRad: yaw,
      widthM,
      depthM,
      yMin: y,
      yMax: y + heightM,
    })

    const isWallMounted =
      kind === 'vent-grille-return-flush'
        ? y < 2.1
        : Boolean(spec?.isWallMounted || node.mountStyle === 'wall-mount')
    const isCeilingMounted =
      kind === 'vent-grille-return-flush'
        ? y >= 2.1
        : Boolean(spec?.isCeilingMounted || node.mountStyle === 'ceiling-mount')

    out.push({
      node,
      levelId: resolveNodeLevelId(nodes, node),
      kind,
      label: typeof node.name === 'string' && node.name.trim() ? node.name : (spec?.label ?? kind),
      roomName: String(node.roomName ?? node.zoneName ?? 'Unassigned'),
      x,
      y,
      z,
      yaw,
      widthM,
      depthM,
      heightM,
      wattageW: unitW * qty,
      isFloorCovering: Boolean(spec?.isFloorCovering),
      isDeskTopItem: Boolean(spec?.isDeskTopItem || node.mountStyle === 'desk'),
      isWallMounted,
      isCeilingMounted,
      isHardwiredLight: Boolean(spec?.isHardwiredLight),
      indoorOnly: Boolean(spec?.indoorOnly),
      outdoorOnly: Boolean(spec?.outdoorOnly),
      minFoundationClearanceM: spec?.minFoundationClearanceM ?? 0,
      prism,
    })
  }
  return out
}

export function auditSceneFurnishings(
  nodes: Readonly<Record<string, SceneNodeLike>>,
): FurnishingAuditResult {
  const anatomy = extractBuildingFurnishingsAnatomy(nodes)
  const items = extractAuditedItems(nodes)
  const findings: FurnishingAuditFinding[] = []

  const kernelAnatomy = compileBuildingAnatomy(nodes)
  const getCanonicalLevelWalls = (levelId: string | null): readonly CanonicalWall[] => {
    if (levelId) {
      return kernelAnatomy.getWalls(levelId)
    }
    if (anatomy.primaryLevelId) {
      const lw = kernelAnatomy.getWalls(anatomy.primaryLevelId)
      if (lw.length > 0) return lw
    }
    return kernelAnatomy.getWalls(null)
  }
  const isWithinInteriorWallTolerance = (
    x: number,
    z: number,
    levelWalls: readonly CanonicalWall[],
    furnishingWalls: readonly FurnishingWallAnalysis[],
  ): boolean => {
    const proj = findNearestWallToPoint(x, z, levelWalls)
    if (!proj) return false
    const halfThick = proj.wall.thicknessM / 2
    if (proj.distM > halfThick + 0.12) return false
    const fw = furnishingWalls.find((w) => w.id === proj.wall.id)
    if (fw && fw.exteriorNormalSign !== 0) {
      const signedOutward = proj.perpDistM * fw.exteriorNormalSign
      if (signedOutward > halfThick + 0.03) return false
    }
    return true
  }
  const isUnzonedOutdoor = (x: number, z: number, levelId: string | null): boolean => {
    const levelWalls = getCanonicalLevelWalls(levelId)
    if (levelWalls.length < 3) return false
    const fw = levelId ? anatomy.walls.filter((w) => !w.levelId || w.levelId === levelId) : anatomy.walls
    if (!fw.some((w) => w.exteriorNormalSign !== 0)) return false
    if (isWithinInteriorWallTolerance(x, z, levelWalls, fw)) return false
    return !isPointEnclosedByWalls(x, z, levelWalls)
  }

  const totalElectricalDemandW = round2(
    items.reduce((sum, it) => sum + (it.isHardwiredLight ? 0 : it.wattageW), 0),
  )

  // 1. FRN-CLR-01: Floor-standing furniture & potted indoor plant footprint overlap check
  const isInGroundPlant = (it: AuditedItem): boolean =>
    it.node.type === 'furnishings:plant' && String(it.node.placement ?? '') === 'in-ground'

  const isDiningTuckPair = (a: AuditedItem, b: AuditedItem): boolean =>
    (a.kind === 'dining-chair' && b.kind.startsWith('dining-table')) ||
    (b.kind === 'dining-chair' && a.kind.startsWith('dining-table'))

  const solidFloorItems = items.filter(
    (it) =>
      !isInGroundPlant(it) &&
      !it.isFloorCovering &&
      !it.isDeskTopItem &&
      !it.isWallMounted &&
      !it.isCeilingMounted,
  )
  for (let i = 0; i < solidFloorItems.length; i++) {
    for (let j = i + 1; j < solidFloorItems.length; j++) {
      const a = solidFloorItems[i]!
      const b = solidFloorItems[j]!
      if (a.levelId && b.levelId && a.levelId !== b.levelId) continue
      if (isDiningTuckPair(a, b)) continue
      // Symmetric exact OBB-vs-OBB SAT overlap with 4cm XZ / 2cm Y flush tolerance (thin heights <= 0.06m skip Y shrink)
      if (orientedPrismsIntersect(a.prism, b.prism, 0.04, 0.02)) {
        findings.push({
          code: 'FRN-CLR-01',
          severity: 'error',
          category: 'clearance',
          nodeId: a.node.id,
          relatedNodeId: b.node.id,
          roomName: a.roomName,
          message: `"${a.label}" overlaps "${b.label}" in 3D space.`,
          recommendation: 'Separate footprints by at least 0.05m (or 0.76m for an active walkway).',
        })
      }
    }
  }

  // 1b. FRN-CLR-01 (wall-mounted & elevated AV pass): Catch overlapping wall-mounted items or soundbar-inside-TV
  const wallMountedItems = items.filter(
    (it) =>
      it.node.type !== 'furnishings:plant' &&
      it.kind !== 'curtain-drape' &&
      (it.isWallMounted || (it.node.type === 'furnishings:electronics' && it.y >= 0.35)),
  )
  for (let i = 0; i < wallMountedItems.length; i++) {
    for (let j = i + 1; j < wallMountedItems.length; j++) {
      const a = wallMountedItems[i]!
      const b = wallMountedItems[j]!
      if (!sameLevel(a.levelId, b.levelId)) continue
      // Pass 1b audits wall-mounted items against wall-mounted items and elevated AV (e.g. soundbar inside wall TV);
      // pairs where neither item is wall-mounted are either audited in Pass 1 or exempt desktop accessories.
      if (!a.isWallMounted && !b.isWallMounted) continue
      if (orientedPrismsIntersect(a.prism, b.prism, 0.02, 0.02)) {
        findings.push({
          code: 'FRN-CLR-01',
          severity: 'error',
          category: 'clearance',
          nodeId: a.node.id,
          relatedNodeId: b.node.id,
          roomName: a.roomName,
          message: `Wall-mounted "${a.label}" overlaps "${b.label}" on the same wall plane.`,
          recommendation: 'Relocate wall-mounted displays, art, sconces, soundbars, and HVAC registers so they do not intersect.',
        })
      }
    }
  }

  // 1b-ii. FRN-CLR-01 (built-in millwork, counter-slabs, hearths & catalog SKU appliances)
  const archObstacles = buildArchitecturalObstaclePrisms(nodes)
  if (archObstacles.length > 0) {
    for (const it of items) {
      if (isInGroundPlant(it) || it.isFloorCovering || it.isCeilingMounted || it.isDeskTopItem) continue
      if (it.kind === 'curtain-drape') continue
      for (const obs of archObstacles) {
        if (!sameLevel(it.levelId, obs.levelId)) continue
        // Allow counter/bar stools to tuck slightly under a kitchen island / bar counter overhang
        if (it.kind === 'bar-stool' && obs.obstacleKind === 'counter-slab') continue
        if (orientedPrismsIntersect(it.prism, obs.prism, 0.04, 0.02)) {
          findings.push({
            code: 'FRN-CLR-01',
            severity: 'error',
            category: 'clearance',
            nodeId: it.node.id,
            relatedNodeId: obs.id,
            roomName: it.roomName,
            message: `"${it.label}" overlaps built-in/appliance "${obs.label}" in 3D space.`,
            recommendation: 'Separate furnishings from appliances, tall cabinets, islands, and fireplace hearths.',
          })
          break
        }
      }
    }
  }

  // 1c. FRN-CLR-04: Floor HVAC supply register airflow obstruction check (covered by furniture or rug)
  const floorHvacGrates = items.filter((it) => it.kind === 'vent-grate-floor-brass')
  const floorRegisterBlockers = items.filter(
    (it) =>
      it.kind !== 'vent-grate-floor-brass' &&
      !it.isWallMounted &&
      !it.isCeilingMounted &&
      !it.isDeskTopItem &&
      (it.kind === 'area-rug-rect' || it.kind === 'area-rug-round' || !it.isFloorCovering),
  )
  for (const grate of floorHvacGrates) {
    const airflowPrism = createFurnishingPrismY({
      centerX: grate.x,
      centerZ: grate.z,
      yawRad: grate.yaw,
      widthM: grate.widthM,
      depthM: grate.depthM,
      yMin: grate.y,
      yMax: grate.y + Math.max(grate.heightM, 0.5),
    })
    for (const blocker of floorRegisterBlockers) {
      if (!sameLevel(grate.levelId, blocker.levelId)) continue
      if (orientedPrismsIntersect(airflowPrism, blocker.prism, 0.02, 0)) {
        findings.push({
          code: 'FRN-CLR-04',
          severity: 'warning',
          category: 'clearance',
          nodeId: grate.node.id,
          relatedNodeId: blocker.node.id,
          roomName: grate.roomName,
          message: `Floor HVAC register "${grate.label}" is obstructed by "${blocker.label}".`,
          recommendation: 'Keep at least 0.15m clearance around floor supply registers so conditioned airflow is not blocked.',
        })
        break
      }
    }
  }

  // 1d. FRN-CLR-05: Indoor-only items (e.g. HVAC registers/grilles) placed in outdoor zones or unzoned yards
  for (const it of items) {
    if (!it.indoorOnly || it.node.type === 'furnishings:plant') continue
    const levelRooms = it.levelId
      ? anatomy.rooms.filter((r) => !r.levelId || r.levelId === it.levelId)
      : anatomy.rooms
    const insideRoom = findContainingRoom(it.x, it.z, levelRooms)
    const unzonedOutdoor = !insideRoom && isUnzonedOutdoor(it.x, it.z, it.levelId)
    if (insideRoom?.isOutdoor || unzonedOutdoor) {
      findings.push({
        code: 'FRN-CLR-05',
        severity: 'warning',
        category: 'clearance',
        nodeId: it.node.id,
        roomName: insideRoom?.name ?? it.roomName,
        message: insideRoom
          ? `Indoor-only item "${it.label}" is placed in outdoor zone "${insideRoom.name}".`
          : `Indoor-only item "${it.label}" is placed outdoors outside the enclosed building envelope.`,
        recommendation: 'Relocate indoor-only items and HVAC registers inside conditioned interior spaces.',
      })
    }
  }

  // 2. FRN-CLR-02: Door swing / egress pathway obstruction check (full swing arc or sliding threshold, same level only)
  for (const it of items) {
    if (it.isFloorCovering || it.isCeilingMounted || it.isDeskTopItem || it.kind === 'curtain-drape') continue
    for (const dp of anatomy.doorPrisms) {
      if (it.levelId && dp.levelId && it.levelId !== dp.levelId) continue
      const expanded = buildDoorClearancePrism(dp, nodes[dp.id])
      if (orientedPrismsIntersect(it.prism, expanded)) {
        findings.push({
          code: 'FRN-CLR-02',
          severity: 'error',
          category: 'clearance',
          nodeId: it.node.id,
          relatedNodeId: dp.id,
          roomName: it.roomName,
          message: `"${it.label}" obstructs door swing / egress clearance zone (${dp.id}).`,
          recommendation: 'Maintain unobstructed swing/threshold clearance at all doorways (full door leaf arc for hinged doors, >= 0.65m approach for sliding/pocket doors).',
        })
        break
      }
    }
  }
  // 2a-ii. FRN-CLR-02 (millwork, vanity counters & catalog appliances vs doors — full 3D [yMin, yMax] check)
  for (const obs of archObstacles) {
    for (const dp of anatomy.doorPrisms) {
      if (obs.levelId && dp.levelId && obs.levelId !== dp.levelId) continue
      const expanded = buildDoorClearancePrism(dp, nodes[dp.id])
      if (orientedPrismsIntersect(obs.prism, expanded)) {
        findings.push({
          code: 'FRN-CLR-02',
          severity: 'error',
          category: 'clearance',
          nodeId: obs.id,
          relatedNodeId: dp.id,
          roomName: String(nodes[obs.id]?.roomName ?? 'Unassigned'),
          message: `Built-in/appliance "${obs.label}" obstructs door swing / egress clearance zone (${dp.id}).`,
          recommendation: 'Relocate vanity tops, counters, and appliances completely outside doorway swing and threshold clearance zones.',
        })
        break
      }
    }
  }

  // 2c. FRN-CLR-06: Plumbing fixture & shower/tub entry access clearance check (IPC 405.3.1 / IRC R307.1 / NKBA)
  const plumbingKeepouts = buildPlumbingFixtureKeepoutPrisms(nodes)
  if (plumbingKeepouts.length > 0) {
    for (const it of items) {
      if (isInGroundPlant(it) || it.isFloorCovering || it.isCeilingMounted || it.isDeskTopItem) continue
      if (it.kind === 'curtain-drape') continue
      for (const kp of plumbingKeepouts) {
        if (!sameLevel(it.levelId, kp.levelId)) continue
        if (orientedPrismsIntersect(it.prism, kp.bodyPrism, 0.03, 0.02)) {
          findings.push({
            code: 'FRN-CLR-06',
            severity: 'error',
            category: 'clearance',
            nodeId: it.node.id,
            relatedNodeId: kp.id,
            roomName: it.roomName,
            message: `"${it.label}" overlaps plumbing fixture "${kp.label}" (${kp.fixtureKind}).`,
            recommendation: 'Relocate furnishings completely outside shower stalls, tubs, toilets, vanities, sinks, and laundry appliances.',
          })
          break
        }
        const isFlushHighWallDecor = it.isWallMounted && it.y >= 1.2 && it.depthM <= 0.18
        if (!isFlushHighWallDecor && orientedPrismsIntersect(it.prism, kp.accessPrism, 0.03, 0.02)) {
          findings.push({
            code: 'FRN-CLR-06',
            severity: 'error',
            category: 'clearance',
            nodeId: it.node.id,
            relatedNodeId: kp.id,
            roomName: it.roomName,
            message: `"${it.label}" blocks front entry / access clearance for "${kp.label}" (${kp.fixtureKind}).`,
            recommendation: 'Maintain >= 0.61m (24") unobstructed step-in clearance in front of showers/tubs and >= 0.53m (21") in front of toilets, vanities, sinks, and washers.',
          })
          break
        }
      }
    }

    // 2c-ii. FRN-CLR-06 (vanity/counter slabs & catalog appliances vs showers, tubs & toilets — full 3D check)
    const COUNTER_HOSTED_FIXTURE_RE = /^(lavatory|kitchen-sink|dishwasher|laundry-sink|clothes-washer)$/i
    const SINK_BASIN_FIXTURE_RE = /^(lavatory|kitchen-sink|laundry-sink)$/i
    for (const obs of archObstacles) {
      for (const kp of plumbingKeepouts) {
        if (!sameLevel(obs.levelId, kp.levelId)) continue
        if (obs.obstacleKind === 'counter-slab' && COUNTER_HOSTED_FIXTURE_RE.test(kp.fixtureKind)) continue
        if (obs.obstacleKind === 'catalog-sku' && SINK_BASIN_FIXTURE_RE.test(kp.fixtureKind)) continue
        if (orientedPrismsIntersect(obs.prism, kp.bodyPrism, 0.03, 0.02)) {
          findings.push({
            code: 'FRN-CLR-06',
            severity: 'error',
            category: 'clearance',
            nodeId: obs.id,
            relatedNodeId: kp.id,
            roomName: String(nodes[obs.id]?.roomName ?? 'Unassigned'),
            message: `Built-in/appliance "${obs.label}" overlaps plumbing fixture "${kp.label}" (${kp.fixtureKind}).`,
            recommendation: 'Align vanity tops strictly over lavatory sinks and keep counters/appliances clear of showers, tubs, and toilets.',
          })
          break
        }
        if (orientedPrismsIntersect(obs.prism, kp.accessPrism, 0.03, 0.02)) {
          findings.push({
            code: 'FRN-CLR-06',
            severity: 'error',
            category: 'clearance',
            nodeId: obs.id,
            relatedNodeId: kp.id,
            roomName: String(nodes[obs.id]?.roomName ?? 'Unassigned'),
            message: `Built-in/appliance "${obs.label}" blocks front entry / access clearance for "${kp.label}" (${kp.fixtureKind}).`,
            recommendation: 'Keep vanity counters and appliances outside the 24" shower/tub entry zone and 21" toilet access zone.',
          })
          break
        }
      }
    }
  }

  // 2b. FRN-CLR-03: Wall-mounted item / tall furniture window glazing occlusion check
  for (const it of items) {
    if (it.isFloorCovering || it.isCeilingMounted || it.isDeskTopItem) continue
    if (it.kind === 'curtain-drape' || it.node.type === 'furnishings:plant') continue
    const isWallMounted =
      it.isWallMounted ||
      it.kind === 'tv-oled-wall' ||
      it.kind === 'wall-art-framed' ||
      it.kind === 'light-wall-sconce' ||
      it.kind === 'light-exterior-sconce' ||
      it.kind === 'projector-screen'
    if (!isWallMounted && it.heightM < 1.4) continue

    for (const wp of anatomy.windowPrisms) {
      if (it.levelId && wp.levelId && it.levelId !== wp.levelId) continue
      // Expand 0.04m along the wall tangent and 0.35m perpendicular to the wall plane in
      // `wp`'s exact wall-aligned `(cos, sin)` frame so diagonal walls work identically to cardinal walls.
      const expanded = expandOpeningPrism(wp, 0.04, 0.35)
      if (orientedPrismsIntersect(it.prism, expanded)) {
        findings.push({
          code: 'FRN-CLR-03',
          severity: 'error',
          category: 'clearance',
          nodeId: it.node.id,
          roomName: it.roomName,
          message: `"${it.label}" overlaps window opening (${wp.id}).`,
          recommendation: 'Mount TVs, wall decor, sconces, and tall storage on solid opening-free wall spans.',
        })
        break
      }
    }
  }

  // 3. FRN-ERG-01: Coffee table to sofa ergonomic reach (0.35m - 0.60m ideal along sofa forward axis)
  const sofas = items.filter((it) => it.kind.startsWith('sofa-') || it.kind === 'loveseat')
  const coffeeTables = items.filter((it) => it.kind === 'coffee-table')
  for (const ct of coffeeTables) {
    let nearestDist = Number.POSITIVE_INFINITY
    for (const sf of sofas) {
      if (sf.roomName !== ct.roomName || !sameLevel(sf.levelId, ct.levelId)) continue
      const dx = ct.x - sf.x
      const dz = ct.z - sf.z
      const fwdX = Math.sin(sf.yaw)
      const fwdZ = Math.cos(sf.yaw)
      const latX = Math.cos(sf.yaw)
      const latZ = -Math.sin(sf.yaw)
      const forwardCenter = dx * fwdX + dz * fwdZ
      const lateralCenter = dx * latX + dz * latZ
      const relYaw = ct.yaw - sf.yaw
      const absSin = Math.abs(Math.sin(relYaw))
      const absCos = Math.abs(Math.cos(relYaw))
      const ctHalfFwd = (ct.widthM / 2) * absSin + (ct.depthM / 2) * absCos
      const ctHalfLat = (ct.widthM / 2) * absCos + (ct.depthM / 2) * absSin
      // Only evaluate coffee tables positioned in front of the sofa within its lateral span
      if (forwardCenter < -sf.depthM / 2) continue
      if (Math.abs(lateralCenter) - sf.widthM / 2 - ctHalfLat > 0.15) continue
      const edgeDist = forwardCenter - sf.depthM / 2 - ctHalfFwd
      if (edgeDist < nearestDist) nearestDist = edgeDist
    }
    if (Number.isFinite(nearestDist) && nearestDist < 0.35) {
      findings.push({
        code: 'FRN-ERG-01',
        severity: 'warning',
        category: 'ergonomics',
        nodeId: ct.node.id,
        roomName: ct.roomName,
        message: `Coffee table is only ${round2(Math.max(0, nearestDist))}m from sofa front seat edge (< 0.35m legroom).`,
        recommendation: 'Position coffee table 0.35m–0.55m (14"–22") from the front sofa seat edge.',
      })
    }
  }

  // 4. FRN-AV-01: TV / display viewing distance & eye-level mount check (THX/SMPTE 1.2x–2.8x diagonal)
  const displays = items.filter(
    (it) =>
      it.node.type === 'furnishings:electronics' &&
      (it.kind === 'tv-oled-wall' || it.kind === 'tv-oled-stand' || it.kind === 'projector-screen'),
  )
  for (const tv of displays) {
    const diagIn = safeNum(tv.node.screenDiagonalIn, 65)
    const diagM = diagIn * 0.0254
    const centerY = tv.y + tv.heightM / 2
    if (tv.kind === 'tv-oled-wall' && centerY > 1.75) {
      findings.push({
        code: 'FRN-AV-01',
        severity: 'warning',
        category: 'av-acoustics',
        nodeId: tv.node.id,
        roomName: tv.roomName,
        message: `${diagIn}" wall-mounted display center is ${round2(centerY)}m AFF (exceeds 1.75m ergonomic neck-angle limit).`,
        recommendation: 'Mount TV center near seated eye level (1.05m–1.35m AFF) to prevent viewing strain.',
      })
    }
    const roomSofas = sofas.filter((sf) => sf.roomName === tv.roomName && sameLevel(sf.levelId, tv.levelId))
    if (roomSofas.length > 0) {
      const distM = Math.min(...roomSofas.map((sf) => Math.hypot(sf.x - tv.x, sf.z - tv.z)))
      const minView = diagM * 1.1
      const maxView = diagM * 3.0
      if (distM < minView) {
        findings.push({
          code: 'FRN-AV-01',
          severity: 'warning',
          category: 'av-acoustics',
          nodeId: tv.node.id,
          roomName: tv.roomName,
          message: `Seating distance (${round2(distM)}m) is too close for a ${diagIn}" display (recommended >= ${round2(minView)}m).`,
          recommendation: 'Increase viewing distance or downsize screen diagonal for comfortable 30°–40° FOV.',
        })
      } else if (distM > maxView) {
        findings.push({
          code: 'FRN-AV-01',
          severity: 'info',
          category: 'av-acoustics',
          nodeId: tv.node.id,
          roomName: tv.roomName,
          message: `Seating distance (${round2(distM)}m) exceeds optimal 4K acuity range for a ${diagIn}" display (<= ${round2(maxView)}m).`,
          recommendation: 'Consider upsizing the display or moving primary seating closer.',
        })
      }
    }
  }

  // 5. FRN-AV-02: Stereo / 5.1 Left-Right speaker symmetry check (scoped by level + room)
  const speakersByRoom = new Map<string, { roomName: string; left?: AuditedItem; right?: AuditedItem; display?: AuditedItem }>()
  for (const it of items) {
    if (it.node.type !== 'furnishings:electronics') continue
    const role = String(it.node.channelRole ?? '')
    const key = roomLevelKey(it.levelId, it.roomName)
    const entry = speakersByRoom.get(key) ?? { roomName: it.roomName }
    if (role === 'left') entry.left = it
    if (role === 'right') entry.right = it
    if (role === 'display') entry.display = it
    speakersByRoom.set(key, entry)
  }
  for (const group of speakersByRoom.values()) {
    const { roomName } = group
    if ((group.left && !group.right) || (!group.left && group.right)) {
      const present = (group.left ?? group.right)!
      findings.push({
        code: 'FRN-AV-02',
        severity: 'warning',
        category: 'av-acoustics',
        nodeId: present.node.id,
        roomName,
        message: `Unpaired stereo channel in ${roomName} (only "${present.node.channelRole}" speaker placed).`,
        recommendation: 'Place matching Left and Right main speakers symmetrically around the display.',
      })
    } else if (group.left && group.right && group.display) {
      const dL = Math.hypot(group.left.x - group.display.x, group.left.z - group.display.z)
      const dR = Math.hypot(group.right.x - group.display.x, group.right.z - group.display.z)
      if (Math.abs(dL - dR) > 0.65) {
        findings.push({
          code: 'FRN-AV-02',
          severity: 'info',
          category: 'av-acoustics',
          nodeId: group.left.node.id,
          roomName,
          message: `L/R speakers are asymmetric relative to the display (L=${round2(dL)}m vs R=${round2(dR)}m).`,
          recommendation: 'Equalize L/R speaker spacing from the display center for balanced stereo imaging.',
        })
      }
    }
  }

  // 6. FRN-ELC-01: Room plug-in electrical load aggregation & NEC 80% 15A branch circuit check (1440W, scoped by level + room)
  const wattsByRoom = new Map<string, { roomName: string; watts: number; firstNodeId: string }>()
  for (const it of items) {
    if (it.wattageW <= 0 || it.isHardwiredLight) continue
    const key = roomLevelKey(it.levelId, it.roomName)
    const prev = wattsByRoom.get(key)
    wattsByRoom.set(key, {
      roomName: it.roomName,
      watts: (prev?.watts ?? 0) + it.wattageW,
      firstNodeId: prev?.firstNodeId ?? it.node.id,
    })
  }
  for (const load of wattsByRoom.values()) {
    if (load.watts > 1440) {
      findings.push({
        code: 'FRN-ELC-01',
        severity: 'warning',
        category: 'electrical',
        nodeId: load.firstNodeId,
        roomName: load.roomName,
        message: `Combined plug-in AV/workstation load in ${load.roomName} is ${round2(load.watts)}W (${round2(load.watts / 120)}A), exceeding 80% continuous rating of a single 15A 120V circuit (1440W).`,
        recommendation: 'Coordinate a dedicated 20A circuit or split workstation/AV loads across two branch circuits in krusch:electrical.',
      })
    }
  }

  // 7. FRN-ELC-02: Outlet proximity check if krusch:electrical receptacles are present in scene (plug-in items on same level only)
  if (anatomy.outlets.length > 0) {
    for (const it of items) {
      if (it.wattageW < 50 || it.isHardwiredLight) continue
      const matchingOutlets = anatomy.outlets.filter((o) =>
        o.levelId && it.levelId ? o.levelId === it.levelId : Math.abs(o.y - it.y) <= 2.5,
      )
      if (matchingOutlets.length === 0) {
        findings.push({
          code: 'FRN-ELC-02',
          severity: 'info',
          category: 'electrical',
          nodeId: it.node.id,
          roomName: it.roomName,
          message: `"${it.label}" (${it.wattageW}W) has no electrical receptacle on the same level.`,
          recommendation: 'Add a duplex or recessed media receptacle within 1.8m (6 ft) in krusch:electrical.',
        })
        continue
      }
      const minOutletM = Math.min(...matchingOutlets.map((o) => Math.hypot(o.x - it.x, o.z - it.z)))
      if (minOutletM > 2.4) {
        findings.push({
          code: 'FRN-ELC-02',
          severity: 'info',
          category: 'electrical',
          nodeId: it.node.id,
          roomName: it.roomName,
          message: `"${it.label}" (${it.wattageW}W) is ${round2(minOutletM)}m from the nearest electrical receptacle (> 2.4m standard cord reach).`,
          recommendation: 'Add a duplex or recessed media receptacle within 1.8m (6 ft) in krusch:electrical.',
        })
      }
    }
  }

  // 8. FRN-BOT-01 & FRN-BOT-02: Botanical foundation root clearance & indoor/outdoor species checks (level-scoped)
  const plantItems = items.filter((it) => it.node.type === 'furnishings:plant')
  for (const pl of plantItems) {
    const levelRooms = pl.levelId
      ? anatomy.rooms.filter((r) => !r.levelId || r.levelId === pl.levelId)
      : anatomy.rooms
    const insideRoom = findContainingRoom(pl.x, pl.z, levelRooms)
    const canonWalls = getCanonicalLevelWalls(pl.levelId)
    const unzonedOutdoor = !insideRoom && isUnzonedOutdoor(pl.x, pl.z, pl.levelId)
    const unzonedIndoor =
      !insideRoom && canonWalls.length >= 3 && !unzonedOutdoor && isPointEnclosedByWalls(pl.x, pl.z, canonWalls)
    if (pl.outdoorOnly && ((insideRoom && !insideRoom.isOutdoor) || unzonedIndoor)) {
      const targetRoomName = insideRoom?.name ?? pl.roomName
      findings.push({
        code: 'FRN-BOT-02',
        severity: 'error',
        category: 'botanical',
        nodeId: pl.node.id,
        roomName: targetRoomName,
        message: `Outdoor landscape species "${pl.label}" is placed inside enclosed interior room "${targetRoomName}".`,
        recommendation: 'Move outside to the yard/patio or swap to a potted indoor houseplant (Fiddle-Leaf Fig, Monstera, Snake Plant).',
      })
    } else if (pl.indoorOnly && (insideRoom?.isOutdoor || unzonedOutdoor)) {
      const targetZoneName = insideRoom?.name ?? pl.roomName
      findings.push({
        code: 'FRN-BOT-02',
        severity: 'warning',
        category: 'botanical',
        nodeId: pl.node.id,
        roomName: targetZoneName,
        message: insideRoom
          ? `Indoor houseplant "${pl.label}" is placed in outdoor zone "${insideRoom.name}".`
          : `Indoor houseplant "${pl.label}" is placed outdoors outside the enclosed building envelope.`,
        recommendation: 'Relocate tropical houseplants indoors or swap to an outdoor-hardy shrub or planter.',
      })
    } else if (
      pl.minFoundationClearanceM > 0 &&
      anatomy.walls.length > 0 &&
      (!insideRoom || insideRoom.isOutdoor) &&
      !(pl.node as Record<string, unknown>).isExistingCanopy &&
      !((pl.node.metadata as Record<string, unknown> | undefined)?.isExistingCanopy === true)
    ) {
      const levelWalls = pl.levelId
        ? anatomy.walls.filter((w) => !w.levelId || w.levelId === pl.levelId)
        : anatomy.walls
      const distM = minDistanceToExteriorWallM(pl.x, pl.z, levelWalls.length > 0 ? levelWalls : anatomy.walls)
      if (distM < pl.minFoundationClearanceM - 0.05) {
        findings.push({
          code: 'FRN-BOT-01',
          severity: pl.minFoundationClearanceM >= 2.5 ? 'error' : 'warning',
          category: 'botanical',
          nodeId: pl.node.id,
          roomName: pl.roomName,
          message: `"${pl.label}" is ${round2(distM)}m from the exterior wall/foundation (minimum ${pl.minFoundationClearanceM}m required for root & canopy clearance).`,
          recommendation: `Relocate at least ${pl.minFoundationClearanceM}m from foundation walls and roof eaves.`,
        })
      }
    }
  }

  // 9. FRN-BOT-03: Tree trunk & canopy crowding check (same level only; skip existing surveyed LiDAR canopies)
  const trees = plantItems.filter(
    (p) =>
      p.kind.startsWith('tree-') &&
      !(p.node as Record<string, unknown>).isExistingCanopy &&
      !((p.node.metadata as Record<string, unknown> | undefined)?.isExistingCanopy === true),
  )
  for (let i = 0; i < trees.length; i++) {
    for (let j = i + 1; j < trees.length; j++) {
      const a = trees[i]!
      const b = trees[j]!
      if (!sameLevel(a.levelId, b.levelId)) continue
      const dist = Math.hypot(a.x - b.x, a.z - b.z)
      const minSpacing = (a.widthM + b.widthM) * 0.35
      if (dist < minSpacing) {
        findings.push({
          code: 'FRN-BOT-03',
          severity: 'warning',
          category: 'botanical',
          nodeId: a.node.id,
          relatedNodeId: b.node.id,
          roomName: a.roomName,
          message: `Tree "${a.label}" and "${b.label}" are crowded (${round2(dist)}m apart; recommended >= ${round2(minSpacing)}m).`,
          recommendation: 'Increase spacing so mature canopies receive sunlight and airflow.',
        })
      }
    }
  }

  // 10. FRN-ROOM-01: Sleep furniture must never be placed in non-sleeping wet/service rooms (bathroom, closet, kitchen, laundry, garage, hallway)
  const NON_SLEEP_ROOM_KINDS = new Set(['bathroom', 'closet', 'kitchen', 'laundry', 'garage', 'hallway'])
  for (const it of items) {
    if (!it.kind.startsWith('bed-') && it.kind !== 'bunk-bed') continue
    const levelRooms = it.levelId
      ? anatomy.rooms.filter((r) => !r.levelId || r.levelId === it.levelId)
      : anatomy.rooms
    const containing = findContainingRoom(it.x, it.z, levelRooms)
    if (containing && NON_SLEEP_ROOM_KINDS.has(containing.kind)) {
      findings.push({
        code: 'FRN-ROOM-01',
        severity: 'error',
        category: 'ergonomics',
        nodeId: it.node.id,
        roomName: containing.name,
        message: `Bed "${it.label}" is placed inside non-bedroom "${containing.name}" (classified as ${containing.kind}).`,
        recommendation: 'Remove sleep furniture from wet/service/closet spaces or verify the room zone classification.',
      })
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length
  const warningCount = findings.filter((f) => f.severity === 'warning').length
  const infoCount = findings.filter((f) => f.severity === 'info').length

  return {
    passed: errorCount === 0,
    errorCount,
    warningCount,
    infoCount,
    totalItemsAudited: items.length,
    totalElectricalDemandW,
    findings,
  }
}
