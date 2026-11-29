/**
 * Auto-derived Pascal Inspector Parametrics for all 4 `furnishings:*` node kinds.
 */

import type { ParametricDescriptor } from '@pascal-app/core'
import {
  BUDGET_TIERS,
  ELECTRONICS_CHANNEL_ROLES,
  ELECTRONICS_FINISHES,
  ELECTRONICS_MOUNT_STYLES,
  FABRIC_FINISHES,
  METAL_FINISHES,
  PLANT_MATURITIES,
  PLANT_PLACEMENTS,
  PLANT_SEASONS,
  POT_STYLES,
  SCREEN_STATES,
  STYLE_PRESETS,
  WOOD_FINISHES,
} from '../furnishings/types'
import type { FurnishingsAssemblyNode } from './assembly'
import type { FurnishingsElectronicsNode } from './electronics'
import type { FurnishingsItemNode } from './item'
import type { FurnishingsPlantNode } from './plant'

const USDA_HARDINESS_ZONES = [
  '3a', '3b', '4a', '4b', '5a', '5b', '6a', '6b',
  '7a', '7b', '8a', '8b', '9a', '9b', '10a', '10b', '11a', '11b',
] as const

export const furnishingsAssemblyParametrics: ParametricDescriptor<FurnishingsAssemblyNode> = {
  groups: [
    {
      label: 'FF&E & Landscape Settings',
      fields: [
        { key: 'stylePreset', kind: 'enum', label: 'Style Preset', options: [...STYLE_PRESETS] },
        { key: 'budgetTier', kind: 'enum', label: 'Budget Tier', options: [...BUDGET_TIERS] },
        { key: 'season', kind: 'enum', label: 'Botanical Season', options: [...PLANT_SEASONS] },
        { key: 'includeExteriorLandscaping', kind: 'boolean', label: 'Exterior Landscaping' },
        { key: 'includeElectronics', kind: 'boolean', label: 'TVs, Audio & PCs' },
        { key: 'includeHouseplants', kind: 'boolean', label: 'Indoor Houseplants' },
        { key: 'includeRugsAndDecor', kind: 'boolean', label: 'Rugs, Lamps & Decor' },
        { key: 'hardinessZone', kind: 'enum', label: 'USDA Hardiness Zone', options: [...USDA_HARDINESS_ZONES] },
      ],
    },
  ],
}

export const furnishingsItemParametrics: ParametricDescriptor<FurnishingsItemNode> = {
  groups: [
    {
      label: 'Furniture Dimensions & Finishes',
      fields: [
        { key: 'woodFinish', kind: 'enum', label: 'Wood Finish', options: [...WOOD_FINISHES] },
        { key: 'fabricFinish', kind: 'enum', label: 'Fabric / Upholstery', options: [...FABRIC_FINISHES] },
        { key: 'metalFinish', kind: 'enum', label: 'Metal Finish', options: [...METAL_FINISHES] },
        { key: 'widthM', kind: 'number', label: 'Width (m)', min: 0.15, max: 10, step: 0.05 },
        { key: 'depthM', kind: 'number', label: 'Depth (m)', min: 0.03, max: 10, step: 0.05 },
        { key: 'heightM', kind: 'number', label: 'Height (m)', min: 0.01, max: 6, step: 0.05 },
        { key: 'quantity', kind: 'number', label: 'Quantity', min: 1, max: 200, step: 1 },
        { key: 'unitPriceOverrideUsd', kind: 'number', label: 'Unit Price Override ($)', min: 0, step: 10 },
      ],
    },
  ],
}

export const furnishingsElectronicsParametrics: ParametricDescriptor<FurnishingsElectronicsNode> = {
  groups: [
    {
      label: 'Electronics, AV & Power',
      fields: [
        { key: 'screenDiagonalIn', kind: 'number', label: 'Screen Size (in)', min: 13, max: 150, step: 1 },
        { key: 'mountStyle', kind: 'enum', label: 'Mount Style', options: [...ELECTRONICS_MOUNT_STYLES] },
        { key: 'finish', kind: 'enum', label: 'Chassis Finish', options: [...ELECTRONICS_FINISHES] },
        { key: 'channelRole', kind: 'enum', label: 'AV / Channel Role', options: [...ELECTRONICS_CHANNEL_ROLES] },
        { key: 'screenState', kind: 'enum', label: 'Display Mode', options: [...SCREEN_STATES] },
        { key: 'wattageW', kind: 'number', label: 'Power Draw (W)', min: 0, max: 4000, step: 5 },
        { key: 'quantity', kind: 'number', label: 'Quantity', min: 1, max: 100, step: 1 },
        { key: 'unitPriceOverrideUsd', kind: 'number', label: 'Unit Price Override ($)', min: 0, step: 10 },
      ],
    },
  ],
}

export const furnishingsPlantParametrics: ParametricDescriptor<FurnishingsPlantNode> = {
  groups: [
    {
      label: 'Botanical Species & Growth',
      fields: [
        { key: 'maturity', kind: 'enum', label: 'Growth Maturity', options: [...PLANT_MATURITIES] },
        { key: 'season', kind: 'enum', label: 'Season', options: [...PLANT_SEASONS] },
        { key: 'placement', kind: 'enum', label: 'Placement', options: [...PLANT_PLACEMENTS] },
        { key: 'potStyle', kind: 'enum', label: 'Planter / Pot Style', options: [...POT_STYLES] },
        { key: 'heightM', kind: 'number', label: 'Height (m)', min: 0.2, max: 25, step: 0.1 },
        { key: 'canopyRadiusM', kind: 'number', label: 'Canopy Radius (m)', min: 0.12, max: 12, step: 0.1 },
        { key: 'seed', kind: 'number', label: 'Growth Seed', min: 1, max: 999999, step: 1 },
        { key: 'quantity', kind: 'number', label: 'Quantity', min: 1, max: 200, step: 1 },
        { key: 'unitPriceOverrideUsd', kind: 'number', label: 'Unit Price Override ($)', min: 0, step: 10 },
      ],
    },
  ],
}
