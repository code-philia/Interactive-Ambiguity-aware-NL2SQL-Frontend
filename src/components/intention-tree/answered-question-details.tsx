import { CircleCheckIcon } from 'lucide-react'
import type { ClarificationRecord } from '../../app/query-reducer'
import type {
  ClarificationAnswer,
  ClarificationOption,
  ClarificationQuestion,
} from '../../services/nl2sql/types'

export function AnsweredQuestionDetails({
  record,
  sqlSnippet,
  detailsId,
}: {
  record: ClarificationRecord
  sqlSnippet?: string
  detailsId: string
}) {
  const options = getOptions(record.question)

  return (
    <div id={detailsId} className="answered-question-details">
      <dl>
        <div>
          <dt>Question type</dt>
          <dd>{record.question.type.replaceAll('_', ' ')}</dd>
        </div>
      </dl>
      {options.length > 0 ? <StaticOptions options={options} /> : null}
      <section className="tree-mini-answer" aria-label="Your answer">
        <strong>Your answer</strong>
        <StaticAnswer question={record.question} answer={record.answer} />
      </section>
      {sqlSnippet ? (
        <div>
          <strong>SQL snippet</strong>
          <code>{sqlSnippet}</code>
        </div>
      ) : null}
    </div>
  )
}

function StaticOptions({ options }: { options: ClarificationOption[] }) {
  return (
    <section className="tree-mini-options" aria-label="Options">
      <strong>Options</strong>
      <div className="tree-mini-option-list">
        {options.map((option) => (
          <div
            className="tree-mini-option"
            data-escape={option.kind === 'real' ? undefined : true}
            key={option.id}
          >
            <span className="tree-mini-option-marker" aria-hidden="true" />
            <span>{option.label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function StaticAnswer({
  question,
  answer,
}: {
  question: ClarificationQuestion
  answer: ClarificationAnswer
}) {
  if (answer.source === 'choice') {
    return (
      <div className="tree-mini-choice">
        {answer.selectedOptionIds.map((optionId) => (
          <SelectedOption key={optionId} label={optionLabel(question, optionId)} />
        ))}
      </div>
    )
  }

  if (answer.source === 'text') {
    return (
      <output className="tree-mini-text" aria-label="Submitted text answer">
        {answer.value}
      </output>
    )
  }

  if (answer.source === 'ranking' && question.type === 'ranking') {
    return (
      <div className="tree-mini-ranking-answer">
        <ol className="tree-mini-ranking" aria-label="Your ranking">
          {answer.orderOptionIds.map((optionId, index) => (
            <li key={optionId}>
              <span className="tree-mini-rank-number">{index + 1}</span>
              <span>{optionLabel(question, optionId)}</span>
            </li>
          ))}
        </ol>
        {answer.escapeOptionId ? (
          <SelectedOption label={optionLabel(question, answer.escapeOptionId)} />
        ) : null}
      </div>
    )
  }

  if (answer.source === 'grouping' && question.type === 'grouping') {
    return (
      <div className="tree-mini-groups">
        {Object.entries(answer.groups).map(([group, optionIds]) => (
          <div className="tree-mini-group" role="group" aria-label={group} key={group}>
            <strong>{group}</strong>
            <div className="tree-mini-group-options">
              {optionIds.map((optionId) => (
                <span className="tree-mini-group-option" key={optionId}>
                  {optionLabel(question, optionId)}
                </span>
              ))}
            </div>
          </div>
        ))}
        {answer.escapeOptionId ? (
          <SelectedOption label={optionLabel(question, answer.escapeOptionId)} />
        ) : null}
      </div>
    )
  }

  return <div className="tree-mini-text">{answer.value}</div>
}

function SelectedOption({ label }: { label: string }) {
  return (
    <div className="tree-mini-selected-option">
      <CircleCheckIcon aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

function getOptions(question: ClarificationQuestion) {
  return 'options' in question
    ? [...question.options, ...question.escapeOptions]
    : []
}

function optionLabel(question: ClarificationQuestion, optionId: string) {
  if (!('options' in question)) return optionId
  return [...question.options, ...question.escapeOptions].find(
    (option) => option.id === optionId,
  )?.label ?? optionId
}
