/**
 * Room- & Site-Aware Auto-Furnisher + Exterior Landscaper (`src/furnishings/autopopulate.ts`).
 *
 * Consumes `extractBuildingFurnishingsAnatomy()` (powered by `@kruschdev/pascal-mep-kernel`)
 * to stage every room with zero cabinetry overlap, ergonomic clearances, electronics/AV setups,
 * potted houseplants, and exterior foundation bushes + privacy hedges + shade/ornamental trees.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, or `next` imports.
 */

import {
  extractNodeYawRad,
  type OrientedPrismY,
} from '@kruschdev/pascal-mep-kernel'
import {
  belongsToLevel,
  compileBuildingAnatomy,
  isPointEnclosedByWalls,
  pointInPolygon2D,
  resolveNodeLevelId,
} from '@kruschdev/pascal-mep-kernel/anatomy'
import { buildFurnishingElectricalDemand, deriveDisplayDimensionsM, getFurnishingSpec } from './catalog'
import {
  type FurnishingRoomAnalysis,
  type SolidWallAnchor,
  createFurnishingPrismY,
  expandOpeningPrism,
  extractBuildingFurnishingsAnatomy,
  findContainingRoom,
  findRankedSolidWallsForRoom,
  minDistanceToExteriorWallM,
  orientedPrismsIntersect,
} from './geometry'
import {
  type BlueprintFurnishingItemDirective,
  type BudgetTier,
  PLANT_MATURITY_SCALE,
  type PlantMaturity,
  type PlantSeason,
  STYLE_PRESET_PALETTES,
  type SceneNodeLike,
  type StylePreset,
  round3,
} from './types'

export type FurnishingsAutoPopulateOptions = {
  readonly levelId?: string
  readonly stylePreset?: StylePreset
  readonly budgetTier?: BudgetTier
  readonly season?: PlantSeason
  readonly includeInteriorFurniture?: boolean
  readonly includeElectronics?: boolean
  readonly includeHouseplants?: boolean
  readonly includeRugsAndDecor?: boolean
  readonly includeExteriorLandscaping?: boolean
  readonly clearExisting?: boolean
  /** Room IDs or room names (case-insensitive) to keep untouched when clearing and regenerating. */
  readonly preserveRooms?: readonly string[]
  /** Optional allowlist of room IDs or room names to regenerate (other rooms and exterior stay untouched). */
  readonly targetRooms?: readonly string[]
}

export type PlannedNodeCreate = {
  readonly parentId: string
  readonly node: Record<string, unknown> & { readonly id: string; readonly type: string }
}

export type FurnishingsAutoPopulatePlan = {
  readonly summary: string
  readonly deleteIds: readonly string[]
  readonly create: readonly PlannedNodeCreate[]
  readonly counts: {
    readonly furnitureItems: number
    readonly electronicsItems: number
    readonly indoorPlants: number
    readonly outdoorPlants: number
    readonly roomsStaged: number
    readonly roomsPreserved: number
  }
}

const MANAGED_TYPES = new Set([
  'furnishings:assembly',
  'furnishings:item',
  'furnishings:electronics',
  'furnishings:plant',
])

export function planFurnishingsAutoPopulate(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: FurnishingsAutoPopulateOptions = {},
): FurnishingsAutoPopulatePlan {
  const stylePreset: StylePreset = options.stylePreset ?? 'mid-century'
  const budgetTier: BudgetTier = options.budgetTier ?? 'mid-tier'
  const season: PlantSeason = options.season ?? 'summer'
  const includeInteriorFurniture = options.includeInteriorFurniture ?? true
  const includeElectronics = options.includeElectronics ?? true
  const includeHouseplants = options.includeHouseplants ?? true
  const includeRugsAndDecor = options.includeRugsAndDecor ?? true
  const includeExteriorLandscaping = options.includeExteriorLandscaping ?? true
  const clearExisting = options.clearExisting ?? true

  const palette = STYLE_PRESET_PALETTES[stylePreset]
  const anatomy = extractBuildingFurnishingsAnatomy(nodes, options.levelId ?? null)

  const targetLevelId = options.levelId ?? anatomy.primaryLevelId
  if (!targetLevelId || !nodes[targetLevelId]) {
    return {
      summary: 'No building level found in scene to stage furnishings.',
      deleteIds: [],
      create: [],
      counts: { furnitureItems: 0, electronicsItems: 0, indoorPlants: 0, outdoorPlants: 0, roomsStaged: 0, roomsPreserved: 0 },
    }
  }

  const normalizeRoomKey = (raw: unknown): string =>
    typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  const rawPreserve = Array.isArray(options.preserveRooms) ? options.preserveRooms : []
  const rawTargets = Array.isArray(options.targetRooms) ? options.targetRooms : null
  const preserveSet = new Set(rawPreserve.map(normalizeRoomKey).filter((k) => k.length > 0))
  const targetRoomSet = new Set((rawTargets ?? []).map(normalizeRoomKey).filter((k) => k.length > 0))
  const hasTargetRooms = rawTargets !== null && rawTargets.length > 0
  const roomMatchesSet = (room: (typeof anatomy.rooms)[number], set: ReadonlySet<string>): boolean =>
    set.has(normalizeRoomKey(room.id)) || set.has(normalizeRoomKey(room.name))
  const isRoomPreserved = (room: (typeof anatomy.rooms)[number]): boolean => {
    if (roomMatchesSet(room, preserveSet)) return true
    if (hasTargetRooms && !roomMatchesSet(room, targetRoomSet)) return true
    return false
  }
  const allRoomsPreserved = anatomy.rooms.length > 0 && anatomy.rooms.every((r) => isRoomPreserved(r))
  const isNodeInPreservedScope = (node: SceneNodeLike): boolean => {
    if (preserveSet.size === 0 && !hasTargetRooms) return false
    if (node.type === 'furnishings:assembly') return hasTargetRooms || allRoomsPreserved
    const nodeLevelId = resolveNodeLevelId(nodes, node)
    const sameLevelRooms = nodeLevelId
      ? anatomy.rooms.filter((r) => r.levelId === nodeLevelId)
      : anatomy.rooms
    const pos = Array.isArray(node.position) ? node.position : null
    if (pos && typeof pos[0] === 'number' && Number.isFinite(pos[0]) && typeof pos[2] === 'number' && Number.isFinite(pos[2])) {
      const containing = findContainingRoom(pos[0], pos[2], sameLevelRooms)
      if (containing) return isRoomPreserved(containing)
    }
    const labelKey = normalizeRoomKey(node.roomName ?? node.roomLabel ?? node.zoneName)
    if (labelKey) {
      // Match against anatomy rooms on this level first so locking by room ID (e.g. 'z_living')
      // also preserves wall-edge items whose roomName is 'Living Room'
      const matchedRoom = sameLevelRooms.find(
        (r) => normalizeRoomKey(r.id) === labelKey || normalizeRoomKey(r.name) === labelKey,
      )
      if (matchedRoom) return isRoomPreserved(matchedRoom)
      if (preserveSet.has(labelKey)) return true
      if (hasTargetRooms) return !targetRoomSet.has(labelKey)
      return false
    }
    // Exterior or unlabelled node: preserve when user is only regenerating explicit targetRooms
    return hasTargetRooms
  }

  const deleteIds: string[] = []
  if (clearExisting) {
    for (const n of Object.values(nodes)) {
      if (!MANAGED_TYPES.has(n.type)) continue
      if (options.levelId && !belongsToLevel(nodes, n, options.levelId)) continue
      if (isNodeInPreservedScope(n)) continue
      deleteIds.push(n.id)
    }
  }

  const usedIds = new Set<string>(Object.keys(nodes))
  for (const id of deleteIds) usedIds.delete(id)

  const nextId = (prefix: string): string => {
    let i = 1
    while (usedIds.has(`${prefix}_${i}`)) i += 1
    const id = `${prefix}_${i}`
    usedIds.add(id)
    return id
  }

  const create: PlannedNodeCreate[] = []
  let furnitureItems = 0
  let electronicsItems = 0
  let indoorPlants = 0
  let outdoorPlants = 0
  let roomsStaged = 0

  const deletedSet = new Set(deleteIds)

  // Resolve the lowest/ground level so exterior in-ground landscaping never floats on upper floors
  const allLevels = Object.values(nodes).filter((n) => n.type === 'level')
  const groundLevelId =
    allLevels.length > 0
      ? allLevels
          .slice()
          .sort((a, b) => {
            const la = typeof a.level === 'number' && Number.isFinite(a.level) ? a.level : 0
            const lb = typeof b.level === 'number' && Number.isFinite(b.level) ? b.level : 0
            if (la !== lb) return la - lb
            const ea = typeof a.elevation === 'number' && Number.isFinite(a.elevation) ? a.elevation : 0
            const eb = typeof b.elevation === 'number' && Number.isFinite(b.elevation) ? b.elevation : 0
            return ea - eb
          })[0]!.id
      : targetLevelId
  const shouldStageExteriorLandscaping =
    includeExteriorLandscaping && !hasTargetRooms && (!options.levelId || options.levelId === groundLevelId)
  const exteriorLevelId = groundLevelId && nodes[groundLevelId] ? groundLevelId : targetLevelId

  // 1. Assembly node (whole-building FF&E & Landscape staging configuration — avoid duplicates when clearExisting=false)
  const hasSurvivingAssembly = Object.values(nodes).some(
    (n) => n.type === 'furnishings:assembly' && !deletedSet.has(n.id),
  )
  if (!hasSurvivingAssembly) {
    create.push({
      parentId: targetLevelId,
      node: {
        object: 'node',
        id: nextId('frnasm'),
        type: 'furnishings:assembly',
        name: `FF&E & Landscape Package (${palette.label})`,
        parentId: targetLevelId,
        visible: true,
        metadata: {},
        position: [0, 0, 0],
        rotation: 0,
        stylePreset,
        budgetTier,
        season,
        includeExteriorLandscaping,
        includeElectronics,
        includeHouseplants,
        includeRugsAndDecor,
        hardinessZone: '7b',
      },
    })
  }

  // Track placed exact 3D oriented prisms to guarantee zero collisions.
  // When `clearExisting` is false, seed surviving furnishings (including floor HVAC registers & wall-mounted items)
  // so new items never overlap existing floor or wall placements.
  const placedPrisms: Array<{ levelId: string; prism: OrientedPrismY }> = []
  const placedWallPrisms: Array<{ levelId: string; prism: OrientedPrismY }> = []
  for (const n of Object.values(nodes)) {
    if (deletedSet.has(n.id) || n.visible === false) continue
    // Seed existing plumbing fixtures (toilets, vanities, tubs, sinks, washers) so furniture never overlaps MEP fixtures
    if (n.type === 'plumbing:fixture') {
      const pos = Array.isArray(n.position) ? n.position : null
      if (pos && typeof pos[0] === 'number' && typeof pos[2] === 'number') {
        const fk = String(n.fixtureKind ?? n.kind ?? '').toLowerCase()
        const [defW, defD, defH]: [number, number, number] =
          fk === 'bathtub' || fk === 'tub-shower-combo'
            ? [1.62, 0.78, 0.65]
            : fk === 'shower'
              ? [1.15, 0.92, 2.05]
              : fk === 'lavatory'
                ? [0.85, 0.56, 0.86]
                : fk === 'water-closet'
                  ? [0.46, 0.72, 0.78]
                  : fk === 'kitchen-sink' || fk === 'dishwasher' || fk === 'clothes-washer' || fk === 'laundry-sink'
                    ? [0.72, 0.66, 0.88]
                    : [0.75, 0.75, 0.9]
        const fw = Math.max(0.01, typeof n.widthM === 'number' && Number.isFinite(n.widthM) ? n.widthM : defW)
        const fd = Math.max(0.01, typeof n.depthM === 'number' && Number.isFinite(n.depthM) ? n.depthM : defD)
        const fh = Math.max(0.01, typeof n.heightM === 'number' && Number.isFinite(n.heightM) ? n.heightM : defH)
        const lv = resolveNodeLevelId(nodes, n) ?? targetLevelId
        placedPrisms.push({
          levelId: lv,
          prism: createFurnishingPrismY({
            centerX: pos[0],
            centerZ: pos[2],
            yawRad: extractNodeYawRad(n.rotation),
            widthM: fw,
            depthM: fd,
            yMin: 0,
            yMax: fh,
          }),
        })
      }
      continue
    }
    if (n.type !== 'furnishings:item' && n.type !== 'furnishings:electronics' && n.type !== 'furnishings:plant') {
      continue
    }
    const kind = String(n.itemKind ?? n.plantKind ?? '')
    const spec = getFurnishingSpec(kind)
    const isFloorHvacGrate = kind === 'vent-grate-floor-brass'
    const pos = Array.isArray(n.position) ? n.position : [0, 0, 0]
    const nx = typeof pos[0] === 'number' && Number.isFinite(pos[0]) ? pos[0] : 0
    const ny = typeof pos[1] === 'number' && Number.isFinite(pos[1]) ? pos[1] : (spec?.defaultElevationM ?? 0)
    const nz = typeof pos[2] === 'number' && Number.isFinite(pos[2]) ? pos[2] : 0
    const isWallItem =
      kind === 'vent-grille-return-flush'
        ? ny < 2.1
        : Boolean(spec?.isWallMounted || n.mountStyle === 'wall-mount')
    if (
      (spec?.isFloorCovering && !isFloorHvacGrate) ||
      spec?.isDeskTopItem ||
      (!isWallItem && spec?.isCeilingMounted)
    ) {
      continue
    }
    if (n.type === 'furnishings:electronics' && !isWallItem) {
      const ms = String(n.mountStyle ?? spec?.defaultMountStyle ?? 'stand')
      if (!(ny === 0 && (ms === 'floor' || ms === 'stand'))) continue
    }
    let nw = Math.max(0.01, typeof n.widthM === 'number' && Number.isFinite(n.widthM) ? n.widthM : (spec?.widthM ?? 0.8))
    let nd = Math.max(0.01, typeof n.depthM === 'number' && Number.isFinite(n.depthM) ? n.depthM : (spec?.depthM ?? 0.8))
    let nh = Math.max(0.01, typeof n.heightM === 'number' && Number.isFinite(n.heightM) ? n.heightM : (spec?.heightM ?? 0.8))
    if (n.type === 'furnishings:electronics' && typeof n.screenDiagonalIn === 'number') {
      const derived = deriveDisplayDimensionsM(kind, n.screenDiagonalIn)
      const usesCatalogDefaults =
        (n.widthM === undefined || n.widthM === spec?.widthM) &&
        (n.heightM === undefined || n.heightM === spec?.heightM)
      if (derived && usesCatalogDefaults) {
        nw = Math.max(0.01, derived.widthM)
        nh = Math.max(0.01, derived.heightM)
      }
    }
    if (isFloorHvacGrate) {
      nh = Math.max(nh, 0.5)
    }
    if (n.type === 'furnishings:plant') {
      const matKey = String(n.maturity ?? 'mature') as PlantMaturity
      const scale = PLANT_MATURITY_SCALE[matKey] ?? 1.0
      const canopyR = Math.max(
        0.01,
        typeof n.canopyRadiusM === 'number' && Number.isFinite(n.canopyRadiusM)
          ? n.canopyRadiusM
          : (spec?.widthM ?? 1.0) / 2,
      )
      nw = Math.max(0.01, canopyR * 2 * scale)
      const isLinear = kind === 'bush-hedge-row' || kind === 'plant-succulent-trough'
      nd = Math.max(0.01, isLinear ? (spec?.depthM ?? 0.5) * scale : canopyR * 2 * scale)
      nh = Math.max(0.01, nh * scale)
    }
    const lv = resolveNodeLevelId(nodes, n) ?? targetLevelId
    const seededPrism = createFurnishingPrismY({
      centerX: nx,
      centerZ: nz,
      yawRad: extractNodeYawRad(n.rotation),
      widthM: nw,
      depthM: nd,
      yMin: ny,
      yMax: ny + nh,
    })
    if (isWallItem) {
      if (kind !== 'curtain-drape') placedWallPrisms.push({ levelId: lv, prism: seededPrism })
    } else {
      placedPrisms.push({ levelId: lv, prism: seededPrism })
    }
  }

  const isDoorBlockedPoint = (levelId: string, x: number, z: number, padM = 0.65): boolean => {
    for (const dp of anatomy.doorPrisms) {
      if (dp.levelId !== levelId) continue
      const dx = x - dp.centerX
      const dz = z - dp.centerZ
      const lx = dx * dp.cos + dz * dp.sin
      const lz = -dx * dp.sin + dz * dp.cos
      const clx = Math.max(dp.lxMin - lx, 0, lx - dp.lxMax)
      const clz = Math.max(dp.lzMin - lz, 0, lz - dp.lzMax)
      if (Math.hypot(clx, clz) < padM) return true
    }
    return false
  }

  const prismHitsDoorSwing = (levelId: string, prism: OrientedPrismY, marginM = 0.48): boolean => {
    for (const dp of anatomy.doorPrisms) {
      if (dp.levelId !== levelId) continue
      const expanded = expandOpeningPrism(dp, marginM, marginM)
      if (orientedPrismsIntersect(prism, expanded)) return true
    }
    return false
  }

  const prismHitsWindowOpening = (levelId: string, prism: OrientedPrismY): boolean => {
    for (const wp of anatomy.windowPrisms) {
      if (wp.levelId !== levelId) continue
      const expanded = expandOpeningPrism(wp, 0.04, 0.35)
      if (orientedPrismsIntersect(prism, expanded)) return true
    }
    return false
  }

  const addFurniture = (params: {
    levelId: string
    kind: string
    x: number
    y?: number
    z: number
    rotation: number
    roomName: string
    widthM?: number
    depthM?: number
    heightM?: number
    ignoreCollision?: boolean
  }): boolean => {
    const spec = getFurnishingSpec(params.kind)
    if (!spec) return false
    const fw = round3(Math.max(0.01, typeof params.widthM === 'number' && Number.isFinite(params.widthM) ? params.widthM : spec.widthM))
    const fd = round3(Math.max(0.01, typeof params.depthM === 'number' && Number.isFinite(params.depthM) ? params.depthM : spec.depthM))
    const fh = round3(Math.max(0.01, typeof params.heightM === 'number' && Number.isFinite(params.heightM) ? params.heightM : spec.heightM))
    const fy = round3(params.y ?? spec.defaultElevationM)
    const isSolidFloor = !spec.isFloorCovering && !spec.isDeskTopItem && !spec.isWallMounted && !spec.isCeilingMounted
    const checksWindow =
      !spec.isFloorCovering &&
      !spec.isCeilingMounted &&
      !spec.isDeskTopItem &&
      spec.kind !== 'curtain-drape' &&
      (Boolean(spec.isWallMounted) || fh >= 1.4)
    if (isSolidFloor || checksWindow) {
      const candidatePrism = createFurnishingPrismY({
        centerX: params.x,
        centerZ: params.z,
        yawRad: params.rotation,
        widthM: fw,
        depthM: fd,
        yMin: fy,
        yMax: fy + fh,
      })
      if (isSolidFloor && prismHitsDoorSwing(params.levelId, candidatePrism)) return false
      if (checksWindow && prismHitsWindowOpening(params.levelId, candidatePrism)) return false
      if (isSolidFloor && !params.ignoreCollision) {
        for (const placed of placedPrisms) {
          if (placed.levelId !== params.levelId) continue
          if (orientedPrismsIntersect(placed.prism, candidatePrism)) return false
        }
        placedPrisms.push({ levelId: params.levelId, prism: candidatePrism })
      } else if (spec.isWallMounted && spec.kind !== 'curtain-drape' && !params.ignoreCollision) {
        for (const placed of placedWallPrisms) {
          if (placed.levelId !== params.levelId) continue
          if (orientedPrismsIntersect(placed.prism, candidatePrism)) return false
        }
        placedWallPrisms.push({ levelId: params.levelId, prism: candidatePrism })
      }
    }
    furnitureItems += 1
    const electricalDemand = buildFurnishingElectricalDemand(spec, {
      wattageW: Math.max(0, spec.wattageW),
      elevationM: fy,
    })
    create.push({
      parentId: params.levelId,
      node: {
        object: 'node',
        id: nextId('frnitm'),
        type: 'furnishings:item',
        name: spec.label,
        parentId: params.levelId,
        visible: true,
        metadata: {},
        itemKind: spec.kind,
        position: [round3(params.x), fy, round3(params.z)],
        rotation: round3(params.rotation),
        roomName: params.roomName,
        stylePreset,
        woodFinish: palette.woodFinish,
        fabricFinish: palette.fabricFinish,
        metalFinish: palette.metalFinish,
        widthM: fw,
        depthM: fd,
        heightM: fh,
        quantity: 1,
        ...(electricalDemand ? { electricalDemand } : {}),
        notes: '',
      },
    })
    return true
  }

  const addElectronics = (params: {
    levelId: string
    kind: string
    x: number
    y?: number
    z: number
    rotation: number
    roomName: string
    screenDiagonalIn?: number
    channelRole?: string
    screenState?: 'ambient' | 'cinema' | 'code' | 'off'
    ignoreCollision?: boolean
  }): boolean => {
    const spec = getFurnishingSpec(params.kind)
    if (!spec) return false
    const ey = round3(params.y ?? spec.defaultElevationM)
    const mountStyle = spec.defaultMountStyle ?? 'stand'
    const resolvedScreenDiagonalIn = params.screenDiagonalIn ?? spec.defaultScreenDiagonalIn
    const derivedDims = deriveDisplayDimensionsM(spec.kind, resolvedScreenDiagonalIn)
    const ew = round3(Math.max(0.01, derivedDims?.widthM ?? spec.widthM))
    const ed = round3(Math.max(0.01, spec.depthM))
    const eh = round3(Math.max(0.01, derivedDims?.heightM ?? spec.heightM))
    const isFloorStanding = ey === 0 && (mountStyle === 'floor' || mountStyle === 'stand')
    const isWallMount = Boolean(spec.isWallMounted || mountStyle === 'wall-mount')
    if (isFloorStanding || isWallMount) {
      const candidatePrism = createFurnishingPrismY({
        centerX: params.x,
        centerZ: params.z,
        yawRad: params.rotation,
        widthM: ew,
        depthM: ed,
        yMin: ey,
        yMax: ey + eh,
      })
      if (prismHitsDoorSwing(params.levelId, candidatePrism)) return false
      if (isWallMount && prismHitsWindowOpening(params.levelId, candidatePrism)) return false
      if (isFloorStanding && !params.ignoreCollision) {
        for (const placed of placedPrisms) {
          if (placed.levelId !== params.levelId) continue
          if (orientedPrismsIntersect(placed.prism, candidatePrism)) return false
        }
        placedPrisms.push({ levelId: params.levelId, prism: candidatePrism })
      } else if (isWallMount && !params.ignoreCollision) {
        for (const placed of placedWallPrisms) {
          if (placed.levelId !== params.levelId) continue
          if (orientedPrismsIntersect(placed.prism, candidatePrism)) return false
        }
        placedWallPrisms.push({ levelId: params.levelId, prism: candidatePrism })
      }
    }
    electronicsItems += 1
    const wattageW = Math.max(0, spec.wattageW)
    const electricalDemand = buildFurnishingElectricalDemand(spec, { wattageW, elevationM: ey })
    create.push({
      parentId: params.levelId,
      node: {
        object: 'node',
        id: nextId('frnav'),
        type: 'furnishings:electronics',
        name: spec.label,
        parentId: params.levelId,
        visible: true,
        metadata: {},
        itemKind: spec.kind,
        position: [round3(params.x), ey, round3(params.z)],
        rotation: round3(params.rotation),
        roomName: params.roomName,
        ...(resolvedScreenDiagonalIn !== undefined ? { screenDiagonalIn: resolvedScreenDiagonalIn } : {}),
        mountStyle,
        finish: palette.electronicsFinish,
        widthM: ew,
        depthM: ed,
        heightM: eh,
        wattageW,
        channelRole: params.channelRole ?? spec.defaultChannelRole ?? 'aux',
        screenState: params.screenState ?? 'ambient',
        quantity: 1,
        ...(electricalDemand ? { electricalDemand } : {}),
        notes: '',
      },
    })
    return true
  }

  const addPlant = (params: {
    levelId: string
    kind: string
    x: number
    z: number
    rotation?: number
    zoneName: string
    isOutdoor: boolean
    registerCollision?: boolean
    ignoreCollision?: boolean
    maturity?: 'sapling' | 'juvenile' | 'mature' | 'specimen'
    seed: number
  }): boolean => {
    const spec = getFurnishingSpec(params.kind)
    if (!spec) return false
    const rot = params.rotation ?? 0
    const pw = Math.max(0.01, spec.widthM)
    const pd = Math.max(0.01, spec.depthM)
    const ph = Math.max(0.01, spec.heightM)
    const plantPrism = createFurnishingPrismY({
      centerX: params.x,
      centerZ: params.z,
      yawRad: rot,
      widthM: pw,
      depthM: pd,
      yMin: 0,
      yMax: ph,
    })
    if (prismHitsDoorSwing(params.levelId, plantPrism)) return false
    if ((!params.isOutdoor || params.registerCollision) && !params.ignoreCollision) {
      for (const placed of placedPrisms) {
        if (placed.levelId !== params.levelId) continue
        if (orientedPrismsIntersect(placed.prism, plantPrism)) return false
      }
      placedPrisms.push({ levelId: params.levelId, prism: plantPrism })
    }
    if (params.isOutdoor) outdoorPlants += 1
    else indoorPlants += 1
    create.push({
      parentId: params.levelId,
      node: {
        object: 'node',
        id: nextId('frnplt'),
        type: 'furnishings:plant',
        name: spec.label,
        parentId: params.levelId,
        visible: true,
        metadata: {},
        plantKind: spec.kind,
        position: [round3(params.x), 0, round3(params.z)],
        rotation: round3(params.rotation ?? 0),
        zoneName: params.zoneName,
        placement: spec.defaultPlacement ?? (params.isOutdoor ? 'in-ground' : 'potted'),
        species: spec.defaultSpecies ?? spec.label,
        maturity: params.maturity ?? 'mature',
        season,
        potStyle: spec.defaultPlacement === 'in-ground' ? 'none' : (spec.defaultPotStyle ?? palette.potStyle),
        heightM: round3(ph),
        canopyRadiusM: round3(Math.max(0.01, pw / 2)),
        seed: params.seed,
        quantity: 1,
        notes: '',
      },
    })
    return true
  }

  const placeBlueprintDirective = (
    room: FurnishingRoomAnalysis,
    levelId: string,
    dir: BlueprintFurnishingItemDirective,
    seedBase: number,
  ): boolean => {
    const spec = getFurnishingSpec(dir.kind)
    if (!spec) return false
    const insideRoom = (x: number, z: number): boolean => pointInPolygon2D(x, z, room.polygon)
    const count = Math.max(1, Math.min(12, Math.floor(dir.count ?? 1)))
    const effWidthM = Math.max(0.01, typeof dir.widthM === 'number' && Number.isFinite(dir.widthM) ? dir.widthM : spec.widthM)
    const effDepthM = Math.max(0.01, typeof dir.depthM === 'number' && Number.isFinite(dir.depthM) ? dir.depthM : spec.depthM)
    const spacing = dir.spacingM ?? effWidthM + 0.18

    let baseX = room.centroid[0]
    let baseZ = room.centroid[1]
    let baseYaw = dir.rotationRad ?? 0
    let tangX = 1
    let tangZ = 0

    if (dir.position && Number.isFinite(dir.position[0]) && Number.isFinite(dir.position[1])) {
      baseX = dir.position[0]
      baseZ = dir.position[1]
      tangX = Math.cos(baseYaw)
      tangZ = -Math.sin(baseYaw)
    } else if (dir.wall && dir.wall !== 'center') {
      const wallAnchor = findRankedSolidWallsForRoom(room, anatomy.walls, dir.wall)[0]
      if (wallAnchor) {
        const dist = dir.distanceFromWallM ?? (spec.isWallMounted ? 0.12 : effDepthM / 2 + 0.14)
        const off = dir.offsetAlongWallM ?? 0
        tangX = -wallAnchor.inwardNz
        tangZ = wallAnchor.inwardNx
        baseX = wallAnchor.midX + wallAnchor.inwardNx * dist + tangX * off
        baseZ = wallAnchor.midZ + wallAnchor.inwardNz * dist + tangZ * off
        baseYaw = dir.rotationRad ?? wallAnchor.yawRad
      }
    }

    let placedAny = false
    for (let k = 0; k < count; k++) {
      const shift = count === 1 ? 0 : (k - (count - 1) / 2) * spacing
      const px = baseX + tangX * shift
      const pz = baseZ + tangZ * shift
      if (room.polygon.length >= 3 && !insideRoom(px, pz)) continue
      if (spec.nodeType === 'furnishings:plant') {
        if (room.isOutdoor ? !includeExteriorLandscaping : !includeHouseplants) continue
        const ok = addPlant({
          levelId,
          kind: spec.kind,
          x: px,
          z: pz,
          rotation: baseYaw,
          zoneName: room.name,
          isOutdoor: room.isOutdoor,
          registerCollision: true,
          ignoreCollision: dir.ignoreCollision,
          seed: seedBase + k * 7,
        })
        if (ok) placedAny = true
      } else if (spec.nodeType === 'furnishings:electronics') {
        if (!includeElectronics) continue
        const ok = addElectronics({
          levelId,
          kind: spec.kind,
          x: px,
          y: dir.yM ?? spec.defaultElevationM,
          z: pz,
          rotation: baseYaw,
          roomName: room.name,
          screenDiagonalIn: dir.screenDiagonalIn,
          channelRole: dir.channelRole,
          ignoreCollision: dir.ignoreCollision,
        })
        if (ok) placedAny = true
      } else {
        if (spec.isFloorCovering ? !includeRugsAndDecor : !includeInteriorFurniture) continue
        const ok = addFurniture({
          levelId,
          kind: spec.kind,
          x: px,
          y: dir.yM ?? spec.defaultElevationM,
          z: pz,
          rotation: baseYaw,
          roomName: room.name,
          widthM: dir.widthM,
          depthM: dir.depthM,
          ignoreCollision: dir.ignoreCollision,
        })
        if (ok) placedAny = true
      }
    }
    return placedAny
  }

  const stageRoom = (room: FurnishingRoomAnalysis, idx: number) => {
    const levelId = room.levelId ?? targetLevelId
    const plan = room.furnishingPlan
    if (plan?.mode === 'skip') return

    // Honor explicit blueprint / design-deck furnishing items before falling back to heuristic staging
    if (plan?.items && plan.items.length > 0) {
      for (let di = 0; di < plan.items.length; di++) {
        placeBlueprintDirective(room, levelId, plan.items[di]!, 600 + idx * 31 + di * 13)
      }
    }
    if (plan?.mode === 'blueprint-only') return

    const cx = room.centroid[0]
    const cz = room.centroid[1]
    const rankedWalls = findRankedSolidWallsForRoom(room, anatomy.walls, plan?.preferredAnchorWall)
    const anchor: SolidWallAnchor | null = rankedWalls[0] ?? null
    const inNx = anchor?.inwardNx ?? 0
    const inNz = anchor?.inwardNz ?? 1
    const wallYaw = anchor?.yawRad ?? 0
    const faceWallYaw = Math.atan2(-inNx, -inNz)
    const tangX = -inNz
    const tangZ = inNx
    const anchorX = anchor?.midX ?? cx
    const anchorZ = anchor?.midZ ?? room.bounds.minZ + 0.15

    const insideRoom = (x: number, z: number): boolean => pointInPolygon2D(x, z, room.polygon)

    if (room.kind === 'living' || room.kind === 'media') {
      const isMedia = room.kind === 'media'
      // Media wall (console + OLED TV + soundbar or 5.1 speakers)
      const mediaDist = 0.34
      const mediaX = anchorX + inNx * mediaDist
      const mediaZ = anchorZ + inNz * mediaDist
      const mediaConsolePlaced =
        includeInteriorFurniture && insideRoom(mediaX, mediaZ)
          ? addFurniture({
              levelId,
              kind: 'media-console',
              x: mediaX,
              z: mediaZ,
              rotation: wallYaw,
              roomName: room.name,
            })
          : false
      if (includeElectronics && insideRoom(mediaX, mediaZ)) {
        addElectronics({
          levelId,
          kind: 'tv-oled-wall',
          x: anchorX + inNx * 0.12,
          y: 1.08,
          z: anchorZ + inNz * 0.12,
          rotation: wallYaw,
          roomName: room.name,
          screenDiagonalIn: isMedia || room.areaSqm >= 24 ? 77 : 65,
          channelRole: 'display',
          screenState: isMedia ? 'cinema' : 'ambient',
        })
        if (isMedia) {
          if (mediaConsolePlaced) {
            addElectronics({
              levelId,
              kind: 'speaker-center',
              x: mediaX,
              y: 0.56,
              z: mediaZ,
              rotation: wallYaw,
              roomName: room.name,
              channelRole: 'center',
            })
          }
          // Symmetric L/R Floorstanding Tower Speakers
          const spkOff = 1.32
          const lx = mediaX - tangX * spkOff
          const lz = mediaZ - tangZ * spkOff
          const rx = mediaX + tangX * spkOff
          const rz = mediaZ + tangZ * spkOff
          if (insideRoom(lx, lz)) {
            addElectronics({
              levelId,
              kind: 'speaker-tower',
              x: lx,
              y: 0,
              z: lz,
              rotation: wallYaw + 0.14,
              roomName: room.name,
              channelRole: 'left',
            })
          }
          if (insideRoom(rx, rz)) {
            addElectronics({
              levelId,
              kind: 'speaker-tower',
              x: rx,
              y: 0,
              z: rz,
              rotation: wallYaw - 0.14,
              roomName: room.name,
              channelRole: 'right',
            })
          }
          const subX = mediaX + tangX * 1.78
          const subZ = mediaZ + tangZ * 1.78
          if (insideRoom(subX, subZ)) {
            addElectronics({
              levelId,
              kind: 'subwoofer-powered',
              x: subX,
              y: 0,
              z: subZ,
              rotation: wallYaw,
              roomName: room.name,
              channelRole: 'subwoofer',
            })
          }
        } else if (mediaConsolePlaced) {
          addElectronics({
            levelId,
            kind: 'soundbar-dolby',
            x: mediaX,
            y: 0.56,
            z: mediaZ,
            rotation: wallYaw,
            roomName: room.name,
            channelRole: 'soundbar',
          })
        }
      }

      // Rug + Coffee Table + Sofa facing TV at ergonomic viewing distance (~2.6-3.1m)
      const sofaKind = room.areaSqm >= 28 && Math.min(room.widthM, room.depthM) >= 5.2 ? 'sofa-sectional-l' : 'sofa-3seat'
      const sofaSpec = getFurnishingSpec(sofaKind)!
      const coffeeSpec = getFurnishingSpec('coffee-table')!
      const viewDist = Math.min(3.1, Math.max(2.35, Math.min(room.widthM, room.depthM) * 0.62))
      const sofaX = anchorX + inNx * viewDist
      const sofaZ = anchorZ + inNz * viewDist
      const coffeeOffsetFromSofa = sofaSpec.depthM / 2 + coffeeSpec.depthM / 2 + 0.45
      const coffeeX = anchorX + inNx * Math.max(1.1, viewDist - coffeeOffsetFromSofa)
      const coffeeZ = anchorZ + inNz * Math.max(1.1, viewDist - coffeeOffsetFromSofa)

      if (includeRugsAndDecor && insideRoom(coffeeX, coffeeZ)) {
        addFurniture({
          levelId,
          kind: 'area-rug-rect',
          x: coffeeX,
          z: coffeeZ,
          rotation: wallYaw,
          roomName: room.name,
          widthM: Math.min(3.05, Math.max(2.0, room.widthM * 0.65)),
          depthM: Math.min(2.44, Math.max(1.6, room.depthM * 0.55)),
        })
      }
      if (includeInteriorFurniture) {
        if (insideRoom(sofaX, sofaZ)) {
          addFurniture({
            levelId,
            kind: sofaKind,
            x: sofaX,
            z: sofaZ,
            rotation: faceWallYaw,
            roomName: room.name,
          })
        }
        if (insideRoom(coffeeX, coffeeZ)) {
          addFurniture({
            levelId,
            kind: 'coffee-table',
            x: coffeeX,
            z: coffeeZ,
            rotation: wallYaw,
            roomName: room.name,
          })
        }
        // Accent armchair & floor lamp spaced cleanly beyond sofa width
        const chairOff = sofaSpec.widthM / 2 + 0.68
        const chairX = coffeeX + tangX * chairOff
        const chairZ = coffeeZ + tangZ * chairOff
        if (insideRoom(chairX, chairZ)) {
          addFurniture({
            levelId,
            kind: 'armchair-accent',
            x: chairX,
            z: chairZ,
            rotation: faceWallYaw - Math.PI / 3,
            roomName: room.name,
          })
        }
        if (includeRugsAndDecor) {
          const lampOff = sofaSpec.widthM / 2 + 0.58
          const lampX = sofaX - tangX * lampOff
          const lampZ = sofaZ - tangZ * lampOff
          if (insideRoom(lampX, lampZ)) {
            addFurniture({
              levelId,
              kind: 'floor-lamp-arc',
              x: lampX,
              z: lampZ,
              rotation: wallYaw,
              roomName: room.name,
            })
          }
        }
      }
      if (includeHouseplants) {
        const plantX = mediaX - tangX * 1.65
        const plantZ = mediaZ - tangZ * 1.65
        if (insideRoom(plantX, plantZ)) {
          addPlant({
            levelId,
            kind: 'plant-fiddle-leaf-fig',
            x: plantX,
            z: plantZ,
            zoneName: room.name,
            isOutdoor: false,
            seed: 101 + idx * 17,
          })
        }
      }

      // Open-concept Great Room: when large (>= 36 m²) and no dedicated dining room exists on this level,
      // stage a secondary Dining table + chairs in the clear opposite end of the room.
      const hasDedicatedDining = anatomy.rooms.some(
        (other) => other.id !== room.id && other.levelId === levelId && other.kind === 'dining',
      )
      if (room.kind === 'living' && room.areaSqm >= 36 && !hasDedicatedDining && includeInteriorFurniture) {
        const longSpanX = room.widthM >= room.depthM
        const candCenters: Array<[number, number, number]> = longSpanX
          ? [
              [room.bounds.maxX - Math.min(2.1, room.widthM * 0.25), cz, Math.PI / 2],
              [room.bounds.minX + Math.min(2.1, room.widthM * 0.25), cz, Math.PI / 2],
            ]
          : [
              [cx, room.bounds.maxZ - Math.min(2.2, room.depthM * 0.24), 0],
              [cx, room.bounds.minZ + Math.min(2.2, room.depthM * 0.24), 0],
            ]
        // Sort candidate quadrants farthest from the living sofa so dining & lounge stay clearly separated
        candCenters.sort(
          (a, b) => Math.hypot(b[0] - sofaX, b[1] - sofaZ) - Math.hypot(a[0] - sofaX, a[1] - sofaZ),
        )
        for (const [dx, dz, dYaw] of candCenters) {
          if (!insideRoom(dx, dz) || Math.hypot(dx - sofaX, dz - sofaZ) < 2.6) continue
          const tablePlaced = addFurniture({
            levelId,
            kind: 'dining-table-rect',
            x: dx,
            z: dz,
            rotation: dYaw,
            roomName: room.name,
          })
          if (tablePlaced) {
            const cosD = Math.cos(dYaw)
            const sinD = Math.sin(dYaw)
            const chairOffsets: Array<[number, number, number]> = [
              [-0.6, 0.78, Math.PI],
              [0, 0.78, Math.PI],
              [0.6, 0.78, Math.PI],
              [-0.6, -0.78, 0],
              [0, -0.78, 0],
              [0.6, -0.78, 0],
            ]
            for (const [lx, lz, localYaw] of chairOffsets) {
              const chX = dx + lx * cosD + lz * sinD
              const chZ = dz - lx * sinD + lz * cosD
              if (insideRoom(chX, chZ)) {
                addFurniture({
                  levelId,
                  kind: 'dining-chair',
                  x: chX,
                  z: chZ,
                  rotation: dYaw + localYaw,
                  roomName: room.name,
                  ignoreCollision: true,
                })
              }
            }
            break
          }
        }
      }
      return
    }

    if (room.kind === 'bedroom') {
      const isPrimaryBed = /(master|primary)/i.test(room.name)
      const preferredBedKind =
        plan?.bedSize === 'king'
          ? 'bed-king'
          : plan?.bedSize === 'queen'
            ? 'bed-queen'
            : plan?.bedSize === 'twin'
              ? 'bed-twin'
              : plan?.bedSize === 'bunk'
                ? 'bunk-bed'
                : (isPrimaryBed && room.areaSqm >= 16) || room.areaSqm >= 24
                  ? 'bed-king'
                  : room.areaSqm >= 11.5
                    ? 'bed-queen'
                    : 'bed-twin'
      const fallbackSizes: readonly string[] =
        preferredBedKind === 'bed-king'
          ? ['bed-king', 'bed-queen', 'bed-twin']
          : preferredBedKind === 'bed-queen'
            ? ['bed-queen', 'bed-twin']
            : [preferredBedKind]

      const bedRankedWalls = findRankedSolidWallsForRoom(room, anatomy.walls, plan?.preferredAnchorWall, {
        allowWindows: true,
      })
      const wallCandidates: Array<{
        midX: number
        midZ: number
        inwardNx: number
        inwardNz: number
        yawRad: number
      }> =
        bedRankedWalls.length > 0
          ? bedRankedWalls
          : [{ midX: anchorX, midZ: anchorZ, inwardNx: inNx, inwardNz: inNz, yawRad: wallYaw }]

      let placedBedWall: (typeof wallCandidates)[number] | null = null
      let placedBedSpec = getFurnishingSpec(preferredBedKind)!
      let placedBedX = cx
      let placedBedZ = cz

      if (includeInteriorFurniture) {
        outerBedSearch: for (const sizeKind of fallbackSizes) {
          const bSpec = getFurnishingSpec(sizeKind)
          if (!bSpec) continue
          const bDist = bSpec.depthM / 2 + 0.14
          for (const cand of wallCandidates) {
            const bx = cand.midX + cand.inwardNx * bDist
            const bz = cand.midZ + cand.inwardNz * bDist
            if (!insideRoom(bx, bz)) continue
            if (
              addFurniture({
                levelId,
                kind: sizeKind,
                x: bx,
                z: bz,
                rotation: cand.yawRad,
                roomName: room.name,
              })
            ) {
              placedBedWall = cand
              placedBedSpec = bSpec
              placedBedX = bx
              placedBedZ = bz
              break outerBedSearch
            }
          }
        }
      }

      if (includeInteriorFurniture && !placedBedWall) return

      const refWall = placedBedWall ?? wallCandidates[0]!
      const refBedDist = placedBedSpec.depthM / 2 + 0.14
      const refBedX = placedBedWall ? placedBedX : refWall.midX + refWall.inwardNx * refBedDist
      const refBedZ = placedBedWall ? placedBedZ : refWall.midZ + refWall.inwardNz * refBedDist
      const bNx = refWall.inwardNx
      const bNz = refWall.inwardNz
      const bYaw = refWall.yawRad
      const bFaceYaw = Math.atan2(-bNx, -bNz)
      const bTangX = -bNz
      const bTangZ = bNx

      if (includeRugsAndDecor && insideRoom(refBedX, refBedZ)) {
        addFurniture({
          levelId,
          kind: 'area-rug-rect',
          x: refBedX + bNx * 0.35,
          z: refBedZ + bNz * 0.35,
          rotation: bYaw,
          roomName: room.name,
          widthM: Math.max(0.8, Math.min(2.74, room.widthM * 0.72)),
          depthM: Math.max(0.8, Math.min(2.13, room.depthM * 0.62)),
        })
      }

      if (includeInteriorFurniture && placedBedWall) {
        const nsOffset = placedBedSpec.widthM / 2 + 0.42
        const nsDist = 0.34
        for (const side of [-1, 1] as const) {
          const nxPos = placedBedWall.midX + bNx * nsDist + bTangX * nsOffset * side
          const nzPos = placedBedWall.midZ + bNz * nsDist + bTangZ * nsOffset * side
          if (insideRoom(nxPos, nzPos)) {
            const nightstandPlaced = addFurniture({
              levelId,
              kind: 'nightstand',
              x: nxPos,
              z: nzPos,
              rotation: bYaw,
              roomName: room.name,
            })
            if (nightstandPlaced && includeRugsAndDecor) {
              addFurniture({
                levelId,
                kind: 'table-lamp',
                x: nxPos,
                y: 0.58,
                z: nzPos,
                rotation: bYaw,
                roomName: room.name,
              })
            }
          }
        }
        // Dresser opposite or adjacent if space allows
        const dresserX = placedBedX + bNx * 2.15
        const dresserZ = placedBedZ + bNz * 2.15
        if (insideRoom(dresserX, dresserZ)) {
          addFurniture({
            levelId,
            kind: 'dresser-6drawer',
            x: dresserX,
            z: dresserZ,
            rotation: bFaceYaw,
            roomName: room.name,
          })
        }
      }
      if (includeHouseplants) {
        const px = refBedX + bTangX * (placedBedSpec.widthM / 2 + 1.05)
        const pz = refBedZ + bTangZ * (placedBedSpec.widthM / 2 + 1.05)
        if (insideRoom(px, pz)) {
          addPlant({
            levelId,
            kind: 'plant-snake-planter',
            x: px,
            z: pz,
            zoneName: room.name,
            isOutdoor: false,
            seed: 207 + idx * 13,
          })
        }
      }
      return
    }

    if (room.kind === 'closet') {
      // Walk-in closets / pantries are NEVER furnished as bedrooms; large walk-in closets (>= 7.5 m²)
      // may receive a dressing bench or floor mirror if clear of doors & walls.
      if (includeInteriorFurniture && room.areaSqm >= 7.5 && Math.min(room.widthM, room.depthM) >= 2.0) {
        if (insideRoom(cx, cz)) {
          addFurniture({
            levelId,
            kind: 'bench-entryway',
            x: cx,
            z: cz,
            rotation: wallYaw,
            roomName: room.name,
          })
        }
        if (includeRugsAndDecor && anchor) {
          const mx = anchor.midX + anchor.inwardNx * 0.22
          const mz = anchor.midZ + anchor.inwardNz * 0.22
          if (insideRoom(mx, mz)) {
            addFurniture({
              levelId,
              kind: 'floor-mirror',
              x: mx,
              z: mz,
              rotation: anchor.yawRad,
              roomName: room.name,
            })
          }
        }
      }
      return
    }

    if (room.kind === 'dining') {
      const useRound = room.areaSqm < 13
      const tableKind = useRound ? 'dining-table-round' : 'dining-table-rect'
      if (includeRugsAndDecor) {
        addFurniture({
          levelId,
          kind: useRound ? 'area-rug-round' : 'area-rug-rect',
          x: cx,
          z: cz,
          rotation: wallYaw,
          roomName: room.name,
          widthM: Math.max(0.8, Math.min(2.8, room.widthM * 0.72)),
          depthM: Math.max(0.8, Math.min(2.2, room.depthM * 0.68)),
        })
      }
      if (includeInteriorFurniture) {
        addFurniture({
          levelId,
          kind: tableKind,
          x: cx,
          z: cz,
          rotation: wallYaw,
          roomName: room.name,
        })
        const chairOffsets: Array<[number, number, number]> = useRound
          ? [
              [0, 0.92, Math.PI],
              [0, -0.92, 0],
              [0.92, 0, -Math.PI / 2],
              [-0.92, 0, Math.PI / 2],
            ]
          : [
              [-0.6, 0.78, Math.PI],
              [0, 0.78, Math.PI],
              [0.6, 0.78, Math.PI],
              [-0.6, -0.78, 0],
              [0, -0.78, 0],
              [0.6, -0.78, 0],
            ]
        const cosY = Math.cos(wallYaw)
        const sinY = Math.sin(wallYaw)
        for (const [lx, lz, localYaw] of chairOffsets) {
          const chX = cx + lx * cosY + lz * sinY
          const chZ = cz - lx * sinY + lz * cosY
          if (insideRoom(chX, chZ)) {
            addFurniture({
              levelId,
              kind: 'dining-chair',
              x: chX,
              z: chZ,
              rotation: wallYaw + localYaw,
              roomName: room.name,
              ignoreCollision: true,
            })
          }
        }
        const credX = anchorX + inNx * 0.32
        const credZ = anchorZ + inNz * 0.32
        if (insideRoom(credX, credZ) && Math.hypot(credX - cx, credZ - cz) > 1.45) {
          addFurniture({
            levelId,
            kind: 'credenza-sideboard',
            x: credX,
            z: credZ,
            rotation: wallYaw,
            roomName: room.name,
          })
        }
      }
      return
    }

    if (room.kind === 'office') {
      const deskX = anchorX + inNx * 0.6
      const deskZ = anchorZ + inNz * 0.6
      let deskPlaced = false
      if (includeInteriorFurniture && insideRoom(deskX, deskZ)) {
        deskPlaced = addFurniture({
          levelId,
          kind: 'standing-desk',
          x: deskX,
          z: deskZ,
          rotation: wallYaw,
          roomName: room.name,
        })
        const chairX = deskX + inNx * 0.75
        const chairZ = deskZ + inNz * 0.75
        if (insideRoom(chairX, chairZ)) {
          addFurniture({
            levelId,
            kind: 'office-ergonomic-chair',
            x: chairX,
            z: chairZ,
            rotation: faceWallYaw,
            roomName: room.name,
          })
        }
        const shelfX = anchorX + inNx * 0.28 + tangX * 1.45
        const shelfZ = anchorZ + inNz * 0.28 + tangZ * 1.45
        if (insideRoom(shelfX, shelfZ)) {
          addFurniture({
            levelId,
            kind: 'bookshelf-tall',
            x: shelfX,
            z: shelfZ,
            rotation: wallYaw,
            roomName: room.name,
          })
        }
      }
      if (deskPlaced && includeElectronics && insideRoom(deskX, deskZ)) {
        addElectronics({
          levelId,
          kind: 'desktop-pc-dual-monitor',
          x: deskX,
          y: 0.75,
          z: deskZ,
          rotation: wallYaw,
          roomName: room.name,
          channelRole: 'workstation',
          screenState: 'code',
        })
      }
      if (includeHouseplants) {
        const px = anchorX + inNx * 0.5 - tangX * 1.25
        const pz = anchorZ + inNz * 0.5 - tangZ * 1.25
        if (insideRoom(px, pz)) {
          addPlant({
            levelId,
            kind: 'plant-monstera-potted',
            x: px,
            z: pz,
            zoneName: room.name,
            isOutdoor: false,
            seed: 311 + idx * 19,
          })
        }
      }
      return
    }

    if (room.kind === 'entryway') {
      const conX = anchorX + inNx * 0.28
      const conZ = anchorZ + inNz * 0.28
      if (includeInteriorFurniture && insideRoom(conX, conZ)) {
        addFurniture({
          levelId,
          kind: 'console-table',
          x: conX,
          z: conZ,
          rotation: wallYaw,
          roomName: room.name,
        })
      }
      if (includeHouseplants) {
        const px = conX + tangX * 0.95
        const pz = conZ + tangZ * 0.95
        if (insideRoom(px, pz)) {
          addPlant({
            levelId,
            kind: 'plant-snake-planter',
            x: px,
            z: pz,
            zoneName: room.name,
            isOutdoor: false,
            seed: 409 + idx * 7,
          })
        }
      }
      return
    }

    if (room.kind === 'patio') {
      if (includeInteriorFurniture) {
        const sofaX = cx
        const sofaZ = cz - 0.85
        if (insideRoom(sofaX, sofaZ)) {
          addFurniture({
            levelId,
            kind: 'patio-sofa-set',
            x: sofaX,
            z: sofaZ,
            rotation: 0,
            roomName: room.name,
          })
        }
        const fireX = cx
        const fireZ = cz + 0.55
        if (insideRoom(fireX, fireZ)) {
          addFurniture({
            levelId,
            kind: 'fire-pit-table',
            x: fireX,
            z: fireZ,
            rotation: 0,
            roomName: room.name,
          })
        }
      }
      if (includeExteriorLandscaping) {
        const troughX = cx + Math.min(1.6, room.widthM * 0.35)
        const troughZ = cz
        if (insideRoom(troughX, troughZ)) {
          addPlant({
            levelId,
            kind: 'plant-succulent-trough',
            x: troughX,
            z: troughZ,
            zoneName: room.name,
            isOutdoor: true,
            registerCollision: true,
            seed: 521 + idx * 11,
          })
        }
      }
    }
  }

  let roomsPreserved = 0
  for (let i = 0; i < anatomy.rooms.length; i++) {
    const room = anatomy.rooms[i]!
    if (isRoomPreserved(room)) {
      roomsPreserved += 1
      continue
    }
    const beforeRoomCount = create.length
    stageRoom(room, i)
    if (create.length > beforeRoomCount) roomsStaged += 1
  }

  // 2. Exterior Site Landscaping (Foundation Bushes, Privacy Hedges, Ornamental & Shade Trees — ground level only)
  if (shouldStageExteriorLandscaping && anatomy.footprintBounds) {
    const b = anatomy.footprintBounds
    const spanX = Math.max(4, b.maxX - b.minX)
    const spanZ = Math.max(4, b.maxZ - b.minZ)
    const centerZ = (b.minZ + b.maxZ) / 2

    const exteriorCanonicalWalls = compileBuildingAnatomy(nodes).getWalls(exteriorLevelId)
    const exteriorLevelWallAnalyses = anatomy.walls.filter((w) => !w.levelId || w.levelId === exteriorLevelId)
    const exteriorWallAnalyses = exteriorLevelWallAnalyses.length > 0 ? exteriorLevelWallAnalyses : anatomy.walls

    const canPlaceExteriorLandscape = (x: number, z: number, kind: string): boolean => {
      if (findContainingRoom(x, z, anatomy.rooms)) return false
      if (exteriorCanonicalWalls.length > 0 && isPointEnclosedByWalls(x, z, exteriorCanonicalWalls)) return false
      const spec = getFurnishingSpec(kind)
      const minClear = spec?.minFoundationClearanceM ?? 0
      if (minClear > 0 && exteriorWallAnalyses.length > 0) {
        if (minDistanceToExteriorWallM(x, z, exteriorWallAnalyses) < minClear) return false
      }
      return true
    }

    // Foundation bushes along front/south (maxZ + 1.05m) avoiding doors, detached buildings & foundation keepouts
    const bushStep = 2.1
    const bushCount = Math.min(8, Math.max(2, Math.floor(spanX / bushStep)))
    for (let i = 0; i < bushCount; i++) {
      const bx = b.minX + 0.9 + ((spanX - 1.8) * i) / Math.max(1, bushCount - 1)
      const bz = b.maxZ + 1.05
      const bushKind = i % 2 === 0 ? 'bush-boxwood-round' : 'bush-flowering-hydrangea'
      if (isDoorBlockedPoint(exteriorLevelId, bx, bz, 1.35)) continue
      if (!canPlaceExteriorLandscape(bx, bz, bushKind)) continue
      addPlant({
        levelId: exteriorLevelId,
        kind: bushKind,
        x: bx,
        z: bz,
        zoneName: 'Front Foundation Bed',
        isOutdoor: true,
        maturity: 'mature',
        seed: 701 + i * 29,
      })
    }

    // Privacy hedge row along rear/north boundary (minZ - 2.5m)
    const hedgeCount = Math.min(5, Math.max(2, Math.floor(spanX / 2.6)))
    for (let i = 0; i < hedgeCount; i++) {
      const hx = b.minX + 1.2 + ((spanX - 2.4) * i) / Math.max(1, hedgeCount - 1)
      const hz = b.minZ - 2.5
      if (!canPlaceExteriorLandscape(hx, hz, 'bush-hedge-row')) continue
      addPlant({
        levelId: exteriorLevelId,
        kind: 'bush-hedge-row',
        x: hx,
        z: hz,
        rotation: 0,
        zoneName: 'Rear Privacy Border',
        isOutdoor: true,
        maturity: 'mature',
        seed: 811 + i * 31,
      })
    }

    // Shade & ornamental trees positioned safely outside foundation clearance (>= minFoundationClearanceM)
    const treeCandidates: Array<{ kind: string; x: number; z: number; zone: string; seed: number }> = [
      { kind: 'tree-oak-deciduous', x: b.minX - 4.2, z: b.maxZ + 3.8, zone: 'Front Yard', seed: 901 },
      { kind: 'tree-maple-japanese', x: b.maxX + 2.4, z: b.maxZ + 2.6, zone: 'Front Accent', seed: 907 },
      { kind: 'tree-pine-evergreen', x: b.minX - 4.0, z: b.minZ - 4.0, zone: 'Rear Windbreak', seed: 919 },
      { kind: 'tree-cypress-columnar', x: b.maxX + 2.0, z: centerZ, zone: 'Side Screening', seed: 929 },
      { kind: 'tree-oak-deciduous', x: b.maxX + 4.4, z: b.minZ - 4.0, zone: 'Backyard Shade', seed: 941 },
    ]
    for (const tc of treeCandidates) {
      if (!canPlaceExteriorLandscape(tc.x, tc.z, tc.kind)) continue
      addPlant({
        levelId: exteriorLevelId,
        kind: tc.kind,
        x: tc.x,
        z: tc.z,
        zoneName: tc.zone,
        isOutdoor: true,
        maturity: 'mature',
        seed: tc.seed,
      })
    }

    // Ornamental grasses flanking side yard
    const grassX = b.minX - 1.25
    const grassZ = centerZ
    if (spanZ >= 4 && canPlaceExteriorLandscape(grassX, grassZ, 'plant-ornamental-grass')) {
      addPlant({
        levelId: exteriorLevelId,
        kind: 'plant-ornamental-grass',
        x: grassX,
        z: grassZ,
        zoneName: 'Side Garden',
        isOutdoor: true,
        seed: 953,
      })
    }
  }

  const totalPlaced = furnitureItems + electronicsItems + indoorPlants + outdoorPlants
  const preservedNote = roomsPreserved > 0 ? `, preserved ${roomsPreserved} locked room(s)` : ''
  const exteriorNote = shouldStageExteriorLandscaping ? ' and exterior landscape' : ''
  return {
    summary: `Staged ${roomsStaged} room(s)${preservedNote}${exteriorNote} (${palette.label}, ${season}): ${furnitureItems} furniture/decor, ${electronicsItems} TV/audio/computer, ${indoorPlants} indoor plants, ${outdoorPlants} outdoor trees & bushes (${totalPlaced} total).`,
    deleteIds,
    create,
    counts: {
      furnitureItems,
      electronicsItems,
      indoorPlants,
      outdoorPlants,
      roomsStaged,
      roomsPreserved,
    },
  }
}
