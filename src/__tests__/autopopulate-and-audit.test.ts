import { describe, expect, test } from 'bun:test'
import {
  auditSceneFurnishings,
  extractBuildingFurnishingsAnatomy,
  planFurnishingsAutoPopulate,
  type SceneNodeLike,
} from '../furnishings'

function buildSampleHouseScene(): Record<string, SceneNodeLike> {
  return {
    level_1: { id: 'level_1', type: 'level', name: 'Ground Floor', level: 0, elevation: 0 },
    // Exterior 14m x 10m shell walls
    w_south: { id: 'w_south', type: 'wall', parentId: 'level_1', start: [0, 10], end: [14, 10], height: 2.8, thickness: 0.16 },
    w_north: { id: 'w_north', type: 'wall', parentId: 'level_1', start: [0, 0], end: [14, 0], height: 2.8, thickness: 0.16 },
    w_west: { id: 'w_west', type: 'wall', parentId: 'level_1', start: [0, 0], end: [0, 10], height: 2.8, thickness: 0.16 },
    w_east: { id: 'w_east', type: 'wall', parentId: 'level_1', start: [14, 0], end: [14, 10], height: 2.8, thickness: 0.16 },
    // Interior partition dividing West (Living + Office) and East (Bedroom + Dining)
    w_mid_v: { id: 'w_mid_v', type: 'wall', parentId: 'level_1', start: [7, 0], end: [7, 10], height: 2.8, thickness: 0.12 },
    w_mid_h: { id: 'w_mid_h', type: 'wall', parentId: 'level_1', start: [0, 5], end: [14, 5], height: 2.8, thickness: 0.12 },
    // Rooms
    z_living: {
      id: 'z_living',
      type: 'zone',
      parentId: 'level_1',
      name: 'Living Room',
      polygon: [[0.15, 5.15], [6.85, 5.15], [6.85, 9.85], [0.15, 9.85]],
    },
    z_office: {
      id: 'z_office',
      type: 'zone',
      parentId: 'level_1',
      name: 'Home Office',
      polygon: [[0.15, 0.15], [6.85, 0.15], [6.85, 4.85], [0.15, 4.85]],
    },
    z_bedroom: {
      id: 'z_bedroom',
      type: 'zone',
      parentId: 'level_1',
      name: 'Primary Bedroom',
      polygon: [[7.15, 0.15], [13.85, 0.15], [13.85, 4.85], [7.15, 4.85]],
    },
    z_dining: {
      id: 'z_dining',
      type: 'zone',
      parentId: 'level_1',
      name: 'Dining Room',
      polygon: [[7.15, 5.15], [13.85, 5.15], [13.85, 9.85], [7.15, 9.85]],
    },
  }
}

describe('Auto-Furnishing, Exterior Landscaping & Ergonomics/Clearance/AV/Botanical Audit', () => {
  test('extracts room anatomy and auto-populates all rooms + exterior yard cleanly with 0 errors', () => {
    const scene = buildSampleHouseScene()
    const anatomy = extractBuildingFurnishingsAnatomy(scene)
    expect(anatomy.rooms.length).toBe(4)
    expect(anatomy.walls.length).toBe(6)
    expect(anatomy.footprintBounds).not.toBeNull()

    const plan = planFurnishingsAutoPopulate(scene, {
      stylePreset: 'mid-century',
      season: 'summer',
      includeInteriorFurniture: true,
      includeElectronics: true,
      includeHouseplants: true,
      includeRugsAndDecor: true,
      includeExteriorLandscaping: true,
    })

    expect(plan.counts.roomsStaged).toBe(4)
    expect(plan.counts.furnitureItems).toBeGreaterThanOrEqual(12)
    expect(plan.counts.electronicsItems).toBeGreaterThanOrEqual(3)
    expect(plan.counts.indoorPlants).toBeGreaterThanOrEqual(3)
    expect(plan.counts.outdoorPlants).toBeGreaterThanOrEqual(8)

    const merged: Record<string, SceneNodeLike> = { ...scene }
    for (const c of plan.create) {
      merged[c.node.id] = c.node as SceneNodeLike
    }

    const audit = auditSceneFurnishings(merged)
    expect(audit.errorCount).toBe(0)
    expect(audit.passed).toBe(true)
    expect(audit.totalElectricalDemandW).toBeGreaterThan(500)
  })

  test('detects overlapping furniture (FRN-CLR-01), indoor outdoor-trees (FRN-BOT-02), and foundation tree setback violations (FRN-BOT-01)', () => {
    const scene = buildSampleHouseScene()
    const badScene: Record<string, SceneNodeLike> = {
      ...scene,
      frnitm_a: {
        id: 'frnitm_a',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        name: 'Sofa A',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [3, 0, 7],
        rotation: 0,
        widthM: 2.24,
        depthM: 0.94,
        heightM: 0.84,
      },
      frnitm_b: {
        id: 'frnitm_b',
        type: 'furnishings:item',
        itemKind: 'coffee-table',
        name: 'Overlapping Coffee Table',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [3.2, 0, 7.1],
        rotation: 0,
        widthM: 1.28,
        depthM: 0.68,
        heightM: 0.42,
      },
      frnplt_indoor_oak: {
        id: 'frnplt_indoor_oak',
        type: 'furnishings:plant',
        plantKind: 'tree-oak-deciduous',
        name: 'Oak Inside Bedroom',
        parentId: 'level_1',
        zoneName: 'Primary Bedroom',
        position: [10, 0, 2.5],
        maturity: 'mature',
        heightM: 6.4,
        canopyRadiusM: 2.4,
      },
      frnplt_too_close: {
        id: 'frnplt_too_close',
        type: 'furnishings:plant',
        plantKind: 'tree-pine-evergreen',
        name: 'Pine Against Foundation',
        parentId: 'level_1',
        zoneName: 'Yard',
        position: [7, 0, 10.6],
        maturity: 'mature',
        heightM: 6.2,
        canopyRadiusM: 1.6,
      },
    }

    const audit = auditSceneFurnishings(badScene)
    expect(audit.passed).toBe(false)
    expect(audit.findings.some((f) => f.code === 'FRN-CLR-01')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-BOT-02')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-BOT-01')).toBe(true)
  })

  test('detects unpaired stereo speakers (FRN-AV-02), excessive TV mount height (FRN-AV-01), and 15A branch circuit overload (FRN-ELC-01)', () => {
    const scene = buildSampleHouseScene()
    const avScene: Record<string, SceneNodeLike> = {
      ...scene,
      frnav_tv: {
        id: 'frnav_tv',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        name: 'High Wall TV',
        parentId: 'level_1',
        roomName: 'Media Room',
        position: [3, 1.85, 5.5],
        widthM: 1.45,
        depthM: 0.06,
        heightM: 0.83,
        screenDiagonalIn: 77,
        channelRole: 'display',
        wattageW: 200,
      },
      frnav_left_only: {
        id: 'frnav_left_only',
        type: 'furnishings:electronics',
        itemKind: 'speaker-tower',
        name: 'Solo Left Tower',
        parentId: 'level_1',
        roomName: 'Media Room',
        position: [1.5, 0, 5.5],
        channelRole: 'left',
        wattageW: 400,
      },
      frnav_rig: {
        id: 'frnav_rig',
        type: 'furnishings:electronics',
        itemKind: 'desktop-pc-dual-monitor',
        name: 'Dual Workstation Rig',
        parentId: 'level_1',
        roomName: 'Media Room',
        position: [5, 0.75, 6],
        channelRole: 'workstation',
        wattageW: 1050,
      },
    }

    const audit = auditSceneFurnishings(avScene)
    expect(audit.findings.some((f) => f.code === 'FRN-AV-01')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-AV-02')).toBe(true)
    expect(audit.findings.some((f) => f.code === 'FRN-ELC-01')).toBe(true)
    expect(audit.totalElectricalDemandW).toBe(1650)
  })

  test('detects wall-mounted TV placed over a window opening (FRN-CLR-03) and passes on solid wall', () => {
    const scene = buildSampleHouseScene()
    // Add a window on west wall w_west ([0, 0] -> [0, 10]) at u = 5.0 (x = 0, z = 5.0, width = 1.6m, y = 0.9..2.3m)
    const sceneWithWin: Record<string, SceneNodeLike> = {
      ...scene,
      win_west: {
        id: 'win_west',
        type: 'window',
        parentId: 'w_west',
        position: [5.0, 1.6, 0],
        width: 1.6,
        height: 1.4,
      },
      frnav_tv_on_window: {
        id: 'frnav_tv_on_window',
        type: 'furnishings:electronics',
        itemKind: 'tv-oled-wall',
        mountStyle: 'wall-mount',
        name: 'TV Blocking Window',
        parentId: 'level_1',
        roomName: 'Living Room',
        position: [0.18, 1.15, 5.0],
        rotation: Math.PI / 2,
        widthM: 1.45,
        depthM: 0.06,
        heightM: 0.83,
      },
    }
    const badAudit = auditSceneFurnishings(sceneWithWin)
    expect(badAudit.findings.some((f) => f.code === 'FRN-CLR-03' && f.severity === 'error')).toBe(true)

    // Move TV onto solid opening-free span of west wall (z = 2.0) -> 0 FRN-CLR-03 errors
    const goodScene: Record<string, SceneNodeLike> = {
      ...sceneWithWin,
      frnav_tv_on_window: {
        ...sceneWithWin.frnav_tv_on_window!,
        position: [0.18, 1.15, 2.0],
      },
    }
    const goodAudit = auditSceneFurnishings(goodScene)
    expect(goodAudit.findings.some((f) => f.code === 'FRN-CLR-03')).toBe(false)
  })

  test('preserveRooms locks a room untouched while regenerating the rest of the house', () => {
    const base = buildSampleHouseScene()
    const initial = planFurnishingsAutoPopulate(base, {
      stylePreset: 'mid-century',
      season: 'summer',
      clearExisting: true,
    })
    const populated: Record<string, SceneNodeLike> = { ...base }
    for (const c of initial.create) {
      populated[c.node.id] = c.node as unknown as SceneNodeLike
    }
    // Add an unlabelled manually-placed item inside Living Room (x=3, z=7.5) to verify 2D polygon containment
    populated.frn_manual_keep = {
      id: 'frn_manual_keep',
      type: 'furnishings:item',
      itemKind: 'armchair-accent',
      name: 'Custom Heirloom Chair',
      parentId: 'level_1',
      position: [3, 0, 7.5],
      rotation: 0,
      widthM: 0.82,
      depthM: 0.85,
      heightM: 0.77,
    }

    const livingIdsBefore = initial.create
      .filter((c) => c.node.type !== 'furnishings:assembly' && String(c.node.roomName ?? c.node.zoneName ?? '') === 'Living Room')
      .map((c) => c.node.id)
    expect(livingIdsBefore.length).toBeGreaterThan(0)

    const regen = planFurnishingsAutoPopulate(populated, {
      stylePreset: 'scandinavian',
      season: 'autumn',
      clearExisting: true,
      preserveRooms: ['living room'],
    })

    expect(regen.counts.roomsPreserved).toBe(1)
    expect(regen.counts.roomsStaged).toBe(3)
    const deleted = new Set(regen.deleteIds)
    // Locked Living Room items + unlabelled manual item inside Living Room must NOT be deleted
    for (const id of livingIdsBefore) {
      expect(deleted.has(id)).toBe(false)
    }
    expect(deleted.has('frn_manual_keep')).toBe(false)
    // Unlocked rooms' items MUST be cleared and regenerated
    const bedroomIdsBefore = initial.create
      .filter((c) => String(c.node.roomName ?? c.node.zoneName ?? '') === 'Primary Bedroom')
      .map((c) => c.node.id)
    expect(bedroomIdsBefore.length).toBeGreaterThan(0)
    for (const id of bedroomIdsBefore) {
      expect(deleted.has(id)).toBe(true)
    }
    // No new items created in locked Living Room
    const createdInLiving = regen.create.filter(
      (c) => c.node.type !== 'furnishings:assembly' && String(c.node.roomName ?? c.node.zoneName ?? '') === 'Living Room',
    )
    expect(createdInLiving.length).toBe(0)
  })

  test('targetRooms regenerates only the specified room while preserving all other rooms and exterior plants', () => {
    const base = buildSampleHouseScene()
    const initial = planFurnishingsAutoPopulate(base, { stylePreset: 'mid-century', clearExisting: true })
    const populated: Record<string, SceneNodeLike> = { ...base }
    for (const c of initial.create) {
      populated[c.node.id] = c.node as unknown as SceneNodeLike
    }

    const outdoorBefore = initial.create
      .filter((c) => c.node.type === 'furnishings:plant' && c.node.placement === 'in-ground')
      .map((c) => c.node.id)
    expect(outdoorBefore.length).toBeGreaterThan(0)

    const regen = planFurnishingsAutoPopulate(populated, {
      stylePreset: 'industrial',
      clearExisting: true,
      targetRooms: ['z_office'],
    })

    expect(regen.counts.roomsStaged).toBe(1)
    expect(regen.counts.roomsPreserved).toBe(3)
    expect(regen.counts.outdoorPlants).toBe(0)
    const deleted = new Set(regen.deleteIds)
    // Exterior landscaping and non-target rooms must stay untouched
    for (const id of outdoorBefore) {
      expect(deleted.has(id)).toBe(false)
    }
    const officeCreated = regen.create.filter(
      (c) => c.node.type !== 'furnishings:assembly' && String(c.node.roomName ?? c.node.zoneName ?? '') === 'Home Office',
    )
    expect(officeCreated.length).toBeGreaterThan(0)
    // Assembly node is preserved during single-room targetRooms regen and summary omits exterior landscape
    expect(regen.summary.includes('exterior landscape')).toBe(false)
  })

  test('audit-fix regressions: room-ID lock preserves wall-edge TVs, whitespace targetRooms does not wipe house', () => {
    const base = buildSampleHouseScene()
    const initial = planFurnishingsAutoPopulate(base, { stylePreset: 'mid-century', clearExisting: true })
    const populated: Record<string, SceneNodeLike> = { ...base }
    for (const c of initial.create) {
      populated[c.node.id] = c.node as unknown as SceneNodeLike
    }
    // Wall-mounted TV sitting on exterior wall face (x=0.05, outside z_living polygon [0.15..6.85])
    populated.frnav_wall_edge_tv = {
      id: 'frnav_wall_edge_tv',
      type: 'furnishings:electronics',
      itemKind: 'tv-oled-wall',
      name: 'Wall-Edge OLED TV',
      parentId: 'level_1',
      roomName: 'Living Room',
      position: [0.05, 1.15, 7.5],
      rotation: Math.PI / 2,
      widthM: 1.45,
      depthM: 0.06,
      heightM: 0.83,
    }

    // Lock by room ID ('z_living') as the UI panel does — must still preserve wall-edge TV labelled 'Living Room'
    const regen = planFurnishingsAutoPopulate(populated, {
      stylePreset: 'scandinavian',
      clearExisting: true,
      preserveRooms: ['z_living'],
    })
    expect(regen.deleteIds.includes('frnav_wall_edge_tv')).toBe(false)

    // Whitespace-only targetRooms must NOT silently fall back to wiping the entire house
    const blankTarget = planFurnishingsAutoPopulate(populated, {
      stylePreset: 'scandinavian',
      clearExisting: true,
      targetRooms: ['   '],
    })
    expect(blankTarget.deleteIds.length).toBe(0)
    expect(blankTarget.counts.roomsPreserved).toBe(4)
    expect(blankTarget.counts.roomsStaged).toBe(0)
  })
})
