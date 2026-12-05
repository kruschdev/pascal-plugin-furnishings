/**
 * Pure Zod-only Agent Tool Contracts (`@kruschdev/pascal-plugin-furnishings/agent-tools`).
 * Conforms to Pascal DECISIONS.md E-016: zero Three.js, React, viewer, or editor imports.
 */

import type { PluginAgentTools } from '@pascal-app/core/agent-tools'
import { z } from 'zod'
import { FURNISHINGS_CATALOG } from './furnishings/catalog'
import {
  BUDGET_TIERS,
  ELECTRONICS_CHANNEL_ROLES,
  ELECTRONICS_FINISHES,
  ELECTRONICS_MOUNT_STYLES,
  FABRIC_FINISHES,
  FURNISHING_DOMAINS,
  METAL_FINISHES,
  PLANT_MATURITIES,
  PLANT_PLACEMENTS,
  PLANT_SEASONS,
  POT_STYLES,
  SCREEN_STATES,
  STYLE_PRESETS,
  WOOD_FINISHES,
} from './furnishings/types'
import { DEFAULT_STAGING_DESIGN_AXES } from './furnishings/spatial-grounding'

const Vec2Xz = z.tuple([z.number().finite(), z.number().finite()])
const Vec3 = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()])

export const furnishingsAgentTools: PluginAgentTools = {
  pluginId: 'krusch:furnishings',
  apiVersion: 1,
  version: '0.1.0',
  instructions:
    `FF&E, Consumer Electronics/AV/Workstations, Architectural Lighting, Decorative HVAC Grates, Soft Goods, Outdoor Living, and Procedural Botanicals & Landscape Plants plugin (${FURNISHINGS_CATALOG.length} curated non-cabinetry item kinds across 7 domains: Seating, Tables & Desks, Beds & Freestanding Storage, TVs/Audio/Computers, Rugs/Lights/Grates/Decor, Outdoor/Patio, and Trees/Bushes/Hedges/Houseplants). Coordinates plug-in electrical loads with krusch:electrical and decorative HVAC grates with krusch:hvac, while excluding built-in cabinetry and concealed MEP distribution.`,
  skills: [
    {
      name: 'furnishings-staging-landscaping',
      summary: 'Stage rooms with furniture, TVs, speakers, computers, houseplants, and exterior trees/bushes, then audit clearances & export CSI Div 12/23/26/27/32 BOM',
      body: [
        '1. Run `furnishings_autopopulate` to stage all detected rooms and exterior yard beds with style-coherent furniture, AV/computers, houseplants, and landscape trees/bushes.',
        `2. Search the ${FURNISHINGS_CATALOG.length}-item catalog via \`furnishings_search_catalog\` and place individual items using \`furnishings_place_item\`, \`furnishings_place_electronics\`, or \`furnishings_place_plant\`.`,
        '3. Swap finishes, species, screen sizes, or compatible sibling items live with `furnishings_swap_item`.',
        '4. Run `furnishings_audit_layout` to check overlaps, door egress clearances, TV viewing distance, stereo symmetry, 15A branch circuit loads, and tree-to-foundation clearance.',
        '5. Run `furnishings_compile_render_prompt` for grounded camera-relative interior render prompts + right-handed wall elevations, and `furnishings_check_directions_diversity` to verify multi-option staging proposals differ on >= 4 of 7 structural axes.',
        '6. Run `furnishings_generate_schedule` to produce the room staging schedule, electrical load handoff, botanical schedule, and CSI Div 12/23/26/27/32 priced BOM CSV.',
      ].join('\n'),
    },
  ],
  tools: [
    {
      name: 'furnishings_autopopulate',
      title: 'Auto-furnish interior rooms & landscape exterior yard',
      description:
        'Scan rooms, walls, doors, and building footprint to stage living rooms, bedrooms, dining rooms, home offices, media rooms, patios, and exterior foundation bushes, privacy hedges, and shade/ornamental trees.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        stylePreset: z.enum(STYLE_PRESETS).default('mid-century'),
        budgetTier: z.enum(BUDGET_TIERS).default('mid-tier'),
        season: z.enum(PLANT_SEASONS).default('summer'),
        includeInteriorFurniture: z.boolean().default(true),
        includeElectronics: z.boolean().default(true),
        includeHouseplants: z.boolean().default(true),
        includeRugsAndDecor: z.boolean().default(true),
        includeExteriorLandscaping: z.boolean().default(true),
        clearExisting: z.boolean().default(true),
        preserveRooms: z
          .array(z.string().min(1))
          .optional()
          .describe('Room IDs or room names (case-insensitive) to lock and keep untouched when clearing and regenerating.'),
        targetRooms: z
          .array(z.string().min(1))
          .optional()
          .describe('Optional allowlist of room IDs or room names to regenerate while keeping all other rooms and exterior untouched.'),
      },
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    {
      name: 'furnishings_search_catalog',
      title: `Search ${FURNISHINGS_CATALOG.length} furnishings, electronics & botanical plant kinds`,
      description:
        'Search the curated non-cabinetry catalog by keyword or domain (seating, tables-desks, beds-storage, electronics-av, soft-goods-decor, outdoor-patio, trees-plants).',
      runsIn: 'operation',
      input: {
        query: z.string().default(''),
        domain: z.enum(FURNISHING_DOMAINS).optional(),
        outdoorOnly: z.boolean().optional(),
        indoorOnly: z.boolean().optional(),
        limit: z.number().int().min(1).max(100).default(25),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    {
      name: 'furnishings_place_item',
      title: 'Place a furniture, rug, lamp, luminaire, HVAC grate, decor, or outdoor patio piece',
      description:
        'Place any seating, table, desk, bed, freestanding storage, rug, lamp, architectural luminaire, decorative HVAC grate/grille, decor, or outdoor patio furnishing (excludes cabinetry).',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        itemKind: z.string().default('sofa-3seat'),
        name: z.string().optional(),
        position: Vec3.optional(),
        rotation: z.number().finite().default(0),
        roomName: z.string().default('Living Room'),
        stylePreset: z.enum(STYLE_PRESETS).default('mid-century'),
        woodFinish: z.enum(WOOD_FINISHES).optional(),
        fabricFinish: z.enum(FABRIC_FINISHES).optional(),
        metalFinish: z.enum(METAL_FINISHES).optional(),
        widthM: z.number().finite().min(0.15).max(10).optional(),
        depthM: z.number().finite().min(0.03).max(10).optional(),
        heightM: z.number().finite().min(0.01).max(6).optional(),
        quantity: z.number().int().min(1).max(200).default(1),
        unitPriceOverrideUsd: z.number().finite().min(0).optional(),
        customSku: z.string().optional(),
        customBrand: z.string().optional(),
        customGlbUrl: z.string().optional(),
        notes: z.string().default(''),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'furnishings_place_electronics',
      title: 'Place a TV, speaker system, projector, AV rack, or computer workstation',
      description:
        'Place an OLED TV, projector/screen, Dolby soundbar, tower/bookshelf/center speaker, subwoofer, AV receiver, turntable, or desktop/laptop PC workstation with wattage tracking.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        itemKind: z.string().default('tv-oled-wall'),
        name: z.string().optional(),
        position: Vec3.optional(),
        rotation: z.number().finite().default(0),
        roomName: z.string().default('Living Room'),
        screenDiagonalIn: z.number().finite().min(13).max(150).optional(),
        mountStyle: z.enum(ELECTRONICS_MOUNT_STYLES).optional(),
        finish: z.enum(ELECTRONICS_FINISHES).default('matte-black'),
        widthM: z.number().finite().min(0.12).max(5).optional(),
        depthM: z.number().finite().min(0.03).max(2).optional(),
        heightM: z.number().finite().min(0.05).max(3).optional(),
        wattageW: z.number().finite().min(0).max(4000).optional(),
        channelRole: z.enum(ELECTRONICS_CHANNEL_ROLES).optional(),
        screenState: z.enum(SCREEN_STATES).default('ambient'),
        quantity: z.number().int().min(1).max(100).default(1),
        unitPriceOverrideUsd: z.number().finite().min(0).optional(),
        customSku: z.string().optional(),
        customBrand: z.string().optional(),
        customGlbUrl: z.string().optional(),
        notes: z.string().default(''),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'furnishings_place_plant',
      title: 'Place a tree, bush, hedge, shrub, grass, or potted indoor houseplant',
      description:
        'Place a procedural oak, Japanese maple, pine, cypress, palm, olive tree, boxwood bush, privacy hedge, hydrangea, ornamental grass, fiddle-leaf fig, monstera, snake plant, fern, or succulent trough.',
      runsIn: 'operation',
      input: {
        levelId: z.string().optional(),
        plantKind: z.string().default('tree-oak-deciduous'),
        name: z.string().optional(),
        position: Vec3.optional(),
        rotation: z.number().finite().default(0),
        zoneName: z.string().default('Yard'),
        placement: z.enum(PLANT_PLACEMENTS).optional(),
        species: z.string().optional(),
        maturity: z.enum(PLANT_MATURITIES).default('mature'),
        season: z.enum(PLANT_SEASONS).default('summer'),
        potStyle: z.enum(POT_STYLES).optional(),
        heightM: z.number().finite().min(0.2).max(25).optional(),
        canopyRadiusM: z.number().finite().min(0.12).max(12).optional(),
        seed: z.number().int().min(1).max(999999).default(42),
        quantity: z.number().int().min(1).max(200).default(1),
        unitPriceOverrideUsd: z.number().finite().min(0).optional(),
        customSku: z.string().optional(),
        customBrand: z.string().optional(),
        customGlbUrl: z.string().optional(),
        notes: z.string().default(''),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    {
      name: 'furnishings_swap_item',
      title: 'Swap a placed furnishing, electronics, or plant to a sibling kind or new finish/season',
      description:
        'Atomically swap a placed item to another compatible catalog kind (resetting default dimensions & clearing stale price overrides) or update finishes, screen size, maturity, season, or pot style.',
      runsIn: 'operation',
      input: {
        nodeId: z.string(),
        newKind: z.string().optional(),
        woodFinish: z.enum(WOOD_FINISHES).optional(),
        fabricFinish: z.enum(FABRIC_FINISHES).optional(),
        metalFinish: z.enum(METAL_FINISHES).optional(),
        electronicsFinish: z.enum(ELECTRONICS_FINISHES).optional(),
        screenDiagonalIn: z.number().finite().min(13).max(150).optional(),
        screenState: z.enum(SCREEN_STATES).optional(),
        maturity: z.enum(PLANT_MATURITIES).optional(),
        season: z.enum(PLANT_SEASONS).optional(),
        potStyle: z.enum(POT_STYLES).optional(),
        wattageW: z.number().finite().min(0).max(4000).optional(),
        quantity: z.number().int().min(1).max(200).optional(),
        unitPriceOverrideUsd: z.number().finite().min(0).optional(),
        customSku: z.string().optional(),
        customBrand: z.string().optional(),
        customGlbUrl: z.string().optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    {
      name: 'furnishings_audit_layout',
      title: 'Audit furnishings for clearances, ergonomics, AV acoustics, electrical loads & tree roots',
      description:
        'Check footprint overlaps, doorway egress clearance, coffee-table reach, TV viewing distance & eye-level mount, stereo speaker symmetry, 15A circuit plug-in load limits, outlet proximity, and exterior tree foundation clearances.',
      runsIn: 'operation',
      input: {},
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    {
      name: 'furnishings_generate_schedule',
      title: 'Generate FF&E room schedule, electrical load handoff, botanical schedule & CSI BOM CSV',
      description:
        'Compile room-by-room staging summaries, electronics wattage handoff to krusch:electrical, botanical plant counts, and consolidated CSI Division 12/23/26/27/32 priced BOM with formula-safe CSV exports.',
      runsIn: 'operation',
      input: {
        markupPct: z.number().finite().min(0).max(200).default(0),
        salesTaxPct: z.number().finite().min(0).max(25).default(0),
        budgetTier: z.enum(BUDGET_TIERS).optional(),
        stylePreset: z.enum(STYLE_PRESETS).optional(),
        season: z.enum(PLANT_SEASONS).optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    {
      name: 'furnishings_compile_render_prompt',
      title: 'Compile grounded interior render prompt & right-handed wall elevations for a room',
      description:
        'Project a staged room into right-handed wall elevations and compile a hallucination-guarded camera render prompt with solid-wall invariants, tight-room scale lock, camera LEFT/AHEAD/RIGHT/BEHIND orientation, and scene conflict auditing.',
      runsIn: 'operation',
      input: {
        roomIdOrName: z.string().trim().min(1).default('Living Room'),
        levelId: z.string().trim().min(1).optional(),
        viewId: z.string().trim().min(1).default('hero-in'),
        fromXz: Vec2Xz.optional(),
        lookAtXz: Vec2Xz.optional(),
        camera: z.string().optional(),
        scene: z.string().optional(),
        mustAppear: z.array(z.string().trim().min(1)).optional(),
        shellNotes: z.array(z.string()).optional(),
        includeStagedItemsInMustAppear: z.boolean().default(true),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    {
      name: 'furnishings_check_directions_diversity',
      title: 'Verify multi-option room staging directions differ on >= 4 of 7 structural axes',
      description:
        `Audit candidate interior staging directions across (${DEFAULT_STAGING_DESIGN_AXES.join(', ')}) with lexical Jaccard near-duplicate rejection and required budget-tier coverage.`,
      runsIn: 'operation',
      input: {
        candidates: z
          .array(
            z.object({
              id: z.string().trim().min(1),
              name: z.string().optional(),
              budgetTier: z.enum(BUDGET_TIERS).optional(),
              axes: z.record(z.string(), z.string()),
            }),
          )
          .min(1)
          .max(30),
        axes: z.array(z.string().trim().min(1)).min(1).max(20).optional(),
        minDifferingAxes: z.number().int().min(1).max(20).optional(),
        similarityThreshold: z.number().finite().gt(0).max(1).default(0.72),
        requiredBudgetTiers: z.array(z.enum(BUDGET_TIERS)).optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
  ],
}
