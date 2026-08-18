import { describe, expect, it } from 'vitest'
import { buildCommittedProjection } from '../../mocks/pancreas-projections'
import { adaptProjection, adaptResultPage, adaptSpeculateResponse } from './projection-adapter'

function projection() {
  return structuredClone(buildCommittedProjection('result-1', 0).projection)
}

describe('projection adapter', () => {
  it('accepts a safe projection and strips unknown chart configuration', () => {
    const input = projection() as typeof projection extends () => infer Value ? Value & { chart: { renderer?: string } } : never
    if (input.chart) input.chart.renderer = '<custom-renderer>'
    const adapted = adaptProjection(input)
    expect(adapted.result.firstPage.rows).toHaveLength(3)
    expect(adapted.chart).not.toHaveProperty('renderer')
  })

  it.each([
    ['empty query', (value: ReturnType<typeof projection>) => { value.queryText = '' }],
    ['missing highlights', (value: ReturnType<typeof projection>) => { delete (value as Partial<typeof value>).queryTextHighlights }],
    ['out-of-range highlight', (value: ReturnType<typeof projection>) => { value.queryTextHighlights = [{ start: 0, end: value.queryText.length + 1 }] }],
    ['duplicate column', (value: ReturnType<typeof projection>) => { value.result.columns[1]!.key = value.result.columns[0]!.key }],
    ['row mismatch', (value: ReturnType<typeof projection>) => { delete value.result.firstPage.rows[0]!.recip_ref_reg }],
    ['unknown chart', (value: ReturnType<typeof projection>) => { if (value.chart) value.chart.type = 'html' as never }],
    ['unsafe chart text', (value: ReturnType<typeof projection>) => { if (value.chart) value.chart.title = '<script>alert(1)</script>' }],
    ['missing chart field', (value: ReturnType<typeof projection>) => { if (value.chart) delete value.chart.values[0]!.matches }],
  ])('rejects %s', (_label, mutate) => {
    const value = projection()
    mutate(value)
    expect(() => adaptProjection(value)).toThrow(/INVALID_PROJECTION/)
  })

  it('accepts chart unavailable while retaining a usable result table', () => {
    const value = projection()
    value.chart = null
    value.chartUnavailableReason = 'No useful aggregate.'
    expect(adaptProjection(value)).toMatchObject({ chart: null, chartUnavailableReason: 'No useful aggregate.' })
  })

  it('requires backend-provided highlight ranges for speculation', () => {
    const speculativeProjection = projection()
    expect(() => adaptSpeculateResponse({
      sessionId: 'session-1',
      baseRevision: 0,
      questionId: 'question-1',
      clientRequestId: 'client-1',
      speculationId: 'speculation-1',
      projection: speculativeProjection,
    })).toThrow(/at least one queryText highlight/)

    speculativeProjection.queryTextHighlights = [{ start: 0, end: 4 }]
    expect(adaptSpeculateResponse({
      sessionId: 'session-1',
      baseRevision: 0,
      questionId: 'question-1',
      clientRequestId: 'client-1',
      speculationId: 'speculation-1',
      projection: speculativeProjection,
    }).projection.queryTextHighlights).toEqual([{ start: 0, end: 4 }])
  })

  it('rejects a blank cursor and malformed page rows', () => {
    expect(() => adaptResultPage({ rows: [], loadedRowCount: 0, nextCursor: '' })).toThrow(/INVALID_PROJECTION/)
    expect(() => adaptResultPage({ rows: 'not rows', loadedRowCount: 0 })).toThrow(/INVALID_PROJECTION/)
  })
})
