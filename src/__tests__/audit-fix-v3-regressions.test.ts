import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { Box3, type Mesh, type MeshStandardMaterial } from 'three'
import { furnishingsAgentOperations } from '../agent-operations'
import { FURNISHINGS_CAD_CATALOG, buildFurnishingCadByKind } from '../cad/catalog'
import { buildFurnitureCad } from '../cad/furniture-geometry'
import {
  DOMAIN_LABELS,
  FURNISHINGS_CATALOG,
  auditSceneFurnishings,
  buildFurnishingsBom,
  buildFurnishingsSchedule,
  extractBuildingFurnishingsAnatomy,
  getFurnishingSpec,
  isSafeAssetBaseUrl,
  planFurnishingsAutoPopulate,
  searchFurnishingsCatalog,
  type SceneNodeLike,
} from '../furnishings'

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

describe('Audit-Fix v3 Regressions (B1–B8, O1–O4, C1–C3)', () => {
  test('B1: metal-only HVAC grates & luminaires report metalFinish in schedule and separate distinct finishes in BOM', () => {
    const scene: Record<string, SceneNodeLike> = {
      g1: {
        id: 'g1',
        type: 'furnishings:item',
        itemKind: 'vent-grate-floor-brass',
        roomName: 'Living Room',
        metalFinish: 'brushed-brass',
        quantity: 1,
      },
      g2: {
        id: 'g2',
        type: 'furnishings:item',
        itemKind: 'vent-grate-floor-brass',
        roomName: 'Dining Room',
        metalFinish: 'matte-black',
        quantity: 1,
      },
      l1: {
        id: 'l1',
        type: 'furnishings:item',
        itemKind: 'light-chandelier-modern',
        roomName: 'Dining Room',
        metalFinish: 'warm-bronze',
        quantity: 1,
      },
    }
    const sched = buildFurnishingsSchedule(scene)
    const g1Row = sched.rows.find((r) => r.nodeId === 'g1')!
    const g2Row = sched.rows.find((r) => r.nodeId === 'g2')!
    const l1Row = sched.rows.find((r) => r.nodeId === 'l1')!
    expect(g1Row.finishSummary).toBe('brushed-brass')
    expect(g2Row.finishSummary).toBe('matte-black')
    expect(l1Row.finishSummary).toBe('warm-bronze')

    const bom = buildFurnishingsBom(scene, { schedule: sched })
    const grateLines = bom.lines.filter((l) => l.kind === 'vent-grate-floor-brass')
    expect(grateLines.length).toBe(2)
    expect(grateLines.some((l) => l.finishSummary === 'brushed-brass')).toBe(true)
    expect(grateLines.some((l) => l.finishSummary === 'matte-black')).toBe(true)
  })

  test('B2: hardwired architectural luminaires do not inflate totalPlugInWattageW or 15A receptacle circuits', () => {
    const scene: Record<string, SceneNodeLike> = {
      l1: {
        id: 'l1',
        type: 'furnishings:item',
        itemKind: 'light-chandelier-modern',
        roomName: 'Dining Room',
        quantity: 2, // 96W hardwired
      },
      tv1: {
        id: 'tv1',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        roomName: 'Living Room',
        wattageW: 165,
        quantity: 1,
      },
    }
    const sched = buildFurnishingsSchedule(scene)
    expect(sched.electricalDemand.totalPlugInWattageW).toBe(165)
    expect(sched.electricalDemand.recommended15ACircuits).toBe(1)
    expect(sched.electricalDemand.byRoom.map((r) => r.roomName)).toEqual(['Living Room'])

    const lightsOnly = buildFurnishingsSchedule({ l1: scene.l1! })
    expect(lightsOnly.electricalDemand.totalPlugInWattageW).toBe(0)
    expect(lightsOnly.electricalDemand.recommended15ACircuits).toBe(0)
    expect(lightsOnly.electricalDemand.byRoom).toEqual([])
  })

  test('B3: all 3 HVAC grate CAD builders clamp frame/louver/plenum bounds cleanly at minimum parametric dimensions', () => {
    for (const kind of ['vent-grate-floor-brass', 'vent-grate-wall-linear', 'vent-grille-return-flush']) {
      const g = buildFurnitureCad({ kind, widthM: 0.15, depthM: 0.03, heightM: 0.01 })
      const box = new Box3().setFromObject(g)
      expect(box.isEmpty()).toBe(false)
      // buildFurnitureCad clamps w>=0.15, d>=0.04, h>=0.015
      expect(box.min.y).toBeGreaterThanOrEqual(-0.002)
      expect(box.max.y).toBeLessThanOrEqual(0.017)
      expect(box.min.z).toBeGreaterThanOrEqual(-0.022)
      expect(box.max.z).toBeLessThanOrEqual(0.022)
    }
  })

  test('B4: upper-level autopopulate never floats outdoor landscaping on level_2 and clearExisting=false avoids duplicate assembly', () => {
    const twoStory: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Ground', level: 0, elevation: 0 },
      level_2: { id: 'level_2', type: 'level', name: 'Upper', level: 1, elevation: 3.0 },
      w2_n: { id: 'w2_n', type: 'wall', parentId: 'level_2', start: [0, 0], end: [6, 0], height: 2.8, thickness: 0.16 },
      w2_s: { id: 'w2_s', type: 'wall', parentId: 'level_2', start: [0, 5], end: [6, 5], height: 2.8, thickness: 0.16 },
      w2_w: { id: 'w2_w', type: 'wall', parentId: 'level_2', start: [0, 0], end: [0, 5], height: 2.8, thickness: 0.16 },
      w2_e: { id: 'w2_e', type: 'wall', parentId: 'level_2', start: [6, 0], end: [6, 5], height: 2.8, thickness: 0.16 },
      z2: {
        id: 'z2',
        type: 'zone',
        parentId: 'level_2',
        name: 'Primary Bedroom',
        polygon: [[0.15, 0.15], [5.85, 0.15], [5.85, 4.85], [0.15, 4.85]],
      },
      frnasm_1: { id: 'frnasm_1', type: 'furnishings:assembly', parentId: 'level_1' },
    }
    const plan = planFurnishingsAutoPopulate(twoStory, {
      levelId: 'level_2',
      clearExisting: false,
      includeExteriorLandscaping: true,
    })
    expect(plan.create.filter((c) => c.node.type === 'furnishings:assembly').length).toBe(0)
    expect(plan.counts.outdoorPlants).toBe(0)
    expect(plan.counts.furnitureItems).toBeGreaterThan(0)
  })

  test('B5: HVAC grate airflow obstruction (FRN-CLR-04), wall overlap (FRN-CLR-01), low-wall return window check, indoorOnly outdoor check (FRN-CLR-05), and in-ground outdoorOnly plants', () => {
    // 1. Sofa over floor supply register triggers FRN-CLR-04
    const floorBlocked = auditSceneFurnishings({
      level_1: { id: 'level_1', type: 'level', level: 0 },
      grate: { id: 'grate', type: 'furnishings:item', itemKind: 'vent-grate-floor-brass', parentId: 'level_1', roomName: 'Living', position: [2, 0, 2] },
      sofa: { id: 'sofa', type: 'furnishings:item', itemKind: 'sofa-3seat', parentId: 'level_1', roomName: 'Living', position: [2, 0, 2] },
    })
    expect(floorBlocked.findings.some((f) => f.code === 'FRN-CLR-04' && f.relatedNodeId === 'sofa')).toBe(true)

    // 2. Wall-mounted HVAC grate overlapping wall OLED TV triggers FRN-CLR-01
    const wallOverlap = auditSceneFurnishings({
      level_1: { id: 'level_1', type: 'level', level: 0 },
      tv: { id: 'tv', type: 'furnishings:electronics', itemKind: 'tv-oled-wall', parentId: 'level_1', roomName: 'Living', position: [2, 1.1, 0.1] },
      grate: { id: 'grate', type: 'furnishings:item', itemKind: 'vent-grate-wall-linear', parentId: 'level_1', roomName: 'Living', position: [2, 1.3, 0.1] },
    })
    expect(wallOverlap.findings.some((f) => f.code === 'FRN-CLR-01')).toBe(true)

    // 3. Low-wall vent-grille-return-flush over window triggers FRN-CLR-03
    const lowReturnWin = auditSceneFurnishings({
      level_1: { id: 'level_1', type: 'level', level: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'level_1', start: [0, 0], end: [6, 0], height: 2.8, thickness: 0.16 },
      win_1: { id: 'win_1', type: 'window', parentId: 'w_n', position: [3, 1.4, 0], width: 1.6, height: 1.4 },
      ret_low: { id: 'ret_low', type: 'furnishings:item', itemKind: 'vent-grille-return-flush', parentId: 'level_1', roomName: 'Living', position: [3, 1.1, 0.08] },
    })
    expect(lowReturnWin.findings.some((f) => f.code === 'FRN-CLR-03' && f.nodeId === 'ret_low')).toBe(true)

    // 4. Indoor-only HVAC grate placed in outdoor patio zone triggers FRN-CLR-05
    const outdoorGrate = auditSceneFurnishings({
      level_1: { id: 'level_1', type: 'level', level: 0 },
      z_patio: { id: 'z_patio', type: 'zone', parentId: 'level_1', name: 'Back Patio', polygon: [[0, 0], [5, 0], [5, 5], [0, 5]] },
      grate: { id: 'grate', type: 'furnishings:item', itemKind: 'vent-grate-floor-brass', parentId: 'level_1', roomName: 'Back Patio', position: [2, 0, 2] },
    })
    expect(outdoorGrate.findings.some((f) => f.code === 'FRN-CLR-05' && f.nodeId === 'grate')).toBe(true)

    // 5. In-ground boxwood & ornamental grass are outdoorOnly (excluded from indoorOnly search & flagged indoors by FRN-BOT-02)
    expect(getFurnishingSpec('bush-boxwood-round')?.outdoorOnly).toBe(true)
    expect(getFurnishingSpec('plant-ornamental-grass')?.outdoorOnly).toBe(true)
    const indoorPlants = searchFurnishingsCatalog({ indoorOnly: true, domain: 'trees-plants' })
    expect(indoorPlants.some((p) => p.kind === 'bush-boxwood-round' || p.kind === 'plant-ornamental-grass')).toBe(false)
  })

  test('B6: non-display electronics ignore explicit screenDiagonalIn on place and swap', () => {
    const spk = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'speaker-tower', screenDiagonalIn: 65, position: [1, 0, 1] },
      CTX,
    )
    const spkNode = spk.changes.create![0]!.node as unknown as Record<string, unknown>
    expect(spkNode.screenDiagonalIn).toBeUndefined()

    const sceneWithSpk = { ...BASE_SCENE, [spk.result.nodeId]: spk.changes.create![0]!.node } as unknown as SceneNodes
    const swapRes = furnishingsAgentOperations.furnishings_swap_item(
      sceneWithSpk,
      { nodeId: spk.result.nodeId, screenDiagonalIn: 77 },
      CTX,
    )
    expect(swapRes.changes.update![0]!.patch.screenDiagonalIn).toBeUndefined()
  })

  test('B7: FRN-BOT-03 tree crowding isolates by levelId', () => {
    const multiStoryTrees = auditSceneFurnishings({
      level_1: { id: 'level_1', type: 'level', level: 0, elevation: 0 },
      level_2: { id: 'level_2', type: 'level', level: 1, elevation: 3.5 },
      t1: { id: 't1', type: 'furnishings:plant', plantKind: 'tree-olive-ornamental', parentId: 'level_1', zoneName: 'Patio', position: [3, 0, 3] },
      t2: { id: 't2', type: 'furnishings:plant', plantKind: 'tree-olive-ornamental', parentId: 'level_2', zoneName: 'Roof Terrace', position: [3, 0, 3] },
    })
    expect(multiStoryTrees.findings.some((f) => f.code === 'FRN-BOT-03')).toBe(false)
  })

  test('O1: HVAC grates split swapGroup by mounting surface and swap updates position[1] when surface changes', () => {
    expect(getFurnishingSpec('vent-grate-floor-brass')?.swapGroup).toBe('hvac-floor-register')
    expect(getFurnishingSpec('vent-grate-wall-linear')?.swapGroup).toBe('hvac-wall-register')
    expect(getFurnishingSpec('vent-grille-return-flush')?.swapGroup).toBe('hvac-return-grille')

    const scene = {
      ...BASE_SCENE,
      g1: {
        object: 'node',
        id: 'g1',
        type: 'furnishings:item',
        itemKind: 'vent-grate-floor-brass',
        parentId: 'level_1',
        position: [2, 0, 2],
      },
    } as unknown as SceneNodes
    const swapped = furnishingsAgentOperations.furnishings_swap_item(
      scene,
      { nodeId: 'g1', newKind: 'vent-grille-return-flush' },
      CTX,
    )
    expect(swapped.changes.update![0]!.patch.position).toEqual([2, 2.66, 2])
  })

  test('O2 & O3: isSafeAssetBaseUrl blocks URL-encoded path traversal and searchFurnishingsCatalog matches CSI divisions', () => {
    expect(isSafeAssetBaseUrl('/assets/%2e%2e/secrets.glb')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/%252e%252e/secrets.glb')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/..%2fsecrets.glb')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/%5csecrets.glb')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/cad/vent-grate-floor-brass.glb')).toBe(true)
    expect(isSafeAssetBaseUrl('https://firebasestorage.googleapis.com/v0/b/bucket/o/models%2Fchair.glb?alt=media')).toBe(true)

    const hvacCsi = searchFurnishingsCatalog({ query: '23 37 13' })
    expect(hvacCsi.map((i) => i.kind).sort()).toEqual([
      'vent-grate-floor-brass',
      'vent-grate-wall-linear',
      'vent-grille-return-flush',
    ])
  })

  test('O4: hidden electrical outlets (visible=false) are ignored by anatomy extractor', () => {
    const anatomy = extractBuildingFurnishingsAnatomy({
      level_1: { id: 'level_1', type: 'level', level: 0 },
      out_vis: { id: 'out_vis', type: 'electrical:device', deviceKind: 'duplex-receptacle', parentId: 'level_1', position: [1, 0.4, 1], visible: true },
      out_hid: { id: 'out_hid', type: 'electrical:device', deviceKind: 'duplex-receptacle', parentId: 'level_1', position: [2, 0.4, 2], visible: false },
    })
    expect(anatomy.outlets.map((o) => o.id)).toEqual(['out_vis'])
  })

  test('B8 & C2 & C3: 86 GLBs exported, domain label updated, walkthrough selector dynamic, and floor brass grate defaults to brushed-brass', () => {
    expect(DOMAIN_LABELS['soft-goods-decor']).toContain('Grates')
    const placed = furnishingsAgentOperations.furnishings_place_item(
      BASE_SCENE,
      { itemKind: 'vent-grate-floor-brass', position: [1, 0, 1] },
      CTX,
    )
    expect((placed.changes.create![0]!.node as unknown as { metalFinish: string }).metalFinish).toBe('brushed-brass')

    const cad = buildFurnishingCadByKind({ kind: 'vent-grate-floor-brass' })
    const metalColors = new Set<string>()
    cad.traverse((obj) => {
      const m = obj as Mesh
      if (m.isMesh && m.material) {
        metalColors.add(`#${(m.material as MeshStandardMaterial).color.getHexString()}`)
      }
    })
    expect(metalColors.has('#c49f52')).toBe(true) // brushed-brass hex

    const rootDir = fileURLToPath(new URL('../..', import.meta.url))
    const walkthrough = fs.readFileSync(path.join(rootDir, 'scripts/render-walkthrough-video.ts'), 'utf8')
    expect(walkthrough).not.toContain('search 83')

    const cadIds = FURNISHINGS_CAD_CATALOG.map((entry) => entry.id)
    expect(cadIds.length).toBe(FURNISHINGS_CATALOG.length)
    expect(cadIds).toContain('vent-grate-floor-brass')
    expect(cadIds).toContain('vent-grate-wall-linear')
    expect(cadIds).toContain('vent-grille-return-flush')

    const cadCatalogDoc = fs.readFileSync(path.join(rootDir, 'docs/CAD-CATALOG.md'), 'utf8')
    expect(cadCatalogDoc).toContain(`# ${FURNISHINGS_CATALOG.length}-Model`)
    expect(cadCatalogDoc).toContain('`vent-grate-floor-brass`')
    expect(cadCatalogDoc).toContain('`vent-grate-wall-linear`')
    expect(cadCatalogDoc).toContain('`vent-grille-return-flush`')

    // assets/ is .gitignore'd in clean CI checkouts; verify exported GLBs whenever present locally
    const cadDir = path.join(rootDir, 'assets/cad')
    if (fs.existsSync(cadDir)) {
      const glbFiles = fs.readdirSync(cadDir).filter((f) => f.endsWith('.glb'))
      expect(glbFiles.length).toBe(FURNISHINGS_CATALOG.length)
      expect(glbFiles).toContain('vent-grate-floor-brass.glb')
      expect(glbFiles).toContain('vent-grate-wall-linear.glb')
      expect(glbFiles).toContain('vent-grille-return-flush.glb')
    }
  })
})
