import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import {
  Box3,
  BoxGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  Scene,
  Vector3,
} from 'three'
import { furnishingsAgentOperations } from '../agent-operations'
import { furnishingsAgentTools } from '../agent-tools'
import { buildElectronicsCad } from '../cad/electronics-geometry'
import { buildFurnitureCad } from '../cad/furniture-geometry'
import { buildPlantCad } from '../cad/plants-geometry'
import * as furnishingsModule from '../furnishings'
import {
  auditSceneFurnishings,
  createFurnishingPrismY,
  expandOpeningPrism,
  extractBuildingFurnishingsAnatomy,
  getFurnishingSpec,
  isSafeAssetBaseUrl,
  orientedPrismsIntersect,
  planFurnishingsAutoPopulate,
  type SceneNodeLike,
} from '../furnishings'
import { cloneIsolatedTemplate, isAttachedToActiveHierarchy } from '../nodes/glb-hydration'

const BASE_SCENE = {
  level_1: {
    object: 'node',
    id: 'level_1',
    type: 'level',
    name: 'Level 1',
    level: 0,
    elevation: 0,
  },
} as unknown as SceneNodes

const CTX = { activeLevelId: 'level_1' } as AgentContext

function assertZeroNaNVertices(root: Group): number {
  let vertexCount = 0
  root.traverse((obj) => {
    const mesh = obj as Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    const pos = mesh.geometry.getAttribute('position')
    if (!pos) return
    for (let i = 0; i < pos.array.length; i++) {
      const val = pos.array[i]!
      expect(Number.isFinite(val)).toBe(true)
    }
    vertexCount += pos.count
  })
  return vertexCount
}

describe('Audit-Fix v4 Regressions (FRN-B1..B7, FRN-O1..O5, FRN-C1..C2)', () => {
  test('FRN-B1: expandOpeningPrism preserves 45° diagonal wall axes for FRN-CLR-02, FRN-CLR-03 & autopopulate', () => {
    // 45° diagonal wall from (0, 0) to (8, 8) -> spanX === spanZ on any opening AABB!
    const diagWallScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', level: 0 },
      w_diag: {
        id: 'w_diag',
        type: 'wall',
        parentId: 'level_1',
        start: [0, 0],
        end: [8, 8],
        height: 2.8,
        thickness: 0.16,
      },
      win_diag: {
        id: 'win_diag',
        type: 'window',
        parentId: 'w_diag',
        // Centered at u = 4*sqrt(2) -> world (4, 4)
        position: [Math.SQRT2 * 4, 1.5, 0],
        width: 1.4,
        height: 1.2,
      },
      door_diag: {
        id: 'door_diag',
        type: 'door',
        parentId: 'w_diag',
        // Centered at u = 1.5*sqrt(2) -> world (1.5, 1.5)
        position: [Math.SQRT2 * 1.5, 1.05, 0],
        width: 0.9,
        height: 2.1,
      },
    }

    const anatomy = extractBuildingFurnishingsAnatomy(diagWallScene)
    expect(anatomy.windowPrisms.length).toBe(1)
    expect(anatomy.doorPrisms.length).toBe(1)

    const wp = anatomy.windowPrisms[0]!
    const expandedWin = expandOpeningPrism(wp, 0.04, 0.35)
    expect(expandedWin.cos).toBeCloseTo(wp.cos, 6)
    expect(expandedWin.sin).toBeCloseTo(wp.sin, 6)
    expect(expandedWin.lxMax - expandedWin.lxMin).toBeCloseTo(wp.lxMax - wp.lxMin + 0.08, 5)
    expect(expandedWin.lzMax - expandedWin.lzMin).toBeCloseTo(wp.lzMax - wp.lzMin + 0.7, 5)

    // Wall-mounted art directly in front of the 45° window triggers FRN-CLR-03
    const yaw45 = Math.atan2(-Math.SQRT1_2, Math.SQRT1_2)
    const artOnWindow: Record<string, SceneNodeLike> = {
      ...diagWallScene,
      art_hit: {
        id: 'art_hit',
        type: 'furnishings:item',
        itemKind: 'wall-art-framed',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [4 - 0.12 * Math.SQRT1_2, 1.4, 4 + 0.12 * Math.SQRT1_2],
        rotation: yaw45,
        widthM: 0.9,
        depthM: 0.05,
        heightM: 0.8,
      },
      // Wall-mounted art placed cleanly along the diagonal wall 1.35m past the window center (outside jamb)
      // Previously false-positived under AABB expansion when spanX === spanZ!
      art_beside: {
        id: 'art_beside',
        type: 'furnishings:item',
        itemKind: 'wall-art-framed',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [4 + (1.35 - 0.12) * Math.SQRT1_2, 1.4, 4 + (1.35 + 0.12) * Math.SQRT1_2],
        rotation: yaw45,
        widthM: 0.8,
        depthM: 0.05,
        heightM: 0.8,
      },
    }
    const audit = auditSceneFurnishings(artOnWindow)
    expect(audit.findings.some((f) => f.code === 'FRN-CLR-03' && f.nodeId === 'art_hit')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-CLR-03' && f.nodeId === 'art_beside')).toBe(false)

    // Verify oriented door expansion catches blocker in front of diagonal door but spares item far beside jamb
    const dp = anatomy.doorPrisms[0]!
    const expandedDoor = expandOpeningPrism(dp, 0.45, 0.45)
    const blockerInSwing = createFurnishingPrismY({
      centerX: 1.5 - 0.3 * Math.SQRT1_2,
      centerZ: 1.5 + 0.3 * Math.SQRT1_2,
      yawRad: yaw45,
      widthM: 0.6,
      depthM: 0.6,
      yMin: 0,
      yMax: 0.8,
    })
    expect(orientedPrismsIntersect(blockerInSwing, expandedDoor)).toBe(true)
  })

  test('FRN-B2: isAttachedToActiveHierarchy rejects detached roots and cloneIsolatedTemplate ref-counts shared textures on material dispose', () => {
    const detachedRoot = new Group()
    const container = new Group()
    detachedRoot.add(container)
    // Tautology regression: container.parent === detachedRoot, but detachedRoot.parent === null!
    expect(isAttachedToActiveHierarchy(container, detachedRoot)).toBe(false)

    // Non-Scene parent group must also return false
    const orphanParent = new Group()
    orphanParent.add(detachedRoot)
    expect(isAttachedToActiveHierarchy(container, detachedRoot)).toBe(false)

    // Mounted inside an active Three.js Scene returns true
    const scene = new Scene()
    scene.add(orphanParent)
    expect(isAttachedToActiveHierarchy(container, detachedRoot)).toBe(true)

    // Ref-counted texture disposal across multiple materials sharing one source Texture
    const template = new Group()
    const sharedTex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    const matA = new MeshStandardMaterial({ map: sharedTex })
    const matB = new MeshStandardMaterial({ map: sharedTex, roughnessMap: sharedTex })
    template.add(new Mesh(new BoxGeometry(1, 1, 1), matA))
    template.add(new Mesh(new BoxGeometry(1, 1, 1), matB))

    const clonedGroup = cloneIsolatedTemplate(template)
    const clonedMeshes: Mesh[] = []
    clonedGroup.traverse((o) => {
      if ((o as Mesh).isMesh) clonedMeshes.push(o as Mesh)
    })
    expect(clonedMeshes.length).toBe(2)

    const cMatA = clonedMeshes[0]!.material as MeshStandardMaterial
    const cMatB = clonedMeshes[1]!.material as MeshStandardMaterial
    expect(cMatA.map).toBe(cMatB.map)
    expect(cMatA.map).not.toBe(sharedTex)

    let clonedTexDisposeCalls = 0
    const origDispose = cMatA.map!.dispose.bind(cMatA.map!)
    cMatA.map!.dispose = () => {
      clonedTexDisposeCalls += 1
      origDispose()
    }

    // Disposing first material decrements ref-count from 2 -> 1 (must NOT dispose shared cloned texture yet)
    cMatA.dispose()
    expect(clonedTexDisposeCalls).toBe(0)

    // Disposing second material decrements ref-count from 1 -> 0 and disposes cloned texture exactly once
    cMatB.dispose()
    expect(clonedTexDisposeCalls).toBe(1)
    cMatB.dispose()
    expect(clonedTexDisposeCalls).toBe(1)
  })

  test('FRN-B3: totalElectricalDemandW excludes hardwired lights to match schedule.electricalDemand.totalPlugInWattageW', () => {
    const scene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', level: 0 },
      chandelier: {
        id: 'chandelier',
        type: 'furnishings:item',
        itemKind: 'light-chandelier-modern',
        parentId: 'level_1',
        roomName: 'Dining Room',
        quantity: 2, // 96W hardwired
      },
      pc: {
        id: 'pc',
        type: 'furnishings:electronics',
        itemKind: 'desktop-pc-dual-monitor',
        parentId: 'level_1',
        roomName: 'Office',
        wattageW: 520,
        quantity: 1,
      },
    }
    const audit = auditSceneFurnishings(scene)
    const schedule = furnishingsModule.buildFurnishingsSchedule(scene)
    expect(audit.totalElectricalDemandW).toBe(520)
    expect(audit.totalElectricalDemandW).toBe(schedule.electricalDemand.totalPlugInWattageW)
  })

  test('FRN-B4: FRN-BOT-02 & FRN-CLR-05 detect indoorOnly plants/items on patios and unzoned yards without false-positiving flush interior wall mounts', () => {
    const houseWithUnzonedYard: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', level: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'level_1', start: [0, 0], end: [6, 0], height: 2.8, thickness: 0.16 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'level_1', start: [6, 0], end: [6, 5], height: 2.8, thickness: 0.16 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'level_1', start: [6, 5], end: [0, 5], height: 2.8, thickness: 0.16 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'level_1', start: [0, 5], end: [0, 0], height: 2.8, thickness: 0.16 },
      z_patio: {
        id: 'z_patio',
        type: 'zone',
        parentId: 'level_1',
        name: 'South Patio',
        polygon: [[0, 5.1], [6, 5.1], [6, 8], [0, 8]],
      },
      // 1. Fiddle-leaf fig in outdoor patio zone -> FRN-BOT-02
      fig_patio: {
        id: 'fig_patio',
        type: 'furnishings:plant',
        plantKind: 'plant-fiddle-leaf-fig',
        parentId: 'level_1',
        zoneName: 'South Patio',
        position: [3, 0, 6.5],
      },
      // 2. Monstera in unzoned front/north yard (z = -3.0) -> FRN-BOT-02
      monstera_yard: {
        id: 'monstera_yard',
        type: 'furnishings:plant',
        plantKind: 'plant-monstera-potted',
        parentId: 'level_1',
        zoneName: 'Front Yard',
        position: [3, 0, -3.0],
      },
      // 3. Floor brass register in unzoned yard (z = -2.5) -> FRN-CLR-05
      grate_yard: {
        id: 'grate_yard',
        type: 'furnishings:item',
        itemKind: 'vent-grate-floor-brass',
        parentId: 'level_1',
        roomName: 'Yard',
        position: [1.5, 0, -2.5],
      },
      // 4. Flush interior wall register mounted on north exterior wall centerline (z = 0.02) -> MUST NOT false-positive!
      grate_flush_interior: {
        id: 'grate_flush_interior',
        type: 'furnishings:item',
        itemKind: 'vent-grate-wall-linear',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [3, 2.2, 0.02],
      },
    }

    const audit = auditSceneFurnishings(houseWithUnzonedYard)
    expect(audit.findings.some((f) => f.code === 'FRN-BOT-02' && f.nodeId === 'fig_patio')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-BOT-02' && f.nodeId === 'monstera_yard')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-CLR-05' && f.nodeId === 'grate_yard')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-CLR-05' && f.nodeId === 'grate_flush_interior')).toBe(false)
  })

  test('FRN-B5: geometry retains uncovered fp.roomPolygons with fixture inference and landscaping avoids detached walled buildings & foundation keepouts', () => {
    // Scene with main house [0..8, 0..6] AND a detached unwalled-zone-free garage/studio [10..15, 4..9]
    // where front bushes/trees from combined footprintBounds would otherwise land inside or against the detached building!
    const compoundScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', level: 0, elevation: 0 },
      // Main house walls [0..8, 0..6]
      m_n: { id: 'm_n', type: 'wall', parentId: 'level_1', start: [0, 0], end: [8, 0], height: 2.8, thickness: 0.16 },
      m_e: { id: 'm_e', type: 'wall', parentId: 'level_1', start: [8, 0], end: [8, 6], height: 2.8, thickness: 0.16 },
      m_s: { id: 'm_s', type: 'wall', parentId: 'level_1', start: [8, 6], end: [0, 6], height: 2.8, thickness: 0.16 },
      m_w: { id: 'm_w', type: 'wall', parentId: 'level_1', start: [0, 6], end: [0, 0], height: 2.8, thickness: 0.16 },
      z_living: {
        id: 'z_living',
        type: 'zone',
        parentId: 'level_1',
        name: 'Living Room',
        polygon: [[0.2, 0.2], [7.8, 0.2], [7.8, 5.8], [0.2, 5.8]],
      },
      // Room polygon with one non-finite vertex (skipped by raw polygonBounds2D, rescued via fp.roomPolygons!) + bath fixture
      z_bath_rescued: {
        id: 'z_bath_rescued',
        type: 'zone',
        parentId: 'level_1',
        name: 'Suite Space',
        polygon: [[8.2, 0.2], [11.8, 0.2], [Number.NaN, 0], [11.8, 3.5], [8.2, 3.5]],
      },
      wc_1: {
        id: 'wc_1',
        type: 'plumbing:fixture',
        fixtureKind: 'water-closet',
        parentId: 'level_1',
        position: [9.5, 0, 1.5],
      },
      // Detached unzoned studio [0..14, 6.4..10.5] sitting right where south foundation bushes would have landed if main house were alone
      d_n: { id: 'd_n', type: 'wall', parentId: 'level_1', start: [9, 0], end: [14, 0], height: 2.8, thickness: 0.16 },
      d_e: { id: 'd_e', type: 'wall', parentId: 'level_1', start: [14, 0], end: [14, 8], height: 2.8, thickness: 0.16 },
      d_s: { id: 'd_s', type: 'wall', parentId: 'level_1', start: [14, 8], end: [9, 8], height: 2.8, thickness: 0.16 },
      d_w: { id: 'd_w', type: 'wall', parentId: 'level_1', start: [9, 8], end: [9, 0], height: 2.8, thickness: 0.16 },
    }

    const anatomy = extractBuildingFurnishingsAnatomy(compoundScene)
    const rescuedBath = anatomy.rooms.find((r) => r.id === 'z_bath_rescued')
    expect(rescuedBath).toBeDefined()
    expect(rescuedBath!.kind).toBe('bathroom')

    const plan = planFurnishingsAutoPopulate(compoundScene, { includeExteriorLandscaping: true })
    const preview: Record<string, SceneNodeLike> = { ...compoundScene }
    for (const c of plan.create) preview[c.node.id] = c.node as SceneNodeLike
    const audit = auditSceneFurnishings(preview)
    // Zero exterior plants inside detached building (FRN-BOT-02) and zero foundation clearance violations (FRN-BOT-01)
    expect(audit.findings.filter((f) => f.code === 'FRN-BOT-01' || f.code === 'FRN-BOT-02')).toEqual([])
  })

  test('FRN-B6: patio furnishingPlan directives stay inside outdoor polygon and thread ignoreCollision to electronics & plants', () => {
    const patioScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', level: 0 },
      z_patio: {
        id: 'z_patio',
        type: 'zone',
        parentId: 'level_1',
        name: 'Courtyard Patio',
        polygon: [[0, 0], [4, 0], [4, 4], [0, 4]],
        metadata: {
          furnishingPlan: {
            mode: 'blueprint-only',
            items: [
              // Off-slab directive at (12, 12) must be rejected even though patio isOutdoor === true!
              { kind: 'patio-sofa-set', position: [12, 12] },
              // Overlapping pair of speakers & plants at (2, 2) with ignoreCollision: true must both place!
              { kind: 'speaker-tower', position: [2, 2], yM: 0, ignoreCollision: true },
              { kind: 'speaker-tower', position: [2.05, 2], yM: 0, ignoreCollision: true },
              { kind: 'plant-fern-hanging', position: [2, 2], ignoreCollision: true },
            ],
          },
        },
      },
    }

    const plan = planFurnishingsAutoPopulate(patioScene, {
      includeExteriorLandscaping: true,
      includeElectronics: true,
      includeInteriorFurniture: true,
    })
    const offSlabSofas = plan.create.filter((c) => c.node.itemKind === 'patio-sofa-set')
    expect(offSlabSofas.length).toBe(0)

    const speakers = plan.create.filter((c) => c.node.itemKind === 'speaker-tower')
    const ferns = plan.create.filter((c) => c.node.plantKind === 'plant-fern-hanging')
    expect(speakers.length).toBe(2)
    expect(ferns.length).toBe(1)
  })

  test('FRN-B7: buildFurnitureCad, buildElectronicsCad & buildPlantCad clamp NaN and Infinity inputs with zero NaN vertices', () => {
    const furn = buildFurnitureCad({
      kind: 'sofa-3seat',
      widthM: Number.NaN,
      depthM: Number.POSITIVE_INFINITY,
      heightM: Number.NEGATIVE_INFINITY,
    })
    expect(assertZeroNaNVertices(furn)).toBeGreaterThan(0)

    const elec = buildElectronicsCad({
      kind: 'speaker-tower',
      widthM: Number.NaN,
      depthM: Number.POSITIVE_INFINITY,
      heightM: -999,
      screenDiagonalIn: Number.NaN,
    })
    expect(assertZeroNaNVertices(elec)).toBeGreaterThan(0)

    const plant = buildPlantCad({
      kind: 'tree-oak-deciduous',
      heightM: Number.NaN,
      canopyRadiusM: Number.POSITIVE_INFINITY,
      seed: Number.NaN,
    })
    expect(assertZeroNaNVertices(plant)).toBeGreaterThan(0)
  })

  test('FRN-O1 & O4: negative/zero node dimensions clamp >= 0.01m and FRN-ERG-01 uses sofa local forward/lateral axes (< 0.35m)', () => {
    // Corrupted zero/negative dimensions must not invert prisms in audit or autopopulate
    const corruptScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', level: 0 },
      bad_a: { id: 'bad_a', type: 'furnishings:item', itemKind: 'sofa-3seat', parentId: 'level_1', position: [2, 0, 2], widthM: -2, depthM: 0, heightM: -1 },
      bad_b: { id: 'bad_b', type: 'furnishings:item', itemKind: 'coffee-table', parentId: 'level_1', position: [2, 0, 2], widthM: -1, depthM: -1, heightM: 0 },
      bad_p: { id: 'bad_p', type: 'furnishings:plant', plantKind: 'tree-oak-deciduous', parentId: 'level_1', position: [8, 0, 8], canopyRadiusM: -3, heightM: -5 },
    }
    const corruptAudit = auditSceneFurnishings(corruptScene)
    expect(corruptAudit.findings.some((f) => f.code === 'FRN-CLR-01')).toBe(true)
    const corruptPlan = planFurnishingsAutoPopulate(corruptScene, { clearExisting: false, includeExteriorLandscaping: false })
    expect(corruptPlan.deleteIds.length).toBe(0)

    // FRN-ERG-01: sofa at (0, 0) facing +Z (yaw = 0, depthM = 0.94 -> front edge z = +0.47, widthM = 2.24 -> x in [-1.12, 1.12])
    // 1) Coffee table (depthM = 0.68 -> half = 0.34) placed 0.28m in front of sofa (center z = 0.47 + 0.34 + 0.28 = 1.09) -> triggers FRN-ERG-01!
    const tooCloseScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', level: 0 },
      sf: { id: 'sf', type: 'furnishings:item', itemKind: 'sofa-3seat', parentId: 'level_1', roomName: 'Living', position: [0, 0, 0], rotation: 0 },
      ct_front: { id: 'ct_front', type: 'furnishings:item', itemKind: 'coffee-table', parentId: 'level_1', roomName: 'Living', position: [0, 0, 1.09], rotation: 0 },
      // 2) Second coffee table placed beside the sofa's right armrest (x = 2.05, z = 0) -> laterally clear, MUST NOT trigger FRN-ERG-01!
      ct_side: { id: 'ct_side', type: 'furnishings:item', itemKind: 'coffee-table', parentId: 'level_1', roomName: 'Living', position: [2.05, 0, 0], rotation: 0 },
    }
    const ergAudit = auditSceneFurnishings(tooCloseScene)
    expect(ergAudit.findings.some((f) => f.code === 'FRN-ERG-01' && f.nodeId === 'ct_front')).toBe(true)
    expect(ergAudit.findings.some((f) => f.code === 'FRN-ERG-01' && f.nodeId === 'ct_side')).toBe(false)
  })

  test('FRN-O2 & O3: swap wattageW/quantity refreshes electricalDemand, place_electronics accepts dims, generate_schedule accepts tier/style/season, and isSafeAssetBaseUrl blocks credentials & metadata hosts', () => {
    // 1. furnishings_place_electronics custom widthM / depthM / heightM
    const placedAv = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      {
        itemKind: 'av-receiver-rack',
        position: [1, 0, 1],
        widthM: 0.62,
        depthM: 0.55,
        heightM: 1.15,
        wattageW: 300,
      },
      CTX,
    )
    const avNode = placedAv.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(avNode.widthM).toBe(0.62)
    expect(avNode.depthM).toBe(0.55)
    expect(avNode.heightM).toBe(1.15)

    // 2. furnishings_swap_item updates wattageW & quantity WITHOUT newKind and refreshes electricalDemand
    const sceneWithAv = {
      ...BASE_SCENE,
      [placedAv.result.nodeId]: placedAv.changes.create![0]!.node,
      frnasm_1: {
        object: 'node',
        id: 'frnasm_1',
        type: 'furnishings:assembly',
        parentId: 'level_1',
        budgetTier: 'mid-tier',
        stylePreset: 'mid-century',
        season: 'summer',
      },
    } as unknown as SceneNodes

    const swappedAv = furnishingsAgentOperations.furnishings_swap_item(
      sceneWithAv,
      { nodeId: placedAv.result.nodeId, wattageW: 450, quantity: 2 },
      CTX,
    )
    const patch = swappedAv.changes.update![0]!.patch
    expect(patch.wattageW).toBe(450)
    expect(patch.quantity).toBe(2)
    expect((patch.electricalDemand as { loadVa: number }).loadVa).toBe(900)

    // 3. furnishings_generate_schedule honors explicit budgetTier, stylePreset & season overrides
    const designerSched = furnishingsAgentOperations.furnishings_generate_schedule(
      sceneWithAv,
      { budgetTier: 'designer', stylePreset: 'modern', season: 'winter' },
      CTX,
    )
    expect(designerSched.result.schedule.budgetTier).toBe('designer')
    expect(designerSched.result.schedule.stylePreset).toBe('modern')
    expect(designerSched.result.schedule.season).toBe('winter')
    const specPrice = getFurnishingSpec('av-receiver-rack')!.estUnitPriceUsd
    expect(designerSched.result.schedule.rows[0]!.unitPriceUsd).toBeCloseTo(specPrice * 1.85, 2)

    // Verify Zod tool contracts expose the new fields
    const placeElecTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_place_electronics')!
    expect('widthM' in placeElecTool.input && 'depthM' in placeElecTool.input && 'heightM' in placeElecTool.input).toBe(true)
    const swapTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_swap_item')!
    expect('wattageW' in swapTool.input && 'quantity' in swapTool.input).toBe(true)
    const schedTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_generate_schedule')!
    expect('budgetTier' in schedTool.input && 'stylePreset' in schedTool.input && 'season' in schedTool.input).toBe(true)

    // 4. Hardened isSafeAssetBaseUrl & removal of dead isSafeHttpUrl
    expect('isSafeHttpUrl' in furnishingsModule).toBe(false)
    expect(isSafeAssetBaseUrl('https://user:secret@cdn.example.com/chair.glb')).toBe(false)
    expect(isSafeAssetBaseUrl('https://token@cdn.example.com/chair.glb')).toBe(false)
    expect(isSafeAssetBaseUrl('http://169.254.169.254/latest/meta-data/iam')).toBe(false)
    expect(isSafeAssetBaseUrl('http://metadata.google.internal/computeMetadata/v1/')).toBe(false)
    expect(isSafeAssetBaseUrl('http://[::ffff:169.254.169.254]/latest')).toBe(false)
    expect(isSafeAssetBaseUrl('http://[::ffff:169.254.170.2]/v2/credentials')).toBe(false)
    expect(isSafeAssetBaseUrl('http://[::ffff:100.100.100.200]/latest')).toBe(false)
    expect(isSafeAssetBaseUrl('http://metadata.google.internal./computeMetadata/v1/')).toBe(false)
    expect(isSafeAssetBaseUrl('http://metadata.goog./v1')).toBe(false)
    expect(isSafeAssetBaseUrl('https://cdn.example.com/models/chair.glb')).toBe(true)

    // 5. Explicit widthM/heightM overrides on display kinds (tv-oled-wall) are honored across CAD, schedule & audit
    const placedCustomTv = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'tv-oled-wall', screenDiagonalIn: 77, widthM: 2.1, heightM: 1.2, position: [2, 1.1, 0.2] },
      CTX,
    )
    const customTvNode = placedCustomTv.changes.create![0]!.node as unknown as {
      id: string
      widthM: number
      depthM: number
      heightM: number
      screenDiagonalIn: number
    }
    expect(customTvNode.widthM).toBe(2.1)
    expect(customTvNode.heightM).toBe(1.2)
    const customTvCad = buildElectronicsCad({
      kind: 'tv-oled-wall',
      widthM: customTvNode.widthM,
      depthM: customTvNode.depthM,
      heightM: customTvNode.heightM,
      screenDiagonalIn: customTvNode.screenDiagonalIn,
    })
    const customTvSize = new Vector3()
    new Box3().setFromObject(customTvCad).getSize(customTvSize)
    expect(customTvSize.x).toBeCloseTo(2.1, 2)
    expect(customTvSize.y).toBeCloseTo(1.2, 2)
    const customTvSched = furnishingsModule.buildFurnishingsSchedule({
      [customTvNode.id]: placedCustomTv.changes.create![0]!.node as unknown as SceneNodeLike,
    })
    expect(customTvSched.rows[0]!.dimensionsLabel).toBe('2.1×0.06×1.2m')
  })

  test('Phase 4 delta: wall-less upper levels do not bleed lower-story walls & <3-wall sketches do not false-positive outdoor', () => {
    const multiStoryScene: Record<string, SceneNodeLike> = {
      level_1: { object: 'node', id: 'level_1', type: 'level', name: 'Level 1', level: 0, elevation: 0 },
      level_2: { object: 'node', id: 'level_2', type: 'level', name: 'Roof Terrace', level: 1, elevation: 3.0 },
      w1: { object: 'node', id: 'w1', type: 'wall', parentId: 'level_1', start: [0, 0], end: [6, 0], thickness: 0.2, height: 3 },
      w2: { object: 'node', id: 'w2', type: 'wall', parentId: 'level_1', start: [6, 0], end: [6, 5], thickness: 0.2, height: 3 },
      w3: { object: 'node', id: 'w3', type: 'wall', parentId: 'level_1', start: [6, 5], end: [0, 5], thickness: 0.2, height: 3 },
      w4: { object: 'node', id: 'w4', type: 'wall', parentId: 'level_1', start: [0, 5], end: [0, 0], thickness: 0.2, height: 3 },
      terrace_tree: {
        object: 'node',
        id: 'terrace_tree',
        type: 'furnishings:plant',
        parentId: 'level_2',
        plantKind: 'tree-japanese-maple',
        position: [3, 0, 2.5],
        zoneName: 'Roof Terrace',
      },
    }
    const res = auditSceneFurnishings(multiStoryScene)
    expect(res.findings.some((f) => f.code === 'FRN-BOT-02' && f.nodeId === 'terrace_tree')).toBe(false)

    // 2-wall L-corner sketch must not mark indoor houseplant as unzoned outdoor
    const lCornerScene: Record<string, SceneNodeLike> = {
      level_1: { object: 'node', id: 'level_1', type: 'level', name: 'Level 1', level: 0, elevation: 0 },
      w1: { object: 'node', id: 'w1', type: 'wall', parentId: 'level_1', start: [0, 0], end: [6, 0], thickness: 0.2, height: 3 },
      w2: { object: 'node', id: 'w2', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 5], thickness: 0.2, height: 3 },
      fig: {
        object: 'node',
        id: 'fig',
        type: 'furnishings:plant',
        parentId: 'level_1',
        plantKind: 'plant-fiddle-leaf-fig',
        position: [2.5, 0, 2.5],
        zoneName: 'Living Room',
      },
    }
    const lRes = auditSceneFurnishings(lCornerScene)
    expect(lRes.findings.some((f) => f.code === 'FRN-BOT-02' && f.nodeId === 'fig')).toBe(false)
  })

  test('FRN-O5 & C1..C2: UI panel/inspector guards, entry boundary regex, docs accuracy, and zero user-home path literals', () => {
    const rootDir = fileURLToPath(new URL('../..', import.meta.url))
    const panelSrc = fs.readFileSync(path.join(rootDir, 'src/ui/furnishings-panel.tsx'), 'utf8')
    expect(panelSrc).toContain('canFocusLast')
    expect(panelSrc).toContain('assemblyNode')

    const inspectorSrc = fs.readFileSync(path.join(rootDir, 'src/ui/inspector-card.tsx'), 'utf8')
    expect(inspectorSrc).toContain("'#38bdf8'")
    expect(inspectorSrc).toContain("kind === 'vent-grate-floor-brass' ? 'brushed-brass' : 'matte-black'")

    const checkEntrySrc = fs.readFileSync(path.join(rootDir, 'scripts/check-render-entry.ts'), 'utf8')
    expect(checkEntrySrc).toContain('^node:')
    expect(checkEntrySrc).toContain('^@pascal-app\\/')

    const archDoc = fs.readFileSync(path.join(rootDir, 'docs/ARCHITECTURE.md'), 'utf8')
    expect(archDoc).toContain('14-rule')
    expect(archDoc).toContain('CSI Div 12/23/26/27/32')

    const walkSrc = fs.readFileSync(path.join(rootDir, 'scripts/render-walkthrough-video.ts'), 'utf8')
    const homePrefix = ['', 'home', ''].join('/')
    expect(walkSrc).not.toContain(homePrefix)

    const thumbsSrc = fs.readFileSync(path.join(rootDir, 'scripts/render-cad-thumbnails.ts'), 'utf8')
    expect(thumbsSrc).toContain('resolveWithin')
    expect(thumbsSrc).toContain('esc(item.label)')
  })
})
