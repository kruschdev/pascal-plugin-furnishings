/**
 * Pure Headless Agent Operations (`@kruschdev/pascal-plugin-furnishings/agent-operations`).
 * Runs identically in Pascal's MCP server, detached scene runtime, or live editor tab
 * in a single undo step (`DECISIONS.md` E-016 & E-018).
 * Zero React, Three.js, viewer, or editor imports.
 */

import type { AnyNode } from '@pascal-app/core'
import type { AgentContext, AgentOperations, SceneNodes } from '@pascal-app/core/agent-operations'
import { refuse } from '@pascal-app/core/agent-tools'
import { type FurnishingAuditResult, auditSceneFurnishings } from './furnishings/audit'
import { type FurnishingsAutoPopulateOptions, planFurnishingsAutoPopulate } from './furnishings/autopopulate'
import {
  buildFurnishingElectricalDemand,
  deriveDisplayDimensionsM,
  getFurnishingSpec,
  isSafeAssetBaseUrl,
  searchFurnishingsCatalog,
} from './furnishings/catalog'
import {
  type FurnishingsBomResult,
  type FurnishingsSchedule,
  buildFurnishingsBom,
  buildFurnishingsSchedule,
  formatFurnishingsBomCsv,
  formatFurnishingsScheduleCsv,
} from './furnishings/schedule'
import {
  type RoomRenderPromptResult,
  type RoomWallElevationProjectionResult,
  type StagingDirectionCandidate,
  type StagingDirectionsDiversityResult,
  compileRoomRenderPrompt,
  evaluateStagingDirectionsDiversity,
  projectRoomWallElevations,
} from './furnishings/spatial-grounding'
import {
  type BudgetTier,
  type FurnishingDomain,
  type PlantSeason,
  STYLE_PRESET_PALETTES,
  type SceneNodeLike,
  type StylePreset,
  type Vec2,
  round3,
} from './furnishings/types'

function asRecord(nodes: SceneNodes): Readonly<Record<string, SceneNodeLike>> {
  return nodes as unknown as Readonly<Record<string, SceneNodeLike>>
}

function isPlainInputRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isValidLevelNode(nodes: SceneNodes, id: unknown): id is string {
  if (typeof id !== 'string' || !id) return false
  if (!Object.hasOwn(nodes, id)) return false
  const node = asRecord(nodes)[id]
  return Boolean(node && typeof node === 'object' && node.type === 'level')
}

function resolveLevelId(nodes: SceneNodes, requested: unknown, ctx?: AgentContext): string | null {
  if (requested !== undefined) {
    if (typeof requested !== 'string') return null
    const trimmed = requested.trim()
    if (!trimmed) return null
    return isValidLevelNode(nodes, trimmed) ? trimmed : null
  }
  if (ctx?.activeLevelId && isValidLevelNode(nodes, ctx.activeLevelId)) {
    return ctx.activeLevelId
  }
  for (const n of Object.values(nodes)) {
    if (
      n &&
      typeof n === 'object' &&
      (n as { type?: string }).type === 'level' &&
      typeof (n as { id?: unknown }).id === 'string'
    ) {
      return (n as { id: string }).id
    }
  }
  return null
}

function deterministicId(prefix: string, nodes: SceneNodes): string {
  let idx = 1
  while (Object.hasOwn(nodes, `${prefix}_${idx}`)) idx += 1
  return `${prefix}_${idx}`
}

function sanitizeCustomGlb(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  if (!isSafeAssetBaseUrl(trimmed)) {
    refuse('unsafe_glb_url', `customGlbUrl "${trimmed}" failed safety validation.`)
  }
  return trimmed
}

function finiteCoord(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? round3(value) : round3(fallback)
}

function boundedDim(value: unknown, fallback: number, min: number, max: number): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return round3(Math.min(max, Math.max(min, raw)))
}

function boundedQty(value: unknown, max: number): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 1
  return Math.min(max, Math.max(1, raw))
}

function nonNegNum(value: unknown, fallback: number, max = Number.POSITIVE_INFINITY): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(0, raw))
}

export type FurnishingsOpChanges = {
  create?: Array<{ node: AnyNode; parentId: string }>
  update?: Array<{ id: string; patch: Record<string, unknown> }>
  delete?: string[]
}

export const furnishingsAgentOperations = {
  furnishings_autopopulate: (
    nodes: SceneNodes,
    input: FurnishingsAutoPopulateOptions,
    ctx: AgentContext,
  ): {
    result: {
      summary: string
      counts: ReturnType<typeof planFurnishingsAutoPopulate>['counts']
      audit: FurnishingAuditResult
    }
    changes: FurnishingsOpChanges
  } => {
    if (input !== undefined && !isPlainInputRecord(input)) {
      refuse('invalid_input', 'furnishings_autopopulate input must be an object.')
    }
    const safeInput = (input ?? {}) as FurnishingsAutoPopulateOptions
    const hasExplicitLevel = safeInput.levelId !== undefined
    const levelId = hasExplicitLevel ? resolveLevelId(nodes, safeInput.levelId, ctx) : null
    if (hasExplicitLevel && !levelId) {
      refuse('level_not_found', `Level "${String(safeInput.levelId)}" was not found in the scene.`)
    }
    const plan = planFurnishingsAutoPopulate(asRecord(nodes), {
      ...safeInput,
      ...(levelId ? { levelId } : {}),
    })
    if (
      plan.create.length === 0 &&
      plan.counts.roomsPreserved === 0 &&
      plan.summary === 'No building level found in scene to stage furnishings.'
    ) {
      refuse('level_not_found', 'No building level found in scene to stage furnishings.')
    }

    const preview: Record<string, SceneNodeLike> = { ...asRecord(nodes) }
    for (const delId of plan.deleteIds) delete preview[delId]
    for (const item of plan.create) {
      const n = item.node as SceneNodeLike
      preview[n.id] = n
    }
    const audit = auditSceneFurnishings(preview)

    return {
      result: {
        summary: plan.summary,
        counts: plan.counts,
        audit,
      },
      changes: {
        delete: [...plan.deleteIds],
        create: plan.create.map((c) => ({ node: c.node as unknown as AnyNode, parentId: c.parentId })),
      },
    }
  },

  furnishings_search_catalog: (
    _nodes: SceneNodes,
    input: {
      query?: string
      domain?: FurnishingDomain
      outdoorOnly?: boolean
      indoorOnly?: boolean
      limit?: number
    },
    _ctx?: AgentContext,
  ) => {
    const items = searchFurnishingsCatalog({
      query: input.query,
      domain: input.domain,
      outdoorOnly: input.outdoorOnly,
      indoorOnly: input.indoorOnly,
      limit: input.limit,
    })
    return {
      result: {
        count: items.length,
        items: items.map((it) => ({
          kind: it.kind,
          nodeType: it.nodeType,
          domain: it.domain,
          label: it.label,
          csiDivision: it.csiDivision,
          dimensionsM: [it.widthM, it.depthM, it.heightM],
          estUnitPriceUsd: it.estUnitPriceUsd,
          wattageW: it.wattageW,
          species: it.defaultSpecies,
        })),
      },
    }
  },

  furnishings_place_item: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    ctx: AgentContext,
  ): {
    result: { nodeId: string; itemKind: string; name: string; roomName: string; levelId: string }
    changes: FurnishingsOpChanges
  } => {
    const levelId = resolveLevelId(nodes, input.levelId as string | undefined, ctx)
    if (!levelId) refuse('level_not_found', 'No building level found in scene to place furniture item.')
    const itemKind = String(input.itemKind ?? 'sofa-3seat')
    const spec = getFurnishingSpec(itemKind)
    if (!spec || spec.nodeType !== 'furnishings:item') {
      refuse(
        'invalid_item_kind',
        `Item kind "${itemKind}" is not a valid furniture/decor/patio item. Use furnishings_place_electronics for TVs/speakers/computers or furnishings_place_plant for trees/bushes/plants.`,
      )
    }
    const hasExplicitStyle =
      typeof input.stylePreset === 'string' && Object.hasOwn(STYLE_PRESET_PALETTES, input.stylePreset)
    const stylePreset = (hasExplicitStyle ? String(input.stylePreset) : 'mid-century') as StylePreset
    const palette = STYLE_PRESET_PALETTES[stylePreset]
    const defaultMetalFinish =
      spec.kind === 'vent-grate-floor-brass' && !hasExplicitStyle ? 'brushed-brass' : palette.metalFinish
    const customGlbUrl = sanitizeCustomGlb(input.customGlbUrl)
    const id = deterministicId('frnitm', nodes)
    const roomName = String(input.roomName ?? 'Living Room')
    const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : spec.label
    const pos = Array.isArray(input.position) ? input.position : [0, spec.defaultElevationM, 0]

    const posX = finiteCoord(pos[0], 0)
    const posY = finiteCoord(pos[1], spec.defaultElevationM)
    const posZ = finiteCoord(pos[2], 0)
    const qty = boundedQty(input.quantity, 200)
    const electricalDemand = buildFurnishingElectricalDemand(spec, {
      wattageW: Math.max(0, spec.wattageW) * qty,
      elevationM: posY,
    })

    const node = {
      object: 'node',
      id,
      type: 'furnishings:item',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      itemKind: spec.kind,
      position: [posX, posY, posZ],
      rotation: finiteCoord(input.rotation, 0),
      roomName,
      stylePreset,
      woodFinish: input.woodFinish ?? palette.woodFinish,
      fabricFinish: input.fabricFinish ?? palette.fabricFinish,
      metalFinish: input.metalFinish ?? defaultMetalFinish,
      widthM: boundedDim(input.widthM, spec.widthM, 0.15, 10),
      depthM: boundedDim(input.depthM, spec.depthM, 0.03, 10),
      heightM: boundedDim(input.heightM, spec.heightM, 0.01, 6),
      quantity: qty,
      ...(electricalDemand ? { electricalDemand } : {}),
      ...(typeof input.unitPriceOverrideUsd === 'number' &&
      Number.isFinite(input.unitPriceOverrideUsd) &&
      input.unitPriceOverrideUsd >= 0
        ? { unitPriceOverrideUsd: input.unitPriceOverrideUsd }
        : {}),
      ...(typeof input.customSku === 'string' && input.customSku.trim() ? { customSku: input.customSku.trim() } : {}),
      ...(typeof input.customBrand === 'string' && input.customBrand.trim() ? { customBrand: input.customBrand.trim() } : {}),
      ...(customGlbUrl ? { customGlbUrl } : {}),
      notes: typeof input.notes === 'string' ? input.notes : '',
    } as unknown as AnyNode

    return {
      result: { nodeId: id, itemKind: spec.kind, name, roomName, levelId },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  furnishings_place_electronics: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    ctx: AgentContext,
  ): {
    result: { nodeId: string; itemKind: string; name: string; wattageW: number; roomName: string; levelId: string }
    changes: FurnishingsOpChanges
  } => {
    const levelId = resolveLevelId(nodes, input.levelId as string | undefined, ctx)
    if (!levelId) refuse('level_not_found', 'No building level found in scene to place electronics.')
    const itemKind = String(input.itemKind ?? 'tv-oled-wall')
    const spec = getFurnishingSpec(itemKind)
    if (!spec || spec.nodeType !== 'furnishings:electronics') {
      refuse('invalid_electronics_kind', `"${itemKind}" is not a valid electronics/AV/computer kind.`)
    }
    const customGlbUrl = sanitizeCustomGlb(input.customGlbUrl)
    const id = deterministicId('frnav', nodes)
    const roomName = String(input.roomName ?? 'Living Room')
    const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : spec.label
    const pos = Array.isArray(input.position) ? input.position : [0, spec.defaultElevationM, 0]
    const wattageW = nonNegNum(input.wattageW, spec.wattageW, 4000)
    const qty = boundedQty(input.quantity, 100)

    const posX = finiteCoord(pos[0], 0)
    const posY = finiteCoord(pos[1], spec.defaultElevationM)
    const posZ = finiteCoord(pos[2], 0)
    const electricalDemand = buildFurnishingElectricalDemand(spec, {
      wattageW: wattageW * qty,
      elevationM: posY,
    })

    const rawScreenDiag =
      typeof input.screenDiagonalIn === 'number' && Number.isFinite(input.screenDiagonalIn)
        ? Math.min(150, Math.max(13, input.screenDiagonalIn))
        : spec.defaultScreenDiagonalIn
    const derivedDims = deriveDisplayDimensionsM(spec.kind, rawScreenDiag)
    const resolvedScreenDiag = derivedDims ? rawScreenDiag : undefined
    const defaultW = derivedDims?.widthM ?? spec.widthM
    const defaultH = derivedDims?.heightM ?? spec.heightM

    const node = {
      object: 'node',
      id,
      type: 'furnishings:electronics',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      itemKind: spec.kind,
      position: [posX, posY, posZ],
      rotation: finiteCoord(input.rotation, 0),
      roomName,
      ...(resolvedScreenDiag !== undefined ? { screenDiagonalIn: resolvedScreenDiag } : {}),
      mountStyle: input.mountStyle ?? spec.defaultMountStyle ?? 'stand',
      finish: input.finish ?? 'matte-black',
      widthM: boundedDim(input.widthM, defaultW, 0.12, 5),
      depthM: boundedDim(input.depthM, spec.depthM, 0.03, 2),
      heightM: boundedDim(input.heightM, defaultH, 0.05, 3),
      wattageW,
      channelRole: input.channelRole ?? spec.defaultChannelRole ?? 'aux',
      screenState: input.screenState ?? 'ambient',
      quantity: qty,
      ...(electricalDemand ? { electricalDemand } : {}),
      ...(typeof input.unitPriceOverrideUsd === 'number' &&
      Number.isFinite(input.unitPriceOverrideUsd) &&
      input.unitPriceOverrideUsd >= 0
        ? { unitPriceOverrideUsd: input.unitPriceOverrideUsd }
        : {}),
      ...(typeof input.customSku === 'string' && input.customSku.trim() ? { customSku: input.customSku.trim() } : {}),
      ...(typeof input.customBrand === 'string' && input.customBrand.trim() ? { customBrand: input.customBrand.trim() } : {}),
      ...(customGlbUrl ? { customGlbUrl } : {}),
      notes: typeof input.notes === 'string' ? input.notes : '',
    } as unknown as AnyNode

    return {
      result: { nodeId: id, itemKind: spec.kind, name, wattageW, roomName, levelId },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  furnishings_place_plant: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    ctx: AgentContext,
  ): {
    result: { nodeId: string; plantKind: string; name: string; species: string; zoneName: string; levelId: string }
    changes: FurnishingsOpChanges
  } => {
    const levelId = resolveLevelId(nodes, input.levelId as string | undefined, ctx)
    if (!levelId) refuse('level_not_found', 'No building level found in scene to place plant/tree.')
    const plantKind = String(input.plantKind ?? 'tree-oak-deciduous')
    const spec = getFurnishingSpec(plantKind)
    if (!spec || spec.nodeType !== 'furnishings:plant') {
      refuse('invalid_plant_kind', `"${plantKind}" is not a valid tree, bush, hedge, or houseplant kind.`)
    }
    const customGlbUrl = sanitizeCustomGlb(input.customGlbUrl)
    const id = deterministicId('frnplt', nodes)
    const zoneName = String(input.zoneName ?? (spec.indoorOnly ? 'Living Room' : 'Yard'))
    const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : spec.label
    const species =
      typeof input.species === 'string' && input.species.trim()
        ? input.species.trim()
        : (spec.defaultSpecies ?? spec.label)
    const pos = Array.isArray(input.position) ? input.position : [0, spec.defaultElevationM, 0]
    const qty = boundedQty(input.quantity, 200)
    const seed =
      typeof input.seed === 'number' && Number.isFinite(input.seed)
        ? Math.min(999999, Math.max(1, Math.round(input.seed)))
        : 42

    const node = {
      object: 'node',
      id,
      type: 'furnishings:plant',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      plantKind: spec.kind,
      position: [finiteCoord(pos[0], 0), finiteCoord(pos[1], spec.defaultElevationM), finiteCoord(pos[2], 0)],
      rotation: finiteCoord(input.rotation, 0),
      zoneName,
      placement: input.placement ?? spec.defaultPlacement ?? 'in-ground',
      species,
      maturity: input.maturity ?? 'mature',
      season: input.season ?? 'summer',
      potStyle: input.potStyle ?? spec.defaultPotStyle ?? 'none',
      heightM: boundedDim(input.heightM, spec.heightM, 0.2, 25),
      canopyRadiusM: boundedDim(input.canopyRadiusM, spec.widthM / 2, 0.12, 12),
      seed,
      quantity: qty,
      ...(typeof input.unitPriceOverrideUsd === 'number' &&
      Number.isFinite(input.unitPriceOverrideUsd) &&
      input.unitPriceOverrideUsd >= 0
        ? { unitPriceOverrideUsd: input.unitPriceOverrideUsd }
        : {}),
      ...(typeof input.customSku === 'string' && input.customSku.trim() ? { customSku: input.customSku.trim() } : {}),
      ...(typeof input.customBrand === 'string' && input.customBrand.trim() ? { customBrand: input.customBrand.trim() } : {}),
      ...(customGlbUrl ? { customGlbUrl } : {}),
      notes: typeof input.notes === 'string' ? input.notes : '',
    } as unknown as AnyNode

    return {
      result: { nodeId: id, plantKind: spec.kind, name, species, zoneName, levelId },
      changes: { create: [{ node, parentId: levelId }] },
    }
  },

  furnishings_swap_item: (
    nodes: SceneNodes,
    input: Record<string, unknown>,
    _ctx?: AgentContext,
  ): {
    result: { nodeId: string; nodeType: string; updatedFields: string[] }
    changes: FurnishingsOpChanges
  } => {
    const nodeId = String(input.nodeId ?? '')
    const existing = Object.hasOwn(nodes, nodeId) ? asRecord(nodes)[nodeId] : undefined
    if (!existing) {
      refuse('node_not_found', `Node "${nodeId}" was not found in the scene.`)
    }
    if (
      existing.type !== 'furnishings:item' &&
      existing.type !== 'furnishings:electronics' &&
      existing.type !== 'furnishings:plant'
    ) {
      refuse('unsupported_node_type', `Node "${nodeId}" (${existing.type}) is not a furnishings node.`)
    }

    const patch: Record<string, unknown> = {}
    const suppliedGlbUrl = sanitizeCustomGlb(input.customGlbUrl)
    const suppliedSku = typeof input.customSku === 'string' && input.customSku.trim() ? input.customSku.trim() : undefined
    const suppliedBrand = typeof input.customBrand === 'string' && input.customBrand.trim() ? input.customBrand.trim() : undefined
    const existingPosY =
      Array.isArray(existing.position) && typeof existing.position[1] === 'number' && Number.isFinite(existing.position[1])
        ? existing.position[1]
        : undefined
    const maxQty = existing.type === 'furnishings:electronics' ? 100 : 200
    const hasExplicitQty = typeof input.quantity === 'number' && Number.isFinite(input.quantity)
    const effectiveQty = hasExplicitQty ? boundedQty(input.quantity, maxQty) : boundedQty(existing.quantity, maxQty)
    if (hasExplicitQty) {
      patch.quantity = effectiveQty
    }
    const hasExplicitWattage = typeof input.wattageW === 'number' && Number.isFinite(input.wattageW)
    const isKindSwap = typeof input.newKind === 'string' && Boolean(input.newKind.trim())

    if (isKindSwap) {
      const targetSpec = getFurnishingSpec(String(input.newKind).trim())
      if (!targetSpec || targetSpec.nodeType !== existing.type) {
        refuse(
          'incompatible_swap_kind',
          `Cannot swap ${existing.type} to "${input.newKind}": incompatible or unknown catalog kind.`,
        )
      }
      const oldSpec = getFurnishingSpec(String(existing.itemKind ?? existing.plantKind ?? ''))
      const surfaceOf = (
        s: { isCeilingMounted?: boolean; isWallMounted?: boolean; isDeskTopItem?: boolean; isFloorCovering?: boolean } | undefined,
      ): string =>
        s?.isCeilingMounted
          ? 'ceiling'
          : s?.isWallMounted
            ? 'wall'
            : s?.isDeskTopItem
              ? 'desk'
              : s?.isFloorCovering
                ? 'floor-covering'
                : 'floor'
      const surfaceChanged =
        oldSpec !== undefined &&
        (surfaceOf(oldSpec) !== surfaceOf(targetSpec) ||
          (oldSpec.defaultElevationM !== targetSpec.defaultElevationM &&
            existingPosY !== undefined &&
            Math.abs(existingPosY - oldSpec.defaultElevationM) < 0.02))
      if (surfaceChanged && Array.isArray(existing.position)) {
        patch.position = [
          finiteCoord(existing.position[0], 0),
          round3(targetSpec.defaultElevationM),
          finiteCoord(existing.position[2], 0),
        ]
      }
      patch.name = targetSpec.label
      // Clear stale price override & custom asset/brand/SKU overrides on kind swap unless explicitly supplied
      patch.unitPriceOverrideUsd =
        typeof input.unitPriceOverrideUsd === 'number' &&
        Number.isFinite(input.unitPriceOverrideUsd) &&
        input.unitPriceOverrideUsd >= 0
          ? input.unitPriceOverrideUsd
          : undefined
      patch.customGlbUrl = suppliedGlbUrl ?? undefined
      patch.customSku = suppliedSku ?? undefined
      patch.customBrand = suppliedBrand ?? undefined

      if (existing.type === 'furnishings:plant') {
        patch.plantKind = targetSpec.kind
        patch.species = targetSpec.defaultSpecies ?? targetSpec.label
        patch.heightM = targetSpec.heightM
        patch.canopyRadiusM = round3(targetSpec.widthM / 2)
        patch.placement = targetSpec.defaultPlacement ?? 'in-ground'
        patch.potStyle = input.potStyle ?? targetSpec.defaultPotStyle ?? 'none'
      } else if (existing.type === 'furnishings:electronics') {
        const unitWattageW = hasExplicitWattage
          ? nonNegNum(input.wattageW, targetSpec.wattageW, 4000)
          : Math.max(0, targetSpec.wattageW)
        patch.itemKind = targetSpec.kind
        patch.widthM = targetSpec.widthM
        patch.depthM = targetSpec.depthM
        patch.heightM = targetSpec.heightM
        patch.wattageW = unitWattageW
        patch.mountStyle = targetSpec.defaultMountStyle ?? 'stand'
        patch.channelRole = targetSpec.defaultChannelRole ?? 'aux'
        patch.screenDiagonalIn = targetSpec.defaultScreenDiagonalIn ?? undefined
      } else {
        patch.itemKind = targetSpec.kind
        patch.widthM = targetSpec.widthM
        patch.depthM = targetSpec.depthM
        patch.heightM = targetSpec.heightM
        patch.wattageW = hasExplicitWattage ? nonNegNum(input.wattageW, targetSpec.wattageW, 4000) : undefined
      }
    } else if (hasExplicitWattage && existing.type !== 'furnishings:plant') {
      patch.wattageW = nonNegNum(input.wattageW, 0, 4000)
    }

    // Apply live finish / season / screen overrides
    if (existing.type === 'furnishings:item') {
      if (input.woodFinish) patch.woodFinish = input.woodFinish
      if (input.fabricFinish) patch.fabricFinish = input.fabricFinish
      if (input.metalFinish) patch.metalFinish = input.metalFinish
    } else if (existing.type === 'furnishings:electronics') {
      if (input.electronicsFinish) patch.finish = input.electronicsFinish
      if (typeof input.screenDiagonalIn === 'number' && Number.isFinite(input.screenDiagonalIn)) {
        const clampedDiag = Math.min(150, Math.max(13, input.screenDiagonalIn))
        const effectiveKind = typeof patch.itemKind === 'string' ? patch.itemKind : String(existing.itemKind ?? '')
        const derivedDims = deriveDisplayDimensionsM(effectiveKind, clampedDiag)
        if (derivedDims) {
          patch.screenDiagonalIn = clampedDiag
          patch.widthM = derivedDims.widthM
          patch.heightM = derivedDims.heightM
        }
      }
      if (input.screenState) patch.screenState = input.screenState
    } else if (existing.type === 'furnishings:plant') {
      if (input.maturity) patch.maturity = input.maturity
      if (input.season) patch.season = input.season
      if (input.potStyle) patch.potStyle = input.potStyle
    }

    // Always refresh electricalDemand on item/electronics nodes so wattageW, quantity, or kind updates stay synchronized
    if (existing.type === 'furnishings:item' || existing.type === 'furnishings:electronics') {
      const effectiveKind = typeof patch.itemKind === 'string' ? patch.itemKind : String(existing.itemKind ?? '')
      const effectiveSpec = getFurnishingSpec(effectiveKind)
      const effectivePosY = Array.isArray(patch.position)
        ? (patch.position as number[])[1]!
        : (existingPosY ?? effectiveSpec?.defaultElevationM ?? 0)
      const effectiveUnitWattageW =
        typeof patch.wattageW === 'number'
          ? patch.wattageW
          : isKindSwap
            ? Math.max(0, effectiveSpec?.wattageW ?? 0)
            : typeof existing.wattageW === 'number' && Number.isFinite(existing.wattageW)
              ? Math.max(0, existing.wattageW)
              : Math.max(0, effectiveSpec?.wattageW ?? 0)
      patch.electricalDemand = effectiveSpec
        ? (buildFurnishingElectricalDemand(effectiveSpec, {
            wattageW: effectiveUnitWattageW * effectiveQty,
            elevationM: effectivePosY,
          }) ?? undefined)
        : undefined
    }

    if (
      !('unitPriceOverrideUsd' in patch) &&
      typeof input.unitPriceOverrideUsd === 'number' &&
      Number.isFinite(input.unitPriceOverrideUsd) &&
      input.unitPriceOverrideUsd >= 0
    ) {
      patch.unitPriceOverrideUsd = input.unitPriceOverrideUsd
    }
    if (!('customGlbUrl' in patch) && suppliedGlbUrl !== undefined) patch.customGlbUrl = suppliedGlbUrl
    if (!('customSku' in patch) && suppliedSku !== undefined) patch.customSku = suppliedSku
    if (!('customBrand' in patch) && suppliedBrand !== undefined) patch.customBrand = suppliedBrand

    return {
      result: {
        nodeId,
        nodeType: existing.type,
        updatedFields: Object.keys(patch),
      },
      changes: {
        update: [{ id: nodeId, patch }],
      },
    }
  },

  furnishings_audit_layout: (
    nodes: SceneNodes,
    _input: Record<string, unknown>,
    _ctx?: AgentContext,
  ): { result: FurnishingAuditResult } => {
    return {
      result: auditSceneFurnishings(asRecord(nodes)),
    }
  },

  furnishings_generate_schedule: (
    nodes: SceneNodes,
    input: {
      markupPct?: number
      salesTaxPct?: number
      budgetTier?: BudgetTier
      stylePreset?: StylePreset
      season?: PlantSeason
    },
    _ctx?: AgentContext,
  ): {
    result: {
      schedule: FurnishingsSchedule
      bom: FurnishingsBomResult
      scheduleCsv: string
      bomCsv: string
    }
  } => {
    const rec = asRecord(nodes)
    const schedule = buildFurnishingsSchedule(rec, {
      budgetTier: input.budgetTier,
      stylePreset: input.stylePreset,
      season: input.season,
    })
    const bom = buildFurnishingsBom(rec, {
      markupPct: input.markupPct,
      salesTaxPct: input.salesTaxPct,
      budgetTier: input.budgetTier,
      schedule,
    })
    return {
      result: {
        schedule,
        bom,
        scheduleCsv: formatFurnishingsScheduleCsv(schedule),
        bomCsv: formatFurnishingsBomCsv(bom),
      },
    }
  },

  furnishings_compile_render_prompt: (
    nodes: SceneNodes,
    input: {
      roomIdOrName?: string
      levelId?: string
      viewId?: string
      fromXz?: Vec2
      lookAtXz?: Vec2
      camera?: string
      scene?: string
      mustAppear?: readonly string[]
      shellNotes?: readonly string[]
      includeStagedItemsInMustAppear?: boolean
    },
    ctx?: AgentContext,
  ): {
    result: {
      summary: string
      renderPrompt: RoomRenderPromptResult
      elevations: RoomWallElevationProjectionResult
    }
  } => {
    if (input !== undefined && !isPlainInputRecord(input)) {
      refuse('invalid_camera_view', 'furnishings_compile_render_prompt input must be a plain object.')
    }
    const raw = (input ?? {}) as Record<string, unknown>
    const rec = asRecord(nodes)

    let roomQuery = 'Living Room'
    if (raw.roomIdOrName !== undefined) {
      if (typeof raw.roomIdOrName !== 'string' || !raw.roomIdOrName.trim()) {
        refuse('room_not_found', 'roomIdOrName must be a non-empty string when provided.')
      }
      roomQuery = raw.roomIdOrName.trim()
    }

    const hasExplicitLevel = raw.levelId !== undefined
    const levelId = hasExplicitLevel ? resolveLevelId(nodes, raw.levelId, ctx) : null
    if (hasExplicitLevel && !levelId) {
      refuse('level_not_found', `Level "${String(raw.levelId)}" was not found in the scene.`)
    }

    let viewId = 'hero-in'
    if (raw.viewId !== undefined) {
      if (typeof raw.viewId !== 'string' || !raw.viewId.trim()) {
        refuse('invalid_camera_view', 'viewId must be a non-empty string when provided.')
      }
      viewId = raw.viewId.trim()
    }

    if (raw.camera !== undefined && typeof raw.camera !== 'string') {
      refuse('invalid_camera_view', 'camera must be a string when provided.')
    }
    if (raw.scene !== undefined && typeof raw.scene !== 'string') {
      refuse('invalid_camera_view', 'scene must be a string when provided.')
    }
    if (
      raw.includeStagedItemsInMustAppear !== undefined &&
      typeof raw.includeStagedItemsInMustAppear !== 'boolean'
    ) {
      refuse('invalid_camera_view', 'includeStagedItemsInMustAppear must be a boolean when provided.')
    }
    if (
      raw.mustAppear !== undefined &&
      (!Array.isArray(raw.mustAppear) || !raw.mustAppear.every((v) => typeof v === 'string' && v.trim().length > 0))
    ) {
      refuse('invalid_camera_view', 'mustAppear must be an array of non-empty strings when provided.')
    }
    if (
      raw.shellNotes !== undefined &&
      (!Array.isArray(raw.shellNotes) || !raw.shellNotes.every((v) => typeof v === 'string'))
    ) {
      refuse('invalid_camera_view', 'shellNotes must be an array of strings when provided.')
    }

    const hasFrom = raw.fromXz !== undefined
    const hasLook = raw.lookAtXz !== undefined
    if (hasFrom !== hasLook) {
      refuse(
        'invalid_camera_view',
        'Provide both fromXz and lookAtXz together, or omit both for an automatic axial camera view.',
      )
    }
    const isFiniteVec2 = (v: unknown): v is Vec2 =>
      Array.isArray(v) &&
      v.length === 2 &&
      typeof v[0] === 'number' &&
      Number.isFinite(v[0]) &&
      typeof v[1] === 'number' &&
      Number.isFinite(v[1])
    if (hasFrom && (!isFiniteVec2(raw.fromXz) || !isFiniteVec2(raw.lookAtXz))) {
      refuse('invalid_camera_view', 'fromXz and lookAtXz must both be finite [x, z] coordinate pairs.')
    }

    let elevations: RoomWallElevationProjectionResult
    try {
      elevations = projectRoomWallElevations(rec, roomQuery, {
        ...(levelId ? { levelId } : {}),
      })
    } catch (err) {
      refuse('room_not_found', err instanceof Error ? err.message : `Room "${roomQuery}" not found.`)
    }

    const b = elevations.room.bounds
    const spanX = Math.max(0.5, b.maxX - b.minX)
    const spanZ = Math.max(0.5, b.maxZ - b.minZ)
    const resolvedFromXz: Vec2 = hasFrom
      ? (raw.fromXz as Vec2)
      : [round3(b.minX + spanX * 0.22), round3(b.maxZ - spanZ * 0.15)]
    const resolvedLookAtXz: Vec2 = hasLook
      ? (raw.lookAtXz as Vec2)
      : [round3(b.minX + spanX * 0.62), round3(b.minZ + spanZ * 0.15)]

    let renderPrompt: RoomRenderPromptResult
    try {
      renderPrompt = compileRoomRenderPrompt(
        rec,
        elevations.roomId,
        {
          id: viewId,
          fromXz: resolvedFromXz,
          lookAtXz: resolvedLookAtXz,
          ...(typeof raw.camera === 'string' && raw.camera.trim() ? { camera: raw.camera.trim() } : {}),
          ...(typeof raw.scene === 'string' && raw.scene.trim() ? { scene: raw.scene.trim() } : {}),
        },
        {
          ...(levelId ? { levelId } : {}),
          ...(raw.mustAppear !== undefined ? { mustAppear: raw.mustAppear as readonly string[] } : {}),
          ...(raw.shellNotes !== undefined ? { shellNotes: raw.shellNotes as readonly string[] } : {}),
          includeStagedItemsInMustAppear: (raw.includeStagedItemsInMustAppear as boolean | undefined) ?? true,
        },
      )
    } catch (err) {
      refuse('invalid_camera_view', err instanceof Error ? err.message : 'Invalid camera view parameters.')
    }

    const summary = `${renderPrompt.roomName} [${renderPrompt.viewId}]: ${elevations.walls.length} wall(s), ${renderPrompt.solidWallIds.length} solid, ${renderPrompt.visibleWindowWalls.length} visible window wall(s), ${elevations.attributions.length} wall-attributed item(s), ${renderPrompt.sceneConflicts.length} scene conflict(s)`
    return {
      result: {
        summary,
        renderPrompt,
        elevations,
      },
    }
  },

  furnishings_check_directions_diversity: (
    _nodes: SceneNodes,
    input: {
      candidates: readonly StagingDirectionCandidate[]
      axes?: readonly string[]
      minDifferingAxes?: number
      similarityThreshold?: number
      requiredBudgetTiers?: readonly BudgetTier[]
    },
    _ctx?: AgentContext,
  ): {
    result: StagingDirectionsDiversityResult
  } => {
    if (!isPlainInputRecord(input)) {
      refuse('invalid_diversity_spec', 'furnishings_check_directions_diversity input must be a plain object.')
    }
    try {
      const report = evaluateStagingDirectionsDiversity(input.candidates, {
        ...(input.axes !== undefined ? { axes: input.axes } : {}),
        ...(input.minDifferingAxes !== undefined ? { minDifferingAxes: input.minDifferingAxes } : {}),
        ...(input.similarityThreshold !== undefined ? { similarityThreshold: input.similarityThreshold } : {}),
        ...(input.requiredBudgetTiers !== undefined ? { requiredBudgetTiers: input.requiredBudgetTiers } : {}),
      })
      return { result: report }
    } catch (err) {
      refuse('invalid_diversity_spec', err instanceof Error ? err.message : 'Invalid staging directions specification.')
    }
  },
} satisfies Record<string, unknown>

export const furnishingsOperations: AgentOperations = furnishingsAgentOperations as unknown as AgentOperations
export default furnishingsOperations
