/**
 * Complete 86-Model Procedural Furnishings, Lighting, Architectural Grates, Electronics & Botanicals CAD Catalog (`src/cad/catalog.ts`).
 * Editor-free & React-free: powers both live Pascal 3D rendering and `bun run export:cad` (.glb).
 */

import type { Group } from 'three'
import { FURNISHINGS_CATALOG, getFurnishingSpec } from '../furnishings/catalog'
import type {
  ElectronicsFinish,
  ElectronicsMountStyle,
  FabricFinish,
  FurnishingDomain,
  MetalFinish,
  PlantMaturity,
  PlantSeason,
  PotStyle,
  ScreenState,
  WoodFinish,
} from '../furnishings/types'
import { buildElectronicsCad } from './electronics-geometry'
import { buildFurnitureCad } from './furniture-geometry'
import { buildPlantCad } from './plants-geometry'

export type FurnishingCadPart = {
  readonly id: string
  readonly label: string
  readonly domain: FurnishingDomain
  readonly csiDivision: string
  readonly build: () => Group
}

export type UnifiedCadBuildParams = {
  readonly kind: string
  readonly widthM?: number
  readonly depthM?: number
  readonly heightM?: number
  readonly woodFinish?: WoodFinish
  readonly fabricFinish?: FabricFinish
  readonly metalFinish?: MetalFinish
  readonly electronicsFinish?: ElectronicsFinish
  readonly screenDiagonalIn?: number
  readonly mountStyle?: ElectronicsMountStyle
  readonly screenState?: ScreenState
  readonly maturity?: PlantMaturity
  readonly season?: PlantSeason
  readonly potStyle?: PotStyle
  readonly canopyRadiusM?: number
  readonly seed?: number
}

function posNum(value: number | undefined, fallback: number, min = 0.01, max = 50): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(min, raw))
}

export function buildFurnishingCadByKind(params: UnifiedCadBuildParams): Group {
  const spec = getFurnishingSpec(params.kind)
  const widthM = posNum(params.widthM, spec?.widthM ?? 0.8, 0.05, 25)
  const depthM = posNum(params.depthM, spec?.depthM ?? 0.8, 0.02, 25)
  const heightM = posNum(params.heightM, spec?.heightM ?? 0.8, 0.01, 30)

  if (spec?.nodeType === 'furnishings:plant' || params.kind.startsWith('tree-') || params.kind.startsWith('bush-') || params.kind.startsWith('plant-')) {
    return buildPlantCad({
      kind: params.kind,
      heightM: posNum(params.heightM, spec?.heightM ?? heightM, 0.15, 25),
      canopyRadiusM: posNum(params.canopyRadiusM, widthM / 2, 0.1, 15),
      maturity: params.maturity ?? 'mature',
      season: params.season ?? 'summer',
      potStyle: params.potStyle ?? spec?.defaultPotStyle ?? 'none',
      seed: typeof params.seed === 'number' && Number.isFinite(params.seed) ? Math.max(1, Math.min(999999, Math.round(params.seed))) : 42,
    })
  }

  if (spec?.nodeType === 'furnishings:electronics') {
    const rawDiag = params.screenDiagonalIn ?? spec.defaultScreenDiagonalIn
    const screenDiagonalIn =
      typeof rawDiag === 'number' && Number.isFinite(rawDiag) ? Math.min(150, Math.max(13, rawDiag)) : undefined
    return buildElectronicsCad({
      kind: params.kind,
      widthM,
      depthM,
      heightM,
      screenDiagonalIn,
      mountStyle: params.mountStyle ?? spec.defaultMountStyle,
      finish: params.electronicsFinish ?? 'matte-black',
      screenState: params.screenState ?? 'ambient',
    })
  }

  return buildFurnitureCad({
    kind: params.kind,
    widthM,
    depthM,
    heightM,
    woodFinish: params.woodFinish ?? 'natural-oak',
    fabricFinish: params.fabricFinish ?? 'warm-linen',
    metalFinish: params.metalFinish ?? (params.kind === 'vent-grate-floor-brass' ? 'brushed-brass' : 'matte-black'),
  })
}

export const FURNISHINGS_CAD_CATALOG: readonly FurnishingCadPart[] = FURNISHINGS_CATALOG.map((spec) => ({
  id: spec.kind,
  label: spec.label,
  domain: spec.domain,
  csiDivision: spec.csiDivision,
  build: () => buildFurnishingCadByKind({ kind: spec.kind }),
}))
