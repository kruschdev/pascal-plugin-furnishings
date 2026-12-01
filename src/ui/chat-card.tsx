'use client'

/**
 * Persisted ChatToolCard for `krusch:furnishings` (`PluginChatExtension`).
 */

import type { ChatToolCardProps } from '@pascal-app/editor'

function fmtUsd(val: unknown): string {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : 0
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function safeStr(val: unknown): string | null {
  return typeof val === 'string' && val.length > 0 ? val : null
}

function safeCount(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback
}

function safeArrLen(val: unknown): number {
  return Array.isArray(val) ? val.length : 0
}

export default function FurnishingsChatCard({ toolName, output, state }: ChatToolCardProps) {
  const safeToolName = typeof toolName === 'string' && toolName.length > 0 ? toolName : 'furnishings'
  const safeState = typeof state === 'string' ? state : ''
  const outputText = safeStr(output?.text)
  const raw = output?.data
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : undefined
  const summary = safeStr(data?.summary)
  const name = safeStr(data?.name)
  const species = safeStr(data?.species)
  const bom =
    data?.bom && typeof data.bom === 'object' && !Array.isArray(data.bom)
      ? (data.bom as Record<string, unknown>)
      : undefined
  const audit =
    data?.audit && typeof data.audit === 'object' && !Array.isArray(data.audit)
      ? (data.audit as Record<string, unknown>)
      : typeof data?.errorCount === 'number' && Number.isFinite(data.errorCount)
        ? data
        : undefined
  const renderPrompt =
    data?.renderPrompt && typeof data.renderPrompt === 'object' && !Array.isArray(data.renderPrompt)
      ? (data.renderPrompt as Record<string, unknown>)
      : undefined
  const diversity =
    typeof data?.minDifferingAxes === 'number' &&
    Number.isFinite(data.minDifferingAxes) &&
    Array.isArray(data?.nearDuplicates)
      ? data
      : undefined
  const renderPromptConflictCount = renderPrompt ? safeArrLen(renderPrompt.sceneConflicts) : 0
  const diversityNearDupCount = diversity ? safeArrLen(diversity.nearDuplicates) : 0

  return (
    <div
      style={{
        padding: 10,
        borderRadius: 8,
        border: '1px solid rgba(34,197,94,0.35)',
        background: 'rgba(15,23,42,0.45)',
        fontSize: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
        <span>{safeToolName}</span>
        <span style={{ fontSize: 11, opacity: 0.72 }}>{safeState}</span>
      </div>
      {outputText && <div style={{ opacity: 0.85 }}>{outputText}</div>}
      {summary && <div>{summary}</div>}
      {name && <div style={{ fontWeight: 600 }}>{name}</div>}
      {species && <div style={{ fontStyle: 'italic', opacity: 0.82 }}>{species}</div>}
      {audit && (
        <div>
          Audit: <strong>{safeCount(audit.errorCount, 0)}</strong> error(s),{' '}
          <strong>{safeCount(audit.warningCount, 0)}</strong> warning(s)
        </div>
      )}
      {bom && (
        <div>
          CSI BOM: <strong>{safeCount(bom.itemCount, 0)}</strong> units ·{' '}
          <strong style={{ color: '#4ade80' }}>{fmtUsd(bom.grandTotalUsd)}</strong>
        </div>
      )}
      {renderPrompt && (
        <div>
          Spatial Prompt ({safeStr(renderPrompt.roomName) ?? 'Room'} · {safeStr(renderPrompt.viewId) ?? 'view'}):{' '}
          <strong>{safeArrLen(renderPrompt.solidWallIds)}</strong> solid wall(s),{' '}
          <strong>{safeArrLen(renderPrompt.visibleWindowWalls)}</strong> window wall(s)
          {renderPrompt.isTightRoom === true ? ' · Tight-Room Scale Lock' : ''}
          {renderPromptConflictCount > 0 && (
            <span style={{ color: '#f87171' }}>
              {' '}
              · {renderPromptConflictCount} conflict(s)
            </span>
          )}
        </div>
      )}
      {diversity && (
        <div>
          Axes Diversity ({safeCount(diversity.candidateCount, 0)} options, min{' '}
          {safeCount(diversity.minDifferingAxes, 4)} differing):{' '}
          <strong style={{ color: diversity.valid === true ? '#4ade80' : '#f87171' }}>
            {diversity.valid === true ? 'PASSED' : 'FAILED'}
          </strong>
          {diversityNearDupCount > 0 && (
            <span> · {diversityNearDupCount} near-duplicate pair(s)</span>
          )}
        </div>
      )}
    </div>
  )
}
