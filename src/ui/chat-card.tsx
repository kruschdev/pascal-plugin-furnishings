'use client'

/**
 * Persisted ChatToolCard for `krusch:furnishings` (`PluginChatExtension`).
 */

import type { ChatToolCardProps } from '@pascal-app/editor'

function fmtUsd(val: unknown): string {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : 0
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export default function FurnishingsChatCard({ toolName, output, state }: ChatToolCardProps) {
  const raw = output?.data
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : undefined
  const summary = typeof data?.summary === 'string' ? data.summary : null
  const name = typeof data?.name === 'string' ? data.name : null
  const species = typeof data?.species === 'string' ? data.species : null
  const bom =
    data?.bom && typeof data.bom === 'object' && !Array.isArray(data.bom)
      ? (data.bom as { itemCount?: number; grandTotalUsd?: number })
      : undefined
  const audit =
    data?.audit && typeof data.audit === 'object' && !Array.isArray(data.audit)
      ? (data.audit as { errorCount?: number; warningCount?: number })
      : typeof data?.errorCount === 'number'
        ? (data as { errorCount?: number; warningCount?: number })
        : undefined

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
        <span>{toolName}</span>
        <span style={{ fontSize: 11, opacity: 0.72 }}>{state}</span>
      </div>
      {output?.text && <div style={{ opacity: 0.85 }}>{output.text}</div>}
      {summary && <div>{summary}</div>}
      {name && <div style={{ fontWeight: 600 }}>{name}</div>}
      {species && <div style={{ fontStyle: 'italic', opacity: 0.82 }}>{species}</div>}
      {audit && (
        <div>
          Audit: <strong>{audit.errorCount ?? 0}</strong> error(s), <strong>{audit.warningCount ?? 0}</strong> warning(s)
        </div>
      )}
      {bom && (
        <div>
          CSI BOM: <strong>{bom.itemCount ?? 0}</strong> units ·{' '}
          <strong style={{ color: '#4ade80' }}>{fmtUsd(bom.grandTotalUsd)}</strong>
        </div>
      )}
    </div>
  )
}
