/**
 * `furnishings:plant` — Trees, Bushes, Hedges, Shrubs, Grasses & Potted Indoor Houseplants Node.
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
import { buildPlantCad } from '../cad/plants-geometry'
import { isSafeAssetBaseUrl } from '../furnishings/catalog'
import {
  DOMAIN_COLORS,
  PLANT_MATURITIES,
  PLANT_MATURITY_SCALE,
  PLANT_PLACEMENTS,
  PLANT_SEASONS,
  POT_STYLES,
} from '../furnishings/types'
import { attachProceduralWithOptionalGlb } from './glb-hydration'

export const FurnishingsPlantNode = BaseNode.extend({
  id: objectId('frnplt'),
  type: nodeType('furnishings:plant'),
  plantKind: z.string().min(2).default('tree-oak-deciduous'),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).default([0, 0, 0]),
  rotation: z.number().finite().default(0),
  zoneName: z.string().default('Yard'),
  placement: z.enum(PLANT_PLACEMENTS).default('in-ground'),
  species: z.string().default('Quercus rubra (Northern Red Oak)'),
  maturity: z.enum(PLANT_MATURITIES).default('mature'),
  season: z.enum(PLANT_SEASONS).default('summer'),
  potStyle: z.enum(POT_STYLES).default('none'),
  heightM: z.number().finite().min(0.2).max(45).default(6.4),
  canopyRadiusM: z.number().finite().min(0.12).max(15).default(2.4),
  isExistingCanopy: z.boolean().optional(),
  seed: z.number().int().min(1).max(999999).default(42),
  quantity: z.number().int().min(1).max(200).default(1),
  unitPriceOverrideUsd: z.number().finite().min(0).optional(),
  customSku: z.string().optional(),
  customBrand: z.string().optional(),
  customGlbUrl: z
    .string()
    .refine((v) => v.trim() === '' || isSafeAssetBaseUrl(v), 'Unsafe customGlbUrl')
    .optional(),
  notes: z.string().default(''),
})

export type FurnishingsPlantNode = z.infer<typeof FurnishingsPlantNode>

export function getFurnishingsPlantPorts(node: FurnishingsPlantNode): NodePort[] {
  const [x, y, zPos] = node.position
  return [
    { id: 'root-base', position: [x, y, zPos], direction: [0, 1, 0], diameter: 0.1 },
  ]
}

export function buildFurnishingsPlantGeometry(
  node: FurnishingsPlantNode,
  _ctx?: GeometryContext,
): Group {
  const root = new Group()
  root.name = `furnishings-plant:${node.plantKind}`
  const cad = buildPlantCad({
    kind: node.plantKind,
    heightM: node.heightM,
    canopyRadiusM: node.canopyRadiusM,
    maturity: node.maturity,
    season: node.season,
    potStyle: node.potStyle,
    seed: node.seed,
  })
  attachProceduralWithOptionalGlb({
    root,
    proceduralGroup: cad,
    customGlbUrl: node.customGlbUrl,
    tag: `${node.plantKind}:${node.id}`,
  })
  return root
}

/**
 * Architectural landscape 2D floorplan symbol: scalloped botanical canopy outline + center trunk cross.
 */
export function buildFurnishingsPlantFloorplan(
  node: FurnishingsPlantNode,
  _ctx?: GeometryContext,
): FloorplanGeometry {
  const stroke = DOMAIN_COLORS['trees-plants']
  const cx = node.position[0]
  const cz = node.position[2]
  const scale = PLANT_MATURITY_SCALE[node.maturity] ?? 1.0
  const r = Math.max(0.16, node.canopyRadiusM * scale)

  if (node.plantKind === 'bush-hedge-row' || node.plantKind === 'plant-succulent-trough') {
    const cos = Math.cos(node.rotation)
    const sin = Math.sin(node.rotation)
    const hw = r
    const hd = Math.min(0.45, r * 0.42)
    const pts: [number, number][] = (
      [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ] as const
    ).map(([lx, lz]) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos])
    return {
      kind: 'group',
      children: [{ kind: 'polygon', points: pts, stroke, strokeWidth: 0.03, fill: `${stroke}33` }],
    }
  }

  // Scalloped organic architectural canopy ring
  const pts: [number, number][] = []
  const segs = 24
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2
    const ripple = i % 2 === 0 ? 1.0 : 0.88
    pts.push([cx + Math.cos(a) * r * ripple, cz + Math.sin(a) * r * ripple])
  }
  const tick = Math.min(0.18, r * 0.25)

  return {
    kind: 'group',
    children: [
      { kind: 'polygon', points: pts, stroke, strokeWidth: 0.03, fill: `${stroke}29` },
      { kind: 'line', x1: cx - tick, y1: cz, x2: cx + tick, y2: cz, stroke, strokeWidth: 0.02 },
      { kind: 'line', x1: cx, y1: cz - tick, x2: cx, y2: cz + tick, stroke, strokeWidth: 0.02 },
    ],
  }
}

export const furnishingsPlantRenderDefinition: NodeDefinition<typeof FurnishingsPlantNode> = {
  kind: 'furnishings:plant',
  schemaVersion: 1,
  schema: FurnishingsPlantNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'Mature Red Oak Shade Tree',
    plantKind: 'tree-oak-deciduous',
    position: [0, 0, 0],
    rotation: 0,
    zoneName: 'Yard',
    placement: 'in-ground',
    species: 'Quercus rubra (Northern Red Oak)',
    maturity: 'mature',
    season: 'summer',
    potStyle: 'none',
    heightM: 6.4,
    canopyRadiusM: 2.4,
    seed: 42,
    quantity: 1,
    notes: '',
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'y', 'z'], gridSnap: true },
    rotatable: { axes: ['y'], snapAngles: [Math.PI / 6] },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildFurnishingsPlantGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.plantKind,
      n.heightM,
      n.canopyRadiusM,
      n.maturity,
      n.season,
      n.potStyle,
      n.seed,
      n.customGlbUrl ?? '',
    ]),
  ports: getFurnishingsPlantPorts,
  floorplan: buildFurnishingsPlantFloorplan,
  presentation: {
    label: 'Tree, Bush or Houseplant',
    description: 'Procedural deciduous/evergreen trees, palms, boxwood bushes, privacy hedges, hydrangeas, grasses & potted houseplants.',
    icon: { kind: 'iconify', name: 'lucide:trees' },
    paletteSection: 'furnish',
  },
  mcp: {
    description: 'Botanical landscape tree, bush, hedge, shrub, grass, or potted indoor houseplant with seasonal foliage.',
  },
}
