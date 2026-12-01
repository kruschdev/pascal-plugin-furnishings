/**
 * Main browser entry (`@kruschdev/pascal-plugin-furnishings`).
 *
 * Exports the full Pascal Plugin API v1 surface:
 * - `furnishingsPlugin`: Core `Plugin` manifest (`apiVersion: 1`, 4 `furnishings:*` node kinds + InspectorExtension)
 * - `furnishingsHostPanel`: Left-rail `EditorHostPanel` (Auto-Furnish & Landscape + 86-item catalog browser)
 * - `furnishingsScheduleView`: Full-pane `EditorHostView` (5-tab Room, Electronics/Power, Botanicals, Audit & CSI BOM view)
 * - `furnishingsChatExtension`: `PluginChatExtension` (`/` actions + persisted tool cards)
 */

import type { AnyNodeDefinition, InspectorExtension, Plugin } from '@pascal-app/core'
import type { EditorHostPanel, EditorHostView, PluginChatExtension } from '@pascal-app/editor'
import { FURNISHINGS_CATALOG } from './furnishings/catalog'
import { furnishingsAssemblyRenderDefinition } from './nodes/assembly'
import { furnishingsElectronicsRenderDefinition } from './nodes/electronics'
import { furnishingsItemRenderDefinition } from './nodes/item'
import {
  furnishingsAssemblyParametrics,
  furnishingsElectronicsParametrics,
  furnishingsItemParametrics,
  furnishingsPlantParametrics,
} from './nodes/parametrics'
import { furnishingsPlantRenderDefinition } from './nodes/plant'
import {
  FURNISHINGS_PLUGIN_ID,
  FURNISHINGS_SCHEDULE_VIEW_ID,
  furnishingsRenderPlugin,
} from './render'

export const furnishingsInspectorExtensions: InspectorExtension[] = [
  {
    id: `${FURNISHINGS_PLUGIN_ID}:item-inspector`,
    pluginId: FURNISHINGS_PLUGIN_ID,
    kinds: ['furnishings:assembly', 'furnishings:item', 'furnishings:electronics', 'furnishings:plant'],
    icon: { kind: 'iconify', name: 'lucide:armchair' },
    title: 'Furnishings, AV & Plants',
    component: () => import('./ui/inspector-card'),
  },
]

export const furnishingsAssemblyDefinition: AnyNodeDefinition = {
  ...furnishingsAssemblyRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: furnishingsAssemblyParametrics,
} as unknown as AnyNodeDefinition

export const furnishingsItemDefinition: AnyNodeDefinition = {
  ...furnishingsItemRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: furnishingsItemParametrics,
} as unknown as AnyNodeDefinition

export const furnishingsElectronicsDefinition: AnyNodeDefinition = {
  ...furnishingsElectronicsRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: furnishingsElectronicsParametrics,
} as unknown as AnyNodeDefinition

export const furnishingsPlantDefinition: AnyNodeDefinition = {
  ...furnishingsPlantRenderDefinition,
  snapProfile: 'item' as const,
  parametrics: furnishingsPlantParametrics,
} as unknown as AnyNodeDefinition

export const furnishingsPlugin: Plugin = {
  ...furnishingsRenderPlugin,
  nodes: [
    furnishingsAssemblyDefinition,
    furnishingsItemDefinition,
    furnishingsElectronicsDefinition,
    furnishingsPlantDefinition,
  ],
  inspectorExtensions: furnishingsInspectorExtensions,
}

export const furnishingsHostPanel: EditorHostPanel = {
  id: `${FURNISHINGS_PLUGIN_ID}:panel`,
  pluginId: FURNISHINGS_PLUGIN_ID,
  label: 'Furnishings & Plants',
  summary:
    `${FURNISHINGS_CATALOG.length} parametric non-cabinetry furnishings, TVs, speakers, computers, patio pieces, and procedural trees, bushes & houseplants.`,
  description:
    'Stage complete interiors and exterior landscapes on top of @kruschdev/pascal-mep-kernel with zero external server required: seating, tables, desks, beds, freestanding storage, OLED TVs, surround audio, workstations, rugs, architectural lighting & HVAC grates, patio living, and seasonal trees/bushes/plants with ergonomics/clearance/AV/electrical audits and CSI Div 12/23/26/27/32 BOMs.',
  category: 'Architecture & Interiors',
  creator: {
    name: 'Kevin Ruschman (@kruschdev)',
    url: 'https://github.com/kruschdev',
  },
  pluginUrl: 'https://github.com/kruschdev/pascal-plugin-furnishings',
  icon: { kind: 'iconify', name: 'lucide:armchair' },
  component: () => import('./ui/furnishings-panel'),
  defaultInstalled: false,
}

export const furnishingsScheduleView: EditorHostView = {
  id: FURNISHINGS_SCHEDULE_VIEW_ID,
  pluginId: FURNISHINGS_PLUGIN_ID,
  label: 'Furnishings Schedule',
  description:
    'Room-by-room FF&E staging, electronics wattage handoff, landscape botanical schedule, clearance/ergonomics audit, and CSI Div 12/23/26/27/32 BOM CSV.',
  icon: { kind: 'iconify', name: 'lucide:clipboard-list' },
  component: () => import('./ui/schedule-view'),
  workspaces: ['edit'],
  defaultPinned: false,
}

export const furnishingsChatExtension: PluginChatExtension = {
  pluginId: FURNISHINGS_PLUGIN_ID,
  cards: {
    furnishings_autopopulate: () => import('./ui/chat-card'),
    furnishings_search_catalog: () => import('./ui/chat-card'),
    furnishings_place_item: () => import('./ui/chat-card'),
    furnishings_place_electronics: () => import('./ui/chat-card'),
    furnishings_place_plant: () => import('./ui/chat-card'),
    furnishings_swap_item: () => import('./ui/chat-card'),
    furnishings_audit_layout: () => import('./ui/chat-card'),
    furnishings_generate_schedule: () => import('./ui/chat-card'),
    furnishings_compile_render_prompt: () => import('./ui/chat-card'),
    furnishings_check_directions_diversity: () => import('./ui/chat-card'),
  },
  actions: [
    {
      id: 'furnishings-autopopulate',
      label: 'Auto-Furnish & Landscape',
      hint: 'Stage all interior rooms with furniture, TVs, speakers, computers & houseplants plus exterior trees and bushes',
      prompt: 'Run furnishings_autopopulate on this building and summarize the staged rooms, landscaping, and total budget.',
    },
    {
      id: 'furnishings-audit',
      label: 'Audit Clearances, AV & Trees',
      hint: 'Check overlaps, door egress, TV viewing distance, stereo balance, 15A circuit loads, and tree foundation setbacks',
      prompt: 'Run furnishings_audit_layout on this scene and report any clearance, ergonomics, AV, electrical, or botanical findings.',
    },
    {
      id: 'furnishings-bom',
      label: 'FF&E & Landscape BOM',
      hint: 'Generate CSI Division 12/23/26/27/32 schedule, electrical load handoff, and formula-safe CSV export',
      prompt: 'Run furnishings_generate_schedule and summarize room totals, plug-in wattage, and grand total.',
    },
  ],
}

export default furnishingsPlugin
export * from './render'
export * from './furnishings'
