import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  Nl2SqlService,
  ResultSetDescriptor,
  ServiceError,
} from '../../services/nl2sql/types'

export function useProjectionPages({
  descriptor,
  sessionId,
  service,
}: {
  descriptor: ResultSetDescriptor
  sessionId: string
  service: Nl2SqlService
}) {
  const [rows, setRows] = useState(descriptor.firstPage.rows)
  const [nextCursor, setNextCursor] = useState(descriptor.firstPage.nextCursor)
  const [loadedRowCount, setLoadedRowCount] = useState(descriptor.firstPage.loadedRowCount)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<ServiceError>()
  const requestedCursors = useRef(new Set<string>())
  const controller = useRef<AbortController | undefined>(undefined)
  const activeResultSetId = useRef(descriptor.resultSetId)

  useEffect(() => {
    controller.current?.abort()
    activeResultSetId.current = descriptor.resultSetId
    requestedCursors.current = new Set()
    setRows(descriptor.firstPage.rows)
    setNextCursor(descriptor.firstPage.nextCursor)
    setLoadedRowCount(descriptor.firstPage.loadedRowCount)
    setLoading(false)
    setError(undefined)
    return () => controller.current?.abort()
  }, [descriptor])

  const loadMore = useCallback(async () => {
    const cursor = nextCursor
    if (!cursor || loading || requestedCursors.current.has(cursor)) return
    const requestedResultSetId = descriptor.resultSetId
    requestedCursors.current.add(cursor)
    controller.current?.abort()
    controller.current = new AbortController()
    setLoading(true)
    setError(undefined)
    try {
      const page = await service.getResultPage(
        { sessionId, resultSetId: requestedResultSetId, cursor },
        controller.current.signal,
      )
      if (activeResultSetId.current !== requestedResultSetId) return
      setRows((current) => [...current, ...page.rows])
      setNextCursor(page.nextCursor)
      setLoadedRowCount(page.loadedRowCount)
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') return
      if (activeResultSetId.current !== requestedResultSetId) return
      requestedCursors.current.delete(cursor)
      setError(caught as ServiceError)
    } finally {
      if (activeResultSetId.current === requestedResultSetId) setLoading(false)
    }
  }, [descriptor.resultSetId, loading, nextCursor, service, sessionId])

  return {
    rows,
    nextCursor,
    loadedRowCount,
    loading,
    error,
    loadMore,
  }
}
