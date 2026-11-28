import { describe, expect, test } from 'bun:test'
import {
  FURNISHINGS_CATALOG,
  FURNISHING_DOMAINS,
  buildFurnishingsBom,
  buildFurnishingsSchedule,
  csvCell,
  formatFurnishingsBomCsv,
  formatFurnishingsScheduleCsv,
  getFurnishingSpec,
  getSwapCandidates,
  isSafeAssetBaseUrl,
  isSafeHttpUrl,
  listFurnishingsByDomain,
  searchFurnishingsCatalog,
} from '../furnishings'

describe('Furnishings Catalog, Non-Cabinetry Invariant & BOM', () => {
  test('catalog ships exactly 75 unique non-cabinetry items across all 7 domains', () => {
    expect(FURNISHINGS_CATALOG.length).toBe(75)
    const uniqueKinds = new Set(FURNISHINGS_CATALOG.map((it) => it.kind))
    expect(uniqueKinds.size).toBe(75)

    for (const domain of FURNISHING_DOMAINS) {
      expect(listFurnishingsByDomain(domain).length).toBeGreaterThanOrEqual(6)
    }

    // Strict Non-Cabinetry Invariant: zero kitchen/bath cabinetry items
    for (const item of FURNISHINGS_CATALOG) {
      expect(item.kind).not.toMatch(/cabinet|vanity|cupboard|pantry-cab/)
      expect(item.widthM).toBeGreaterThan(0)
      expect(item.depthM).toBeGreaterThan(0)
      expect(item.heightM).toBeGreaterThan(0)
      expect(item.estUnitPriceUsd).toBeGreaterThan(0)
    }
  })

  test('searchFurnishingsCatalog filters by query, domain, and indoor/outdoor flags', () => {
    const trees = searchFurnishingsCatalog({ query: 'tree', domain: 'trees-plants' })
    expect(trees.length).toBeGreaterThanOrEqual(6)

    const bushes = searchFurnishingsCatalog({ query: 'bush' })
    expect(bushes.some((b) => b.kind === 'bush-boxwood-round')).toBe(true)
    expect(bushes.some((b) => b.kind === 'bush-hedge-row')).toBe(true)
    expect(bushes.some((b) => b.kind === 'bush-flowering-hydrangea')).toBe(true)

    const speakers = searchFurnishingsCatalog({ query: 'speaker' })
    expect(speakers.length).toBeGreaterThanOrEqual(4)

    const computers = searchFurnishingsCatalog({ query: 'computer', domain: 'electronics-av' })
    expect(computers.length).toBe(3)

    const outdoor = searchFurnishingsCatalog({ outdoorOnly: true })
    expect(outdoor.length).toBeGreaterThanOrEqual(10)
    expect(outdoor.every((it) => it.outdoorOnly === true)).toBe(true)
  })

  test('getSwapCandidates always pins current item at index 0 and only returns compatible nodeTypes', () => {
    const sofaSwaps = getSwapCandidates('sofa-3seat')
    expect(sofaSwaps[0]?.kind).toBe('sofa-3seat')
    expect(sofaSwaps.some((s) => s.kind === 'sofa-sectional-l')).toBe(true)
    expect(sofaSwaps.every((s) => s.nodeType === 'furnishings:item')).toBe(true)

    const treeSwaps = getSwapCandidates('tree-oak-deciduous')
    expect(treeSwaps[0]?.kind).toBe('tree-oak-deciduous')
    expect(treeSwaps.some((s) => s.kind === 'tree-pine-evergreen')).toBe(true)
    expect(treeSwaps.every((s) => s.nodeType === 'furnishings:plant')).toBe(true)
  })

  test('URL safety guards block dangerous schemes and path traversal', () => {
    expect(isSafeAssetBaseUrl('/assets/models/sofa.glb')).toBe(true)
    expect(isSafeAssetBaseUrl('https://cdn.example.com/furnishings/oak.glb')).toBe(true)
    expect(isSafeAssetBaseUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeAssetBaseUrl('data:model/gltf-binary;base64,AAAA')).toBe(false)
    expect(isSafeAssetBaseUrl('file:///etc/passwd')).toBe(false)
    expect(isSafeAssetBaseUrl('//evil.example.com/x.glb')).toBe(false)
    expect(isSafeAssetBaseUrl('/assets/../secrets.glb')).toBe(false)
    expect(isSafeHttpUrl('https://example.com/spec')).toBe(true)
    expect(isSafeHttpUrl('/relative/path')).toBe(false)
  })

  test('csvCell neutralizes formula injection payloads', () => {
    expect(csvCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)")
    expect(csvCell('+cmd|calc')).toBe("'+cmd|calc")
    expect(csvCell('-2+3')).toBe("'-2+3")
    expect(csvCell('@HYPERLINK("http://x")')).toBe(`"'@HYPERLINK(""http://x"")"`)
    expect(csvCell('Normal Living Room')).toBe('Normal Living Room')
  })

  test('schedule & CSI BOM compute electrical handoff, budget tiers, markup, tax, and safe CSV', () => {
    const nodes = {
      frnasm_1: {
        id: 'frnasm_1',
        type: 'furnishings:assembly',
        stylePreset: 'modern',
        budgetTier: 'mid-tier',
        season: 'autumn',
      },
      frnitm_1: {
        id: 'frnitm_1',
        type: 'furnishings:item',
        itemKind: 'sofa-3seat',
        name: '3-Seat Upholstered Sofa',
        roomName: 'Living Room',
        quantity: 1,
        notes: '=HYPERLINK("bad")',
      },
      frnav_1: {
        id: 'frnav_1',
        type: 'furnishings:electronics',
        itemKind: 'desktop-pc-dual-monitor',
        name: 'Dual-27" Desktop PC Workstation',
        roomName: 'Home Office',
        wattageW: 520,
        quantity: 2,
      },
      frnplt_1: {
        id: 'frnplt_1',
        type: 'furnishings:plant',
        plantKind: 'tree-oak-deciduous',
        name: 'Mature Red Oak Shade Tree',
        zoneName: 'Front Yard',
        species: 'Quercus rubra',
        maturity: 'mature',
        season: 'autumn',
        quantity: 1,
      },
    }

    const schedule = buildFurnishingsSchedule(nodes)
    expect(schedule.totalItems).toBe(3)
    expect(schedule.totalUnits).toBe(4)
    expect(schedule.botanicalCount).toBe(1)
    expect(schedule.electronicsCount).toBe(2)
    expect(schedule.electricalDemand.totalPlugInWattageW).toBe(1040)
    expect(schedule.electricalDemand.recommended15ACircuits).toBe(1)

    const bom = buildFurnishingsBom(nodes, { markupPct: 10, salesTaxPct: 8, schedule })
    const expectedSub =
      getFurnishingSpec('sofa-3seat')!.estUnitPriceUsd +
      getFurnishingSpec('desktop-pc-dual-monitor')!.estUnitPriceUsd * 2 +
      getFurnishingSpec('tree-oak-deciduous')!.estUnitPriceUsd
    expect(bom.subtotalUsd).toBe(expectedSub)
    expect(bom.byCsiDivision['12 52 00']).toBe(1650)
    expect(bom.byCsiDivision['27 41 00']).toBe(4900)
    expect(bom.byCsiDivision['32 93 00']).toBe(680)
    expect(bom.grandTotalUsd).toBeGreaterThan(bom.subtotalUsd)

    const schedCsv = formatFurnishingsScheduleCsv(schedule)
    expect(schedCsv).toContain("'=HYPERLINK")
    const bomCsv = formatFurnishingsBomCsv(bom)
    expect(bomCsv).toContain('Grand Total')
    expect(bomCsv).toContain('32 93 00')
  })
})
