import { useEffect, useMemo, useRef, useState } from 'react'
import type { Nl2SqlService, ResultSetDescriptor } from '../../services/nl2sql/types'
import { Button } from '../ui/button'
import { useProjectionPages } from './use-projection-pages'

const ROW_HEIGHT = 44
const VIEWPORT_HEIGHT = 320
const OVERSCAN = 4

export function ProjectionResultTable({
  descriptor,
  sessionId,
  service,
}: {
  descriptor: ResultSetDescriptor
  sessionId: string
  service: Nl2SqlService
}) {
  const { rows, nextCursor, loadedRowCount, loading, error, loadMore } = useProjectionPages({
    descriptor,
    sessionId,
    service,
  })
  const [scrollTop, setScrollTop] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2
  const end = Math.min(rows.length, start + visibleCount)
  const visibleRows = useMemo(() => rows.slice(start, end), [end, rows, start])

  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || !nextCursor || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore()
      },
      { root: scrollRef.current, rootMargin: '120px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [loadMore, nextCursor])

  if (rows.length === 0 && !nextCursor) {
    return <p className="projection-empty">No rows match this interpretation.</p>
  }

  return (
    <section className="projection-table-section" aria-labelledby="projection-table-title">
      <div className="projection-section-heading">
        <h4 id="projection-table-title">Result rows</h4>
        <span>
          Loaded {loadedRowCount}
          {descriptor.totalRowCount === undefined ? '' : ` of ${descriptor.totalRowCount}`}
        </span>
      </div>
      <div
        className="projection-table-scroll"
        ref={scrollRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <table>
          <thead>
            <tr>
              {descriptor.columns.map((column) => <th key={column.key}>{column.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {start > 0 ? (
              <tr aria-hidden="true" className="virtual-spacer-row">
                <td colSpan={descriptor.columns.length} style={{ height: start * ROW_HEIGHT }} />
              </tr>
            ) : null}
            {visibleRows.map((row, visibleIndex) => {
              const rowIndex = start + visibleIndex
              return (
                <tr key={`${descriptor.resultSetId}-${rowIndex}`}>
                  {descriptor.columns.map((column) => (
                    <td key={column.key}>{formatCell(row[column.key])}</td>
                  ))}
                </tr>
              )
            })}
            {end < rows.length ? (
              <tr aria-hidden="true" className="virtual-spacer-row">
                <td colSpan={descriptor.columns.length} style={{ height: (rows.length - end) * ROW_HEIGHT }} />
              </tr>
            ) : null}
          </tbody>
        </table>
        <div ref={sentinelRef} className="result-page-sentinel" aria-hidden="true" />
      </div>
      <div className="projection-page-status" aria-live="polite">
        {loading ? <span>Loading more rows…</span> : null}
        {error ? (
          <div className="inline-error" role="alert">
            <span>{error.message}</span>
            {error.code !== 'RESULT_PAGE_EXPIRED' ? (
              <Button variant="outline" size="sm" onClick={() => void loadMore()}>Retry</Button>
            ) : null}
          </div>
        ) : null}
        {nextCursor && !loading && !error ? (
          <Button variant="outline" size="sm" onClick={() => void loadMore()}>
            Load more rows
          </Button>
        ) : null}
        {!nextCursor && !loading ? <span>Complete result loaded</span> : null}
      </div>
    </section>
  )
}

function formatCell(value: unknown) {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}
