import { Undo2Icon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ClarificationRecord } from '../../app/query-reducer'
import type {
  ClarificationQuestion,
  IntentionTreeSnapshot,
  SpeculationDraft,
} from '../../services/nl2sql/types'
import type { AnswerPayload } from '../clarification/clarification-card'
import { Button } from '../ui/button'
import { buildIndentedTree } from './build-indented-tree'
import { IntentionTreeItemView } from './intention-tree-item'

export function IntentionTreePanel({
  snapshot,
  history,
  currentQuestion,
  resolving,
  sessionKey,
  originalQuery,
  canUndo = false,
  undoing = false,
  onAnswer,
  onDraftChange,
  onUndo,
}: {
  snapshot: IntentionTreeSnapshot
  history: ClarificationRecord[]
  currentQuestion?: ClarificationQuestion
  resolving: boolean
  sessionKey: string
  originalQuery?: string
  canUndo?: boolean
  undoing?: boolean
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
  onDraftChange?: (question: ClarificationQuestion, draft?: SpeculationDraft) => void
  onUndo?: () => void
}) {
  const [userExpandedIntentionIds, setUserExpandedIntentionIds] = useState<Set<string>>(new Set())
  const [expandedQuestionIds, setExpandedQuestionIds] = useState<Set<string>>(new Set())
  const currentHeadingRef = useRef<HTMLHeadingElement>(null)
  const previousQuestionId = useRef<string | undefined>(undefined)
  const model = useMemo(
    () => buildIndentedTree(snapshot, currentQuestion?.id),
    [currentQuestion?.id, snapshot],
  )
  const recordsByQuestionId = useMemo(
    () => new Map(history.map((record) => [record.question.id, record])),
    [history],
  )

  useEffect(() => {
    setUserExpandedIntentionIds(new Set())
    setExpandedQuestionIds(new Set())
  }, [sessionKey])

  useEffect(() => {
    const intentionIds = new Set(
      snapshot.nodes.filter((node) => node.kind === 'intention').map((node) => node.id),
    )
    const questionIds = new Set(
      snapshot.nodes.filter((node) => node.kind === 'question').map((node) => node.questionId),
    )
    setUserExpandedIntentionIds((current) => intersect(current, intentionIds))
    setExpandedQuestionIds((current) => intersect(current, questionIds))
  }, [snapshot])

  useEffect(() => {
    if (!currentQuestion || previousQuestionId.current === currentQuestion.id) return
    previousQuestionId.current = currentQuestion.id
    const heading = currentHeadingRef.current
    if (!heading) return
    heading.focus()
    if (typeof heading.scrollIntoView !== 'function') return
    const reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    heading.scrollIntoView({
      block: 'center',
      behavior: reducedMotion ? 'auto' : 'smooth',
    })
  }, [currentQuestion])

  function toggleIntention(intentionId: string) {
    setUserExpandedIntentionIds((current) => toggleSetValue(current, intentionId))
  }

  function toggleQuestion(questionId: string) {
    setExpandedQuestionIds((current) => toggleSetValue(current, questionId))
  }

  const items = model.items.map((item) => (
    <IntentionTreeItemView
      key={item.node.id}
      item={item}
      recordsByQuestionId={recordsByQuestionId}
      currentQuestion={currentQuestion}
      resolving={resolving}
      expandedIntentionIds={userExpandedIntentionIds}
      expandedQuestionIds={expandedQuestionIds}
      currentHeadingRef={currentHeadingRef}
      onToggleIntention={toggleIntention}
      onToggleQuestion={toggleQuestion}
      onAnswer={onAnswer}
      onDraftChange={onDraftChange ?? ignoreDraft}
    />
  ))

  return (
    <section className="intention-tree-panel" aria-label="Intention tree answer progress">
      <div className="intention-tree-heading">
        <p className="eyebrow">Answer progress</p>
        <div className="tree-progress-actions">
          <span>{history.length} answers committed</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!canUndo || undoing}
            onClick={onUndo}
          >
            <Undo2Icon data-icon="inline-start" />
            {undoing ? 'Undoing…' : 'Undo last answer'}
          </Button>
        </div>
      </div>
      <div className="integrated-tree">
        {originalQuery ? (
          <ul className="indented-tree-list integrated-tree-root">
            <li className="indented-tree-item tree-root-item" data-tree-kind="query-root">
              <article className="tree-node tree-query-root-node"><span>Original query</span><strong>{originalQuery}</strong></article>
              <ul className="indented-tree-list tree-root-children">{items}</ul>
            </li>
          </ul>
        ) : <ul className="indented-tree-list integrated-tree-root tree-root-children">{items}</ul>}
      </div>
    </section>
  )
}

function ignoreDraft() {}

function toggleSetValue(current: Set<string>, value: string) {
  const next = new Set(current)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  return next
}

function intersect(current: Set<string>, valid: Set<string>) {
  const next = new Set([...current].filter((value) => valid.has(value)))
  if (next.size === current.size && [...next].every((value) => current.has(value))) return current
  return next
}
