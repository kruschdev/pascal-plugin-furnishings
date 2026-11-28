/**
 * `furnishings:assembly` — Whole-Building FF&E & Landscape Staging Configuration Node.
 * Render-safe module: zero `@pascal-app/editor` or `react` imports.
 */

import {
  BaseNode,
  type FloorplanGeometry,
  type GeometryContext,
  type NodeDefinition,
  type NodePort,
  nodeType,
  objectId,
} from '@pascal-app/core'
import { Group } from 'three'
import { z } from 'zod'
import { BUDGET_TIERS, PLANT_SEASONS, STYLE_PRESETS } from '../furnishings/types'

export const FurnishingsAssemblyNode = BaseNode.extend({
  id: objectId('frnasm'),
  type: nodeType('furnishings:assembly'),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).default([0, 0, 0]),
  rotation: z.number().finite().default(0),
  stylePreset: z.enum(STYLE_PRESETS).default('mid-century'),
  budgetTier: z.enum(BUDGET_TIERS).default('mid-tier'),
  season: z.enum(PLANT_SEASONS).default('summer'),
  includeExteriorLandscaping: z.boolean().default(true),
  includeElectronics: z.boolean().default(true),
  includeHouseplants: z.boolean().default(true),
  includeRugsAndDecor: z.boolean().default(true),
  hardinessZone: z.string().default('7b'),
})

export type FurnishingsAssemblyNode = z.infer<typeof FurnishingsAssemblyNode>

export function getFurnishingsAssemblyPorts(node: FurnishingsAssemblyNode): NodePort[] {
  const [x, y, zPos] = node.position
  return [{ id: 'assembly-origin', position: [x, y, zPos], direction: [0, 1, 0], diameter: 0.05 }]
}

export function buildFurnishingsAssemblyGeometry(
  node: FurnishingsAssemblyNode,
  _ctx?: GeometryContext,
): Group {
  const group = new Group()
  group.name = `furnishings-assembly:${node.id}`
  group.userData = {
    stylePreset: node.stylePreset,
    budgetTier: node.budgetTier,
    season: node.season,
  }
  return group
}

export function buildFurnishingsAssemblyFloorplan(
  _node: FurnishingsAssemblyNode,
  _ctx?: GeometryContext,
): FloorplanGeometry {
  return { kind: 'group', children: [] }
}

export const furnishingsAssemblyRenderDefinition: NodeDefinition<typeof FurnishingsAssemblyNode> = {
  kind: 'furnishings:assembly',
  schemaVersion: 1,
  schema: FurnishingsAssemblyNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'FF&E & Landscape Staging Package',
    position: [0, 0, 0],
    rotation: 0,
    stylePreset: 'mid-century',
    budgetTier: 'mid-tier',
    season: 'summer',
    includeExteriorLandscaping: true,
    includeElectronics: true,
    includeHouseplants: true,
    includeRugsAndDecor: true,
    hardinessZone: '7b',
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'z'], gridSnap: true },
    rotatable: { axes: ['y'], snapAngles: [Math.PI / 2] },
    duplicable: false,
    deletable: true,
    snappable: {},
  },
  geometry: buildFurnishingsAssemblyGeometry,
  geometryKey: (n) => JSON.stringify([n.stylePreset, n.budgetTier, n.season]),
  ports: getFurnishingsAssemblyPorts,
  floorplan: buildFurnishingsAssemblyFloorplan,
  presentation: {
    label: 'FF&E & Landscape Package',
    description: 'Whole-building style, budget tier, and seasonal botanical configuration node.',
    icon: { kind: 'iconify', name: 'lucide:armchair' },
    paletteSection: 'furnish',
  },
  mcp: {
    description: 'Whole-building furnishings style preset, budget tier, and landscape season configuration.',
  },
}
