import { Component, type ErrorInfo, type ReactNode } from 'react'
import type { Nl2SqlService, ProjectionBundle, ServiceError } from '../../services/nl2sql/types'
import { Badge } from '../ui/badge'
import { ProjectionChart } from './projection-chart'
import { ProjectionResultTable } from './projection-result-table'

export function ProjectionInspector({
  projection,
  sessionId,
  service,
  mode,
  updating = false,
  previewError,
}: {
  projection: ProjectionBundle
  sessionId: string
  service: Nl2SqlService
  mode: 'current' | 'preview' | 'final'
  updating?: boolean
  previewError?: Pick<ServiceError, 'message'>
}) {
  const label = mode === 'preview' ? 'Preview' : mode === 'final' ? 'Final result' : 'Current'
  return (
    <section className="projection-inspector-content" aria-label={`${label} projection`}>
      <div className="projection-inspector-header">
        <div>
          <p className="eyebrow">Speculated feedback</p>
          <h2>{mode === 'final' ? 'Result' : 'What this answer may produce'}</h2>
        </div>
        <Badge variant={mode === 'preview' ? 'outline' : 'secondary'}>
          {updating ? 'Updating preview' : label}
        </Badge>
      </div>
      {previewError ? (
        <div className="projection-inline-notice" role="status">
          <strong>Preview unavailable</strong>
          <span>{previewError.message}</span>
        </div>
      ) : null}
      <section className="projection-feedback-subsection" aria-label="Query result">
        <h3>Query result</h3>
        <ProjectionResultTable
          key={projection.result.resultSetId}
          descriptor={projection.result}
          sessionId={sessionId}
          service={service}
        />
      </section>
      <section className="projection-feedback-subsection" aria-label="Related chart">
        <h3>Related chart</h3>
        {projection.chart ? (
          <ChartErrorBoundary>
            <ProjectionChart chart={projection.chart} />
          </ChartErrorBoundary>
        ) : (
          <div className="projection-empty">
            <strong>Chart unavailable</strong>
            <p>{projection.chartUnavailableReason}</p>
          </div>
        )}
      </section>
    </section>
  )
}

class ChartErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {}

  render() {
    if (this.state.failed) {
      return <div className="projection-empty" role="status">Chart unavailable. Result rows are still available.</div>
    }
    return this.props.children
  }
}
