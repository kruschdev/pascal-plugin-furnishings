import { describe, expect, test } from 'bun:test'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { createOrientedPrismY } from '@kruschdev/pascal-mep-kernel'
import { Box3, type BufferGeometry, type Mesh } from 'three'
import { furnishingsAgentOperations } from '../agent-operations'
import { furnishingsAgentTools } from '../agent-tools'
import { buildFurnishingCadByKind, createFurnishingsMaterialPool } from '../cad'
import {
  FURNISHINGS_CATALOG,
  auditSceneFurnishings,
  buildFurnishingsBom,
  buildFurnishingsSchedule,
  extractBuildingFurnishingsAnatomy,
  orientedPrismsIntersect,
  planFurnishingsAutoPopulate,
  type SceneNodeLike,
} from '../furnishings'
import { furnishingsHostPanel, furnishingsInspectorExtensions } from '../index'
import {
  FurnishingsElectronicsNode,
  FurnishingsItemNode,
  getFurnishingsElectronicsPorts,
} from '../render'
import {
  furnishingsAssemblyParametrics,
  furnishingsElectronicsParametrics,
  furnishingsPlantParametrics,
} from '../nodes/parametrics'

const BASE_SCENE = {
  level_1: {
    object: 'node',
    id: 'level_1',
    type: 'level',
    name: 'Level 1',
    level: 0,
    elevation: 0,
  },
  z_living: {
    object: 'node',
    id: 'z_living',
    type: 'zone',
    parentId: 'level_1',
    name: 'Living Room',
    polygon: [
      [0, 0],
      [6, 0],
      [6, 5],
      [0, 5],
    ],
  },
} as unknown as SceneNodes

const CTX = { activeLevelId: 'level_1' } as AgentContext

describe('Carbon Audit Findings F1–F14 Regression Suite', () => {
  test('F1: non-display electronics omit screenDiagonalIn and do not default channelRole to display', () => {
    const spk = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'speaker-tower', roomName: 'Living Room' },
      CTX,
    )
    const spkNode = spk.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(spkNode.screenDiagonalIn).toBeUndefined()
    expect(spkNode.channelRole).toBe('left')
    expect(spkNode.channelRole).not.toBe('display')

    const sub = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'subwoofer-powered', roomName: 'Living Room' },
      CTX,
    )
    const subNode = sub.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(subNode.screenDiagonalIn).toBeUndefined()
    expect(subNode.channelRole).toBe('subwoofer')

    const parsed = FurnishingsElectronicsNode.parse({ id: 'frnav_spk', itemKind: 'speaker-tower' })
    expect(parsed.screenDiagonalIn).toBeUndefined()
    expect(parsed.channelRole).toBe('aux')
  })

  test('F2: omitted position in agent-tools is optional and honors spec.defaultElevationM', () => {
    const placeItemTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_place_item')!
    const placeElecTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_place_electronics')!
    const placePlantTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_place_plant')!

    expect((placeItemTool.input.position as { parse: (v: unknown) => unknown }).parse(undefined)).toBeUndefined()
    expect((placeElecTool.input.position as { parse: (v: unknown) => unknown }).parse(undefined)).toBeUndefined()
    expect((placePlantTool.input.position as { parse: (v: unknown) => unknown }).parse(undefined)).toBeUndefined()

    const chandelier = furnishingsAgentOperations.furnishings_place_item(
      BASE_SCENE,
      { itemKind: 'light-chandelier-modern' },
      CTX,
    )
    expect((chandelier.changes.create![0]!.node as unknown as { position: number[] }).position).toEqual([0, 2.1, 0])

    const tower = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'speaker-tower' },
      CTX,
    )
    expect((tower.changes.create![0]!.node as unknown as { position: number[] }).position).toEqual([0, 0, 0])

    const deskPc = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'desktop-pc-dual-monitor' },
      CTX,
    )
    expect((deskPc.changes.create![0]!.node as unknown as { position: number[] }).position).toEqual([0, 0.75, 0])
  })

  test('F3: furnishings_swap_item recomputes electricalDemand and clears stale screen/custom fields', () => {
    const tv = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      {
        itemKind: 'tv-oled-wall',
        position: [2, 1.1, 0.2],
        screenDiagonalIn: 77,
        customGlbUrl: 'https://cdn.example.com/tv.glb',
        customSku: 'TV-77-OLD',
        customBrand: 'OldBrand',
        unitPriceOverrideUsd: 2999,
      },
      CTX,
    )
    const sofa = furnishingsAgentOperations.furnishings_place_item(
      BASE_SCENE,
      {
        itemKind: 'sofa-3seat',
        position: [2, 0, 3],
        quantity: 2,
        customGlbUrl: 'https://cdn.example.com/sofa.glb',
        customSku: 'SOFA-OLD',
        customBrand: 'OldSofaCo',
      },
      CTX,
    )
    const sceneWithNodes = {
      ...BASE_SCENE,
      [tv.result.nodeId]: tv.changes.create![0]!.node,
      [sofa.result.nodeId]: sofa.changes.create![0]!.node,
    } as unknown as SceneNodes

    const swapToSpeaker = furnishingsAgentOperations.furnishings_swap_item(
      sceneWithNodes,
      { nodeId: tv.result.nodeId, newKind: 'speaker-tower' },
      CTX,
    )
    const spkPatch = swapToSpeaker.changes.update![0]!.patch
    expect(spkPatch.screenDiagonalIn).toBeUndefined()
    expect('screenDiagonalIn' in spkPatch).toBe(true)
    expect(spkPatch.channelRole).toBe('left')
    expect(spkPatch.electricalDemand).toBeUndefined()
    expect('electricalDemand' in spkPatch).toBe(true)
    expect(spkPatch.customGlbUrl).toBeUndefined()
    expect(spkPatch.customSku).toBeUndefined()
    expect(spkPatch.customBrand).toBeUndefined()
    expect(spkPatch.unitPriceOverrideUsd).toBeUndefined()

    const swapToChandelier = furnishingsAgentOperations.furnishings_swap_item(
      sceneWithNodes,
      { nodeId: sofa.result.nodeId, newKind: 'light-chandelier-modern' },
      CTX,
    )
    const lightPatch = swapToChandelier.changes.update![0]!.patch
    expect((lightPatch.electricalDemand as { role: string; loadVa: number }).role).toBe('hardwired-luminaire')
    expect((lightPatch.electricalDemand as { loadVa: number }).loadVa).toBe(96) // 48W * qty 2
    expect(lightPatch.customGlbUrl).toBeUndefined()
    expect(lightPatch.customSku).toBeUndefined()
    expect(lightPatch.customBrand).toBeUndefined()
  })

  test('F4: clearExisting uses belongsToLevel to clear nested level descendants and preserve other levels', () => {
    const multiLevelScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Level 1', level: 0, elevation: 0 },
      level_2: { id: 'level_2', type: 'level', name: 'Level 2', level: 1, elevation: 3.0 },
      z_l1: {
        id: 'z_l1',
        type: 'zone',
        parentId: 'level_1',
        name: 'Living Room',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 5],
          [0, 5],
        ],
      },
      z_l2: {
        id: 'z_l2',
        type: 'zone',
        parentId: 'level_2',
        name: 'Bedroom',
        polygon: [
          [0, 0],
          [6, 0],
          [6, 5],
          [0, 5],
        ],
      },
      frnitm_nested_l1: {
        id: 'frnitm_nested_l1',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        parentId: 'z_l1', // nested inside zone whose parent is level_1
        position: [2, 0, 2],
      },
      frnitm_l2: {
        id: 'frnitm_l2',
        type: 'furnishings:item',
        itemKind: 'bed-queen',
        parentId: 'level_2',
        position: [2, 0, 2],
      },
      frnitm_orphan: {
        id: 'frnitm_orphan',
        type: 'furnishings:item',
        itemKind: 'coffee-table',
        parentId: null,
        position: [1, 0, 1],
      },
    }

    const plan = planFurnishingsAutoPopulate(multiLevelScene, { levelId: 'level_1', clearExisting: true })
    expect(plan.deleteIds).toContain('frnitm_nested_l1')
    expect(plan.deleteIds).not.toContain('frnitm_l2')
    expect(plan.deleteIds).not.toContain('frnitm_orphan')
  })

  test('F5: symmetric OBB SAT eliminates rotated AABB false positives, catches thin objects, and registers floor electronics/plants', () => {
    // Two 45-deg rotated bars placed parallel with AABBs overlapping but true OBBs cleanly separated
    const a45 = createOrientedPrismY({
      centerX: 0,
      centerZ: 0,
      cos: Math.SQRT1_2,
      sin: Math.SQRT1_2,
      lxMin: -1.5,
      lxMax: 1.5,
      lzMin: -0.2,
      lzMax: 0.2,
      yMin: 0,
      yMax: 0.8,
    })
    const b45 = createOrientedPrismY({
      centerX: -0.7,
      centerZ: 0.7,
      cos: Math.SQRT1_2,
      sin: Math.SQRT1_2,
      lxMin: -1.5,
      lxMax: 1.5,
      lzMin: -0.2,
      lzMax: 0.2,
      yMin: 0,
      yMax: 0.8,
    })
    // AABBs overlap, but exact SAT separates them symmetrically
    expect(orientedPrismsIntersect(a45, b45, 0.04, 0.02)).toBe(false)
    expect(orientedPrismsIntersect(b45, a45, 0.04, 0.02)).toBe(false)

    // Thin object (heightM = 0.04 <= 0.06) overlapping another item still triggers FRN-CLR-01
    const thinScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Level 1', level: 0 },
      frnitm_thin: {
        id: 'frnitm_thin',
        type: 'furnishings:item',
        itemKind: 'coffee-table',
        name: 'Low Plinth',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [2, 0, 2],
        rotation: 0,
        widthM: 1.0,
        depthM: 0.6,
        heightM: 0.04,
      },
      frnitm_sofa: {
        id: 'frnitm_sofa',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        name: 'Sofa',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [2.1, 0, 2.0],
        rotation: 0,
        widthM: 2.0,
        depthM: 0.9,
        heightM: 0.84,
      },
    }
    const thinAudit = auditSceneFurnishings(thinScene)
    expect(thinAudit.findings.some((f) => f.code === 'FRN-CLR-01')).toBe(true)

    // Media room autopopulate registers tower speakers and indoor plants in placedPrisms so they don't collide
    const mediaRoomScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Level 1', level: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'level_1', start: [0, 0], end: [6, 0], height: 2.8, thickness: 0.16 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'level_1', start: [0, 5], end: [6, 5], height: 2.8, thickness: 0.16 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 5], height: 2.8, thickness: 0.16 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'level_1', start: [6, 0], end: [6, 5], height: 2.8, thickness: 0.16 },
      z_media: {
        id: 'z_media',
        type: 'zone',
        parentId: 'level_1',
        name: 'Home Theater Media Room',
        polygon: [
          [0.16, 0.16],
          [5.84, 0.16],
          [5.84, 4.84],
          [0.16, 4.84],
        ],
      },
    }
    const mediaPlan = planFurnishingsAutoPopulate(mediaRoomScene, { includeExteriorLandscaping: false })
    const merged: Record<string, SceneNodeLike> = { ...mediaRoomScene }
    for (const c of mediaPlan.create) merged[c.node.id] = c.node as SceneNodeLike
    const mediaAudit = auditSceneFurnishings(merged)
    expect(mediaAudit.errorCount).toBe(0)
    // Verify floor-standing speakers got no screenDiagonalIn
    const towers = mediaPlan.create.filter((c) => c.node.itemKind === 'speaker-tower')
    expect(towers.length).toBe(2)
    for (const t of towers) {
      expect(t.node.screenDiagonalIn).toBeUndefined()
    }
  })

  test('F6: multi-story FRN-CLR-02 uses door prism Y span and FRN-ELC-02 filters outlets by level', () => {
    const twoStoryScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Ground Floor', level: 0, elevation: 0 },
      level_2: { id: 'level_2', type: 'level', name: 'Upper Floor', level: 1, elevation: 3.0 },
      w_l1: { id: 'w_l1', type: 'wall', parentId: 'level_1', start: [0, 0], end: [8, 0], height: 2.8, thickness: 0.16 },
      w_l2: { id: 'w_l2', type: 'wall', parentId: 'level_2', start: [0, 0], end: [8, 0], height: 2.8, thickness: 0.16 },
      door_l2: {
        id: 'door_l2',
        type: 'door',
        parentId: 'w_l2',
        wallId: 'w_l2',
        position: [2, 0, 0],
        width: 0.9,
        height: 2.1,
      },
      // Receptacle on level_1 directly beneath level_2 TV
      outlet_l1: {
        id: 'outlet_l1',
        type: 'electrical:device',
        deviceKind: 'duplex-receptacle',
        parentId: 'level_1',
        position: [5, 0.4, 0.2],
      },
      tv_l2: {
        id: 'tv_l2',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        name: 'Upstairs TV',
        parentId: 'level_2',
        roomName: 'Upstairs Lounge',
        position: [5, 1.1, 0.2],
        widthM: 1.45,
        depthM: 0.06,
        heightM: 0.83,
        wattageW: 165,
      },
      // Sofa blocking door_l2 on level_2
      sofa_blocking_l2: {
        id: 'sofa_blocking_l2',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        name: 'Blocking Sofa L2',
        parentId: 'level_2',
        roomName: 'Upstairs Lounge',
        position: [2, 0, 0.3],
        widthM: 1.5,
        depthM: 0.8,
        heightM: 0.84,
      },
    }

    const audit = auditSceneFurnishings(twoStoryScene)
    // Level 1 outlet must NOT satisfy Level 2 TV
    expect(audit.findings.some((f) => f.code === 'FRN-ELC-02' && f.nodeId === 'tv_l2')).toBe(true)
    // Door obstruction on level_2 detected
    expect(audit.findings.some((f) => f.code === 'FRN-CLR-02' && f.nodeId === 'sofa_blocking_l2')).toBe(true)

    // Adding an outlet on level_2 within 2.4m clears FRN-ELC-02 for tv_l2
    const fixedScene: Record<string, SceneNodeLike> = {
      ...twoStoryScene,
      outlet_l2: {
        id: 'outlet_l2',
        type: 'electrical:device',
        deviceKind: 'duplex-receptacle',
        parentId: 'level_2',
        position: [5.5, 0.4, 0.2],
      },
    }
    const fixedAudit = auditSceneFurnishings(fixedScene)
    expect(fixedAudit.findings.some((f) => f.code === 'FRN-ELC-02' && f.nodeId === 'tv_l2')).toBe(false)
  })

  test('F7: BOM disambiguates finishes, TV sizes, and brands, and plant schedule applies maturity scale', () => {
    const nodes: Record<string, SceneNodeLike> = {
      sofa_walnut: {
        id: 'sofa_walnut',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        name: '3-Seat Upholstered Sofa',
        roomName: 'Living Room',
        woodFinish: 'american-walnut',
        fabricFinish: 'cognac-leather',
        quantity: 1,
      },
      sofa_oak: {
        id: 'sofa_oak',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        name: '3-Seat Upholstered Sofa',
        roomName: 'Den',
        woodFinish: 'natural-oak',
        fabricFinish: 'navy-velvet',
        quantity: 1,
      },
      tv_65: {
        id: 'tv_65',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        name: '4K OLED TV',
        roomName: 'Living Room',
        screenDiagonalIn: 65,
        customBrand: 'LG',
        quantity: 1,
      },
      tv_77: {
        id: 'tv_77',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        name: '4K OLED TV',
        roomName: 'Media Room',
        screenDiagonalIn: 77,
        customBrand: 'Sony',
        quantity: 1,
      },
      oak_sapling: {
        id: 'oak_sapling',
        type: 'furnishings:plant',
        plantKind: 'tree-oak-deciduous',
        name: 'Young Red Oak',
        zoneName: 'Yard',
        maturity: 'sapling', // scale = 0.55
        canopyRadiusM: 2.0,
        heightM: 6.0,
        quantity: 1,
      },
    }

    const schedule = buildFurnishingsSchedule(nodes)
    const saplingRow = schedule.rows.find((r) => r.nodeId === 'oak_sapling')!
    // widthM = 2.0 * 2 * 0.55 = 2.2, depthM = 2.2, heightM = 6.0 * 0.55 = 3.3
    expect(saplingRow.dimensionsLabel).toBe('2.2×2.2×3.3m')

    const bom = buildFurnishingsBom(nodes, { schedule })
    const sofaLines = bom.lines.filter((l) => l.kind === 'sofa-3seat')
    expect(sofaLines.length).toBe(2)
    expect(sofaLines.some((l) => l.label.includes('cognac-leather'))).toBe(true)
    expect(sofaLines.some((l) => l.label.includes('navy-velvet'))).toBe(true)

    const tvLines = bom.lines.filter((l) => l.kind === 'tv-oled-wall')
    expect(tvLines.length).toBe(2)
    expect(tvLines.some((l) => l.brand === 'LG' && l.label.includes('65"'))).toBe(true)
    expect(tvLines.some((l) => l.brand === 'Sony' && l.label.includes('77"'))).toBe(true)
  })

  test('F8: schedule fallback budgetTier works without assembly node and panel summary uses dynamic catalog length', () => {
    const nodes: Record<string, SceneNodeLike> = {
      frnitm_1: {
        id: 'frnitm_1',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        roomName: 'Living Room',
        quantity: 1,
      },
    }
    const midSched = buildFurnishingsSchedule(nodes, { budgetTier: 'mid-tier' })
    const designerSched = buildFurnishingsSchedule(nodes, { budgetTier: 'designer' })
    expect(designerSched.budgetTier).toBe('designer')
    expect(designerSched.rows[0]!.unitPriceUsd).toBeGreaterThan(midSched.rows[0]!.unitPriceUsd)

    const bomWithTax = buildFurnishingsBom(nodes, { markupPct: 10, salesTaxPct: 8, schedule: designerSched })
    expect(bomWithTax.grandTotalUsd).toBeGreaterThan(bomWithTax.subtotalUsd)

    expect(furnishingsHostPanel.summary).toContain(String(FURNISHINGS_CATALOG.length))
    expect(furnishingsHostPanel.summary).not.toContain('75')
  })

  test('F9: CAD catalog and agent operations guard non-finite / out-of-bounds dimensions and quantities', () => {
    const cadGroup = buildFurnishingCadByKind({
      kind: 'sofa-3seat',
      widthM: Number.NaN,
      depthM: -4,
      heightM: Number.POSITIVE_INFINITY,
    })
    let nanVerts = 0
    cadGroup.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh) return
      const pos = (m.geometry as BufferGeometry).getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          nanVerts += 1
        }
      }
    })
    expect(nanVerts).toBe(0)
    expect(new Box3().setFromObject(cadGroup).isEmpty()).toBe(false)

    const placed = furnishingsAgentOperations.furnishings_place_item(
      BASE_SCENE,
      {
        itemKind: 'sofa-3seat',
        position: [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
        quantity: 99999,
      },
      CTX,
    )
    const node = placed.changes.create![0]!.node as unknown as { position: number[]; quantity: number }
    expect(node.position.every((n) => Number.isFinite(n))).toBe(true)
    expect(node.quantity).toBe(200)
  })

  test('F10: signal-av port rotates with node.rotation and unknown targetLevelId returns empty anatomy', () => {
    const tv0 = FurnishingsElectronicsNode.parse({ id: 'frnav_0', itemKind: 'tv-oled-wall', rotation: 0 })
    const av0 = getFurnishingsElectronicsPorts(tv0).find((p) => p.id === 'signal-av')!
    expect(av0.direction[0]).toBeCloseTo(0, 6)
    expect(av0.direction[2]).toBeCloseTo(-1, 6)

    const tv90 = FurnishingsElectronicsNode.parse({ id: 'frnav_90', itemKind: 'tv-oled-wall', rotation: Math.PI / 2 })
    const av90 = getFurnishingsElectronicsPorts(tv90).find((p) => p.id === 'signal-av')!
    expect(av90.direction[0]).toBeCloseTo(-1, 6)
    expect(av90.direction[2]).toBeCloseTo(0, 6)

    const emptyAnatomy = extractBuildingFurnishingsAnatomy(
      BASE_SCENE as unknown as Record<string, SceneNodeLike>,
      'missing_level_99',
    )
    expect(emptyAnatomy.levelIds).toEqual([])
    expect(emptyAnatomy.primaryLevelId).toBeNull()
    expect(emptyAnatomy.rooms).toEqual([])
    expect(emptyAnatomy.walls).toEqual([])
  })

  test('F11: narrow balconies gate patio placements and concave footprints exclude exterior plants inside rooms', () => {
    const concaveAndBalconyScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Level 1', level: 0 },
      // Narrow 1.4m x 1.0m balcony (patio-sofa-set at cz - 0.85 and fire-pit at cz + 0.55 fall outside!)
      z_balcony: {
        id: 'z_balcony',
        type: 'zone',
        parentId: 'level_1',
        name: 'Balcony',
        polygon: [
          [0, 0],
          [1.4, 0],
          [1.4, 1.0],
          [0, 1.0],
        ],
      },
      // Main living room + south protruding room creating a concave footprint
      z_main: {
        id: 'z_main',
        type: 'zone',
        parentId: 'level_1',
        name: 'Living Room',
        polygon: [
          [2, 0],
          [10, 0],
          [10, 5],
          [2, 5],
        ],
      },
    }
    const plan = planFurnishingsAutoPopulate(concaveAndBalconyScene, {
      includeInteriorFurniture: true,
      includeExteriorLandscaping: true,
    })
    const balconyFurniture = plan.create.filter(
      (c) => c.node.roomName === 'Balcony' && (c.node.itemKind === 'patio-sofa-set' || c.node.itemKind === 'fire-pit-table'),
    )
    expect(balconyFurniture.length).toBe(0)

    // No outdoor plant should land inside any room polygon
    const anatomy = extractBuildingFurnishingsAnatomy(concaveAndBalconyScene)
    const outdoorPlants = plan.create.filter(
      (c) => c.node.type === 'furnishings:plant' && c.node.zoneName !== 'Living Room' && c.node.zoneName !== 'Balcony',
    )
    for (const op of outdoorPlants) {
      const [px, , pz] = op.node.position as [number, number, number]
      for (const room of anatomy.rooms) {
        const inBounds =
          px >= room.bounds.minX && px <= room.bounds.maxX && pz >= room.bounds.minZ && pz <= room.bounds.maxZ
        expect(inBounds).toBe(false)
      }
    }
  })

  test('F12: material pool memoizes per-build materials, isolates across pools, and sets depthWrite=false on translucent glass', () => {
    const poolA = createFurnishingsMaterialPool()
    const poolB = createFurnishingsMaterialPool()

    const oak1 = poolA.wood('natural-oak')
    const oak2 = poolA.wood('natural-oak')
    const oakOtherPool = poolB.wood('natural-oak')

    expect(oak1).toBe(oak2)
    expect(oak1.map).toBe(oak2.map)
    expect(oak1).not.toBe(oakOtherPool)

    const translucentGlass = poolA.glass('#cce4f6', 0.34)
    expect(translucentGlass.transparent).toBe(true)
    expect(translucentGlass.depthWrite).toBe(false)

    const opaqueGlass = poolA.glass('#cce4f6', 1)
    expect(opaqueGlass.transparent).toBe(false)
    expect(opaqueGlass.depthWrite).toBe(true)
  })

  test('F13: pairwise findings populate relatedNodeId, wattage scales by quantity, and negative wattage clamps to 0', () => {
    const scene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Level 1', level: 0 },
      frnitm_1: {
        id: 'frnitm_1',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        name: 'Sofa 1',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [2, 0, 2],
        widthM: 2.0,
        depthM: 0.9,
        heightM: 0.84,
      },
      frnitm_2: {
        id: 'frnitm_2',
        type: 'furnishings:item',
        itemKind: 'coffee-table',
        name: 'Table 2',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [2.1, 0, 2.05],
        widthM: 1.2,
        depthM: 0.6,
        heightM: 0.42,
      },
      tree_1: {
        id: 'tree_1',
        type: 'furnishings:plant',
        plantKind: 'tree-oak-deciduous',
        name: 'Oak 1',
        parentId: 'level_1',
        zoneName: 'Yard',
        position: [12, 0, 12],
        canopyRadiusM: 2.4,
        heightM: 6.4,
      },
      tree_2: {
        id: 'tree_2',
        type: 'furnishings:plant',
        plantKind: 'tree-oak-deciduous',
        name: 'Oak 2',
        parentId: 'level_1',
        zoneName: 'Yard',
        position: [13, 0, 12],
        canopyRadiusM: 2.4,
        heightM: 6.4,
      },
      neg_watt: {
        id: 'neg_watt',
        type: 'furnishings:electronics',
        itemKind: 'av-receiver-rack',
        name: 'Corrupt Negative Watt AVR',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [5, 0.56, 5],
        wattageW: -500,
        quantity: 2,
      },
    }

    const audit = auditSceneFurnishings(scene)
    const clrFinding = audit.findings.find((f) => f.code === 'FRN-CLR-01')!
    expect(clrFinding.nodeId).toBe('frnitm_1')
    expect(clrFinding.relatedNodeId).toBe('frnitm_2')

    const botFinding = audit.findings.find((f) => f.code === 'FRN-BOT-03')!
    expect(botFinding.nodeId).toBe('tree_1')
    expect(botFinding.relatedNodeId).toBe('tree_2')

    expect(audit.totalElectricalDemandW).toBe(0)
    const sched = buildFurnishingsSchedule(scene)
    expect(sched.electricalDemand.totalPlugInWattageW).toBe(0)

    // Quantity scales electricalDemand.loadVa in furnishings_place_electronics
    const multiPc = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'desktop-pc-dual-monitor', quantity: 3, wattageW: 500 },
      CTX,
    )
    const multiPcNode = multiPc.changes.create![0]!.node as unknown as {
      electricalDemand?: { loadVa: number }
    }
    expect(multiPcNode.electricalDemand?.loadVa).toBe(1500)
  })

  test('F14: inspector includes assembly, parametrics expose new fields, roomsStaged only counts staged rooms, and rugs clamp >= 0.8m', () => {
    expect(furnishingsInspectorExtensions[0]!.kinds).toContain('furnishings:assembly')

    const asmKeys = furnishingsAssemblyParametrics.groups[0]!.fields.map((f) => f.key)
    expect(asmKeys).toContain('includeRugsAndDecor')
    expect(asmKeys).toContain('hardinessZone')

    const elecKeys = furnishingsElectronicsParametrics.groups[0]!.fields.map((f) => f.key)
    expect(elecKeys).toContain('unitPriceOverrideUsd')

    const plantKeys = furnishingsPlantParametrics.groups[0]!.fields.map((f) => f.key)
    expect(plantKeys).toContain('unitPriceOverrideUsd')

    // When all staging toggles are off, roomsStaged must be 0
    const emptyPlan = planFurnishingsAutoPopulate(BASE_SCENE as unknown as Record<string, SceneNodeLike>, {
      includeInteriorFurniture: false,
      includeElectronics: false,
      includeHouseplants: false,
      includeRugsAndDecor: false,
      includeExteriorLandscaping: false,
    })
    expect(emptyPlan.counts.roomsStaged).toBe(0)

    // Narrow bedroom & dining room rugs clamp widthM/depthM to >= 0.8m and pass FurnishingsItemNode Zod validation
    const narrowScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Level 1', level: 0 },
      z_narrow_bed: {
        id: 'z_narrow_bed',
        type: 'zone',
        parentId: 'level_1',
        name: 'Guest Bedroom',
        polygon: [
          [0, 0],
          [0.9, 0],
          [0.9, 3.0],
          [0, 3.0],
        ],
      },
      z_narrow_din: {
        id: 'z_narrow_din',
        type: 'zone',
        parentId: 'level_1',
        name: 'Dining Nook',
        polygon: [
          [2, 0],
          [2.9, 0],
          [2.9, 3.0],
          [2, 3.0],
        ],
      },
    }
    const narrowPlan = planFurnishingsAutoPopulate(narrowScene, {
      includeInteriorFurniture: false,
      includeElectronics: false,
      includeHouseplants: false,
      includeRugsAndDecor: true,
      includeExteriorLandscaping: false,
    })
    const rugs = narrowPlan.create.filter(
      (c) => c.node.itemKind === 'area-rug-rect' || c.node.itemKind === 'area-rug-round',
    )
    expect(rugs.length).toBeGreaterThanOrEqual(1)
    for (const r of rugs) {
      expect(r.node.widthM as number).toBeGreaterThanOrEqual(0.8)
      expect(r.node.depthM as number).toBeGreaterThanOrEqual(0.8)
      expect(() => FurnishingsItemNode.parse(r.node)).not.toThrow()
    }
  })
})
