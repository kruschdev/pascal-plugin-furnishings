/**
 * Safe Optional `.glb` Hydration Helper (`src/nodes/glb-hydration.ts`).
 *
 * Allows any `furnishings:item`, `furnishings:electronics`, or `furnishings:plant` node to
 * render its procedural Three.js CAD mesh instantaneously on frame 0, and optionally swap in
 * a verified custom `.glb` mesh if `customGlbUrl` is provided.
 *
 * Security & GPU isolation invariants:
 * - Validates every URL via `isSafeAssetBaseUrl()`.
 * - Bounded LRU cache (`MAX_GLB_CACHE = 48`) with full GPU disposal on eviction or `clearFurnishingsGlbCache()`.
 * - Always clones geometries, materials, and textures via `cloneIsolatedTemplate()`.
 * - Guards async swap via `isAttachedToActiveHierarchy()` so disposed host groups never leak GPU memory.
 */

import {
  Group,
  LoadingManager,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { isSafeAssetBaseUrl } from '../furnishings/catalog'

const MAX_GLB_CACHE = 48
const glbTemplateCache = new Map<string, Promise<Group>>()
let lazyGlbLoader: GLTFLoader | null = null

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
  'envMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
] as const

function getGlbLoader(): GLTFLoader {
  if (!lazyGlbLoader) {
    const manager = new LoadingManager()
    manager.setURLModifier((url) => {
      if (url.startsWith('blob:') || isSafeAssetBaseUrl(url)) return url
      return 'data:,'
    })
    lazyGlbLoader = new GLTFLoader(manager)
  }
  return lazyGlbLoader
}

function disposeMaterial(mat: Material, disposedTextures: Set<Texture>): void {
  const rec = mat as unknown as Record<string, unknown>
  for (const key of MATERIAL_TEXTURE_KEYS) {
    const tex = rec[key] as Texture | null | undefined
    if (tex && typeof tex.dispose === 'function' && !disposedTextures.has(tex)) {
      disposedTextures.add(tex)
      tex.dispose()
    }
  }
  mat.dispose()
}

export function disposeThreeSubtree(root: Object3D): void {
  const disposedMaterials = new Set<Material>()
  const disposedTextures = new Set<Texture>()
  root.traverse((obj) => {
    const candidate = obj as unknown as {
      geometry?: { dispose?: () => void }
      material?: Material | Material[]
    }
    candidate.geometry?.dispose?.()
    if (candidate.material) {
      const mats = Array.isArray(candidate.material) ? candidate.material : [candidate.material]
      for (const m of mats) {
        if (m && !disposedMaterials.has(m)) {
          disposedMaterials.add(m)
          disposeMaterial(m, disposedTextures)
        }
      }
    }
  })
}

function cloneMaterialWithTextures(mat: Material, clonedTextures: Map<Texture, Texture>): Material {
  const cloned = mat.clone()
  const src = mat as unknown as Record<string, unknown>
  const dst = cloned as unknown as Record<string, unknown>
  for (const key of MATERIAL_TEXTURE_KEYS) {
    const tex = src[key] as Texture | null | undefined
    if (tex && typeof tex.clone === 'function') {
      let clonedTex = clonedTextures.get(tex)
      if (!clonedTex) {
        clonedTex = tex.clone()
        clonedTex.needsUpdate = true
        clonedTextures.set(tex, clonedTex)
      }
      dst[key] = clonedTex
    }
  }
  return cloned
}

function cloneIsolatedTemplate(template: Group): Group {
  const clone = template.clone(true)
  const clonedTextures = new Map<Texture, Texture>()
  clone.traverse((obj) => {
    const mesh = obj as Mesh
    if (!mesh.isMesh) return
    if (mesh.geometry) mesh.geometry = mesh.geometry.clone()
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => (m ? cloneMaterialWithTextures(m, clonedTextures) : m))
    } else if (mesh.material) {
      mesh.material = cloneMaterialWithTextures(mesh.material, clonedTextures)
    }
  })
  return clone
}

function isAttachedToActiveHierarchy(obj: Object3D, originalRoot: Object3D): boolean {
  let cur: Object3D | null = obj
  let depth = 0
  while (cur.parent) {
    cur = cur.parent
    depth += 1
  }
  if (depth === 0) return false
  return cur === originalRoot || Boolean((cur as { isScene?: boolean }).isScene)
}

function loadGlbTemplate(url: string): Promise<Group> {
  if (!isSafeAssetBaseUrl(url)) {
    return Promise.reject(new Error(`Unsafe GLB URL rejected: ${url}`))
  }
  const cached = glbTemplateCache.get(url)
  if (cached) {
    glbTemplateCache.delete(url)
    glbTemplateCache.set(url, cached)
    return cached
  }
  if (glbTemplateCache.size >= MAX_GLB_CACHE) {
    const oldestKey = glbTemplateCache.keys().next().value
    if (oldestKey !== undefined) {
      const oldest = glbTemplateCache.get(oldestKey)
      glbTemplateCache.delete(oldestKey)
      if (oldest) void oldest.then(disposeThreeSubtree).catch(() => {})
    }
  }
  const pending = getGlbLoader()
    .loadAsync(url)
    .then((gltf) => {
      const template = new Group()
      template.name = `furnishings-glb:${url}`
      gltf.scene.traverse((obj) => {
        if ((obj as Mesh).isMesh) {
          const mesh = obj as Mesh
          mesh.castShadow = true
          mesh.receiveShadow = true
        }
      })
      template.add(gltf.scene)
      return template
    })
    .catch((err) => {
      glbTemplateCache.delete(url)
      throw err
    })
  glbTemplateCache.set(url, pending)
  return pending
}

/**
 * Clear the in-memory `GLTFLoader` template cache and dispose cached GPU resources.
 */
export function clearFurnishingsGlbCache(): void {
  for (const pending of glbTemplateCache.values()) {
    void pending.then(disposeThreeSubtree).catch(() => {})
  }
  glbTemplateCache.clear()
}

/**
 * Attach procedural geometry inside a child container and optionally swap in a validated
 * `customGlbUrl` once fetched in browser environments.
 */
export function attachProceduralWithOptionalGlb(params: {
  root: Group
  proceduralGroup: Group
  customGlbUrl?: string
  tag: string
}): void {
  const container = new Group()
  container.name = `furnishings-container:${params.tag}`
  container.add(params.proceduralGroup)
  params.root.add(container)

  const url = typeof params.customGlbUrl === 'string' ? params.customGlbUrl.trim() : ''
  if (
    !url ||
    !isSafeAssetBaseUrl(url) ||
    typeof window === 'undefined' ||
    typeof fetch !== 'function'
  ) {
    return
  }

  void loadGlbTemplate(url)
    .then((template) => {
      if (!isAttachedToActiveHierarchy(container, params.root) || params.proceduralGroup.parent !== container) {
        return
      }
      const clone = cloneIsolatedTemplate(template)
      clone.name = `furnishings-custom-glb:${params.tag}`
      container.remove(params.proceduralGroup)
      disposeThreeSubtree(params.proceduralGroup)
      container.add(clone)
    })
    .catch(() => {
      // Keep procedural CAD mesh gracefully if custom GLB URL is offline or invalid
    })
}
