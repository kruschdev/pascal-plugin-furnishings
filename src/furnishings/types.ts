/**
 * Canonical types, enums, style presets, and material/botanical palettes
 * for `@kruschdev/pascal-plugin-furnishings/furnishings`.
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, or `next` imports.
 */

export type {
  Aabb3,
  OrientedPrismY,
  SceneNodeLike,
  Vec2,
  Vec3,
  XzBounds2D,
} from '@kruschdev/pascal-mep-kernel'

export {
  FEET_TO_METERS,
  INCHES_TO_METERS,
  METERS_TO_FEET,
  SQM_TO_SQFT,
  round2,
  round3,
  round4,
} from '@kruschdev/pascal-mep-kernel'

export const FURNISHING_DOMAINS = [
  'seating',
  'tables-desks',
  'beds-storage',
  'electronics-av',
  'soft-goods-decor',
  'outdoor-patio',
  'trees-plants',
] as const

export type FurnishingDomain = (typeof FURNISHING_DOMAINS)[number]

export const DOMAIN_LABELS: Readonly<Record<FurnishingDomain, string>> = {
  seating: 'Seating',
  'tables-desks': 'Tables & Desks',
  'beds-storage': 'Beds & Freestanding Storage',
  'electronics-av': 'TVs, Audio & Computers',
  'soft-goods-decor': 'Rugs, Lights, Grates & Decor',
  'outdoor-patio': 'Outdoor & Patio',
  'trees-plants': 'Trees, Bushes & Plants',
}

export const DOMAIN_COLORS: Readonly<Record<FurnishingDomain, string>> = {
  seating: '#f59e0b',
  'tables-desks': '#d97706',
  'beds-storage': '#8b5cf6',
  'electronics-av': '#38bdf8',
  'soft-goods-decor': '#ec4899',
  'outdoor-patio': '#14b8a6',
  'trees-plants': '#22c55e',
}

export const FURNISHING_NODE_KINDS = [
  'furnishings:item',
  'furnishings:electronics',
  'furnishings:plant',
] as const

export type FurnishingNodeKind = (typeof FURNISHING_NODE_KINDS)[number]

export const STYLE_PRESETS = [
  'modern',
  'mid-century',
  'craftsman',
  'industrial',
  'coastal',
  'scandinavian',
] as const

export type StylePreset = (typeof STYLE_PRESETS)[number]

export const BUDGET_TIERS = ['value', 'mid-tier', 'designer'] as const
export type BudgetTier = (typeof BUDGET_TIERS)[number]

export const BUDGET_TIER_MULTIPLIER: Readonly<Record<BudgetTier, number>> = {
  value: 0.68,
  'mid-tier': 1.0,
  designer: 1.85,
}

export const WOOD_FINISHES = [
  'natural-oak',
  'american-walnut',
  'warm-cherry',
  'espresso',
  'white-ash',
  'matte-black',
  'driftwood',
  'teak-outdoor',
] as const

export type WoodFinish = (typeof WOOD_FINISHES)[number]

export const WOOD_FINISH_HEX: Readonly<Record<WoodFinish, string>> = {
  'natural-oak': '#c8a575',
  'american-walnut': '#6b472d',
  'warm-cherry': '#8c4a2f',
  espresso: '#3b2820',
  'white-ash': '#dfd3be',
  'matte-black': '#26282b',
  driftwood: '#9e9284',
  'teak-outdoor': '#b07b48',
}

export const FABRIC_FINISHES = [
  'warm-linen',
  'charcoal-weave',
  'navy-velvet',
  'olive-boucle',
  'cognac-leather',
  'slate-gray',
  'terracotta-weave',
  'cream-boucle',
  'sage-cotton',
  'outdoor-sand',
] as const

export type FabricFinish = (typeof FABRIC_FINISHES)[number]

export const FABRIC_FINISH_HEX: Readonly<Record<FabricFinish, string>> = {
  'warm-linen': '#d8cfc0',
  'charcoal-weave': '#3f444c',
  'navy-velvet': '#253958',
  'olive-boucle': '#606c4d',
  'cognac-leather': '#9b5a2e',
  'slate-gray': '#6b7280',
  'terracotta-weave': '#b85c3e',
  'cream-boucle': '#ebe5d9',
  'sage-cotton': '#8fa38b',
  'outdoor-sand': '#cfc2ab',
}

export const METAL_FINISHES = [
  'matte-black',
  'brushed-brass',
  'brushed-nickel',
  'chrome',
  'gunmetal',
  'warm-bronze',
  'white-powdercoat',
] as const

export type MetalFinish = (typeof METAL_FINISHES)[number]

export const METAL_FINISH_HEX: Readonly<Record<MetalFinish, string>> = {
  'matte-black': '#202226',
  'brushed-brass': '#c49f52',
  'brushed-nickel': '#adb5bd',
  chrome: '#dde3ea',
  gunmetal: '#4b525c',
  'warm-bronze': '#785a40',
  'white-powdercoat': '#f1f3f5',
}

export const ELECTRONICS_FINISHES = [
  'matte-black',
  'space-gray',
  'silver-aluminum',
  'walnut-grille',
  'matte-white',
] as const

export type ElectronicsFinish = (typeof ELECTRONICS_FINISHES)[number]

export const ELECTRONICS_FINISH_HEX: Readonly<Record<ElectronicsFinish, string>> = {
  'matte-black': '#191c20',
  'space-gray': '#3c4149',
  'silver-aluminum': '#cfd5dc',
  'walnut-grille': '#6b472d',
  'matte-white': '#edf0f3',
}

export const ELECTRONICS_MOUNT_STYLES = [
  'stand',
  'wall-mount',
  'ceiling-mount',
  'floor',
  'desk',
] as const

export type ElectronicsMountStyle = (typeof ELECTRONICS_MOUNT_STYLES)[number]

export const ELECTRONICS_CHANNEL_ROLES = [
  'display',
  'left',
  'right',
  'center',
  'surround-l',
  'surround-r',
  'subwoofer',
  'soundbar',
  'workstation',
  'source',
  'aux',
] as const

export type ElectronicsChannelRole = (typeof ELECTRONICS_CHANNEL_ROLES)[number]

export const SCREEN_STATES = ['ambient', 'cinema', 'code', 'off'] as const
export type ScreenState = (typeof SCREEN_STATES)[number]

export const PLANT_SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type PlantSeason = (typeof PLANT_SEASONS)[number]

export const PLANT_MATURITIES = ['sapling', 'juvenile', 'mature', 'specimen'] as const
export type PlantMaturity = (typeof PLANT_MATURITIES)[number]

export const PLANT_MATURITY_SCALE: Readonly<Record<PlantMaturity, number>> = {
  sapling: 0.55,
  juvenile: 0.78,
  mature: 1.0,
  specimen: 1.28,
}

export const PLANT_PLACEMENTS = ['in-ground', 'potted', 'raised-bed', 'window-box'] as const
export type PlantPlacement = (typeof PLANT_PLACEMENTS)[number]

export const POT_STYLES = [
  'none',
  'terracotta',
  'ceramic-white',
  'ceramic-charcoal',
  'woven-basket',
  'concrete-trough',
  'cedar-box',
] as const

export type PotStyle = (typeof POT_STYLES)[number]

export const POT_STYLE_HEX: Readonly<Record<PotStyle, string>> = {
  none: '#5c4033',
  terracotta: '#b85c38',
  'ceramic-white': '#eceae4',
  'ceramic-charcoal': '#36393f',
  'woven-basket': '#b59461',
  'concrete-trough': '#8f9396',
  'cedar-box': '#9b633c',
}

export type StylePresetPalette = {
  readonly label: string
  readonly woodFinish: WoodFinish
  readonly fabricFinish: FabricFinish
  readonly metalFinish: MetalFinish
  readonly electronicsFinish: ElectronicsFinish
  readonly potStyle: PotStyle
}

export const STYLE_PRESET_PALETTES: Readonly<Record<StylePreset, StylePresetPalette>> = {
  modern: {
    label: 'Modern Contemporary',
    woodFinish: 'matte-black',
    fabricFinish: 'charcoal-weave',
    metalFinish: 'matte-black',
    electronicsFinish: 'matte-black',
    potStyle: 'ceramic-charcoal',
  },
  'mid-century': {
    label: 'Mid-Century Modern',
    woodFinish: 'american-walnut',
    fabricFinish: 'cognac-leather',
    metalFinish: 'brushed-brass',
    electronicsFinish: 'walnut-grille',
    potStyle: 'ceramic-white',
  },
  craftsman: {
    label: 'Warm Craftsman',
    woodFinish: 'warm-cherry',
    fabricFinish: 'olive-boucle',
    metalFinish: 'warm-bronze',
    electronicsFinish: 'matte-black',
    potStyle: 'terracotta',
  },
  industrial: {
    label: 'Urban Industrial',
    woodFinish: 'espresso',
    fabricFinish: 'slate-gray',
    metalFinish: 'gunmetal',
    electronicsFinish: 'space-gray',
    potStyle: 'concrete-trough',
  },
  coastal: {
    label: 'Coastal Light',
    woodFinish: 'driftwood',
    fabricFinish: 'warm-linen',
    metalFinish: 'brushed-nickel',
    electronicsFinish: 'matte-white',
    potStyle: 'woven-basket',
  },
  scandinavian: {
    label: 'Scandinavian Minimal',
    woodFinish: 'natural-oak',
    fabricFinish: 'cream-boucle',
    metalFinish: 'white-powdercoat',
    electronicsFinish: 'silver-aluminum',
    potStyle: 'ceramic-white',
  },
}

export const ROOM_STAGING_KINDS = [
  'living',
  'bedroom',
  'dining',
  'office',
  'media',
  'entryway',
  'hallway',
  'kitchen',
  'bathroom',
  'closet',
  'laundry',
  'patio',
  'yard',
  'garage',
  'general',
] as const

export type RoomStagingKind = (typeof ROOM_STAGING_KINDS)[number]

export type BlueprintWallSide = 'north' | 'south' | 'east' | 'west' | 'center' | 'auto'

export type BlueprintFurnishingItemDirective = {
  readonly kind: string
  /** Optional explicit wall anchor (`north`=-Z, `south`=+Z, `west`=-X, `east`=+X, `center`, or `auto`) */
  readonly wall?: BlueprintWallSide
  /** Optional explicit world XZ position in meters (overrides wall placement) */
  readonly position?: readonly [number, number]
  /** Optional elevation in meters (e.g., wall-mounted TV height) */
  readonly yM?: number
  /** Optional explicit yaw rotation in radians */
  readonly rotationRad?: number
  /** Offset along the chosen wall tangent in meters from wall midpoint */
  readonly offsetAlongWallM?: number
  /** Inward distance from the chosen wall face in meters */
  readonly distanceFromWallM?: number
  /** Optional repeat count (e.g., 4 bar stools along a kitchen island or dining chairs) */
  readonly count?: number
  /** Spacing between repeated items in meters (defaults to item width + 0.18m) */
  readonly spacingM?: number
  /** Optional override width/depth in meters (useful for area rugs) */
  readonly widthM?: number
  readonly depthM?: number
  readonly screenDiagonalIn?: number
  readonly channelRole?: ElectronicsChannelRole
  readonly ignoreCollision?: boolean
}

export type BlueprintRoomFurnishingPlan = {
  /** Explicit room classification override from architectural plans / design deck */
  readonly roomKind?: RoomStagingKind
  /**
   * - `'blueprint-only'`: place ONLY `items` specified by the architectural plans
   * - `'blueprint-plus-auto'`: place `items` first, then run room auto-staging in remaining clear space
   * - `'skip'`: leave room un-staged (e.g. built-in cabinetry/millwork/closet shelving only)
   */
  readonly mode?: 'blueprint-only' | 'blueprint-plus-auto' | 'skip'
  /** Preferred anchor wall for the room's primary furniture group (bed, sofa/TV, desk) */
  readonly preferredAnchorWall?: BlueprintWallSide
  /** Explicit bed size override when staging a bedroom */
  readonly bedSize?: 'king' | 'queen' | 'twin' | 'bunk'
  /** Explicit blueprint/design-deck furniture, electronics, or plant placements */
  readonly items?: readonly BlueprintFurnishingItemDirective[]
}

export type FurnishingElectricalDemand = {
  readonly required: boolean
  readonly role: 'tv-media-outlet' | 'workstation-outlet' | 'av-outlet' | 'ceiling-projector-outlet' | 'hardwired-luminaire' | 'appliance-outlet'
  readonly voltage: 120
  readonly poles: 1
  readonly breakerAmps: 15 | 20
  readonly loadVa: number
  readonly recessed?: boolean
  readonly mountHeightM?: number
  readonly fixtureStyle?: 'chandelier' | 'pendant' | 'recessed-can' | 'flush-drum' | 'wall-sconce' | 'track-light' | 'ceiling-fan' | 'exterior-sconce'
  readonly dimmable?: boolean
  readonly label: string
}

export type FurnishingCatalogItem = {
  readonly kind: string
  readonly nodeType: FurnishingNodeKind
  readonly domain: FurnishingDomain
  readonly swapGroup: string
  readonly label: string
  readonly description: string
  readonly csiDivision: string
  readonly widthM: number
  readonly depthM: number
  readonly heightM: number
  readonly defaultElevationM: number
  readonly estUnitPriceUsd: number
  readonly wattageW: number
  readonly isFloorCovering?: boolean
  readonly isWallMounted?: boolean
  readonly isCeilingMounted?: boolean
  readonly isDeskTopItem?: boolean
  readonly isHardwiredLight?: boolean
  readonly fixtureStyle?: FurnishingElectricalDemand['fixtureStyle']
  readonly outdoorOnly?: boolean
  readonly indoorOnly?: boolean
  readonly minFoundationClearanceM?: number
  readonly defaultMountStyle?: ElectronicsMountStyle
  readonly defaultChannelRole?: ElectronicsChannelRole
  readonly defaultScreenDiagonalIn?: number
  readonly defaultSpecies?: string
  readonly defaultPlacement?: PlantPlacement
  readonly defaultPotStyle?: PotStyle
  readonly foliageDeciduous?: boolean
  readonly tags: readonly string[]
}
