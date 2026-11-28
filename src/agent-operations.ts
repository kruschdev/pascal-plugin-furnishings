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
  type FurnishingDomain,
  STYLE_PRESET_PALETTES,
  type SceneNodeLike,
  type StylePreset,
  round3,
} from './furnishings/types'

function asRecord(nodes: SceneNodes): Readonly<Record<string, SceneNodeLike>> {
  return nodes as unknown as Readonly<Record<string, SceneNodeLike>>
}

function resolveLevelId(nodes: SceneNodes, requested: string | undefined, ctx?: AgentContext): string | null {
  if (requested && nodes[requested]) return requested
  if (ctx?.activeLevelId && nodes[ctx.activeLevelId]) return ctx.activeLevelId
  for (const n of Object.values(nodes)) {
    if ((n as { type?: string }).type === 'level') return (n as { id: string }).id
  }
  return null
}

function deterministicId(prefix: string, nodes: SceneNodes): string {
  let idx = 1
  while (nodes[`${prefix}_${idx}`]) idx += 1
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
    const levelId = input.levelId ? resolveLevelId(nodes, input.levelId, ctx) : null
    if (input.levelId && !levelId) {
      refuse('level_not_found', `Level "${input.levelId}" was not found in the scene.`)
    }
    const plan = planFurnishingsAutoPopulate(asRecord(nodes), {
      ...input,
      ...(levelId ? { levelId } : {}),
    })
    if (plan.create.length === 0) {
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
    const stylePreset = (STYLE_PRESET_PALETTES[String(input.stylePreset ?? 'mid-century') as StylePreset]
      ? String(input.stylePreset ?? 'mid-century')
      : 'mid-century') as StylePreset
    const palette = STYLE_PRESET_PALETTES[stylePreset]
    const customGlbUrl = sanitizeCustomGlb(input.customGlbUrl)
    const id = deterministicId('frnitm', nodes)
    const roomName = String(input.roomName ?? 'Living Room')
    const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : spec.label
    const pos = Array.isArray(input.position) ? input.position : [0, spec.defaultElevationM, 0]

    const posY = round3(Number(pos[1] ?? spec.defaultElevationM))
    const electricalDemand = buildFurnishingElectricalDemand(spec, { elevationM: posY })

    const node = {
      object: 'node',
      id,
      type: 'furnishings:item',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      itemKind: spec.kind,
      position: [round3(Number(pos[0] ?? 0)), posY, round3(Number(pos[2] ?? 0))],
      rotation: round3(typeof input.rotation === 'number' && Number.isFinite(input.rotation) ? input.rotation : 0),
      roomName,
      stylePreset,
      woodFinish: input.woodFinish ?? palette.woodFinish,
      fabricFinish: input.fabricFinish ?? palette.fabricFinish,
      metalFinish: input.metalFinish ?? palette.metalFinish,
      widthM: typeof input.widthM === 'number' && Number.isFinite(input.widthM) ? round3(input.widthM) : spec.widthM,
      depthM: typeof input.depthM === 'number' && Number.isFinite(input.depthM) ? round3(input.depthM) : spec.depthM,
      heightM: typeof input.heightM === 'number' && Number.isFinite(input.heightM) ? round3(input.heightM) : spec.heightM,
      quantity: typeof input.quantity === 'number' && input.quantity >= 1 ? Math.round(input.quantity) : 1,
      ...(electricalDemand ? { electricalDemand } : {}),
      ...(typeof input.unitPriceOverrideUsd === 'number' && Number.isFinite(input.unitPriceOverrideUsd)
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
    const wattageW =
      typeof input.wattageW === 'number' && Number.isFinite(input.wattageW) ? input.wattageW : spec.wattageW

    const posY = round3(Number(pos[1] ?? spec.defaultElevationM))
    const electricalDemand = buildFurnishingElectricalDemand(spec, { wattageW, elevationM: posY })

    const node = {
      object: 'node',
      id,
      type: 'furnishings:electronics',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      itemKind: spec.kind,
      position: [round3(Number(pos[0] ?? 0)), posY, round3(Number(pos[2] ?? 0))],
      rotation: round3(typeof input.rotation === 'number' && Number.isFinite(input.rotation) ? input.rotation : 0),
      roomName,
      screenDiagonalIn:
        typeof input.screenDiagonalIn === 'number' && Number.isFinite(input.screenDiagonalIn)
          ? input.screenDiagonalIn
          : (spec.defaultScreenDiagonalIn ?? 65),
      mountStyle: input.mountStyle ?? spec.defaultMountStyle ?? 'stand',
      finish: input.finish ?? 'matte-black',
      widthM: spec.widthM,
      depthM: spec.depthM,
      heightM: spec.heightM,
      wattageW,
      channelRole: input.channelRole ?? spec.defaultChannelRole ?? 'display',
      screenState: input.screenState ?? 'ambient',
      quantity: typeof input.quantity === 'number' && input.quantity >= 1 ? Math.round(input.quantity) : 1,
      ...(electricalDemand ? { electricalDemand } : {}),
      ...(typeof input.unitPriceOverrideUsd === 'number' && Number.isFinite(input.unitPriceOverrideUsd)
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
    const pos = Array.isArray(input.position) ? input.position : [0, 0, 0]

    const node = {
      object: 'node',
      id,
      type: 'furnishings:plant',
      name,
      parentId: levelId,
      visible: true,
      metadata: {},
      plantKind: spec.kind,
      position: [round3(Number(pos[0] ?? 0)), round3(Number(pos[1] ?? 0)), round3(Number(pos[2] ?? 0))],
      rotation: round3(typeof input.rotation === 'number' && Number.isFinite(input.rotation) ? input.rotation : 0),
      zoneName,
      placement: input.placement ?? spec.defaultPlacement ?? 'in-ground',
      species,
      maturity: input.maturity ?? 'mature',
      season: input.season ?? 'summer',
      potStyle: input.potStyle ?? spec.defaultPotStyle ?? 'none',
      heightM: typeof input.heightM === 'number' && Number.isFinite(input.heightM) ? round3(input.heightM) : spec.heightM,
      canopyRadiusM:
        typeof input.canopyRadiusM === 'number' && Number.isFinite(input.canopyRadiusM)
          ? round3(input.canopyRadiusM)
          : round3(spec.widthM / 2),
      seed: typeof input.seed === 'number' && Number.isFinite(input.seed) ? Math.max(1, Math.round(input.seed)) : 42,
      quantity: typeof input.quantity === 'number' && input.quantity >= 1 ? Math.round(input.quantity) : 1,
      ...(typeof input.unitPriceOverrideUsd === 'number' && Number.isFinite(input.unitPriceOverrideUsd)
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
    const existing = asRecord(nodes)[nodeId]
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

    if (typeof input.newKind === 'string' && input.newKind.trim()) {
      const targetSpec = getFurnishingSpec(input.newKind.trim())
      if (!targetSpec || targetSpec.nodeType !== existing.type) {
        refuse(
          'incompatible_swap_kind',
          `Cannot swap ${existing.type} to "${input.newKind}": incompatible or unknown catalog kind.`,
        )
      }
      patch.name = targetSpec.label
      // Clear stale unitPriceOverrideUsd on kind swap unless explicitly supplied
      patch.unitPriceOverrideUsd =
        typeof input.unitPriceOverrideUsd === 'number' && Number.isFinite(input.unitPriceOverrideUsd)
          ? input.unitPriceOverrideUsd
          : undefined

      if (existing.type === 'furnishings:plant') {
        patch.plantKind = targetSpec.kind
        patch.species = targetSpec.defaultSpecies ?? targetSpec.label
        patch.heightM = targetSpec.heightM
        patch.canopyRadiusM = round3(targetSpec.widthM / 2)
        patch.placement = targetSpec.defaultPlacement ?? 'in-ground'
        patch.potStyle = input.potStyle ?? targetSpec.defaultPotStyle ?? 'none'
      } else if (existing.type === 'furnishings:electronics') {
        patch.itemKind = targetSpec.kind
        patch.widthM = targetSpec.widthM
        patch.depthM = targetSpec.depthM
        patch.heightM = targetSpec.heightM
        patch.wattageW = targetSpec.wattageW
        patch.mountStyle = targetSpec.defaultMountStyle ?? 'stand'
        patch.channelRole = targetSpec.defaultChannelRole ?? 'display'
        if (targetSpec.defaultScreenDiagonalIn) {
          patch.screenDiagonalIn = targetSpec.defaultScreenDiagonalIn
        }
      } else {
        patch.itemKind = targetSpec.kind
        patch.widthM = targetSpec.widthM
        patch.depthM = targetSpec.depthM
        patch.heightM = targetSpec.heightM
      }
    }

    // Apply live finish / season / screen overrides
    if (existing.type === 'furnishings:item') {
      if (input.woodFinish) patch.woodFinish = input.woodFinish
      if (input.fabricFinish) patch.fabricFinish = input.fabricFinish
      if (input.metalFinish) patch.metalFinish = input.metalFinish
    } else if (existing.type === 'furnishings:electronics') {
      if (input.electronicsFinish) patch.finish = input.electronicsFinish
      if (typeof input.screenDiagonalIn === 'number' && Number.isFinite(input.screenDiagonalIn)) {
        patch.screenDiagonalIn = input.screenDiagonalIn
      }
      if (input.screenState) patch.screenState = input.screenState
    } else if (existing.type === 'furnishings:plant') {
      if (input.maturity) patch.maturity = input.maturity
      if (input.season) patch.season = input.season
      if (input.potStyle) patch.potStyle = input.potStyle
    }

    if (
      !('unitPriceOverrideUsd' in patch) &&
      typeof input.unitPriceOverrideUsd === 'number' &&
      Number.isFinite(input.unitPriceOverrideUsd)
    ) {
      patch.unitPriceOverrideUsd = input.unitPriceOverrideUsd
    }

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
    input: { markupPct?: number; salesTaxPct?: number },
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
    const schedule = buildFurnishingsSchedule(rec)
    const bom = buildFurnishingsBom(rec, {
      markupPct: input.markupPct,
      salesTaxPct: input.salesTaxPct,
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
} satisfies Record<string, unknown>

export const furnishingsOperations: AgentOperations = furnishingsAgentOperations as unknown as AgentOperations
export default furnishingsOperations
