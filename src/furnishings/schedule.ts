/**
 * FF&E Room Staging Schedule, Electronics Electrical-Load Handoff, Botanical Schedule &
 * CSI Division 12 / 23 / 26 / 27 / 32 Priced BOM + Formula-Safe CSV Exports (`src/furnishings/schedule.ts`).
 *
 * Pure framework-free TypeScript: zero `three`, `react`, `@pascal-app/*`, or `next` imports.
 */

import {
  type PascalBomFragment,
  createBomLine,
  applyCallerInjectedPartsToFragment,
  type CallerInjectedPart,
} from '@kruschdev/pascal-mep-kernel/bom'
import { csvCell, deriveDisplayDimensionsM, getFurnishingSpec } from './catalog'
import {
  BUDGET_TIER_MULTIPLIER,
  type BudgetTier,
  DOMAIN_LABELS,
  type FurnishingDomain,
  PLANT_MATURITY_SCALE,
  type PlantMaturity,
  type PlantSeason,
  type SceneNodeLike,
  type StylePreset,
  round2,
} from './types'

export type FurnishingScheduleRow = {
  readonly nodeId: string
  readonly nodeType: 'furnishings:item' | 'furnishings:electronics' | 'furnishings:plant'
  readonly kind: string
  readonly label: string
  readonly domain: FurnishingDomain
  readonly domainLabel: string
  readonly csiDivision: string
  readonly roomName: string
  readonly finishSummary: string
  readonly dimensionsLabel: string
  readonly quantity: number
  readonly unitPriceUsd: number
  readonly extendedPriceUsd: number
  readonly wattageW: number
  readonly brand: string
  readonly sku: string
  readonly species?: string
  readonly maturity?: string
  readonly placement?: string
  readonly notes: string
}

export type RoomStagingSummary = {
  readonly roomName: string
  readonly itemCount: number
  readonly totalWattageW: number
  readonly recommendedAmps120V: number
  readonly subtotalUsd: number
}

export type ElectricalDemandCoordination = {
  readonly totalPlugInWattageW: number
  readonly estimatedAmps120V: number
  readonly recommended15ACircuits: number
  readonly byRoom: readonly {
    readonly roomName: string
    readonly wattageW: number
    readonly amps120V: number
    readonly deviceCount: number
  }[]
}

export type FurnishingsSchedule = {
  readonly stylePreset: string
  readonly budgetTier: BudgetTier
  readonly season: string
  readonly totalItems: number
  readonly totalUnits: number
  readonly rows: readonly FurnishingScheduleRow[]
  readonly rooms: readonly RoomStagingSummary[]
  readonly electricalDemand: ElectricalDemandCoordination
  readonly botanicalCount: number
  readonly electronicsCount: number
}

export type FurnishingsBomLine = {
  readonly csiDivision: string
  readonly domain: FurnishingDomain
  readonly domainLabel: string
  readonly kind: string
  readonly label: string
  readonly finishSummary: string
  readonly sku: string
  readonly brand: string
  readonly quantity: number
  readonly unitPriceUsd: number
  readonly extendedUsd: number
  readonly nodeIds?: readonly string[]
}

export type FurnishingsBomResult = {
  readonly lines: readonly FurnishingsBomLine[]
  readonly itemCount: number
  readonly subtotalUsd: number
  readonly markupPct: number
  readonly markupUsd: number
  readonly salesTaxPct: number
  readonly salesTaxUsd: number
  readonly grandTotalUsd: number
  readonly byCsiDivision: Readonly<Record<string, number>>
}

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

export type FurnishingsScheduleOptions = {
  readonly budgetTier?: BudgetTier
  readonly stylePreset?: StylePreset | string
  readonly season?: PlantSeason | string
}

function resolveAssemblySettings(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: FurnishingsScheduleOptions = {},
): {
  stylePreset: string
  budgetTier: BudgetTier
  season: string
} {
  for (const n of Object.values(nodes)) {
    if (n.type === 'furnishings:assembly') {
      const tier = String(options.budgetTier ?? n.budgetTier ?? 'mid-tier')
      return {
        stylePreset: String(options.stylePreset ?? n.stylePreset ?? 'mid-century'),
        budgetTier: tier === 'value' || tier === 'designer' ? tier : 'mid-tier',
        season: String(options.season ?? n.season ?? 'summer'),
      }
    }
  }
  const fallbackTier = options.budgetTier
  return {
    stylePreset: String(options.stylePreset ?? 'mid-century'),
    budgetTier: fallbackTier === 'value' || fallbackTier === 'designer' ? fallbackTier : 'mid-tier',
    season: String(options.season ?? 'summer'),
  }
}

export function buildFurnishingsSchedule(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: FurnishingsScheduleOptions = {},
): FurnishingsSchedule {
  const settings = resolveAssemblySettings(nodes, options)
  const tierMult = BUDGET_TIER_MULTIPLIER[settings.budgetTier]
  const rows: FurnishingScheduleRow[] = []

  let totalUnits = 0
  let botanicalCount = 0
  let electronicsCount = 0
  const plugInWattageByNode = new Map<string, number>()

  for (const node of Object.values(nodes)) {
    if (node.visible === false) continue
    if (
      node.type !== 'furnishings:item' &&
      node.type !== 'furnishings:electronics' &&
      node.type !== 'furnishings:plant'
    ) {
      continue
    }
    // Never bill existing surveyed on-lot or neighboring off-lot LiDAR canopy trees into the planting schedule
    if (
      node.type === 'furnishings:plant' &&
      (node.isExistingCanopy === true ||
        (node.metadata as Record<string, unknown> | undefined)?.isExistingCanopy === true)
    ) {
      continue
    }
    const kind = String(node.itemKind ?? node.plantKind ?? '')
    const spec = getFurnishingSpec(kind)
    const domain: FurnishingDomain = spec?.domain ?? (node.type === 'furnishings:plant' ? 'trees-plants' : node.type === 'furnishings:electronics' ? 'electronics-av' : 'seating')
    const qty = Math.max(1, Math.round(safeNum(node.quantity, 1)))
    const basePrice = spec?.estUnitPriceUsd ?? 250
    const overridePrice =
      typeof node.unitPriceOverrideUsd === 'number' && Number.isFinite(node.unitPriceOverrideUsd) && node.unitPriceOverrideUsd >= 0
        ? node.unitPriceOverrideUsd
        : null
    const unitPriceUsd = round2(overridePrice !== null ? overridePrice : basePrice * tierMult)
    const extendedPriceUsd = round2(unitPriceUsd * qty)
    const wattageW = round2(Math.max(0, safeNum(node.wattageW, spec?.wattageW ?? 0)) * qty)
    const plugInWattageW = spec?.isHardwiredLight ? 0 : wattageW
    plugInWattageByNode.set(node.id, plugInWattageW)
    const roomName = String(node.roomName ?? node.zoneName ?? 'Unassigned')

    let wM = Math.max(0.01, safeNum(node.widthM, spec?.widthM ?? 0.8))
    let dM = Math.max(0.01, safeNum(node.depthM, spec?.depthM ?? 0.8))
    let hM = Math.max(0.01, safeNum(node.heightM, spec?.heightM ?? 0.8))

    if (node.type === 'furnishings:electronics' && typeof node.screenDiagonalIn === 'number') {
      const derived = deriveDisplayDimensionsM(kind, node.screenDiagonalIn)
      const usesCatalogDefaults =
        (node.widthM === undefined || node.widthM === spec?.widthM) &&
        (node.heightM === undefined || node.heightM === spec?.heightM)
      if (derived && usesCatalogDefaults) {
        wM = derived.widthM
        hM = derived.heightM
      }
    }

    if (node.type === 'furnishings:plant') {
      const matKey = String(node.maturity ?? 'mature') as PlantMaturity
      const scale = Object.hasOwn(PLANT_MATURITY_SCALE, matKey) ? PLANT_MATURITY_SCALE[matKey] : 1.0
      const canopyR = Math.max(0.05, safeNum(node.canopyRadiusM, (spec?.widthM ?? 1.0) / 2))
      wM = canopyR * 2 * scale
      const isLinearPlant = kind === 'bush-hedge-row' || kind === 'plant-succulent-trough'
      dM = isLinearPlant ? (spec?.depthM ?? 0.5) * scale : canopyR * 2 * scale
      hM = Math.max(0.1, safeNum(node.heightM, spec?.heightM ?? 1.2)) * scale
    }

    let finishSummary = ''
    if (node.type === 'furnishings:plant') {
      botanicalCount += qty
      finishSummary = `${String(node.maturity ?? 'mature')} · ${String(node.season ?? settings.season)} · ${String(node.potStyle ?? 'none')}`
    } else if (node.type === 'furnishings:electronics') {
      electronicsCount += qty
      const diag = typeof node.screenDiagonalIn === 'number' ? `${node.screenDiagonalIn}" · ` : ''
      finishSummary = `${diag}${String(node.mountStyle ?? 'stand')} · ${String(node.finish ?? 'matte-black')}`
    } else {
      const isHvacGrate = kind.startsWith('vent-') || Boolean(spec?.swapGroup?.startsWith('hvac-'))
      if (isHvacGrate || spec?.isHardwiredLight) {
        const defaultMetal = kind === 'vent-grate-floor-brass' ? 'brushed-brass' : 'matte-black'
        const metal = String(node.metalFinish ?? defaultMetal)
        finishSummary =
          kind === 'light-ceiling-fan-modern'
            ? `${String(node.woodFinish ?? 'natural-oak')} / ${metal}`
            : metal
      } else {
        finishSummary = `${String(node.woodFinish ?? 'natural-oak')} / ${String(node.fabricFinish ?? 'warm-linen')}`
      }
    }

    totalUnits += qty
    rows.push({
      nodeId: node.id,
      nodeType: node.type,
      kind,
      label: typeof node.name === 'string' && node.name.trim() ? node.name.trim() : (spec?.label ?? kind),
      domain,
      domainLabel: DOMAIN_LABELS[domain],
      csiDivision: spec?.csiDivision ?? '12 52 00',
      roomName,
      finishSummary,
      dimensionsLabel: `${round2(wM)}×${round2(dM)}×${round2(hM)}m`,
      quantity: qty,
      unitPriceUsd,
      extendedPriceUsd,
      wattageW,
      brand: typeof node.customBrand === 'string' && node.customBrand.trim() ? node.customBrand.trim() : 'Parametric Spec',
      sku: typeof node.customSku === 'string' && node.customSku.trim() ? node.customSku.trim() : `FRN-${kind.toUpperCase()}`,
      ...(node.type === 'furnishings:plant'
        ? {
            species: String(node.species ?? spec?.defaultSpecies ?? spec?.label ?? kind),
            maturity: String(node.maturity ?? 'mature'),
            placement: String(node.placement ?? spec?.defaultPlacement ?? 'in-ground'),
          }
        : {}),
      notes: typeof node.notes === 'string' ? node.notes : '',
    })
  }

  rows.sort((a, b) => a.roomName.localeCompare(b.roomName) || a.domain.localeCompare(b.domain) || a.label.localeCompare(b.label))

  const roomMap = new Map<
    string,
    { itemCount: number; watts: number; plugInWatts: number; subtotal: number; plugInDevices: number }
  >()
  for (const r of rows) {
    const cur = roomMap.get(r.roomName) ?? { itemCount: 0, watts: 0, plugInWatts: 0, subtotal: 0, plugInDevices: 0 }
    const plugInW = plugInWattageByNode.get(r.nodeId) ?? r.wattageW
    cur.itemCount += r.quantity
    cur.watts += r.wattageW
    cur.plugInWatts += plugInW
    cur.subtotal += r.extendedPriceUsd
    if (plugInW > 0) cur.plugInDevices += r.quantity
    roomMap.set(r.roomName, cur)
  }

  const rooms: RoomStagingSummary[] = [...roomMap.entries()]
    .map(([roomName, agg]) => ({
      roomName,
      itemCount: agg.itemCount,
      totalWattageW: round2(agg.watts),
      recommendedAmps120V: round2(agg.watts / 120),
      subtotalUsd: round2(agg.subtotal),
    }))
    .sort((a, b) => a.roomName.localeCompare(b.roomName))

  const totalPlugInWattageW = round2(
    rows.reduce((s, r) => s + (plugInWattageByNode.get(r.nodeId) ?? r.wattageW), 0),
  )
  const estimatedAmps120V = round2(totalPlugInWattageW / 120)
  const electricalDemand: ElectricalDemandCoordination = {
    totalPlugInWattageW,
    estimatedAmps120V,
    recommended15ACircuits: totalPlugInWattageW > 0 ? Math.max(1, Math.ceil(totalPlugInWattageW / 1440)) : 0,
    byRoom: [...roomMap.entries()]
      .filter(([, agg]) => agg.plugInWatts > 0)
      .map(([roomName, agg]) => ({
        roomName,
        wattageW: round2(agg.plugInWatts),
        amps120V: round2(agg.plugInWatts / 120),
        deviceCount: agg.plugInDevices,
      }))
      .sort((a, b) => b.wattageW - a.wattageW),
  }

  return {
    stylePreset: settings.stylePreset,
    budgetTier: settings.budgetTier,
    season: settings.season,
    totalItems: rows.length,
    totalUnits,
    rows,
    rooms,
    electricalDemand,
    botanicalCount,
    electronicsCount,
  }
}

export function buildFurnishingsBom(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: { markupPct?: number; salesTaxPct?: number; budgetTier?: BudgetTier; schedule?: FurnishingsSchedule } = {},
): FurnishingsBomResult {
  const schedule = options.schedule ?? buildFurnishingsSchedule(nodes, { budgetTier: options.budgetTier })
  const markupPct = Math.min(200, Math.max(0, safeNum(options.markupPct, 0)))
  const salesTaxPct = Math.min(25, Math.max(0, safeNum(options.salesTaxPct, 0)))

  // Track distinct finishes/sizes per kind so BOM line labels disambiguate when multiple variants appear
  const finishesByKind = new Map<string, Set<string>>()
  for (const r of schedule.rows) {
    const set = finishesByKind.get(r.kind) ?? new Set<string>()
    if (r.finishSummary) set.add(r.finishSummary)
    finishesByKind.set(r.kind, set)
  }

  const grouped = new Map<string, { line: FurnishingsBomLine; nodeIds: Set<string> }>()
  for (const r of schedule.rows) {
    const key = `${r.csiDivision}|${r.kind}|${r.sku}|${r.brand}|${r.finishSummary}|${r.unitPriceUsd}`
    const trimmedNodeId = typeof r.nodeId === 'string' ? r.nodeId.trim() : ''
    const prev = grouped.get(key)
    if (prev) {
      const nextQty = prev.line.quantity + r.quantity
      if (trimmedNodeId.length > 0) {
        prev.nodeIds.add(trimmedNodeId)
      }
      prev.line = {
        ...prev.line,
        quantity: nextQty,
        extendedUsd: round2(nextQty * prev.line.unitPriceUsd),
      }
    } else {
      const hasDistinctFinishes = (finishesByKind.get(r.kind)?.size ?? 0) > 1
      const label = hasDistinctFinishes && r.finishSummary ? `${r.label} (${r.finishSummary})` : r.label
      const nodeIds = new Set<string>()
      if (trimmedNodeId.length > 0) {
        nodeIds.add(trimmedNodeId)
      }
      grouped.set(key, {
        line: {
          csiDivision: r.csiDivision,
          domain: r.domain,
          domainLabel: r.domainLabel,
          kind: r.kind,
          label,
          finishSummary: r.finishSummary,
          sku: r.sku,
          brand: r.brand,
          quantity: r.quantity,
          unitPriceUsd: r.unitPriceUsd,
          extendedUsd: r.extendedPriceUsd,
        },
        nodeIds,
      })
    }
  }

  const lines: FurnishingsBomLine[] = [...grouped.values()]
    .map(({ line, nodeIds }) => ({
      ...line,
      ...(nodeIds.size > 0 ? { nodeIds: [...nodeIds] } : {}),
    }))
    .sort((a, b) => a.csiDivision.localeCompare(b.csiDivision) || a.label.localeCompare(b.label))

  const byCsiDivision: Record<string, number> = {}
  let subtotalUsd = 0
  let itemCount = 0
  for (const line of lines) {
    subtotalUsd += line.extendedUsd
    itemCount += line.quantity
    byCsiDivision[line.csiDivision] = round2((byCsiDivision[line.csiDivision] ?? 0) + line.extendedUsd)
  }
  subtotalUsd = round2(subtotalUsd)
  const markupUsd = round2(subtotalUsd * (markupPct / 100))
  const preTax = subtotalUsd + markupUsd
  const salesTaxUsd = round2(preTax * (salesTaxPct / 100))
  const grandTotalUsd = round2(preTax + salesTaxUsd)

  return {
    lines,
    itemCount,
    subtotalUsd,
    markupPct,
    markupUsd,
    salesTaxPct,
    salesTaxUsd,
    grandTotalUsd,
    byCsiDivision,
  }
}

export function formatFurnishingsScheduleCsv(schedule: FurnishingsSchedule): string {
  const header = [
    'Node ID',
    'Room / Zone',
    'CSI Division',
    'Domain',
    'Item',
    'SKU',
    'Brand',
    'Finish / Spec',
    'Dimensions',
    'Qty',
    'Wattage (W)',
    'Unit Price ($)',
    'Extended ($)',
    'Notes',
  ]
  const lines = [header.map(csvCell).join(',')]
  for (const r of schedule.rows) {
    lines.push(
      [
        r.nodeId,
        r.roomName,
        r.csiDivision,
        r.domainLabel,
        r.label,
        r.sku,
        r.brand,
        r.finishSummary,
        r.dimensionsLabel,
        r.quantity,
        r.wattageW,
        r.unitPriceUsd.toFixed(2),
        r.extendedPriceUsd.toFixed(2),
        r.notes,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  return lines.join('\n')
}

export function formatFurnishingsBomCsv(bom: FurnishingsBomResult): string {
  const header = ['CSI Division', 'Domain', 'SKU', 'Brand', 'Description', 'Qty', 'Unit Price ($)', 'Extended ($)']
  const lines = [header.map(csvCell).join(',')]
  for (const line of bom.lines) {
    lines.push(
      [
        line.csiDivision,
        line.domainLabel,
        line.sku,
        line.brand,
        line.label,
        line.quantity,
        line.unitPriceUsd.toFixed(2),
        line.extendedUsd.toFixed(2),
      ]
        .map(csvCell)
        .join(','),
    )
  }
  lines.push(['', '', '', '', 'Subtotal', bom.itemCount, '', bom.subtotalUsd.toFixed(2)].map(csvCell).join(','))
  if (bom.markupUsd > 0) {
    lines.push(['', '', '', '', `Markup (${bom.markupPct}%)`, '', '', bom.markupUsd.toFixed(2)].map(csvCell).join(','))
  }
  if (bom.salesTaxUsd > 0) {
    lines.push(['', '', '', '', `Sales Tax (${bom.salesTaxPct}%)`, '', '', bom.salesTaxUsd.toFixed(2)].map(csvCell).join(','))
  }
  lines.push(['', '', '', '', 'Grand Total', '', '', bom.grandTotalUsd.toFixed(2)].map(csvCell).join(','))
  return lines.join('\n')
}

/**
 * Convert a `FurnishingsBomResult` into a canonical `@kruschdev/pascal-mep-kernel/bom` fragment (`pascal-bom/1.0`).
 */
export function toFurnishingsPascalBom(bom: FurnishingsBomResult): PascalBomFragment {
  const lines = bom.lines.map((line) =>
    createBomLine({
      sourcePlugin: 'pascal-plugin-furnishings',
      trade: 'furnishings',
      category: line.domain,
      costScope: 'finish-sku',
      csiMasterFormat: line.csiDivision,
      sku: line.sku,
      manufacturer: line.brand,
      name: line.label,
      nominalCallout: line.finishSummary || line.domainLabel,
      quantity: line.quantity,
      unit: 'ea',
      unitMaterialUsd: line.unitPriceUsd,
      extendedMaterialUsd: line.extendedUsd,
      ...(line.nodeIds && line.nodeIds.length > 0 ? { nodeIds: line.nodeIds } : {}),
    }),
  )

  return {
    plugin: 'pascal-plugin-furnishings',
    pluginVersion: '0.1.0',
    laborIncluded: false,
    lines,
  }
}

export interface PascalBomBuildOptions {
  readonly injectedParts?: readonly CallerInjectedPart[]
}

export function buildFurnishingsPascalBom(
  nodes: Readonly<Record<string, SceneNodeLike>>,
  options: Parameters<typeof buildFurnishingsBom>[1] = {},
  bomOptions: PascalBomBuildOptions = {},
): PascalBomFragment {
  const fragment = toFurnishingsPascalBom(buildFurnishingsBom(nodes, options))
  return Array.isArray(bomOptions.injectedParts) && bomOptions.injectedParts.length > 0
    ? applyCallerInjectedPartsToFragment(fragment, bomOptions.injectedParts)
    : fragment
}
