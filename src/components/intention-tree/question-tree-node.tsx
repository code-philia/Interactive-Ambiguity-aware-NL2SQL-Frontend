import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CircleCheckIcon,
  LocateFixedIcon,
} from 'lucide-react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Badge } from '../ui/badge'
import {
  AnsweredQuestionDetails,
} from './answered-question-details'
import { answerUsesEscapeOption } from './answer-state'
import type { QuestionFlowNode } from './tree-layout'

export function QuestionTreeNode({ data }: NodeProps<QuestionFlowNode>) {
  const { node, record, expanded, onToggle } = data
  const hasIssue = Boolean(record && answerUsesEscapeOption(record.question, record.answer))
  const detailsId = `tree-details-${node.questionId}`

  return (
    <article
      className="tree-node tree-question-node"
      data-state={node.state}
      data-answer-issue={hasIssue ? true : undefined}
      data-expanded={expanded ? true : undefined}
    >
      <Handle className="tree-hierarchy-handle" type="target" position={Position.Left} />
      <div className="tree-node-status">
        {node.state === 'answering' ? (
          <>
            <LocateFixedIcon aria-hidden="true" />
            <Badge variant="outline">Answering</Badge>
          </>
        ) : (
          <>
            {hasIssue ? <AlertTriangleIcon aria-hidden="true" /> : <CircleCheckIcon aria-hidden="true" />}
            <Badge variant="secondary">{hasIssue ? 'Answer issue' : 'Answered'}</Badge>
          </>
        )}
      </div>
      <strong className="tree-question-prompt">{node.prompt}</strong>
      {node.state === 'answered' && record ? (
        <button
          type="button"
          className="tree-details-toggle nodrag nopan"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => onToggle(node.questionId)}
        >
          <span>{expanded ? 'Hide details' : 'Show details'}</span>
          {expanded ? <ChevronUpIcon aria-hidden="true" /> : <ChevronDownIcon aria-hidden="true" />}
        </button>
      ) : null}
      {node.state === 'answered' && record && expanded ? (
        <AnsweredQuestionDetails
          record={record}
          sqlSnippet={node.sqlSnippet}
          detailsId={detailsId}
        />
      ) : null}
    </article>
  )
}
