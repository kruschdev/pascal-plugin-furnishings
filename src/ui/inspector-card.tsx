'use client'

/**
 * InspectorExtension card for `furnishings:item`, `furnishings:electronics`,
 * `furnishings:plant`, and `furnishings:assembly`.
 * Supports live sibling item swapping, finish/screen-size/maturity/season/pot controls,
 * and per-node ergonomics/clearance/AV/botanical diagnostics in one undo step.
 */

import { type AnyNode, runAsSingleSceneHistoryStep } from '@pascal-app/core'
import { useScene } from '@pascal-app/editor'
import { useMemo } from 'react'
import { furnishingsAgentOperations } from '../agent-operations'
import { auditSceneFurnishings, getFurnishingSpec, getSwapCandidates } from '../furnishings'
import {
  BUDGET_TIERS,
  DOMAIN_COLORS,
  DOMAIN_LABELS,
  ELECTRONICS_FINISHES,
  FABRIC_FINISHES,
  METAL_FINISHES,
  PLANT_MATURITIES,
  PLANT_SEASONS,
  POT_STYLES,
  SCREEN_STATES,
  STYLE_PRESET_PALETTES,
  STYLE_PRESETS,
  type SceneNodeLike,
  WOOD_FINISHES,
} from '../furnishings/types'

const selectStyle = {
  width: '100%',
  padding: '5px 7px',
  borderRadius: 6,
  background: 'var(--bg-secondary, rgba(255,255,255,0.06))',
  border: '1px solid var(--border, rgba(255,255,255,0.16))',
  color: 'inherit',
  fontSize: 11.5,
} as const

export default function FurnishingsInspectorCard({ node }: { node?: AnyNode }) {
  const nodes = useScene((s) => s.nodes)
  const updateNodes = useScene((s) => s.updateNodes)

  const raw = node as unknown as SceneNodeLike | undefined
  const nodeType = raw?.type ?? ''
  const isAssembly = nodeType === 'furnishings:assembly'
  const isManaged =
    nodeType === 'furnishings:item' ||
    nodeType === 'furnishings:electronics' ||
    nodeType === 'furnishings:plant'

  const kind = isManaged ? String(raw?.itemKind ?? raw?.plantKind ?? '') : ''
  const spec = useMemo(() => (kind ? getFurnishingSpec(kind) : undefined), [kind])
  const siblings = useMemo(() => (kind ? getSwapCandidates(kind, 24) : []), [kind])

  const auditResult = useMemo(() => {
    if (!raw?.id || (!isManaged && !isAssembly)) return null
    return auditSceneFurnishings(nodes as unknown as Readonly<Record<string, SceneNodeLike>>)
  }, [nodes, raw?.id, isManaged, isAssembly])

  const nodeFindings = useMemo(() => {
    if (!raw?.id || !isManaged || !auditResult) return []
    return auditResult.findings.filter((f) => f.nodeId === raw.id || f.relatedNodeId === raw.id)
  }, [auditResult, raw?.id, isManaged])

  if (!raw || (!isManaged && !isAssembly)) return null

  if (isAssembly) {
    const updateAssembly = (patch: Record<string, unknown>) => {
      runAsSingleSceneHistoryStep(useScene, () => {
        updateNodes([{ id: raw.id as AnyNode['id'], data: patch }])
      })
    }
    return (
      <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
        <div
          style={{
            padding: '6px 8px',
            borderRadius: 6,
            background: 'rgba(34,197,94,0.14)',
            border: '1px solid rgba(34,197,94,0.55)',
            display: 'flex',
            justifyContent: 'space-between',
            fontWeight: 700,
            fontSize: 11,
          }}
        >
          <span>FF&E & Landscape Package</span>
          <span>Zone {String(raw.hardinessZone ?? '7b')}</span>
        </div>
        <div style={{ fontWeight: 600 }}>{raw.name || 'FF&E & Landscape Staging Package'}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Style Preset</span>
            <select
              value={String(raw.stylePreset ?? 'mid-century')}
              onChange={(e) => updateAssembly({ stylePreset: e.target.value })}
              style={selectStyle}
            >
              {STYLE_PRESETS.map((s) => (
                <option key={s} value={s}>{STYLE_PRESET_PALETTES[s].label}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Budget Tier</span>
            <select
              value={String(raw.budgetTier ?? 'mid-tier')}
              onChange={(e) => updateAssembly({ budgetTier: e.target.value })}
              style={selectStyle}
            >
              {BUDGET_TIERS.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2, gridColumn: '1 / -1' }}>
            <span>Botanical Season</span>
            <select
              value={String(raw.season ?? 'summer')}
              onChange={(e) => updateAssembly({ season: e.target.value })}
              style={selectStyle}
            >
              {PLANT_SEASONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        {auditResult && (
          <div style={{ fontSize: 11, opacity: 0.85 }}>
            Scene Audit: <strong>{auditResult.errorCount}</strong> error(s), <strong>{auditResult.warningCount}</strong> warning(s) across {auditResult.totalItemsAudited} item(s).
          </div>
        )}
      </div>
    )
  }

  const applySwap = (patchInput: Record<string, unknown>) => {
    try {
      const currentNodes = useScene.getState().nodes
      const res = furnishingsAgentOperations.furnishings_swap_item(
        currentNodes as unknown as Parameters<typeof furnishingsAgentOperations.furnishings_swap_item>[0],
        { nodeId: raw.id, ...patchInput },
      )
      if (res.changes.update && res.changes.update.length > 0) {
        runAsSingleSceneHistoryStep(useScene, () => {
          updateNodes(
            (res.changes.update ?? []).map((u) => ({
              id: u.id as AnyNode['id'],
              data: u.patch,
            })),
          )
        })
      }
    } catch {
      // Ignore transient swap refusal if the selected node was concurrently removed
    }
  }

  const accent = spec ? DOMAIN_COLORS[spec.domain] : '#22c55e'

  return (
    <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
      <div
        style={{
          padding: '6px 8px',
          borderRadius: 6,
          background: `${accent}22`,
          border: `1px solid ${accent}88`,
          display: 'flex',
          justifyContent: 'space-between',
          fontWeight: 700,
          fontSize: 11,
        }}
      >
        <span>{spec ? DOMAIN_LABELS[spec.domain] : nodeType}</span>
        <span>CSI {spec?.csiDivision ?? '12 52 00'}</span>
      </div>

      <div style={{ fontWeight: 600 }}>{raw.name || spec?.label || kind}</div>

      {siblings.length > 1 && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11 }}>
          <span style={{ fontWeight: 600 }}>Swap Item / Species ({siblings.length} options):</span>
          <select value={kind} onChange={(e) => applySwap({ newKind: e.target.value })} style={selectStyle}>
            {siblings.map((cand) => (
              <option key={cand.kind} value={cand.kind}>
                {cand.label} (${cand.estUnitPriceUsd})
              </option>
            ))}
          </select>
        </label>
      )}

      {nodeType === 'furnishings:item' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Wood Finish</span>
            <select
              value={String(raw.woodFinish ?? 'american-walnut')}
              onChange={(e) => applySwap({ woodFinish: e.target.value })}
              style={selectStyle}
            >
              {WOOD_FINISHES.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Fabric / Rug</span>
            <select
              value={String(raw.fabricFinish ?? 'warm-linen')}
              onChange={(e) => applySwap({ fabricFinish: e.target.value })}
              style={selectStyle}
            >
              {FABRIC_FINISHES.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2, gridColumn: '1 / -1' }}>
            <span>Metal Hardware</span>
            <select
              value={String(
                raw.metalFinish ?? (kind === 'vent-grate-floor-brass' ? 'brushed-brass' : 'matte-black'),
              )}
              onChange={(e) => applySwap({ metalFinish: e.target.value })}
              style={selectStyle}
            >
              {METAL_FINISHES.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {nodeType === 'furnishings:electronics' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Chassis Finish</span>
            <select
              value={String(raw.finish ?? 'matte-black')}
              onChange={(e) => applySwap({ electronicsFinish: e.target.value })}
              style={selectStyle}
            >
              {ELECTRONICS_FINISHES.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Display Mode</span>
            <select
              value={String(raw.screenState ?? 'ambient')}
              onChange={(e) => applySwap({ screenState: e.target.value })}
              style={selectStyle}
            >
              {SCREEN_STATES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          {(kind === 'tv-oled-wall' || kind === 'tv-oled-stand' || kind === 'projector-screen') && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 2, gridColumn: '1 / -1' }}>
              <span>Screen Size Preset (in)</span>
              <select
                value={Number(raw.screenDiagonalIn ?? 65)}
                onChange={(e) => applySwap({ screenDiagonalIn: Number(e.target.value) })}
                style={selectStyle}
              >
                {[42, 48, 55, 65, 77, 83, 98, 100, 120].map((sz) => (
                  <option key={sz} value={sz}>{sz}" Diagonal</option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {nodeType === 'furnishings:plant' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Maturity</span>
            <select
              value={String(raw.maturity ?? 'mature')}
              onChange={(e) => applySwap({ maturity: e.target.value })}
              style={selectStyle}
            >
              {PLANT_MATURITIES.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>Season</span>
            <select
              value={String(raw.season ?? 'summer')}
              onChange={(e) => applySwap({ season: e.target.value })}
              style={selectStyle}
            >
              {PLANT_SEASONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2, gridColumn: '1 / -1' }}>
            <span>Pot / Planter Style</span>
            <select
              value={String(raw.potStyle ?? 'none')}
              onChange={(e) => applySwap({ potStyle: e.target.value })}
              style={selectStyle}
            >
              {POT_STYLES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {nodeFindings.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {nodeFindings.map((f, idx) => (
            <div
              key={`${f.code}-${idx}`}
              style={{
                padding: '6px 8px',
                borderRadius: 6,
                fontSize: 11,
                border: `1px solid ${f.severity === 'error' ? '#f87171' : f.severity === 'warning' ? '#fbbf24' : '#38bdf8'}`,
                background:
                  f.severity === 'error'
                    ? 'rgba(248,113,113,0.12)'
                    : f.severity === 'warning'
                      ? 'rgba(251,191,36,0.12)'
                      : 'rgba(56,189,248,0.12)',
              }}
            >
              <strong>{f.code}</strong>: {f.message}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
