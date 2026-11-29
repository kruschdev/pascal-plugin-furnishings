/**
 * Fresh per-build PBR material factory for clean-room MIT 3D Furnishings, Electronics & Botanicals CAD.
 * Editor-free and React-free: zero React, `@pascal-app/*`, or `next` imports.
 *
 * IMPORTANT: Always call `createFurnishingsMaterialPool()` fresh per build call.
 * NEVER cache global singleton materials so Pascal `<GeometrySystem>` disposal never corrupts sibling meshes.
 */

import {
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  MeshStandardMaterial,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three'
import {
  ELECTRONICS_FINISH_HEX,
  type ElectronicsFinish,
  FABRIC_FINISH_HEX,
  type FabricFinish,
  METAL_FINISH_HEX,
  type MetalFinish,
  POT_STYLE_HEX,
  type PotStyle,
  type ScreenState,
  WOOD_FINISH_HEX,
  type WoodFinish,
} from '../furnishings/types'

export type FurnishingTexturePattern =
  | 'wood-grain'
  | 'fabric-weave'
  | 'rug-pattern'
  | 'bark'
  | 'acoustic-grille'
  | 'screen-ambient'
  | 'screen-cinema'
  | 'screen-code'
  | 'ceramic-speckle'

export type FurnishingsMaterialPool = {
  readonly make: (params: {
    color: string | number
    roughness?: number
    metalness?: number
    opacity?: number
    depthWrite?: boolean
    doubleSided?: boolean
    emissive?: string | number
    emissiveIntensity?: number
    pattern?: FurnishingTexturePattern
  }) => MeshStandardMaterial
  readonly wood: (finish?: WoodFinish) => MeshStandardMaterial
  readonly fabric: (finish?: FabricFinish) => MeshStandardMaterial
  readonly metal: (finish?: MetalFinish) => MeshStandardMaterial
  readonly electronics: (finish?: ElectronicsFinish) => MeshStandardMaterial
  readonly screen: (state?: ScreenState) => MeshStandardMaterial
  readonly acousticGrille: (tintHex?: string) => MeshStandardMaterial
  readonly pot: (style?: PotStyle) => MeshStandardMaterial
  readonly bark: (tintHex?: string) => MeshStandardMaterial
  readonly foliage: (hex: string, roughness?: number) => MeshStandardMaterial
  readonly glass: (tintHex?: string, opacity?: number) => MeshStandardMaterial
}

function buildPatternTexture(pattern: FurnishingTexturePattern, baseHex: string | number): DataTexture {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  const base = new Color(baseHex)
  const r0 = Math.round(base.r * 255)
  const g0 = Math.round(base.g * 255)
  const b0 = Math.round(base.b * 255)

  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    const idx = (y * size + x) * 4
    data[idx] = Math.max(0, Math.min(255, Math.round(r)))
    data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)))
    data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)))
    data[idx + 3] = 255
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (pattern === 'wood-grain') {
        const wave = Math.sin(y * 0.42 + Math.sin(x * 0.14) * 1.8) * 12 + Math.sin(y * 1.1) * 5
        setPx(x, y, r0 + wave, g0 + wave * 0.85, b0 + wave * 0.65)
      } else if (pattern === 'fabric-weave') {
        const warp = ((x + y) % 4 === 0 ? 7 : -4) + ((x % 2 === 0 && y % 2 === 1) ? 5 : -3)
        setPx(x, y, r0 + warp, g0 + warp, b0 + warp)
      } else if (pattern === 'rug-pattern') {
        const border = x < 5 || x >= size - 5 || y < 5 || y >= size - 5
        const diamond = Math.abs(((x % 16) - 8)) + Math.abs(((y % 16) - 8)) <= 3
        const delta = border ? -26 : diamond ? 20 : ((x + y) % 2 === 0 ? 4 : -4)
        setPx(x, y, r0 + delta, g0 + delta, b0 + delta)
      } else if (pattern === 'bark') {
        const furrow = Math.sin(x * 0.9 + Math.sin(y * 0.25) * 1.5) * 18 + ((x * 13 + y * 7) % 11) - 5
        setPx(x, y, r0 + furrow, g0 + furrow * 0.85, b0 + furrow * 0.7)
      } else if (pattern === 'acoustic-grille') {
        const hole = x % 4 === 1 && y % 4 === 1
        const d = hole ? -24 : 6
        setPx(x, y, r0 + d, g0 + d, b0 + d)
      } else if (pattern === 'ceramic-speckle') {
        const speck = (x * 37 + y * 17) % 29 === 0 ? -18 : (x * 19 + y * 31) % 23 === 0 ? 12 : 0
        setPx(x, y, r0 + speck, g0 + speck, b0 + speck)
      } else if (pattern === 'screen-ambient') {
        // Warm sunset architectural gradient
        const ty = y / size
        const tx = x / size
        const rr = 28 + 150 * Math.pow(1 - ty, 1.3) + 35 * Math.sin(tx * Math.PI)
        const gg = 42 + 92 * (1 - Math.abs(ty - 0.45) * 1.7)
        const bb = 88 + 115 * ty
        setPx(x, y, rr, gg, bb)
      } else if (pattern === 'screen-cinema') {
        // Deep cinematic blue-gold twilight scene
        const ty = y / size
        const letterbox = y < 6 || y >= size - 6
        if (letterbox) {
          setPx(x, y, 8, 9, 12)
        } else {
          const glow = Math.exp(-((x - 32) ** 2 + (y - 30) ** 2) / 260)
          setPx(x, y, 22 + glow * 190, 32 + glow * 145, 58 + (1 - ty) * 90)
        }
      } else if (pattern === 'screen-code') {
        // Dark IDE theme with syntax-colored code bars
        const isSidebar = x < 12
        if (isSidebar) {
          setPx(x, y, 22, 26, 36)
        } else if (y % 5 === 2 && x > 15 && x < 24 + ((y * 17) % 34)) {
          const accent = y % 15 === 2 ? [56, 189, 248] : y % 10 === 2 ? [167, 139, 250] : [74, 222, 128]
          setPx(x, y, accent[0]!, accent[1]!, accent[2]!)
        } else {
          setPx(x, y, 16, 20, 29)
        }
      }
    }
  }

  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType)
  tex.colorSpace = SRGBColorSpace
  tex.wrapS = RepeatWrapping
  tex.wrapT = RepeatWrapping
  tex.minFilter = LinearFilter
  tex.magFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

export function createFurnishingsMaterialPool(): FurnishingsMaterialPool {
  const cache = new Map<string, MeshStandardMaterial>()

  const make: FurnishingsMaterialPool['make'] = (params) => {
    const opacity = params.opacity ?? 1
    const transparent = opacity < 1
    const depthWrite = params.depthWrite ?? !transparent
    const key = JSON.stringify([
      params.color,
      params.roughness ?? 0.65,
      params.metalness ?? 0.05,
      opacity,
      depthWrite,
      Boolean(params.doubleSided),
      params.emissive ?? null,
      params.emissive !== undefined ? (params.emissiveIntensity ?? 0.35) : null,
      params.pattern ?? null,
    ])
    const cached = cache.get(key)
    if (cached) return cached

    const map = params.pattern ? buildPatternTexture(params.pattern, params.color) : undefined
    const mat = new MeshStandardMaterial({
      color: params.pattern?.startsWith('screen-') ? '#ffffff' : params.color,
      ...(map ? { map } : {}),
      roughness: params.roughness ?? 0.65,
      metalness: params.metalness ?? 0.05,
      transparent,
      opacity,
      depthWrite,
      ...(params.doubleSided ? { side: DoubleSide } : {}),
      ...(params.emissive !== undefined
        ? {
            emissive: new Color(params.emissive),
            emissiveIntensity: params.emissiveIntensity ?? 0.35,
          }
        : {}),
    })
    cache.set(key, mat)
    return mat
  }

  return {
    make,
    wood: (finish = 'natural-oak') =>
      make({
        color: WOOD_FINISH_HEX[finish] ?? WOOD_FINISH_HEX['natural-oak'],
        roughness: finish === 'matte-black' ? 0.58 : 0.52,
        metalness: 0.04,
        pattern: 'wood-grain',
      }),
    fabric: (finish = 'warm-linen') =>
      make({
        color: FABRIC_FINISH_HEX[finish] ?? FABRIC_FINISH_HEX['warm-linen'],
        roughness: finish === 'cognac-leather' ? 0.42 : 0.88,
        metalness: 0.02,
        pattern: 'fabric-weave',
      }),
    metal: (finish = 'matte-black') =>
      make({
        color: METAL_FINISH_HEX[finish] ?? METAL_FINISH_HEX['matte-black'],
        roughness: finish === 'chrome' ? 0.16 : finish === 'brushed-brass' || finish === 'brushed-nickel' ? 0.3 : 0.46,
        metalness: finish === 'white-powdercoat' ? 0.25 : 0.82,
      }),
    electronics: (finish = 'matte-black') =>
      make({
        color: ELECTRONICS_FINISH_HEX[finish] ?? ELECTRONICS_FINISH_HEX['matte-black'],
        roughness: finish === 'silver-aluminum' ? 0.28 : 0.44,
        metalness: finish === 'walnut-grille' ? 0.08 : 0.65,
        ...(finish === 'walnut-grille' ? { pattern: 'wood-grain' as const } : {}),
      }),
    screen: (state = 'ambient') => {
      if (state === 'off') {
        return make({ color: '#111418', roughness: 0.12, metalness: 0.25 })
      }
      const pattern =
        state === 'cinema' ? 'screen-cinema' : state === 'code' ? 'screen-code' : 'screen-ambient'
      return make({
        color: '#ffffff',
        roughness: 0.18,
        metalness: 0.1,
        emissive: state === 'code' ? '#1e3a5f' : '#2a2238',
        emissiveIntensity: 0.28,
        pattern,
      })
    },
    acousticGrille: (tintHex = '#23262b') =>
      make({
        color: tintHex,
        roughness: 0.82,
        metalness: 0.15,
        pattern: 'acoustic-grille',
      }),
    pot: (style = 'ceramic-white') =>
      make({
        color: POT_STYLE_HEX[style] ?? POT_STYLE_HEX['ceramic-white'],
        roughness: style === 'terracotta' || style === 'concrete-trough' ? 0.85 : style === 'woven-basket' ? 0.9 : 0.35,
        metalness: 0.04,
        pattern: style === 'woven-basket' ? 'fabric-weave' : style === 'cedar-box' ? 'wood-grain' : 'ceramic-speckle',
      }),
    bark: (tintHex = '#5d4635') =>
      make({
        color: tintHex,
        roughness: 0.92,
        metalness: 0.02,
        pattern: 'bark',
      }),
    foliage: (hex: string, roughness = 0.78) =>
      make({
        color: hex,
        roughness,
        metalness: 0.02,
        doubleSided: true,
      }),
    glass: (tintHex = '#cce4f6', opacity = 0.34) =>
      make({
        color: tintHex,
        roughness: 0.08,
        metalness: 0.18,
        opacity,
        depthWrite: opacity >= 1,
      }),
  }
}
