import { describe, expect, test } from 'bun:test'
import {
  auditSceneFurnishings,
  classifyRoomStagingKind,
  extractBuildingFurnishingsAnatomy,
  planFurnishingsAutoPopulate,
  type SceneNodeLike,
} from '../furnishings'

describe('Plan-aware & evidence-based room classification and staging', () => {
  test('functional nouns always take precedence over Master/Primary/Suite/Guest prefixes', () => {
    expect(classifyRoomStagingKind('Master Bathroom')).toBe('bathroom')
    expect(classifyRoomStagingKind('Primary Bath')).toBe('bathroom')
    expect(classifyRoomStagingKind('Guest Bath')).toBe('bathroom')
    expect(classifyRoomStagingKind('Powder Room')).toBe('bathroom')
    expect(classifyRoomStagingKind('Master W.I.C.')).toBe('closet')
    expect(classifyRoomStagingKind('Primary Walk-In Closet')).toBe('closet')
    expect(classifyRoomStagingKind('Kitchen Pantry')).toBe('closet')
    expect(classifyRoomStagingKind('Pantry')).toBe('closet')
    expect(classifyRoomStagingKind('Laundry')).toBe('laundry')
    expect(classifyRoomStagingKind('Master Balcony')).toBe('patio')
    expect(classifyRoomStagingKind('Master Bedroom')).toBe('bedroom')
    expect(classifyRoomStagingKind('Primary Suite')).toBe('bedroom')
    expect(classifyRoomStagingKind('Bedroom 1')).toBe('bedroom')
    expect(classifyRoomStagingKind('ADU Living Room')).toBe('living')
    expect(classifyRoomStagingKind('ADU Kitchenette')).toBe('kitchen')
    expect(classifyRoomStagingKind('ADU Bathroom')).toBe('bathroom')
  })

  test('plumbing bath fixtures lock an ambiguously named room to bathroom and never stage a bed', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: '2nd Floor', level: 1, elevation: 3.3 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [5, 0], height: 2.9, thickness: 0.14 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl1', start: [5, 0], end: [5, 5], height: 2.9, thickness: 0.14 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl1', start: [5, 5], end: [0, 5], height: 2.9, thickness: 0.14 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl1', start: [0, 5], end: [0, 0], height: 2.9, thickness: 0.14 },
      z_ambig: {
        id: 'z_ambig',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Primary Suite Annex',
        polygon: [[0.1, 0.1], [4.9, 0.1], [4.9, 4.9], [0.1, 4.9]],
      },
      plb_wc: {
        id: 'plb_wc',
        type: 'plumbing:fixture',
        parentId: 'lvl1',
        fixtureKind: 'water-closet',
        position: [1.0, 0, 1.0],
      },
      plb_tub: {
        id: 'plb_tub',
        type: 'plumbing:fixture',
        parentId: 'lvl1',
        fixtureKind: 'bathtub',
        position: [3.5, 0, 1.2],
      },
    }

    const anatomy = extractBuildingFurnishingsAnatomy(scene, 'lvl1')
    expect(anatomy.rooms[0]?.kind).toBe('bathroom')

    const plan = planFurnishingsAutoPopulate(scene, { levelId: 'lvl1', includeExteriorLandscaping: false })
    const beds = plan.create.filter((c) => String(c.node.itemKind ?? '').startsWith('bed-'))
    expect(beds.length).toBe(0)
  })

  test('executes blueprint furnishingPlan directives (blueprint-only island stools & skip mode)', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: '1st Floor', level: 0, elevation: 0 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [10, 0], height: 3.0, thickness: 0.16 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl1', start: [10, 0], end: [10, 6], height: 3.0, thickness: 0.16 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl1', start: [10, 6], end: [0, 6], height: 3.0, thickness: 0.16 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl1', start: [0, 6], end: [0, 0], height: 3.0, thickness: 0.16 },
      z_kitchen: {
        id: 'z_kitchen',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Kitchen',
        polygon: [[0.1, 0.1], [4.9, 0.1], [4.9, 5.9], [0.1, 5.9]],
        metadata: {
          furnishingPlan: {
            mode: 'blueprint-only',
            items: [
              { kind: 'bar-stool', position: [2.0, 3.0], rotationRad: Math.PI / 2, count: 4, spacingM: 0.72 },
            ],
          },
        },
      },
      z_skip: {
        id: 'z_skip',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Bedroom 2',
        polygon: [[5.1, 0.1], [9.9, 0.1], [9.9, 5.9], [5.1, 5.9]],
        metadata: {
          furnishingPlan: { mode: 'skip' },
        },
      },
    }

    const plan = planFurnishingsAutoPopulate(scene, { levelId: 'lvl1', includeExteriorLandscaping: false })
    const stools = plan.create.filter((c) => c.node.itemKind === 'bar-stool')
    const beds = plan.create.filter((c) => String(c.node.itemKind ?? '').startsWith('bed-'))
    expect(stools.length).toBe(4)
    expect(beds.length).toBe(0)
  })

  test('falls back to secondary solid wall when primary wall is blocked by a door swing and flags FRN-ROOM-01 on misplaced beds', () => {
    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: '1st Floor', level: 0, elevation: 0 },
      w_n: { id: 'w_n', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [4.2, 0], height: 2.9, thickness: 0.14 },
      w_e: { id: 'w_e', type: 'wall', parentId: 'lvl1', start: [4.2, 0], end: [4.2, 3.8], height: 2.9, thickness: 0.14 },
      w_s: { id: 'w_s', type: 'wall', parentId: 'lvl1', start: [4.2, 3.8], end: [0, 3.8], height: 2.9, thickness: 0.14 },
      w_w: { id: 'w_w', type: 'wall', parentId: 'lvl1', start: [0, 3.8], end: [0, 0], height: 2.9, thickness: 0.14 },
      // Door centered on longest north wall obstructing bed placement there
      d_block: { id: 'd_block', type: 'door', parentId: 'w_n', wallId: 'w_n', position: [2.1, 1.1, 0], width: 1.0, height: 2.2 },
      z_bed: {
        id: 'z_bed',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Bedroom 1',
        polygon: [[0.1, 0.1], [4.1, 0.1], [4.1, 3.7], [0.1, 3.7]],
      },
    }

    const plan = planFurnishingsAutoPopulate(scene, { levelId: 'lvl1', includeExteriorLandscaping: false })
    const beds = plan.create.filter((c) => String(c.node.itemKind ?? '').startsWith('bed-'))
    expect(beds.length).toBe(1)
    expect(beds[0]!.node.itemKind).toBe('bed-queen')

    // Audit guardrail FRN-ROOM-01 catches a bed placed inside Master Bathroom
    const badScene: Record<string, SceneNodeLike> = {
      ...scene,
      z_bed: {
        id: 'z_bed',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Master Bathroom',
        polygon: [[0.1, 0.1], [4.1, 0.1], [4.1, 3.7], [0.1, 3.7]],
      },
      bad_bed: {
        id: 'bad_bed',
        type: 'furnishings:item',
        itemKind: 'bed-king',
        name: 'Misplaced King Bed',
        parentId: 'lvl1',
        roomName: 'Master Bathroom',
        position: [2.1, 0, 1.9],
        rotation: 0,
        widthM: 2.04,
        depthM: 2.18,
        heightM: 1.12,
      },
    }
    const audit = auditSceneFurnishings(badScene)
    expect(audit.passed).toBe(false)
    expect(audit.findings.some((f) => f.code === 'FRN-ROOM-01')).toBe(true)
  })

  test('audit-fix regressions: dishwasher never reclassifies Kitchen as laundry, compound room names, empty blueprint-only mode, and decor-only bedroom rugs', () => {
    expect(classifyRoomStagingKind('Kitchen & Pantry')).toBe('kitchen')
    expect(classifyRoomStagingKind('Laundry Closet')).toBe('laundry')

    const scene: Record<string, SceneNodeLike> = {
      lvl1: { id: 'lvl1', type: 'level', name: '1F', level: 0, baseElevation: 0 },
      w1: { id: 'w1', type: 'wall', parentId: 'lvl1', start: [0, 0], end: [8, 0], height: 2.8, thickness: 0.16 },
      w2: { id: 'w2', type: 'wall', parentId: 'lvl1', start: [8, 0], end: [8, 4], height: 2.8, thickness: 0.16 },
      w3: { id: 'w3', type: 'wall', parentId: 'lvl1', start: [8, 4], end: [0, 4], height: 2.8, thickness: 0.16 },
      w4: { id: 'w4', type: 'wall', parentId: 'lvl1', start: [0, 4], end: [0, 0], height: 2.8, thickness: 0.16 },
      wp: { id: 'wp', type: 'wall', parentId: 'lvl1', start: [4, 0], end: [4, 4], height: 2.8, thickness: 0.12 },
      z_kit: {
        id: 'z_kit',
        type: 'zone',
        parentId: 'lvl1',
        name: 'ADU Kitchenette',
        polygon: [[0.1, 0.1], [3.9, 0.1], [3.9, 3.9], [0.1, 3.9]],
      },
      dw_1: {
        id: 'dw_1',
        type: 'plumbing:fixture',
        parentId: 'lvl1',
        fixtureKind: 'dishwasher',
        name: 'Dishwasher',
        position: [1.2, 0, 1.2],
      },
      z_empty_bp: {
        id: 'z_empty_bp',
        type: 'zone',
        parentId: 'lvl1',
        name: 'Bedroom 1',
        polygon: [[4.1, 0.1], [7.9, 0.1], [7.9, 3.9], [4.1, 3.9]],
        metadata: { furnishingPlan: { mode: 'blueprint-only', items: [] } },
      },
    }

    const anatomy = extractBuildingFurnishingsAnatomy(scene)
    const kit = anatomy.rooms.find((r) => r.id === 'z_kit')
    expect(kit?.kind).toBe('kitchen')

    const plan = planFurnishingsAutoPopulate(scene)
    const bedItems = plan.create.filter((c) => c.node.roomName === 'Bedroom 1')
    expect(bedItems.length).toBe(0)

    // Decor-only mode (`includeInteriorFurniture: false`) still stages bedroom rugs
    const decorScene: Record<string, SceneNodeLike> = {
      ...scene,
      z_empty_bp: { ...scene.z_empty_bp!, metadata: {} },
    }
    const decorPlan = planFurnishingsAutoPopulate(decorScene, {
      includeInteriorFurniture: false,
      includeRugsAndDecor: true,
    })
    expect(decorPlan.create.some((c) => c.node.roomName === 'Bedroom 1' && c.node.itemKind === 'area-rug-rect')).toBe(true)
  })
})
