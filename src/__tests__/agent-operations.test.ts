import { describe, expect, test } from 'bun:test'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import { furnishingsAgentOperations } from '../agent-operations'
import { furnishingsAgentTools } from '../agent-tools'

const BASE_SCENE = {
  level_1: {
    object: 'node',
    id: 'level_1',
    type: 'level',
    name: 'Level 1',
    level: 0,
  },
  z_living: {
    object: 'node',
    id: 'z_living',
    type: 'zone',
    parentId: 'level_1',
    name: 'Living Room',
    polygon: [[0, 0], [6, 0], [6, 5], [0, 5]],
  },
} as unknown as SceneNodes

const CTX = { activeLevelId: 'level_1' } as AgentContext

describe('Pure Zod Agent Tools & Headless Agent Operations', () => {
  test('agent-tools declares all 8 tools matching agent-operations handlers', () => {
    expect(furnishingsAgentTools.pluginId).toBe('krusch:furnishings')
    expect(furnishingsAgentTools.tools.length).toBe(8)
    const opNames = Object.keys(furnishingsAgentOperations)
    for (const tool of furnishingsAgentTools.tools) {
      expect(opNames).toContain(tool.name)
    }
  })

  test('search, place item/electronics/plant, swap item, audit, and generate schedule work headlessly', () => {
    const search = furnishingsAgentOperations.furnishings_search_catalog(BASE_SCENE, { query: 'oled' }, CTX)
    expect(search.result.count).toBeGreaterThanOrEqual(2)

    const placedSofa = furnishingsAgentOperations.furnishings_place_item(
      BASE_SCENE,
      { itemKind: 'sofa-3seat', position: [3, 0, 3.2], roomName: 'Living Room' },
      CTX,
    )
    expect(placedSofa.result.itemKind).toBe('sofa-3seat')
    expect(placedSofa.changes.create?.length).toBe(1)

    const placedTv = furnishingsAgentOperations.furnishings_place_electronics(
      BASE_SCENE,
      { itemKind: 'tv-oled-wall', position: [3, 1.1, 0.2], screenDiagonalIn: 65, roomName: 'Living Room' },
      CTX,
    )
    expect(placedTv.result.wattageW).toBe(165)

    const placedTree = furnishingsAgentOperations.furnishings_place_plant(
      BASE_SCENE,
      { plantKind: 'tree-maple-japanese', position: [10, 0, 8], season: 'autumn', zoneName: 'Front Yard' },
      CTX,
    )
    expect(placedTree.result.species).toContain('Acer palmatum')

    // Assemble updated scene and test live swap + schedule + audit
    const nextScene = {
      ...BASE_SCENE,
      [placedSofa.result.nodeId]: placedSofa.changes.create![0]!.node,
      [placedTv.result.nodeId]: placedTv.changes.create![0]!.node,
      [placedTree.result.nodeId]: placedTree.changes.create![0]!.node,
    } as unknown as SceneNodes

    const swap = furnishingsAgentOperations.furnishings_swap_item(
      nextScene,
      { nodeId: placedSofa.result.nodeId, newKind: 'sofa-sectional-l', fabricFinish: 'navy-velvet' },
      CTX,
    )
    expect(swap.changes.update?.[0]?.patch.itemKind).toBe('sofa-sectional-l')
    expect(swap.changes.update?.[0]?.patch.fabricFinish).toBe('navy-velvet')

    const sched = furnishingsAgentOperations.furnishings_generate_schedule(nextScene, { markupPct: 5 }, CTX)
    expect(sched.result.schedule.totalUnits).toBe(3)
    expect(sched.result.bom.grandTotalUsd).toBeGreaterThan(3000)
    expect(sched.result.bomCsv).toContain('CSI Division')

    const audit = furnishingsAgentOperations.furnishings_audit_layout(nextScene, {}, CTX)
    expect(audit.result.totalItemsAudited).toBe(3)
  })

  test('refuses unsafe customGlbUrl and invalid item kinds cleanly', () => {
    expect(() =>
      furnishingsAgentOperations.furnishings_place_item(
        BASE_SCENE,
        { itemKind: 'sofa-3seat', customGlbUrl: 'javascript:alert(1)' },
        CTX,
      ),
    ).toThrow()

    expect(() =>
      furnishingsAgentOperations.furnishings_place_item(
        BASE_SCENE,
        { itemKind: 'kitchen-base-cabinet' },
        CTX,
      ),
    ).toThrow()
  })
})
