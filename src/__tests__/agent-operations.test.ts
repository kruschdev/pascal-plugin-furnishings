import { describe, expect, test } from 'bun:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { z } from 'zod'
import type { AgentContext, SceneNodes } from '@pascal-app/core/agent-operations'
import type { ChatToolCardProps } from '@pascal-app/editor'
import { furnishingsAgentOperations } from '../agent-operations'
import { furnishingsAgentTools } from '../agent-tools'
import FurnishingsChatCard from '../ui/chat-card'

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
  test('agent-tools declares all 10 tools (<=10 core MCP budget) matching agent-operations handlers', () => {
    expect(furnishingsAgentTools.pluginId).toBe('krusch:furnishings')
    expect(furnishingsAgentTools.tools.length).toBe(10)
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

  test('furnishings_compile_render_prompt and furnishings_check_directions_diversity execute headlessly and refuse bad inputs', () => {
    const walledScene = {
      ...BASE_SCENE,
      w_north: {
        object: 'node',
        id: 'w_north',
        type: 'wall',
        parentId: 'level_1',
        start: [0, 0],
        end: [6, 0],
        height: 2.7,
        thickness: 0.15,
      },
      w_east: {
        object: 'node',
        id: 'w_east',
        type: 'wall',
        parentId: 'level_1',
        start: [6, 0],
        end: [6, 5],
        height: 2.7,
        thickness: 0.15,
      },
      w_south: {
        object: 'node',
        id: 'w_south',
        type: 'wall',
        parentId: 'level_1',
        start: [6, 5],
        end: [0, 5],
        height: 2.7,
        thickness: 0.15,
      },
      w_west: {
        object: 'node',
        id: 'w_west',
        type: 'wall',
        parentId: 'level_1',
        start: [0, 5],
        end: [0, 0],
        height: 2.7,
        thickness: 0.15,
      },
      sofa_1: {
        object: 'node',
        id: 'sofa_1',
        type: 'furnishings:item',
        parentId: 'level_1',
        itemKind: 'sofa-3seat',
        roomName: 'Living Room',
        position: [3, 0, 0.55],
        rotation: 0,
        widthM: 2.2,
        depthM: 0.9,
        heightM: 0.85,
      },
    } as unknown as SceneNodes

    const compiled = furnishingsAgentOperations.furnishings_compile_render_prompt(
      walledScene,
      { roomIdOrName: 'Living Room', viewId: 'hero-axial' },
      CTX,
    )
    expect(compiled.result.renderPrompt.roomName).toBe('Living Room')
    expect(compiled.result.renderPrompt.solidWallIds.length).toBe(4)
    expect(compiled.result.elevations.attributions.length).toBe(1)
    expect(compiled.result.summary).toContain('Living Room [hero-axial]')

    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Nonexistent Attic' },
        CTX,
      ),
    ).toThrow()

    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Living Room', fromXz: [1, 1] },
        CTX,
      ),
    ).toThrow()

    const divPass = furnishingsAgentOperations.furnishings_check_directions_diversity(
      walledScene,
      {
        candidates: [
          {
            id: '01',
            budgetTier: 'value',
            axes: {
              plan: 'Corner desk facing entry with open center rug',
              ceiling: 'Flat painted gypsum with single linen drum pendant',
              floor: 'Oiled white oak planks with flatweave wool rug',
              seating: 'Compact 2-seat loveseat and low accent chair',
              storage: 'Freestanding low oak credenza along north wall',
              lighting: 'Plug-in brass floor lamp and table sconce',
              programme: 'Quiet reading lounge and occasional guest nook',
            },
          },
          {
            id: '02',
            budgetTier: 'designer',
            axes: {
              plan: 'Central floating conversation pit anchored on south axis',
              ceiling: 'Slatted walnut acoustic baffle raft with perimeter cove wash',
              floor: 'Honed limestone tile with recessed sisal border inlay',
              seating: 'Modular L-sectional paired with sculptural swivel loungers',
              storage: 'Full-height modular steel and walnut vitrine shelving',
              lighting: '24V architectural track spots and integrated shelf linear LEDs',
              programme: 'Dedicated Dolby Atmos screening and entertaining salon',
            },
          },
        ],
        requiredBudgetTiers: ['value', 'designer'],
      },
      CTX,
    )
    expect(divPass.result.valid).toBe(true)
    expect(divPass.result.pairResults[0]?.diffCount).toBe(7)
  })

  test('Adversarial Audit Findings #1–#5: prototype-safe levelId/nodeId, malformed input refusals, Zod trim/bounds, and FurnishingsChatCard SSR safety', () => {
    const walledScene = {
      ...BASE_SCENE,
      w_north: {
        object: 'node',
        id: 'w_north',
        type: 'wall',
        parentId: 'level_1',
        start: [0, 0],
        end: [6, 0],
        height: 2.7,
        thickness: 0.15,
      },
      w_east: {
        object: 'node',
        id: 'w_east',
        type: 'wall',
        parentId: 'level_1',
        start: [6, 0],
        end: [6, 5],
        height: 2.7,
        thickness: 0.15,
      },
      w_south: {
        object: 'node',
        id: 'w_south',
        type: 'wall',
        parentId: 'level_1',
        start: [6, 5],
        end: [0, 5],
        height: 2.7,
        thickness: 0.15,
      },
      w_west: {
        object: 'node',
        id: 'w_west',
        type: 'wall',
        parentId: 'level_1',
        start: [0, 5],
        end: [0, 0],
        height: 2.7,
        thickness: 0.15,
      },
    } as unknown as SceneNodes

    // Finding #1: explicit invalid / prototype / non-level levelId & nodeId must refuse with exact error codes
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Living Room', levelId: 'nonexistent_level_99' },
        CTX,
      ),
    ).toThrow(/not found/)
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Living Room', levelId: 'toString' },
        CTX,
      ),
    ).toThrow(/Level "toString"/)
    expect(() =>
      furnishingsAgentOperations.furnishings_place_item(
        walledScene,
        { itemKind: 'sofa-3seat', levelId: 'toString' },
        CTX,
      ),
    ).toThrow(/No building level found/)
    expect(() =>
      furnishingsAgentOperations.furnishings_place_item(
        walledScene,
        { itemKind: 'sofa-3seat', levelId: 'w_north' },
        CTX,
      ),
    ).toThrow(/No building level found/)
    expect(() =>
      furnishingsAgentOperations.furnishings_swap_item(walledScene, { nodeId: 'toString' }, CTX),
    ).toThrow(/was not found in the scene/)

    const protoStyleItem = furnishingsAgentOperations.furnishings_place_item(
      walledScene,
      { itemKind: 'sofa-3seat', stylePreset: 'toString' },
      CTX,
    )
    expect((protoStyleItem.changes.create?.[0]?.node as unknown as { stylePreset: string }).stylePreset).toBe(
      'mid-century',
    )

    // Finding #2: nullish input, null fromXz pairing bypass, malformed mustAppear / shellNotes / roomIdOrName / viewId
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(walledScene, null as never, CTX),
    ).toThrow()
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Living Room', fromXz: null as never, lookAtXz: [1, 1] },
        CTX,
      ),
    ).toThrow()
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Living Room', mustAppear: 'Sofa' as never },
        CTX,
      ),
    ).toThrow(/mustAppear/)
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Living Room', shellNotes: 123 as never },
        CTX,
      ),
    ).toThrow(/shellNotes/)
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: '   ' },
        CTX,
      ),
    ).toThrow(/roomIdOrName/)
    expect(() =>
      furnishingsAgentOperations.furnishings_compile_render_prompt(
        walledScene,
        { roomIdOrName: 'Living Room', viewId: '   ' },
        CTX,
      ),
    ).toThrow(/viewId/)

    // Finding #3: non-array requiredBudgetTiers / axes or null options must refuse instead of silently passing
    expect(() =>
      furnishingsAgentOperations.furnishings_check_directions_diversity(
        walledScene,
        {
          candidates: [{ id: 'c1', axes: { a: 'one two' } }],
          axes: ['a'],
          minDifferingAxes: 1,
          requiredBudgetTiers: 'designer' as never,
        },
        CTX,
      ),
    ).toThrow()
    expect(() =>
      furnishingsAgentOperations.furnishings_check_directions_diversity(
        walledScene,
        {
          candidates: [{ id: 'c1', axes: { plan: 'one two' } }],
          axes: 'plan,seating' as never,
        },
        CTX,
      ),
    ).toThrow()
    expect(() =>
      furnishingsAgentOperations.furnishings_check_directions_diversity(walledScene, null as never, CTX),
    ).toThrow()

    // Finding #4: Zod schema whitespace rejection + similarityThreshold in (0, 1]
    const compileTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_compile_render_prompt')!
    const diversityTool = furnishingsAgentTools.tools.find((t) => t.name === 'furnishings_check_directions_diversity')!
    expect(z.object(compileTool.input).safeParse({ roomIdOrName: '   ' }).success).toBe(false)
    expect(z.object(compileTool.input).safeParse({ viewId: '   ' }).success).toBe(false)
    expect(
      z.object(diversityTool.input).safeParse({
        candidates: [{ id: '   ', axes: { plan: 'a' } }],
      }).success,
    ).toBe(false)
    expect(
      z.object(diversityTool.input).safeParse({
        candidates: [{ id: '01', axes: { plan: 'a' } }],
        axes: ['   '],
      }).success,
    ).toBe(false)
    expect(
      z.object(diversityTool.input).safeParse({
        candidates: [{ id: '01', axes: { plan: 'a' } }],
        similarityThreshold: 0.05,
      }).success,
    ).toBe(true)
    expect(
      z.object(diversityTool.input).safeParse({
        candidates: [{ id: '01', axes: { plan: 'a' } }],
        similarityThreshold: 0,
      }).success,
    ).toBe(false)

    // Finding #5: FurnishingsChatCard renders valid & adversarial malformed outputs without crashing React
    const compiled = furnishingsAgentOperations.furnishings_compile_render_prompt(
      walledScene,
      { roomIdOrName: 'Living Room', viewId: 'hero-card' },
      CTX,
    )
    const validCardHtml = renderToStaticMarkup(
      React.createElement(FurnishingsChatCard, {
        toolName: 'furnishings_compile_render_prompt',
        state: 'output-available',
        output: { text: 'Compiled room prompt', data: compiled.result },
      } as unknown as ChatToolCardProps),
    )
    expect(validCardHtml).toContain('Spatial Prompt (Living Room')
    expect(validCardHtml).toContain('hero-card')

    const malformedPayloads: unknown[] = [
      { text: { message: 'Refused' } },
      { data: { renderPrompt: { roomName: { bad: 1 }, viewId: ['x'], solidWallIds: { length: { bad: 1 } } } } },
      { data: { minDifferingAxes: 4, nearDuplicates: [{}], candidateCount: { bad: 1 } } },
      { data: { errorCount: 1, warningCount: { bad: 1 } } },
      { data: { bom: { itemCount: { bad: 1 }, grandTotalUsd: { bad: 1 } } } },
    ]
    for (const badOutput of malformedPayloads) {
      const html = renderToStaticMarkup(
        React.createElement(FurnishingsChatCard, {
          toolName: 'furnishings_compile_render_prompt',
          state: 'output-error',
          output: badOutput,
        } as unknown as ChatToolCardProps),
      )
      expect(html).toContain('furnishings_compile_render_prompt')
    }
  })
})
