/**
 * Read-only viewer entry (`@kruschdev/pascal-plugin-furnishings/render`).
 * Strictly editor-free: zero `@pascal-app/editor` or `next` imports (verified by `bun run check:render`).
 */

import type { AnyNodeDefinition, Plugin } from '@pascal-app/core'
import { furnishingsAssemblyRenderDefinition } from './nodes/assembly'
import { furnishingsElectronicsRenderDefinition } from './nodes/electronics'
import { furnishingsItemRenderDefinition } from './nodes/item'
import { furnishingsPlantRenderDefinition } from './nodes/plant'

export const FURNISHINGS_PLUGIN_ID = 'krusch:furnishings' as const
export const FURNISHINGS_SCHEDULE_VIEW_ID = 'krusch:furnishings:schedule' as const

export const furnishingsRenderPlugin: Plugin = {
  id: FURNISHINGS_PLUGIN_ID,
  apiVersion: 1,
  nodes: [
    furnishingsAssemblyRenderDefinition as unknown as AnyNodeDefinition,
    furnishingsItemRenderDefinition as unknown as AnyNodeDefinition,
    furnishingsElectronicsRenderDefinition as unknown as AnyNodeDefinition,
    furnishingsPlantRenderDefinition as unknown as AnyNodeDefinition,
  ],
}

export default furnishingsRenderPlugin
export { clearFurnishingsGlbCache } from './nodes/glb-hydration'
export {
  FurnishingsAssemblyNode,
  furnishingsAssemblyRenderDefinition,
  buildFurnishingsAssemblyGeometry,
  buildFurnishingsAssemblyFloorplan,
  getFurnishingsAssemblyPorts,
} from './nodes/assembly'
export {
  FurnishingsItemNode,
  furnishingsItemRenderDefinition,
  buildFurnishingsItemGeometry,
  buildFurnishingsItemFloorplan,
  getFurnishingsItemPorts,
} from './nodes/item'
export {
  FurnishingsElectronicsNode,
  furnishingsElectronicsRenderDefinition,
  buildFurnishingsElectronicsGeometry,
  buildFurnishingsElectronicsFloorplan,
  getFurnishingsElectronicsPorts,
} from './nodes/electronics'
export {
  FurnishingsPlantNode,
  furnishingsPlantRenderDefinition,
  buildFurnishingsPlantGeometry,
  buildFurnishingsPlantFloorplan,
  getFurnishingsPlantPorts,
} from './nodes/plant'
