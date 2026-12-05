'use client'

/**
 * Left-rail EditorHostPanel for `krusch:furnishings`.
 * Auto-Furnish & Landscape controls, searchable 7-domain 86-item catalog browser,
 * precision X/Z/Yaw placement, and live staging + audit summary.
 */

import { type AnyNode, emitter, runAsSingleSceneHistoryStep } from '@pascal-app/core'
import { openEditorView, useScene, useViewer } from '@pascal-app/editor'
import { useEffect, useMemo, useState } from 'react'
import { furnishingsAgentOperations } from '../agent-operations'
import {
  FURNISHINGS_CATALOG,
  auditSceneFurnishings,
  buildFurnishingsBom,
  buildFurnishingsSchedule,
  classifyRoomStagingKind,
  extractBuildingFurnishingsAnatomy,
  searchFurnishingsCatalog,
} from '../furnishings'
import {
  BUDGET_TIERS,
  type BudgetTier,
  DOMAIN_COLORS,
  DOMAIN_LABELS,
  FURNISHING_DOMAINS,
  type FurnishingCatalogItem,
  type FurnishingDomain,
  PLANT_SEASONS,
  type PlantSeason,
  STYLE_PRESET_PALETTES,
  STYLE_PRESETS,
  type SceneNodeLike,
  type StylePreset,
} from '../furnishings/types'
import { FURNISHINGS_SCHEDULE_VIEW_ID } from '../render'
import { useFurnishingsUi } from './store'

const inputStyle = {
  width: '100%',
  padding: '5px 7px',
  borderRadius: 6,
  background: 'var(--bg-secondary, rgba(255,255,255,0.06))',
  border: '1px solid var(--border, rgba(255,255,255,0.16))',
  color: 'inherit',
  fontSize: 12,
} as const

function fmtUsd(n: number): string {
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
}

function resolveActiveLevel(nodes: Readonly<Record<string, AnyNode>>, selectedLevelId: string | null): string | null {
  if (selectedLevelId && nodes[selectedLevelId]) return selectedLevelId
  for (const n of Object.values(nodes)) {
    if (n.type === 'level') return n.id
  }
  return null
}

export default function FurnishingsHostPanel() {
  const nodes = useScene((s) => s.nodes)
  const createNodes = useScene((s) => s.createNodes)
  const updateNodes = useScene((s) => s.updateNodes)
  const deleteNodes = useScene((s) => s.deleteNodes)
  const selectedLevelId = useViewer((s) => s.selection.levelId)

  const {
    stylePreset,
    budgetTier,
    season,
    includeInteriorFurniture,
    includeElectronics,
    includeHouseplants,
    includeRugsAndDecor,
    includeExteriorLandscaping,
    searchQuery,
    activeDomain,
    defaultRoomName,
    placeX,
    placeZ,
    placeRotDeg,
    markupPct,
    salesTaxPct,
    lockedRooms,
    setStylePreset,
    setBudgetTier,
    setSeason,
    setIncludeInteriorFurniture,
    setIncludeElectronics,
    setIncludeHouseplants,
    setIncludeRugsAndDecor,
    setIncludeExteriorLandscaping,
    setSearchQuery,
    setActiveDomain,
    setDefaultRoomName,
    setPlaceX,
    setPlaceZ,
    setPlaceRotDeg,
    toggleLockedRoom,
    clearLockedRooms,
  } = useFurnishingsUi()

  const [statusMsg, setStatusMsg] = useState<string>('')
  const [lastPlacedId, setLastPlacedId] = useState<string | null>(null)

  const sceneRec = nodes as unknown as Readonly<Record<string, SceneNodeLike>>
  const assemblyNode = useMemo(
    () => Object.values(sceneRec).find((n) => n.type === 'furnishings:assembly'),
    [sceneRec],
  )

  useEffect(() => {
    if (!assemblyNode) return
    const ui = useFurnishingsUi.getState()
    if (
      typeof assemblyNode.stylePreset === 'string' &&
      (STYLE_PRESETS as readonly string[]).includes(assemblyNode.stylePreset) &&
      assemblyNode.stylePreset !== ui.stylePreset
    ) {
      setStylePreset(assemblyNode.stylePreset as StylePreset)
    }
    if (
      typeof assemblyNode.budgetTier === 'string' &&
      (BUDGET_TIERS as readonly string[]).includes(assemblyNode.budgetTier) &&
      assemblyNode.budgetTier !== ui.budgetTier
    ) {
      setBudgetTier(assemblyNode.budgetTier as BudgetTier)
    }
    if (
      typeof assemblyNode.season === 'string' &&
      (PLANT_SEASONS as readonly string[]).includes(assemblyNode.season) &&
      assemblyNode.season !== ui.season
    ) {
      setSeason(assemblyNode.season as PlantSeason)
    }
    if (typeof assemblyNode.includeElectronics === 'boolean' && assemblyNode.includeElectronics !== ui.includeElectronics) {
      setIncludeElectronics(assemblyNode.includeElectronics)
    }
    if (typeof assemblyNode.includeHouseplants === 'boolean' && assemblyNode.includeHouseplants !== ui.includeHouseplants) {
      setIncludeHouseplants(assemblyNode.includeHouseplants)
    }
    if (typeof assemblyNode.includeRugsAndDecor === 'boolean' && assemblyNode.includeRugsAndDecor !== ui.includeRugsAndDecor) {
      setIncludeRugsAndDecor(assemblyNode.includeRugsAndDecor)
    }
    if (
      typeof assemblyNode.includeExteriorLandscaping === 'boolean' &&
      assemblyNode.includeExteriorLandscaping !== ui.includeExteriorLandscaping
    ) {
      setIncludeExteriorLandscaping(assemblyNode.includeExteriorLandscaping)
    }
  }, [
    assemblyNode?.id,
    assemblyNode?.stylePreset,
    assemblyNode?.budgetTier,
    assemblyNode?.season,
    assemblyNode?.includeElectronics,
    assemblyNode?.includeHouseplants,
    assemblyNode?.includeRugsAndDecor,
    assemblyNode?.includeExteriorLandscaping,
    setStylePreset,
    setBudgetTier,
    setSeason,
    setIncludeElectronics,
    setIncludeHouseplants,
    setIncludeRugsAndDecor,
    setIncludeExteriorLandscaping,
  ])

  const schedule = useMemo(
    () => buildFurnishingsSchedule(sceneRec, { budgetTier, stylePreset, season }),
    [sceneRec, budgetTier, stylePreset, season],
  )
  const bom = useMemo(
    () => buildFurnishingsBom(sceneRec, { markupPct, salesTaxPct, schedule }),
    [sceneRec, markupPct, salesTaxPct, schedule],
  )
  const audit = useMemo(() => auditSceneFurnishings(sceneRec), [sceneRec])
  const detectedRooms = useMemo(() => extractBuildingFurnishingsAnatomy(sceneRec, null).rooms, [sceneRec])
  const activeLockedRooms = useMemo(() => {
    const validIds = new Set(detectedRooms.map((r) => r.id))
    return lockedRooms.filter((id) => validIds.has(id))
  }, [detectedRooms, lockedRooms])
  const duplicateRoomNames = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of detectedRooms) {
      const k = r.name.trim().toLowerCase()
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([k]) => k))
  }, [detectedRooms])

  const syncAssemblySettings = (
    patch: Partial<{
      stylePreset: StylePreset
      budgetTier: BudgetTier
      season: PlantSeason
      includeElectronics: boolean
      includeHouseplants: boolean
      includeRugsAndDecor: boolean
      includeExteriorLandscaping: boolean
    }>,
  ) => {
    const allNodes = Object.values(useScene.getState().nodes) as unknown as SceneNodeLike[]
    const assembly = allNodes.find((n) => n.type === 'furnishings:assembly')
    if (!assembly) return
    runAsSingleSceneHistoryStep(useScene, () => {
      updateNodes([{ id: assembly.id as AnyNode['id'], data: patch as Partial<AnyNode> }])
    })
  }

  const catalogMatches = useMemo(
    () =>
      searchFurnishingsCatalog({
        query: searchQuery,
        domain: activeDomain,
        limit: FURNISHINGS_CATALOG.length,
      }),
    [searchQuery, activeDomain],
  )

  const handleAutoPopulate = () => {
    const levelId = resolveActiveLevel(nodes, selectedLevelId)
    if (!levelId) {
      setStatusMsg('No building level found in scene.')
      return
    }
    try {
      const res = furnishingsAgentOperations.furnishings_autopopulate(
        nodes as unknown as Parameters<typeof furnishingsAgentOperations.furnishings_autopopulate>[0],
        {
          stylePreset,
          budgetTier,
          season,
          includeInteriorFurniture,
          includeElectronics,
          includeHouseplants,
          includeRugsAndDecor,
          includeExteriorLandscaping,
          clearExisting: true,
          ...(activeLockedRooms.length > 0 ? { preserveRooms: activeLockedRooms } : {}),
        },
        { activeLevelId: levelId } as Parameters<typeof furnishingsAgentOperations.furnishings_autopopulate>[2],
      )
      runAsSingleSceneHistoryStep(useScene, () => {
        if (res.changes.delete && res.changes.delete.length > 0) {
          deleteNodes(res.changes.delete as AnyNode['id'][])
        }
        if (res.changes.create && res.changes.create.length > 0) {
          createNodes(
            res.changes.create.map((c) => ({
              node: c.node,
              parentId: c.parentId as AnyNode['id'],
            })),
          )
        }
      })
      setLastPlacedId(null)
      setStatusMsg(res.result.summary)
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Auto-populate failed.')
    }
  }

  const handleClearAll = () => {
    const ids = Object.values(nodes)
      .filter((n) => n.type.startsWith('furnishings:'))
      .map((n) => n.id)
    if (ids.length === 0) return
    runAsSingleSceneHistoryStep(useScene, () => {
      deleteNodes(ids as AnyNode['id'][])
    })
    setLastPlacedId(null)
    setStatusMsg(`Removed ${ids.length} furnishings & botanical node(s).`)
  }

  const handlePlace = (item: FurnishingCatalogItem) => {
    const levelId = resolveActiveLevel(nodes, selectedLevelId)
    if (!levelId) {
      setStatusMsg('No building level found in scene.')
      return
    }
    const px = placeX.trim() !== '' && Number.isFinite(Number(placeX)) ? Number(placeX) : 0
    const pz = placeZ.trim() !== '' && Number.isFinite(Number(placeZ)) ? Number(placeZ) : 0
    const rotRad = (placeRotDeg * Math.PI) / 180
    const ctx = { activeLevelId: levelId } as Parameters<typeof furnishingsAgentOperations.furnishings_place_item>[2]

    try {
      const trimmedZone = defaultRoomName.trim()
      const zoneKind = classifyRoomStagingKind(trimmedZone)
      const isOutdoorLabel = trimmedZone.length > 0 && (zoneKind === 'yard' || zoneKind === 'patio')
      const plantZoneName = item.indoorOnly
        ? trimmedZone || 'Living Room'
        : item.outdoorOnly
          ? isOutdoorLabel
            ? trimmedZone
            : 'Yard'
          : trimmedZone || 'Yard'
      const res =
        item.nodeType === 'furnishings:plant'
          ? furnishingsAgentOperations.furnishings_place_plant(
              nodes as unknown as Parameters<typeof furnishingsAgentOperations.furnishings_place_plant>[0],
              {
                plantKind: item.kind,
                position: [px, 0, pz],
                rotation: rotRad,
                zoneName: plantZoneName,
                season,
              },
              ctx,
            )
          : item.nodeType === 'furnishings:electronics'
            ? furnishingsAgentOperations.furnishings_place_electronics(
                nodes as unknown as Parameters<typeof furnishingsAgentOperations.furnishings_place_electronics>[0],
                {
                  itemKind: item.kind,
                  position: [px, item.defaultElevationM, pz],
                  rotation: rotRad,
                  roomName: defaultRoomName,
                },
                ctx,
              )
            : furnishingsAgentOperations.furnishings_place_item(
                nodes as unknown as Parameters<typeof furnishingsAgentOperations.furnishings_place_item>[0],
                {
                  itemKind: item.kind,
                  position: [px, item.defaultElevationM, pz],
                  rotation: rotRad,
                  roomName: defaultRoomName,
                  stylePreset,
                },
                ctx,
              )

      if (res.changes.create && res.changes.create.length > 0) {
        runAsSingleSceneHistoryStep(useScene, () => {
          createNodes(
            (res.changes.create ?? []).map((c) => ({
              node: c.node,
              parentId: c.parentId as AnyNode['id'],
            })),
          )
        })
        setLastPlacedId(res.result.nodeId)
        setStatusMsg(`Placed ${item.label} at (${px.toFixed(1)}, ${pz.toFixed(1)}).`)
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Placement failed.')
    }
  }

  const canFocusLast = Boolean(lastPlacedId && nodes[lastPlacedId as AnyNode['id']])

  const handleFocusLast = () => {
    if (!lastPlacedId || !nodes[lastPlacedId as AnyNode['id']]) return
    emitter.emit('camera-controls:frame' as never, { nodeIds: [lastPlacedId] } as never)
  }

  return (
    <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
      {/* Live KPI Banner */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 6,
          padding: 8,
          borderRadius: 8,
          background: 'rgba(15,23,42,0.45)',
          border: '1px solid var(--border, rgba(255,255,255,0.12))',
        }}
      >
        <div>
          <div style={{ fontSize: 10, opacity: 0.7 }}>STAGED ITEMS</div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{schedule.totalUnits}</div>
        </div>
        <div>
          <div style={{ fontSize: 10, opacity: 0.7 }}>FF&E + LANDSCAPE</div>
          <div style={{ fontWeight: 700, fontSize: 14, color: '#4ade80' }}>{fmtUsd(bom.grandTotalUsd)}</div>
        </div>
        <div>
          <div style={{ fontSize: 10, opacity: 0.7 }}>PLUG-IN AV / PC LOAD</div>
          <div style={{ fontWeight: 700, color: '#38bdf8' }}>{schedule.electricalDemand.totalPlugInWattageW} W</div>
        </div>
        <div>
          <div style={{ fontSize: 10, opacity: 0.7 }}>LAYOUT AUDIT</div>
          <div style={{ fontWeight: 700, color: audit.errorCount > 0 ? '#f87171' : '#4ade80' }}>
            {audit.errorCount} err · {audit.warningCount} warn
          </div>
        </div>
      </div>

      {/* Auto-Furnish & Landscape Section */}
      <div
        style={{
          padding: 8,
          borderRadius: 8,
          border: '1px solid var(--border, rgba(255,255,255,0.12))',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 12 }}>Auto-Furnish & Exterior Landscape</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11 }}>
            <span>Style Preset</span>
            <select
              value={stylePreset}
              onChange={(e) => {
                const next = e.target.value as StylePreset
                setStylePreset(next)
                syncAssemblySettings({ stylePreset: next })
              }}
              style={inputStyle}
            >
              {STYLE_PRESETS.map((s) => (
                <option key={s} value={s}>
                  {STYLE_PRESET_PALETTES[s].label}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11 }}>
            <span>Season</span>
            <select
              value={season}
              onChange={(e) => {
                const next = e.target.value as PlantSeason
                setSeason(next)
                syncAssemblySettings({ season: next })
              }}
              style={inputStyle}
            >
              {PLANT_SEASONS.map((s) => (
                <option key={s} value={s}>
                  {s[0]!.toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11 }}>
          <span>Budget Tier</span>
          <select
            value={budgetTier}
            onChange={(e) => {
              const next = e.target.value as BudgetTier
              setBudgetTier(next)
              syncAssemblySettings({ budgetTier: next })
            }}
            style={inputStyle}
          >
            {BUDGET_TIERS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input type="checkbox" checked={includeInteriorFurniture} onChange={(e) => setIncludeInteriorFurniture(e.target.checked)} />
            Furniture
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={includeElectronics}
              onChange={(e) => {
                const next = e.target.checked
                setIncludeElectronics(next)
                syncAssemblySettings({ includeElectronics: next })
              }}
            />
            TVs / Audio / PC
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={includeHouseplants}
              onChange={(e) => {
                const next = e.target.checked
                setIncludeHouseplants(next)
                syncAssemblySettings({ includeHouseplants: next })
              }}
            />
            Houseplants
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <input
              type="checkbox"
              checked={includeRugsAndDecor}
              onChange={(e) => {
                const next = e.target.checked
                setIncludeRugsAndDecor(next)
                syncAssemblySettings({ includeRugsAndDecor: next })
              }}
            />
            Rugs & Lamps
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, gridColumn: '1 / -1' }}>
            <input
              type="checkbox"
              checked={includeExteriorLandscaping}
              onChange={(e) => {
                const next = e.target.checked
                setIncludeExteriorLandscaping(next)
                syncAssemblySettings({ includeExteriorLandscaping: next })
              }}
            />
            Exterior Trees, Bushes & Privacy Hedges
          </label>
        </div>
        {detectedRooms.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5, opacity: 0.8 }}>
              <span>Lock Rooms to Keep ({activeLockedRooms.length})</span>
              {activeLockedRooms.length > 0 && (
                <button
                  type="button"
                  onClick={clearLockedRooms}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#38bdf8',
                    fontSize: 10.5,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Unlock all
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {detectedRooms.map((room) => {
                const locked = activeLockedRooms.includes(room.id)
                const isDup = duplicateRoomNames.has(room.name.trim().toLowerCase())
                const levelNode = room.levelId ? sceneRec[room.levelId] : undefined
                const levelTag =
                  isDup && typeof levelNode?.name === 'string' && levelNode.name.trim()
                    ? ` (${levelNode.name.trim()})`
                    : ''
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => toggleLockedRoom(room.id)}
                    style={{
                      padding: '3px 7px',
                      borderRadius: 999,
                      fontSize: 10.5,
                      cursor: 'pointer',
                      border: locked
                        ? '1px solid rgba(251, 191, 36, 0.7)'
                        : '1px solid var(--border, rgba(255,255,255,0.16))',
                      background: locked ? 'rgba(251, 191, 36, 0.16)' : 'rgba(255,255,255,0.04)',
                      color: locked ? '#fde68a' : 'inherit',
                      fontWeight: locked ? 700 : 400,
                    }}
                    title={locked ? 'Locked: kept untouched on regenerate' : 'Click to lock this room'}
                  >
                    {locked ? '🔒 ' : ''}{room.name}{levelTag}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={handleAutoPopulate}
            style={{
              flex: 1,
              padding: '7px 10px',
              borderRadius: 6,
              border: 'none',
              background: '#22c55e',
              color: '#052e16',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Auto-Furnish & Plant
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            style={{
              padding: '7px 10px',
              borderRadius: 6,
              border: '1px solid rgba(248,113,113,0.4)',
              background: 'rgba(248,113,113,0.12)',
              color: '#fca5a5',
              cursor: 'pointer',
            }}
          >
            Clear
          </button>
        </div>
        <button
          type="button"
          onClick={() => openEditorView(FURNISHINGS_SCHEDULE_VIEW_ID)}
          style={{
            padding: '6px 10px',
            borderRadius: 6,
            border: '1px solid rgba(56,189,248,0.4)',
            background: 'rgba(56,189,248,0.12)',
            color: '#7dd3fc',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Open FF&E, AV & Landscape Schedule
        </button>
      </div>

      {/* Placement Coordinates */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 5, fontSize: 11 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>X (m)</span>
          <input type="text" placeholder="0" value={placeX} onChange={(e) => setPlaceX(e.target.value)} style={inputStyle} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Z (m)</span>
          <input type="text" placeholder="0" value={placeZ} onChange={(e) => setPlaceZ(e.target.value)} style={inputStyle} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>Yaw (°)</span>
          <select value={placeRotDeg} onChange={(e) => setPlaceRotDeg(Number(e.target.value))} style={inputStyle}>
            {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => (
              <option key={d} value={d}>
                {d}°
              </option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          type="text"
          placeholder="Room / Zone label"
          value={defaultRoomName}
          onChange={(e) => setDefaultRoomName(e.target.value)}
          style={{ ...inputStyle, flex: 1 }}
        />
        {canFocusLast && (
          <button
            type="button"
            onClick={handleFocusLast}
            style={{
              padding: '5px 8px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: 11,
            }}
          >
            Focus
          </button>
        )}
      </div>

      {statusMsg && (
        <div
          style={{
            padding: '6px 8px',
            borderRadius: 6,
            background: 'rgba(34,197,94,0.12)',
            border: '1px solid rgba(34,197,94,0.35)',
            fontSize: 11,
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* Searchable Catalog */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input
          type="search"
          placeholder={`Search ${FURNISHINGS_CATALOG.length} furnishings, TVs, speakers, trees, bushes...`}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={inputStyle}
        />
        <select
          value={activeDomain}
          onChange={(e) => setActiveDomain(e.target.value as FurnishingDomain | '')}
          style={inputStyle}
        >
          <option value="">{`All 7 Domains (${FURNISHINGS_CATALOG.length} items — No Cabinetry)`}</option>
          {FURNISHING_DOMAINS.map((dom) => (
            <option key={dom} value={dom}>
              {DOMAIN_LABELS[dom]}
            </option>
          ))}
        </select>

        <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
          {catalogMatches.map((item) => (
            <div
              key={item.kind}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                border: `1px solid ${DOMAIN_COLORS[item.domain]}44`,
                background: 'rgba(255,255,255,0.03)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.label}
                </div>
                <div style={{ fontSize: 10, opacity: 0.72 }}>
                  {DOMAIN_LABELS[item.domain]} · {item.widthM}×{item.depthM}×{item.heightM}m · {fmtUsd(item.estUnitPriceUsd)}
                  {item.wattageW > 0 ? ` · ${item.wattageW}W` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handlePlace(item)}
                style={{
                  padding: '4px 9px',
                  borderRadius: 5,
                  border: 'none',
                  background: DOMAIN_COLORS[item.domain],
                  color: '#0f172a',
                  fontWeight: 700,
                  fontSize: 11,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                Place
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
