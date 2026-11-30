'use client'

/**
 * Full-pane 5-tab EditorHostView (`krusch:furnishings:schedule`):
 * 1. Room Staging
 * 2. Electronics & Electrical Load Handoff
 * 3. Landscape & Botanicals
 * 4. Ergonomics & Clearance Audit
 * 5. CSI Div 12 / 23 / 26 / 27 / 32 Priced BOM & CSV Export
 */

import { useScene } from '@pascal-app/editor'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  auditSceneFurnishings,
  buildFurnishingsBom,
  buildFurnishingsSchedule,
  formatFurnishingsBomCsv,
  formatFurnishingsScheduleCsv,
} from '../furnishings'
import type { SceneNodeLike } from '../furnishings/types'
import { type FurnishingsScheduleTab, useFurnishingsUi } from './store'

function fmtUsd(v: number): string {
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const TABS: readonly { id: FurnishingsScheduleTab; label: string }[] = [
  { id: 'rooms', label: 'Room Staging' },
  { id: 'electronics', label: 'Electronics & Power' },
  { id: 'botanicals', label: 'Trees & Plants' },
  { id: 'audit', label: 'Ergonomics & Audit' },
  { id: 'bom', label: 'CSI BOM & CSV' },
]

export default function FurnishingsScheduleView() {
  const nodes = useScene((s) => s.nodes)
  const {
    stylePreset,
    budgetTier,
    season,
    scheduleTab,
    setScheduleTab,
    markupPct,
    salesTaxPct,
    setMarkupPct,
    setSalesTaxPct,
  } = useFurnishingsUi()
  const [copiedMsg, setCopiedMsg] = useState('')
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const sceneRec = nodes as unknown as Readonly<Record<string, SceneNodeLike>>
  const schedule = useMemo(
    () => buildFurnishingsSchedule(sceneRec, { budgetTier, stylePreset, season }),
    [sceneRec, budgetTier, stylePreset, season],
  )
  const bom = useMemo(
    () => buildFurnishingsBom(sceneRec, { markupPct, salesTaxPct, schedule }),
    [sceneRec, markupPct, salesTaxPct, schedule],
  )
  const audit = useMemo(() => auditSceneFurnishings(sceneRec), [sceneRec])

  const copyCsv = async (kind: 'schedule' | 'bom') => {
    const csv = kind === 'bom' ? formatFurnishingsBomCsv(bom) : formatFurnishingsScheduleCsv(schedule)
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    try {
      await navigator.clipboard.writeText(csv)
      if (!mountedRef.current) return
      setCopiedMsg(`Copied ${kind.toUpperCase()} CSV (${csv.split('\n').length} rows)`)
      toastTimerRef.current = setTimeout(() => {
        setCopiedMsg('')
        toastTimerRef.current = null
      }, 2500)
    } catch {
      if (!mountedRef.current) return
      setCopiedMsg('Clipboard unavailable in this host.')
    }
  }

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12.5, height: '100%', overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>FF&E, Electronics & Landscape Botanicals Schedule</h2>
          <div style={{ opacity: 0.72, fontSize: 11.5 }}>
            {schedule.totalUnits} total units · {schedule.electronicsCount} AV/PC devices ({schedule.electricalDemand.totalPlugInWattageW}W / {schedule.electricalDemand.estimatedAmps120V}A) · {schedule.botanicalCount} trees & plants · Grand Total {fmtUsd(bom.grandTotalUsd)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={() => void copyCsv('schedule')}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.06)', color: 'inherit', cursor: 'pointer' }}
          >
            Copy Schedule CSV
          </button>
          <button
            type="button"
            onClick={() => void copyCsv('bom')}
            style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#22c55e', color: '#052e16', fontWeight: 700, cursor: 'pointer' }}
          >
            Copy CSI BOM CSV
          </button>
        </div>
      </div>

      {copiedMsg && <div style={{ fontSize: 11.5, color: '#4ade80' }}>{copiedMsg}</div>}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid rgba(255,255,255,0.12)', paddingBottom: 8, flexWrap: 'wrap' }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setScheduleTab(tab.id)}
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.16)',
              background: scheduleTab === tab.id ? '#38bdf8' : 'rgba(255,255,255,0.05)',
              color: scheduleTab === tab.id ? '#0f172a' : 'inherit',
              fontWeight: scheduleTab === tab.id ? 700 : 500,
              cursor: 'pointer',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Room Staging */}
      {scheduleTab === 'rooms' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8 }}>
            {schedule.rooms.map((r) => (
              <div key={r.roomName} style={{ padding: 10, borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.03)' }}>
                <div style={{ fontWeight: 700 }}>{r.roomName}</div>
                <div style={{ opacity: 0.78, fontSize: 11.5 }}>
                  {r.itemCount} unit(s) · {r.totalWattageW}W · <strong style={{ color: '#4ade80' }}>{fmtUsd(r.subtotalUsd)}</strong>
                </div>
              </div>
            ))}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.16)' }}>
                <th style={{ padding: 6 }}>Room / Zone</th>
                <th style={{ padding: 6 }}>Domain</th>
                <th style={{ padding: 6 }}>Item</th>
                <th style={{ padding: 6 }}>Spec / Finish</th>
                <th style={{ padding: 6 }}>Qty</th>
                <th style={{ padding: 6, textAlign: 'right' }}>Extended</th>
              </tr>
            </thead>
            <tbody>
              {schedule.rows.map((r) => (
                <tr key={r.nodeId} style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                  <td style={{ padding: 6 }}>{r.roomName}</td>
                  <td style={{ padding: 6 }}>{r.domainLabel}</td>
                  <td style={{ padding: 6, fontWeight: 600 }}>{r.label}</td>
                  <td style={{ padding: 6, opacity: 0.8 }}>{r.finishSummary}</td>
                  <td style={{ padding: 6 }}>{r.quantity}</td>
                  <td style={{ padding: 6, textAlign: 'right' }}>{fmtUsd(r.extendedPriceUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Electronics & Electrical Load */}
      {scheduleTab === 'electronics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ padding: 10, borderRadius: 8, border: '1px solid rgba(56,189,248,0.35)', background: 'rgba(56,189,248,0.08)' }}>
            <strong>Electrical Handoff (`krusch:electrical`)</strong>: Total Plug-In Load{' '}
            <strong>{schedule.electricalDemand.totalPlugInWattageW} W</strong> ({schedule.electricalDemand.estimatedAmps120V} A @ 120V) — Recommended{' '}
            <strong>{schedule.electricalDemand.recommended15ACircuits}</strong> dedicated 15A branch circuit(s).
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.16)' }}>
                <th style={{ padding: 6 }}>Room</th>
                <th style={{ padding: 6 }}>Device</th>
                <th style={{ padding: 6 }}>Spec / Mount</th>
                <th style={{ padding: 6 }}>Wattage</th>
                <th style={{ padding: 6, textAlign: 'right' }}>Price</th>
              </tr>
            </thead>
            <tbody>
              {schedule.rows
                .filter((r) => r.nodeType === 'furnishings:electronics' || r.wattageW > 0)
                .map((r) => (
                  <tr key={r.nodeId} style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                    <td style={{ padding: 6 }}>{r.roomName}</td>
                    <td style={{ padding: 6, fontWeight: 600 }}>{r.label}</td>
                    <td style={{ padding: 6, opacity: 0.8 }}>{r.finishSummary}</td>
                    <td style={{ padding: 6, color: '#38bdf8', fontWeight: 600 }}>{r.wattageW} W</td>
                    <td style={{ padding: 6, textAlign: 'right' }}>{fmtUsd(r.extendedPriceUsd)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Landscape & Botanicals */}
      {scheduleTab === 'botanicals' && (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.16)' }}>
              <th style={{ padding: 6 }}>Zone / Room</th>
              <th style={{ padding: 6 }}>Plant / Tree</th>
              <th style={{ padding: 6 }}>Species</th>
              <th style={{ padding: 6 }}>Placement</th>
              <th style={{ padding: 6 }}>Maturity & Pot</th>
              <th style={{ padding: 6, textAlign: 'right' }}>Price</th>
            </tr>
          </thead>
          <tbody>
            {schedule.rows
              .filter((r) => r.nodeType === 'furnishings:plant')
              .map((r) => (
                <tr key={r.nodeId} style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                  <td style={{ padding: 6 }}>{r.roomName}</td>
                  <td style={{ padding: 6, fontWeight: 600 }}>{r.label}</td>
                  <td style={{ padding: 6, fontStyle: 'italic' }}>{r.species}</td>
                  <td style={{ padding: 6 }}>{r.placement}</td>
                  <td style={{ padding: 6, opacity: 0.8 }}>{r.finishSummary}</td>
                  <td style={{ padding: 6, textAlign: 'right' }}>{fmtUsd(r.extendedPriceUsd)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}

      {/* Tab 4: Audit */}
      {scheduleTab === 'audit' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 700, color: audit.passed ? '#4ade80' : '#f87171' }}>
            {audit.passed ? 'PASSED' : 'NEEDS ATTENTION'} — {audit.errorCount} error(s), {audit.warningCount} warning(s), {audit.infoCount} info across {audit.totalItemsAudited} item(s).
          </div>
          {audit.findings.length === 0 ? (
            <div style={{ opacity: 0.78 }}>All clearances, ergonomics, TV viewing geometry, speaker balance, electrical branch loads, and tree foundation setbacks passed clean.</div>
          ) : (
            audit.findings.map((f, idx) => (
              <div
                key={`${f.code}-${idx}`}
                style={{
                  padding: 8,
                  borderRadius: 6,
                  border: `1px solid ${f.severity === 'error' ? '#f87171' : f.severity === 'warning' ? '#fbbf24' : '#38bdf8'}`,
                  background: 'rgba(255,255,255,0.03)',
                }}
              >
                <div style={{ fontWeight: 700 }}>
                  [{f.severity.toUpperCase()}] {f.code} · {f.roomName}
                </div>
                <div>{f.message}</div>
                <div style={{ opacity: 0.78, fontSize: 11 }}>Recommendation: {f.recommendation}</div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 5: CSI BOM */}
      {scheduleTab === 'bom' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Markup %:</span>
              <input
                type="number"
                min={0}
                max={200}
                value={markupPct}
                onChange={(e) => setMarkupPct(Number(e.target.value))}
                style={{ width: 70, padding: 4, borderRadius: 5, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.2)', color: 'inherit' }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Sales Tax %:</span>
              <input
                type="number"
                min={0}
                max={25}
                value={salesTaxPct}
                onChange={(e) => setSalesTaxPct(Number(e.target.value))}
                style={{ width: 70, padding: 4, borderRadius: 5, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.2)', color: 'inherit' }}
              />
            </label>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.16)' }}>
                <th style={{ padding: 6 }}>CSI Div</th>
                <th style={{ padding: 6 }}>SKU</th>
                <th style={{ padding: 6 }}>Description</th>
                <th style={{ padding: 6 }}>Qty</th>
                <th style={{ padding: 6, textAlign: 'right' }}>Unit</th>
                <th style={{ padding: 6, textAlign: 'right' }}>Extended</th>
              </tr>
            </thead>
            <tbody>
              {bom.lines.map((line) => (
                <tr key={`${line.csiDivision}-${line.kind}-${line.sku}-${line.brand}-${line.finishSummary}-${line.unitPriceUsd}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                  <td style={{ padding: 6 }}>{line.csiDivision}</td>
                  <td style={{ padding: 6, fontFamily: 'ui-monospace, monospace' }}>{line.sku}</td>
                  <td style={{ padding: 6, fontWeight: 600 }}>{line.label}</td>
                  <td style={{ padding: 6 }}>{line.quantity}</td>
                  <td style={{ padding: 6, textAlign: 'right' }}>{fmtUsd(line.unitPriceUsd)}</td>
                  <td style={{ padding: 6, textAlign: 'right' }}>{fmtUsd(line.extendedUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ textAlign: 'right', fontWeight: 700, fontSize: 13 }}>
            Subtotal: {fmtUsd(bom.subtotalUsd)} · Grand Total: <span style={{ color: '#4ade80' }}>{fmtUsd(bom.grandTotalUsd)}</span>
          </div>
        </div>
      )}
    </div>
  )
}
