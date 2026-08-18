import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  LocateFixedIcon,
} from 'lucide-react'
import type { RefObject } from 'react'
import type { ClarificationRecord } from '../../app/query-reducer'
import {
  ClarificationCard,
  type AnswerPayload,
} from '../clarification/clarification-card'
import type { ClarificationQuestion, SpeculationDraft } from '../../services/nl2sql/types'
import { Badge } from '../ui/badge'
import { AnsweredQuestionDetails } from './answered-question-details'
import { answerUsesEscapeOption } from './answer-state'
import type { IndentedTreeItem } from './build-indented-tree'

interface IntentionTreeItemProps {
  item: IndentedTreeItem
  recordsByQuestionId: Map<string, ClarificationRecord>
  currentQuestion?: ClarificationQuestion
  resolving: boolean
  expandedIntentionIds: Set<string>
  expandedQuestionIds: Set<string>
  currentHeadingRef: RefObject<HTMLHeadingElement | null>
  onToggleIntention: (intentionId: string) => void
  onToggleQuestion: (questionId: string) => void
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
  onDraftChange: (question: ClarificationQuestion, draft?: SpeculationDraft) => void
}

export function IntentionTreeItemView(props: IntentionTreeItemProps) {
  const { item } = props

  return (
    <li
      className="indented-tree-item"
      data-tree-kind={item.node.kind}
      data-active-path={item.active ? true : undefined}
      data-depth={item.depth}
    >
      {item.node.kind === 'intention'
        ? <IntentionItem {...props} item={item as IndentedTreeItem & { node: Extract<IndentedTreeItem['node'], { kind: 'intention' }> }} />
        : <QuestionItem {...props} item={item as IndentedTreeItem & { node: Extract<IndentedTreeItem['node'], { kind: 'question' }> }} />}
    </li>
  )
}

function IntentionItem({
  item,
  expandedIntentionIds,
  onToggleIntention,
  ...childProps
}: IntentionTreeItemProps & {
  item: IndentedTreeItem & { node: Extract<IndentedTreeItem['node'], { kind: 'intention' }> }
}) {
  const contentId = `tree-children-${item.node.id}`
  const expanded = item.active || expandedIntentionIds.has(item.node.id)
  const hasChildren = item.children.length > 0

  return (
    <>
      <article className="tree-node tree-intention-node" data-active={item.active ? true : undefined}>
        <div className="tree-intention-copy">
          {item.active ? <span className="tree-active-marker">Active path</span> : null}
          <strong>{item.node.label}</strong>
        </div>
        {hasChildren && !item.active ? (
          <button
            type="button"
            className="tree-disclosure"
            aria-expanded={expanded}
            aria-controls={contentId}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${item.node.label}`}
            onClick={() => onToggleIntention(item.node.id)}
          >
            {expanded ? <ChevronDownIcon aria-hidden="true" /> : <ChevronRightIcon aria-hidden="true" />}
          </button>
        ) : null}
      </article>
      {hasChildren && expanded ? (
        <ul className="indented-tree-list tree-children" id={contentId}>
          {item.children.map((child) => (
            <IntentionTreeItemView
              key={child.node.id}
              item={child}
              expandedIntentionIds={expandedIntentionIds}
              onToggleIntention={onToggleIntention}
              {...childProps}
            />
          ))}
        </ul>
      ) : null}
    </>
  )
}

function QuestionItem({
  item,
  recordsByQuestionId,
  currentQuestion,
  resolving,
  expandedQuestionIds,
  currentHeadingRef,
  onToggleQuestion,
  onAnswer,
  onDraftChange,
}: IntentionTreeItemProps & {
  item: IndentedTreeItem & { node: Extract<IndentedTreeItem['node'], { kind: 'question' }> }
}) {
  const { node } = item
  const record = recordsByQuestionId.get(node.questionId)
  const hasIssue = Boolean(record && answerUsesEscapeOption(record.question, record.answer))
  const expanded = expandedQuestionIds.has(node.questionId)
  const detailsId = `tree-details-${node.questionId}`

  if (node.state === 'answering') {
    if (!currentQuestion || currentQuestion.id !== node.questionId) {
      throw new Error(`Current question does not match tree node: ${node.questionId}`)
    }

    return (
      <article className="tree-node tree-question-node tree-current-question" data-state="answering">
        <div className="tree-node-status">
          <LocateFixedIcon aria-hidden="true" />
          <Badge variant="outline">Answering</Badge>
        </div>
        <ClarificationCard
          key={currentQuestion.id}
          question={currentQuestion}
          disabled={resolving}
          headingRef={currentHeadingRef}
          onAnswer={onAnswer}
          onDraftChange={onDraftChange}
        />
      </article>
    )
  }

  return (
    <article
      className="tree-node tree-question-node"
      data-state="answered"
      data-answer-issue={hasIssue ? true : undefined}
      data-expanded={expanded ? true : undefined}
    >
      <div className="tree-node-status">
        {hasIssue ? <AlertTriangleIcon aria-hidden="true" /> : <CircleCheckIcon aria-hidden="true" />}
        <Badge variant="secondary">{hasIssue ? 'Answer issue' : 'Answered'}</Badge>
      </div>
      <strong className="tree-question-prompt">{node.prompt}</strong>
      {record ? (
        <button
          type="button"
          className="tree-details-toggle"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => onToggleQuestion(node.questionId)}
        >
          <span>{expanded ? 'Hide details' : 'Show details'}</span>
          {expanded ? <ChevronDownIcon aria-hidden="true" /> : <ChevronRightIcon aria-hidden="true" />}
        </button>
      ) : null}
      {record && expanded ? (
        <AnsweredQuestionDetails
          record={record}
          sqlSnippet={node.sqlSnippet}
          detailsId={detailsId}
        />
      ) : null}
    </article>
  )
}
