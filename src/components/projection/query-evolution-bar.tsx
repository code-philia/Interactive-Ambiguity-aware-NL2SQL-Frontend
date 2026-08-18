import { SparklesIcon } from 'lucide-react'
import type { SpeculationState } from '../../app/query-reducer'
import type { TextHighlightRange } from '../../services/nl2sql/types'
import { Badge } from '../ui/badge'

export function QueryEvolutionBar({
  committedQuery,
  speculation,
}: {
  committedQuery: string
  speculation?: SpeculationState
}) {
  const isPreview = speculation?.status === 'success' && speculation.projection
  const queryText = isPreview ? speculation.projection!.queryText : committedQuery
  const tokens = splitByHighlightRanges(
    queryText,
    isPreview ? speculation.projection!.queryTextHighlights : [],
  )
  const label = isPreview
    ? 'Preview'
    : speculation?.status === 'loading' || speculation?.status === 'debouncing'
      ? 'Updating preview'
      : speculation?.status === 'error'
        ? 'Preview unavailable'
        : 'Current'

  return (
    <section className="query-evolution-bar" aria-labelledby="query-evolution-title">
      <div className="query-evolution-heading">
        <div>
          <p className="eyebrow">Query</p>
          <h2 id="query-evolution-title">Current interpretation</h2>
        </div>
        <Badge variant={isPreview ? 'outline' : 'secondary'}>
          {isPreview ? <SparklesIcon aria-hidden="true" /> : null}
          {label}
        </Badge>
      </div>
      <p className="query-evolution-text">
        {tokens.map((token, index) => (
          <span key={`${index}-${token.text}`} data-diff-state={token.state}>
            {token.text}
          </span>
        ))}
      </p>
      <span className="sr-only" aria-live="polite">
        {isPreview ? 'Query preview updated.' : label}
      </span>
    </section>
  )
}

function splitByHighlightRanges(queryText: string, ranges: TextHighlightRange[]) {
  const tokens: Array<{ text: string; state: 'unchanged' | 'changed' }> = []
  let cursor = 0
  ranges.forEach((range) => {
    if (range.start > cursor) {
      tokens.push({ text: queryText.slice(cursor, range.start), state: 'unchanged' })
    }
    tokens.push({ text: queryText.slice(range.start, range.end), state: 'changed' })
    cursor = range.end
  })
  if (cursor < queryText.length || tokens.length === 0) {
    tokens.push({ text: queryText.slice(cursor), state: 'unchanged' })
  }
  return tokens
}
