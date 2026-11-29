/**
 * `furnishings:electronics` — TVs, Speaker Systems, Projectors, AV Racks & Computer Workstations Node.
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
import { buildElectronicsCad } from '../cad/electronics-geometry'
import { isSafeAssetBaseUrl } from '../furnishings/catalog'
import {
  DOMAIN_COLORS,
  ELECTRONICS_CHANNEL_ROLES,
  ELECTRONICS_FINISHES,
  ELECTRONICS_MOUNT_STYLES,
  SCREEN_STATES,
} from '../furnishings/types'
import { attachProceduralWithOptionalGlb } from './glb-hydration'

export const FurnishingsElectronicsNode = BaseNode.extend({
  id: objectId('frnav'),
  type: nodeType('furnishings:electronics'),
  itemKind: z.string().min(2).default('tv-oled-wall'),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).default([0, 1.05, 0]),
  rotation: z.number().finite().default(0),
  roomName: z.string().default('Living Room'),
  screenDiagonalIn: z.number().finite().min(13).max(150).optional(),
  mountStyle: z.enum(ELECTRONICS_MOUNT_STYLES).default('wall-mount'),
  finish: z.enum(ELECTRONICS_FINISHES).default('matte-black'),
  widthM: z.number().finite().min(0.12).max(5).default(1.45),
  depthM: z.number().finite().min(0.03).max(2).default(0.06),
  heightM: z.number().finite().min(0.05).max(3).default(0.83),
  wattageW: z.number().finite().min(0).max(4000).default(165),
  channelRole: z.enum(ELECTRONICS_CHANNEL_ROLES).default('aux'),
  screenState: z.enum(SCREEN_STATES).default('ambient'),
  quantity: z.number().int().min(1).max(100).default(1),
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

export type FurnishingsElectronicsNode = z.infer<typeof FurnishingsElectronicsNode>

export function getFurnishingsElectronicsPorts(node: FurnishingsElectronicsNode): NodePort[] {
  const [x, y, zPos] = node.position
  const r = typeof node.rotation === 'number' && Number.isFinite(node.rotation) ? node.rotation : 0
  const dirX = Math.abs(-Math.sin(r)) < 1e-12 ? 0 : -Math.sin(r)
  const dirZ = Math.abs(-Math.cos(r)) < 1e-12 ? 0 : -Math.cos(r)
  return [
    { id: 'power-in', position: [x, y, zPos], direction: [0, -1, 0], diameter: 0.03, system: 'electrical' },
    { id: 'signal-av', position: [x, y + node.heightM * 0.3, zPos], direction: [dirX, 0, dirZ], diameter: 0.02, system: 'av' },
  ]
}

export function buildFurnishingsElectronicsGeometry(
  node: FurnishingsElectronicsNode,
  _ctx?: GeometryContext,
): Group {
  const root = new Group()
  root.name = `furnishings-electronics:${node.itemKind}`
  const cad = buildElectronicsCad({
    kind: node.itemKind,
    widthM: node.widthM,
    depthM: node.depthM,
    heightM: node.heightM,
    screenDiagonalIn: node.screenDiagonalIn,
    mountStyle: node.mountStyle,
    finish: node.finish,
    screenState: node.screenState,
  })
  attachProceduralWithOptionalGlb({
    root,
    proceduralGroup: cad,
    customGlbUrl: node.customGlbUrl,
    tag: `${node.itemKind}:${node.id}`,
  })
  return root
}

export function buildFurnishingsElectronicsFloorplan(
  node: FurnishingsElectronicsNode,
  _ctx?: GeometryContext,
): FloorplanGeometry {
  const stroke = DOMAIN_COLORS['electronics-av']
  const cx = node.position[0]
  const cz = node.position[2]
  const cos = Math.cos(node.rotation)
  const sin = Math.sin(node.rotation)
  const hw = Math.max(0.14, node.widthM / 2)
  const hd = Math.max(0.06, node.depthM / 2)
  const corners: [number, number][] = (
    [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ] as const
  ).map(([lx, lz]) => [cx + lx * cos + lz * sin, cz - lx * sin + lz * cos])

  // Directional projection cone line (+Z forward)
  const dirLen = Math.min(0.65, Math.max(0.25, hw * 0.6))
  const tipX = cx + (hd + dirLen) * sin
  const tipZ = cz + (hd + dirLen) * cos

  return {
    kind: 'group',
    children: [
      { kind: 'polygon', points: corners, stroke, strokeWidth: 0.028, fill: `${stroke}33` },
      { kind: 'line', x1: cx, y1: cz, x2: tipX, y2: tipZ, stroke, strokeWidth: 0.022 },
    ],
  }
}

export const furnishingsElectronicsRenderDefinition: NodeDefinition<typeof FurnishingsElectronicsNode> = {
  kind: 'furnishings:electronics',
  schemaVersion: 1,
  schema: FurnishingsElectronicsNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    name: 'Wall-Mounted 65" 4K OLED TV',
    itemKind: 'tv-oled-wall',
    position: [0, 1.05, 0],
    rotation: 0,
    roomName: 'Living Room',
    screenDiagonalIn: 65,
    mountStyle: 'wall-mount',
    finish: 'matte-black',
    widthM: 1.45,
    depthM: 0.06,
    heightM: 0.83,
    wattageW: 165,
    channelRole: 'display',
    screenState: 'ambient',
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
  geometry: buildFurnishingsElectronicsGeometry,
  geometryKey: (n) =>
    JSON.stringify([
      n.itemKind,
      n.widthM,
      n.depthM,
      n.heightM,
      n.screenDiagonalIn,
      n.mountStyle,
      n.finish,
      n.screenState,
      n.customGlbUrl ?? '',
    ]),
  ports: getFurnishingsElectronicsPorts,
  floorplan: buildFurnishingsElectronicsFloorplan,
  presentation: {
    label: 'TV, Audio & Computer System',
    description: 'Parametric OLED TVs, Dolby soundbars, tower/surround speakers, subwoofers, projectors & desktop PC workstations.',
    icon: { kind: 'iconify', name: 'lucide:tv' },
    paletteSection: 'furnish',
  },
  mcp: {
    description: 'Consumer electronics, home theater AV display/speaker, or computer workstation with wattage coordination.',
  },
}
