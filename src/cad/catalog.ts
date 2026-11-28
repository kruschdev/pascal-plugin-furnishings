/**
 * Complete 75-Model Procedural Furnishings, Electronics & Botanicals CAD Catalog (`src/cad/catalog.ts`).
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

export function buildFurnishingCadByKind(params: UnifiedCadBuildParams): Group {
  const spec = getFurnishingSpec(params.kind)
  const widthM = params.widthM ?? spec?.widthM ?? 0.8
  const depthM = params.depthM ?? spec?.depthM ?? 0.8
  const heightM = params.heightM ?? spec?.heightM ?? 0.8

  if (spec?.nodeType === 'furnishings:plant' || params.kind.startsWith('tree-') || params.kind.startsWith('bush-') || params.kind.startsWith('plant-')) {
    return buildPlantCad({
      kind: params.kind,
      heightM,
      canopyRadiusM: params.canopyRadiusM ?? widthM / 2,
      maturity: params.maturity ?? 'mature',
      season: params.season ?? 'summer',
      potStyle: params.potStyle ?? spec?.defaultPotStyle ?? 'none',
      seed: params.seed ?? 42,
    })
  }

  if (spec?.nodeType === 'furnishings:electronics') {
    return buildElectronicsCad({
      kind: params.kind,
      widthM,
      depthM,
      heightM,
      screenDiagonalIn: params.screenDiagonalIn ?? spec.defaultScreenDiagonalIn,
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
    metalFinish: params.metalFinish ?? 'matte-black',
  })
}

export const FURNISHINGS_CAD_CATALOG: readonly FurnishingCadPart[] = FURNISHINGS_CATALOG.map((spec) => ({
  id: spec.kind,
  label: spec.label,
  domain: spec.domain,
  csiDivision: spec.csiDivision,
  build: () => buildFurnishingCadByKind({ kind: spec.kind }),
}))
