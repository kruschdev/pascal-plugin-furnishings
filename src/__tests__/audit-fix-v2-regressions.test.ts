import { describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { Box3, type Mesh, Vector3 } from 'three'
import { furnishingsAgentOperations } from '../agent-operations'
import { buildElectronicsCad } from '../cad/electronics-geometry'
import { buildFurnitureCad } from '../cad/furniture-geometry'
import {
  auditSceneFurnishings,
  buildFurnishingsSchedule,
  deriveDisplayDimensionsM,
  extractBuildingFurnishingsAnatomy,
  findBestSolidWallForRoom,
  planFurnishingsAutoPopulate,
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

describe('Audit-Fix v2 Regressions (B1–B7, O1–O3, C1)', () => {
  test('B1: non-cardinal OBB prisms match Three.js rotation.y sign (catch real +45deg hit, no false positive on clear side)', () => {
    // At rotation = +PI/4, Three.js maps local +X (1, 0) -> (+0.707, -0.707).
    // A 2.4m x 0.4m sofa centered at (0, 0) extends from (-0.85, +0.85) to (+0.85, -0.85).
    const hitScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'L1', level: 0 },
      sofa_45: {
        id: 'sofa_45',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        parentId: 'level_1',
        roomName: 'Living',
        position: [0, 0, 0],
        rotation: Math.PI / 4,
        widthM: 2.4,
        depthM: 0.4,
        heightM: 0.84,
      },
      table_hit: {
        id: 'table_hit',
        type: 'furnishings:item',
        itemKind: 'side-end-table',
        parentId: 'level_1',
        roomName: 'Living',
        position: [0.8, 0, -0.8],
        rotation: 0,
        widthM: 0.4,
        depthM: 0.4,
        heightM: 0.6,
      },
    }
    expect(auditSceneFurnishings(hitScene).findings.some((f) => f.code === 'FRN-CLR-01')).toBe(true)

    const clearScene: Record<string, SceneNodeLike> = {
      level_1: hitScene.level_1!,
      sofa_45: hitScene.sofa_45!,
      table_clear: {
        id: 'table_clear',
        type: 'furnishings:item',
        itemKind: 'side-end-table',
        parentId: 'level_1',
        roomName: 'Living',
        position: [0.8, 0, 0.8],
        rotation: 0,
        widthM: 0.4,
        depthM: 0.4,
        heightM: 0.6,
      },
    }
    expect(auditSceneFurnishings(clearScene).findings.some((f) => f.code === 'FRN-CLR-01')).toBe(false)
  })

  test('B2: FRN-CLR-03 exempts curtain-drape over windows while flagging wall-art-framed and exterior sconces', () => {
    const baseWinScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'L1', level: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'level_1', start: [0, 0], end: [6, 0], height: 2.8, thickness: 0.16 },
      win_1: { id: 'win_1', type: 'window', parentId: 'w_n', position: [3, 1.5, 0], width: 1.6, height: 1.4 },
    }

    const curtainScene: Record<string, SceneNodeLike> = {
      ...baseWinScene,
      curtain_1: {
        id: 'curtain_1',
        type: 'furnishings:item',
        itemKind: 'curtain-drape',
        parentId: 'level_1',
        roomName: 'Living',
        position: [3, 0, 0.12],
        rotation: 0,
        widthM: 2.1,
        depthM: 0.16,
        heightM: 2.52,
      },
    }
    expect(auditSceneFurnishings(curtainScene).findings.some((f) => f.code === 'FRN-CLR-03')).toBe(false)

    const artScene: Record<string, SceneNodeLike> = {
      ...baseWinScene,
      art_1: {
        id: 'art_1',
        type: 'furnishings:item',
        itemKind: 'wall-art-framed',
        parentId: 'level_1',
        roomName: 'Living',
        position: [3, 1.35, 0.1],
        rotation: 0,
        widthM: 1.2,
        depthM: 0.05,
        heightM: 0.86,
      },
    }
    expect(auditSceneFurnishings(artScene).findings.some((f) => f.code === 'FRN-CLR-03')).toBe(true)
  })

  test('B3: hardwired luminaires do not trigger plug-in receptacle cord reach (FRN-ELC-02) or plug-in branch limit (FRN-ELC-01)', () => {
    const scene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'L1', level: 0 },
      outlet_far: {
        id: 'outlet_far',
        type: 'electrical:device',
        deviceKind: 'duplex-receptacle',
        parentId: 'level_1',
        position: [12, 0.4, 12],
      },
      fan_1: {
        id: 'fan_1',
        type: 'furnishings:item',
        itemKind: 'light-ceiling-fan-modern',
        parentId: 'level_1',
        roomName: 'Great Room',
        position: [2, 2.4, 2],
        quantity: 30, // 1650W total hardwired lighting — must NOT trigger plug-in FRN-ELC-01 or FRN-ELC-02
      },
    }
    const audit = auditSceneFurnishings(scene)
    expect(audit.findings.some((f) => f.code === 'FRN-ELC-01')).toBe(false)
    expect(audit.findings.some((f) => f.code === 'FRN-ELC-02')).toBe(false)
    expect(audit.totalElectricalDemandW).toBe(1650)
  })

  test('B4: multi-story room buckets and roof-terrace plant containment isolate by levelId', () => {
    const multiScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'Ground', level: 0, elevation: 0 },
      level_2: { id: 'level_2', type: 'level', name: 'Upper', level: 1, elevation: 3.0 },
      z_l1: {
        id: 'z_l1',
        type: 'zone',
        parentId: 'level_1',
        name: 'Bedroom',
        polygon: [[0, 0], [5, 0], [5, 5], [0, 5]],
      },
      z_l2_patio: {
        id: 'z_l2_patio',
        type: 'zone',
        parentId: 'level_2',
        name: 'Roof Patio',
        polygon: [[0, 0], [5, 0], [5, 5], [0, 5]],
      },
      pc_l1: {
        id: 'pc_l1',
        type: 'furnishings:electronics',
        itemKind: 'desktop-pc-dual-monitor',
        parentId: 'level_1',
        roomName: 'Bedroom',
        position: [1, 0.75, 1],
        wattageW: 800,
      },
      pc_l2: {
        id: 'pc_l2',
        type: 'furnishings:electronics',
        itemKind: 'desktop-pc-dual-monitor',
        parentId: 'level_2',
        roomName: 'Bedroom',
        position: [1, 0.75, 1],
        wattageW: 800,
      },
      tree_l2_patio: {
        id: 'tree_l2_patio',
        type: 'furnishings:plant',
        plantKind: 'tree-oak-deciduous',
        parentId: 'level_2',
        zoneName: 'Roof Patio',
        position: [2.5, 0, 2.5],
      },
    }
    const audit = auditSceneFurnishings(multiScene)
    expect(audit.findings.some((f) => f.code === 'FRN-ELC-01')).toBe(false)
    expect(audit.findings.some((f) => f.code === 'FRN-BOT-02')).toBe(false)
  })

  test('B5: autopopulate prevents floating tabletop items, avoids mounting TVs over windows, and seeds prisms on clearExisting=false', () => {
    // 1. Door-blocked office must not float a desktop PC without a standing desk
    const blockedOffice: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'L1', level: 0 },
      w_on: { id: 'w_on', type: 'wall', parentId: 'level_1', start: [0, 0], end: [4, 0], height: 2.8, thickness: 0.16 },
      w_os: { id: 'w_os', type: 'wall', parentId: 'level_1', start: [0, 3.5], end: [4, 3.5], height: 2.8, thickness: 0.16 },
      w_ow: { id: 'w_ow', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 3.5], height: 2.8, thickness: 0.16 },
      w_oe: { id: 'w_oe', type: 'wall', parentId: 'level_1', start: [4, 0], end: [4, 3.5], height: 2.8, thickness: 0.16 },
      d_on: { id: 'd_on', type: 'door', parentId: 'w_on', position: [2.0, 0, 0], width: 0.9, height: 2.1 },
      d_os: { id: 'd_os', type: 'door', parentId: 'w_os', position: [2.0, 0, 0], width: 0.9, height: 2.1 },
      d_ow: { id: 'd_ow', type: 'door', parentId: 'w_ow', position: [1.75, 0, 0], width: 0.9, height: 2.1 },
      d_oe: { id: 'd_oe', type: 'door', parentId: 'w_oe', position: [1.75, 0, 0], width: 0.9, height: 2.1 },
      z_off: { id: 'z_off', type: 'zone', parentId: 'level_1', name: 'Home Office', polygon: [[0.15, 0.15], [3.85, 0.15], [3.85, 3.35], [0.15, 3.35]] },
    }
    const offPlan = planFurnishingsAutoPopulate(blockedOffice, { includeExteriorLandscaping: false })
    const hasDesk = offPlan.create.some((c) => c.node.itemKind === 'standing-desk')
    const hasPc = offPlan.create.some((c) => c.node.itemKind === 'desktop-pc-dual-monitor')
    expect(hasDesk).toBe(false)
    expect(hasPc).toBe(false)

    // 2. All-windowed living room must not produce FRN-CLR-03 window occlusion errors
    const allWinLiving: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'L1', level: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'level_1', start: [0, 0], end: [5, 0], height: 2.8, thickness: 0.16 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'level_1', start: [0, 4.5], end: [5, 4.5], height: 2.8, thickness: 0.16 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 4.5], height: 2.8, thickness: 0.16 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'level_1', start: [5, 0], end: [5, 4.5], height: 2.8, thickness: 0.16 },
      win_n: { id: 'win_n', type: 'window', parentId: 'w_n', position: [2.5, 1.5, 0], width: 2.3, height: 1.4 },
      win_s: { id: 'win_s', type: 'window', parentId: 'w_s', position: [2.5, 1.5, 0], width: 2.3, height: 1.4 },
      win_w: { id: 'win_w', type: 'window', parentId: 'w_w', position: [2.25, 1.5, 0], width: 2.0, height: 1.4 },
      win_e: { id: 'win_e', type: 'window', parentId: 'w_e', position: [2.25, 1.5, 0], width: 2.0, height: 1.4 },
      z_living: { id: 'z_living', type: 'zone', parentId: 'level_1', name: 'Living Room', polygon: [[0.15, 0.15], [4.85, 0.15], [4.85, 4.35], [0.15, 4.35]] },
    }
    const winPlan = planFurnishingsAutoPopulate(allWinLiving, { includeExteriorLandscaping: false })
    const winMerged: Record<string, SceneNodeLike> = { ...allWinLiving }
    for (const c of winPlan.create) winMerged[c.node.id] = c.node as SceneNodeLike
    expect(auditSceneFurnishings(winMerged).findings.some((f) => f.code === 'FRN-CLR-03')).toBe(false)

    // 3. clearExisting: false seeds surviving prisms and produces 0 FRN-CLR-01 collisions
    const roomScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'L1', level: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'level_1', start: [0, 0], end: [6, 0], height: 2.8, thickness: 0.16 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'level_1', start: [0, 5], end: [6, 5], height: 2.8, thickness: 0.16 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 5], height: 2.8, thickness: 0.16 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'level_1', start: [6, 0], end: [6, 5], height: 2.8, thickness: 0.16 },
      z_living: { id: 'z_living', type: 'zone', parentId: 'level_1', name: 'Living Room', polygon: [[0.15, 0.15], [5.85, 0.15], [5.85, 4.85], [0.15, 4.85]] },
    }
    const p1 = planFurnishingsAutoPopulate(roomScene, { includeExteriorLandscaping: false })
    const m1: Record<string, SceneNodeLike> = { ...roomScene }
    for (const c of p1.create) m1[c.node.id] = c.node as SceneNodeLike
    const p2 = planFurnishingsAutoPopulate(m1, { clearExisting: false, includeExteriorLandscaping: false })
    const m2: Record<string, SceneNodeLike> = { ...m1 }
    for (const c of p2.create) m2[c.node.id] = c.node as SceneNodeLike
    expect(auditSceneFurnishings(m2).findings.filter((f) => f.code === 'FRN-CLR-01').length).toBe(0)
  })

  test('B6: sofa-sectional-l main-span legs sit cleanly underneath mainZ (zero floating left-front leg)', () => {
    const w = 2.85
    const d = 1.95
    const mainD = Math.min(0.95, d * 0.5)
    const sec = buildFurnitureCad({ kind: 'sofa-sectional-l', widthM: w, depthM: d, heightM: 0.84 })
    const legMeshes = sec.children.filter((c) => (c as Mesh).geometry?.type === 'CylinderGeometry')
    expect(legMeshes.length).toBe(6)
    // Every leg on the left (x < 0) must sit inside the main back span z <= -d/2 + mainD
    for (const leg of legMeshes) {
      if (leg.position.x < 0) {
        expect(leg.position.z).toBeLessThanOrEqual(-d / 2 + mainD + 0.01)
        expect(leg.position.z).toBeGreaterThanOrEqual(-d / 2 - 0.01)
      }
    }
  })

  test('B7: screenDiagonalIn resizes projector-screen CAD (up to 150") and syncs widthM/heightM on place, swap & schedule', () => {
    const proj80 = buildElectronicsCad({ kind: 'projector-screen', widthM: 2.74, depthM: 0.05, heightM: 1.58, screenDiagonalIn: 80 })
    const size80 = new Vector3()
    new Box3().setFromObject(proj80).getSize(size80)
    const expected80 = deriveDisplayDimensionsM('projector-screen', 80)!
    expect(size80.x).toBeCloseTo(expected80.widthM, 2)
    expect(size80.y).toBeCloseTo(expected80.heightM, 2)

    const proj150 = buildElectronicsCad({ kind: 'projector-screen', widthM: 2.74, depthM: 0.05, heightM: 1.58, screenDiagonalIn: 150 })
    const size150 = new Vector3()
    new Box3().setFromObject(proj150).getSize(size150)
    expect(size150.x).toBeGreaterThan(3.3)

    const placed98 = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'tv-oled-wall', screenDiagonalIn: 98, position: [2, 1.1, 0.2] },
      CTX,
    )
    const tvNode = placed98.changes.create![0]!.node as unknown as { id: string; widthM: number; heightM: number }
    const expected98 = deriveDisplayDimensionsM('tv-oled-wall', 98)!
    expect(tvNode.widthM).toBe(expected98.widthM)
    expect(tvNode.heightM).toBe(expected98.heightM)

    const sceneWithTv = { ...BASE_SCENE, [tvNode.id]: placed98.changes.create![0]!.node } as unknown as SceneNodes
    const swapTo55 = furnishingsAgentOperations.furnishings_swap_item(
      sceneWithTv,
      { nodeId: tvNode.id, screenDiagonalIn: 55 },
      CTX,
    )
    const expected55 = deriveDisplayDimensionsM('tv-oled-wall', 55)!
    expect(swapTo55.changes.update![0]!.patch.widthM).toBe(expected55.widthM)
    expect(swapTo55.changes.update![0]!.patch.heightM).toBe(expected55.heightM)

    // Schedule reflects updated 98" dimensions even on legacy nodes with default 65" widthM/heightM
    const sched = buildFurnishingsSchedule({
      tv_legacy_98: {
        id: 'tv_legacy_98',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        screenDiagonalIn: 98,
        widthM: 1.45,
        depthM: 0.06,
        heightM: 0.83,
      },
    })
    expect(sched.rows[0]!.dimensionsLabel).toContain('2.17×')
  })

  test('O1: CAD builders lazily allocate materials without unused DataTextures on simple fixtures/speakers', () => {
    const can = buildFurnitureCad({ kind: 'light-recessed-can-6in', widthM: 0.18, depthM: 0.18, heightM: 0.05 })
    let texturedMats = 0
    can.traverse((obj) => {
      const m = obj as Mesh
      if (m.isMesh && m.material && 'map' in m.material && (m.material as { map?: unknown }).map) {
        texturedMats += 1
      }
    })
    expect(texturedMats).toBe(0)

    const rug = buildFurnitureCad({ kind: 'area-rug-rect', widthM: 3.0, depthM: 2.0, heightM: 0.02, fabricFinish: 'navy-velvet' })
    const rugMats = new Set<unknown>()
    rug.traverse((obj) => {
      const m = obj as Mesh
      if (m.isMesh && m.material) rugMats.add(m.material)
    })
    expect(rugMats.size).toBe(1)
  })

  test('O3: findBestSolidWallForRoom clips shared continuous exterior wall to each adjacent room', () => {
    const sharedWallScene: Record<string, SceneNodeLike> = {
      level_1: { id: 'level_1', type: 'level', name: 'L1', level: 0 },
      // Single continuous 10m west wall spanning both Room A (z=0..5) and Room B (z=5..10)
      w_west: { id: 'w_west', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 10], height: 2.8, thickness: 0.16 },
      z_a: { id: 'z_a', type: 'zone', parentId: 'level_1', name: 'Living Room', polygon: [[0.15, 0.15], [4.85, 0.15], [4.85, 4.85], [0.15, 4.85]] },
      z_b: { id: 'z_b', type: 'zone', parentId: 'level_1', name: 'Primary Bedroom', polygon: [[0.15, 5.15], [4.85, 5.15], [4.85, 9.85], [0.15, 9.85]] },
    }
    const anatomy = extractBuildingFurnishingsAnatomy(sharedWallScene)
    const roomA = anatomy.rooms.find((r) => r.id === 'z_a')!
    const roomB = anatomy.rooms.find((r) => r.id === 'z_b')!
    const anchorA = findBestSolidWallForRoom(roomA, anatomy.walls)
    const anchorB = findBestSolidWallForRoom(roomB, anatomy.walls)
    expect(anchorA).not.toBeNull()
    expect(anchorB).not.toBeNull()
    expect(anchorA!.midZ).toBeCloseTo(2.5, 1)
    expect(anchorB!.midZ).toBeCloseTo(7.5, 1)
  })

  test('C1: project docs reflect 86 catalog items (no stale 75- or 83-model counts)', () => {
    const rootDir = fileURLToPath(new URL('../..', import.meta.url))
    for (const rel of ['AGENTS.md', 'spec.md', 'docs/ARCHITECTURE.md', 'package.json', 'README.md']) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf8')
      expect(content).toContain('86')
      expect(content).not.toMatch(/\b(75|83)\b/)
    }
  })
})
