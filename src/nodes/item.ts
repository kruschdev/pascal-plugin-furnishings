/**
 * `furnishings:item` — Freestanding Furniture, Tables, Desks, Beds, Soft Goods & Outdoor Patio Node.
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
import { buildFurnitureCad } from '../cad/furniture-geometry'
import { getFurnishingSpec, isSafeAssetBaseUrl } from '../furnishings/catalog'
import {
  DOMAIN_COLORS,
  FABRIC_FINISHES,
  METAL_FINISHES,
  STYLE_PRESETS,
  WOOD_FINISHES,
} from '../furnishings/types'
import { attachProceduralWithOptionalGlb } from './glb-hydration'

export const FurnishingsItemNode = BaseNode.extend({
  id: objectId('frnitm'),
  type: nodeType('furnishings:item'),
  itemKind: z.string().min(2).default('sofa-3seat'),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).default([0, 0, 0]),
  rotation: z.number().finite().default(0),
  roomName: z.string().default('Living Room'),
  stylePreset: z.enum(STYLE_PRESETS).default('mid-century'),
  woodFinish: z.enum(WOOD_FINISHES).default('american-walnut'),
  fabricFinish: z.enum(FABRIC_FINISHES).default('warm-linen'),
  metalFinish: z.enum(METAL_FINISHES).default('matte-black'),
  widthM: z.number().finite().min(0.15).max(10).default(2.24),
  depthM: z.number().finite().min(0.03).max(10).default(0.94),
  heightM: z.number().finite().min(0.01).max(6).default(0.84),
  wattageW: z.number().finite().min(0).max(4000).optional(),
  quantity: z.number().int().min(1).max(200).default(1),
  unitPriceOverrideUsd: z.number().finite().min(0).optional(),
  customSku: z.string().optional(),
  customBrand: z.string().optional(),
  customGlbUrl: z
    .string()
    .refine((v) => v.trim() === '' || isSafeAssetBaseUrl(v), 'Unsafe customGlbUrl')
    .optional(),
  electricalDemand: z.record(z.string(), z.unknown()).optional(),
  notes: z.string().default(''),
})

export type FurnishingsItemNode = z.infer<typeof FurnishingsItemNode>

export function getFurnishingsItemPorts(node: FurnishingsItemNode): NodePort[] {
  const [x, y, zPos] = node.position
  return [
    { id: 'base-center', position: [x, y, zPos], direction: [0, 1, 0], diameter: 0.05 },
  ]
}

export function buildFurnishingsItemGeometry(
  node: FurnishingsItemNode,
  _ctx?: GeometryContext,
): Group {
  const root = new Group()
  root.name = `furnishings-item:${node.itemKind}`
  const cad = buildFurnitureCad({
    kind: node.itemKind,
    widthM: node.widthM,
    depthM: node.depthM,
    heightM: node.heightM,
    woodFinish: node.woodFinish,
    fabricFinish: node.fabricFinish,
    metalFinish: node.metalFinish,
  })
  // Emit local-space children; Pascal's ParametricNodeRenderer applies node.position/rotation on the host group.
  attachProceduralWithOptionalGlb({
    root,
    proceduralGroup: cad,
    customGlbUrl: node.customGlbUrl,
    tag: `${node.itemKind}:${node.id}`,
  })
  return root
}

export function buildFurnishingsItemFloorplan(
  node: FurnishingsItemNode,
  _ctx?: GeometryContext,
): FloorplanGeometry {
  const spec = getFurnishingSpec(node.itemKind)
  const stroke = spec ? DOMAIN_COLORS[spec.domain] : '#f59e0b'
  const cx = node.position[0]
  const cz = node.position[2]
  const cos = Math.cos(node.rotation)
  const sin = Math.sin(node.rotation)
  const hw = node.widthM / 2
  const hd = node.depthM / 2

  const isRound =
    node.itemKind === 'dining-table-round' ||
    node.itemKind === 'bistro-table' ||
    node.itemKind === 'side-end-table' ||
    node.itemKind === 'area-rug-round' ||
    node.itemKind === 'patio-umbrella' ||
    node.itemKind === 'beanbag-lounger'

  if (isRound) {
    const pts: [number, number][] = []
    const segs = 16
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      pts.push([cx + Math.cos(a) * hw, cz + Math.sin(a) * hd])
    }
    return {
      kind: 'group',
      children: [{ kind: 'polygon', points: pts, stroke, strokeWidth: 0.025, fill: `${stroke}22` }],
    }
  }

  const localCorners: readonly (readonly [number, number])[] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ]
  const corners: [number, number][] = localCorners.map(([lx, lz]) => [
    cx + lx * cos + lz * sin,
    cz - lx * sin + lz * cos,
  ])
  // Orientation front tick (+Z edge)
  const frontX = cx + hd * sin
  const frontZ = cz + hd * cos

  return {
    kind: 'group',
    children: [
      { kind: 'polygon', points: corners, stroke, strokeWidth: 0.025, fill: `${stroke}24` },
      { kind: 'line', x1: cx, y1: cz, x2: frontX, y2: frontZ, stroke, strokeWidth: 0.018 },
    ],
  }
}

export const furnishingsItemRenderDefinition: NodeDefinition<typeof FurnishingsItemNode> = {
  kind: 'furnishings:item',
  schemaVersion: 1,
  schema: FurnishingsItemNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: '3-Seat Upholstered Sofa',
    itemKind: 'sofa-3seat',
    position: [0, 0, 0],
    rotation: 0,
    roomName: 'Living Room',
    stylePreset: 'mid-century',
    woodFinish: 'american-walnut',
    fabricFinish: 'warm-linen',
    metalFinish: 'matte-black',
    widthM: 2.24,
    depthM: 0.94,
    heightM: 0.84,
    quantity: 1,
    notes: '',
  }),
  capabilities: {
    selectable: { hitVolume: 'bbox' },
    movable: { axes: ['x', 'y', 'z'], gridSnap: true },
    rotatable: { axes: ['y'], snapAngles: [Math.PI / 4] },
    duplicable: true,
    deletable: true,
    snappable: {},
  },
  geometry: buildFurnishingsItemGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.itemKind,
      n.widthM,
      n.depthM,
      n.heightM,
      n.woodFinish,
      n.fabricFinish,
      n.metalFinish,
      n.customGlbUrl ?? '',
    ]),
  ports: getFurnishingsItemPorts,
  floorplan: buildFurnishingsItemFloorplan,
  presentation: {
    label: 'Furniture & Decor Piece',
    description: 'Parametric freestanding seating, tables, desks, beds, rugs, lighting & outdoor patio furniture.',
    icon: { kind: 'iconify', name: 'lucide:armchair' },
    paletteSection: 'furnish',
  },
  mcp: {
    description: 'Freestanding furniture, soft-goods, decor, or outdoor patio furnishing piece (non-cabinetry).',
  },
}
