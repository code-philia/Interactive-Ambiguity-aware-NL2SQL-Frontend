import {
  CheckIcon,
  GripVerticalIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useEffect, useMemo, useState, type Ref } from 'react'
import { serializeAnswer } from '../../app/query-reducer'
import { isFillInValueValid } from '../../services/nl2sql/qa-protocol-adapter'
import type {
  ClarificationOption,
  ClarificationQuestion,
  SpeculationDraft,
} from '../../services/nl2sql/types'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Field, FieldDescription, FieldLabel } from '../ui/field'

export type AnswerPayload = Parameters<typeof serializeAnswer>[1]

export interface ClarificationCardProps {
  question: ClarificationQuestion
  disabled?: boolean
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
  onDraftChange?: (question: ClarificationQuestion, draft?: SpeculationDraft) => void
  headingRef?: Ref<HTMLHeadingElement>
}

export function ClarificationCard({
  question,
  disabled = false,
  onAnswer,
  onDraftChange,
  headingRef,
}: ClarificationCardProps) {
  return (
    <section className="step-card">
      <div className="clarification-card-status">
        <Badge variant="outline">{question.type.replace('_', ' ')}</Badge>
        {disabled ? <Badge variant="secondary">Submitting answer</Badge> : null}
      </div>
      <QuestionInstructions question={question} />
      <h2 ref={headingRef} tabIndex={-1}>{question.prompt}</h2>
      {question.description ? <p className="muted">{question.description}</p> : null}
      <fieldset className="clarification-response" disabled={disabled}>
        {question.type === 'single_choice' || question.type === 'multi_choice' ? (
          <ChoiceQuestion question={question} onAnswer={onAnswer} onDraftChange={onDraftChange} />
        ) : null}
        {question.type === 'text' ? <FillInQuestion question={question} onAnswer={onAnswer} onDraftChange={onDraftChange} /> : null}
        {question.type === 'ranking' ? <RankingQuestion question={question} onAnswer={onAnswer} onDraftChange={onDraftChange} /> : null}
        {question.type === 'grouping' ? <GroupingQuestion question={question} onAnswer={onAnswer} onDraftChange={onDraftChange} /> : null}
      </fieldset>
    </section>
  )
}

function QuestionInstructions({ question }: { question: ClarificationQuestion }) {
  let instructions: string[]

  switch (question.type) {
    case 'single_choice':
      instructions = ['Select only one answer']
      break
    case 'multi_choice':
      instructions = [
        'Select multiple answers',
        "If some desired options are not shown, still select the remaining eligible options while selecting 'Missing desired option'",
        "If the question itself does not make sense, just select 'Question doesn't make sense' without selecting any options",
      ]
      break
    case 'text':
      instructions = ['Fill in the blank']
      break
    case 'ranking':
      instructions = [
        'Drag the options to rank them by importance',
        "If some desired options are not shown, still complete the ranking with the remaining options while selecting 'Missing desired option'",
        "If the question itself does not make sense, just select 'Question doesn't make sense' without ranking the options",
      ]
      break
    case 'grouping':
      instructions = [
        'Assign every option to exactly one group',
        "If some desired options are not shown, still group all remaining options while selecting 'Missing desired option'",
        "If the question itself does not make sense, just select 'Question doesn't make sense' without grouping the options",
      ]
      break
  }

  return (
    <ul className="question-instructions" aria-label="How to answer">
      {instructions.map((instruction) => <li key={instruction}>{instruction}</li>)}
    </ul>
  )
}

function ChoiceQuestion({
  question,
  onAnswer,
  onDraftChange,
}: {
  question: Extract<ClarificationQuestion, { type: 'single_choice' | 'multi_choice' }>
  onAnswer: ClarificationCardProps['onAnswer']
  onDraftChange: ClarificationCardProps['onDraftChange']
}) {
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    onDraftChange?.(
      question,
      selected.length ? { type: 'choice', selectedOptionIds: selected } : undefined,
    )
  }, [onDraftChange, question, selected])

  function toggle(optionId: string) {
    setSelected((current) => {
      if (question.type === 'single_choice') {
        return current.includes(optionId) ? [] : [optionId]
      }
      const option = [...question.options, ...question.escapeOptions]
        .find((item) => item.id === optionId)
      if (option?.kind === 'bad_question') {
        return current.includes(optionId) ? [] : [optionId]
      }
      const withoutBadQuestion = current.filter((id) =>
        question.escapeOptions.find((item) => item.id === id)?.kind !== 'bad_question')
      if (withoutBadQuestion.includes(optionId)) {
        return withoutBadQuestion.filter((item) => item !== optionId)
      }
      return [...withoutBadQuestion, optionId]
    })
  }

  return (
    <>
      <div className="option-group" role="group" aria-label="Answer options">
        {question.options.map((option) => (
          <SelectableOption
            key={option.id}
            className="option-row"
            label={option.label}
            description={option.description}
            selected={selected.includes(option.id)}
            onSelect={() => toggle(option.id)}
          />
        ))}
      </div>
      <EscapeOptions
        options={question.escapeOptions}
        selectedOptionIds={selected}
        onSelect={toggle}
      />
      <Button
        disabled={selected.length === 0}
        onClick={() => onAnswer(question, { selectedOptionIds: selected })}
      >
        Submit answer
      </Button>
    </>
  )
}

function SelectableOption({
  className,
  label,
  description,
  selected,
  onSelect,
}: {
  className: 'option-row' | 'escape-option'
  label: string
  description?: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className="option-control" aria-hidden="true">
        {selected ? <CheckIcon /> : null}
      </span>
      <span>
        <strong>{label}</strong>
        {description ? <small>{description}</small> : null}
      </span>
    </button>
  )
}

function FillInQuestion({
  question,
  onAnswer,
  onDraftChange,
}: {
  question: Extract<ClarificationQuestion, { type: 'text' }>
  onAnswer: ClarificationCardProps['onAnswer']
  onDraftChange: ClarificationCardProps['onDraftChange']
}) {
  const [text, setText] = useState('')
  const trimmed = text.trim()
  const hasText = trimmed.length > 0
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length
  const isValid = isFillInValueValid(text, question.maxWords)

  useEffect(() => {
    onDraftChange?.(
      question,
      hasText && isValid ? { type: 'text', value: trimmed } : undefined,
    )
  }, [hasText, isValid, onDraftChange, question, trimmed])

  return (
    <>
      <Field data-invalid={hasText && !isValid ? true : undefined}>
        <FieldLabel htmlFor="clarification-text">Your answer</FieldLabel>
        <textarea
          id="clarification-text"
          aria-invalid={hasText && !isValid}
          value={text}
          placeholder={question.placeholder}
          onChange={(event) => setText(event.target.value)}
        />
        <FieldDescription>
          {hasText && wordCount > question.maxWords
            ? `Use ${question.maxWords} words or fewer.`
            : `${question.maxWords} words maximum.`}
        </FieldDescription>
      </Field>
      <Button disabled={!isValid} onClick={() => onAnswer(question, { textValue: text })}>
        Submit answer
      </Button>
    </>
  )
}

function RankingQuestion({
  question,
  onAnswer,
  onDraftChange,
}: {
  question: Extract<ClarificationQuestion, { type: 'ranking' }>
  onAnswer: ClarificationCardProps['onAnswer']
  onDraftChange: ClarificationCardProps['onDraftChange']
}) {
  const [order, setOrder] = useState(question.options.map((option) => option.id))
  const [draftStatus, setDraftStatus] = useState<'untouched' | 'modified' | 'explicitly_accepted'>('untouched')
  const [escapeOptionId, setEscapeOptionId] = useState<string | undefined>()
  const [draggingOptionId, setDraggingOptionId] = useState<string | undefined>()
  const [dragOverIndex, setDragOverIndex] = useState<number | undefined>()

  useEffect(() => {
    onDraftChange?.(
      question,
      draftStatus === 'untouched'
        ? undefined
        : { type: 'ranking', status: draftStatus, orderOptionIds: order, ...(escapeOptionId ? { escapeOptionId } : {}) },
    )
  }, [draftStatus, escapeOptionId, onDraftChange, order, question])

  function move(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= order.length) return
    setOrder((current) => {
      const next = [...current]
      ;[next[index], next[target]] = [next[target]!, next[index]!]
      return next
    })
    setDraftStatus('modified')
  }

  function moveTo(optionId: string, targetIndex: number) {
    setOrder((current) => {
      const sourceIndex = current.indexOf(optionId)
      if (sourceIndex < 0 || sourceIndex === targetIndex) return current

      const next = [...current]
      const [moved] = next.splice(sourceIndex, 1)
      if (!moved) return current
      next.splice(targetIndex, 0, moved)
      return next
    })
    setDraftStatus('modified')
  }

  return (
    <>
      <div className="ranking-draft-status">
        <Badge variant={draftStatus === 'untouched' ? 'secondary' : 'outline'}>
          {draftStatus === 'untouched' ? 'Suggested initial order' : 'Order selected'}
        </Badge>
        {draftStatus === 'untouched' ? (
          <Button variant="outline" size="sm" onClick={() => setDraftStatus('explicitly_accepted')}>
            Use this order
          </Button>
        ) : null}
      </div>
      <ol className="rank-list" aria-label="Ranking options">
        {order.map((optionId, index) => {
          const option = question.options.find((item) => item.id === optionId)
          if (!option) return null
          return (
            <li
              key={option.id}
              aria-label={`Ranking position ${index + 1}: ${option.label}`}
              data-drag-over={dragOverIndex === index ? true : undefined}
              onDragOver={(event) => {
                event.preventDefault()
                setDragOverIndex(index)
              }}
              onDrop={(event) => {
                event.preventDefault()
                if (draggingOptionId) moveTo(draggingOptionId, index)
                setDraggingOptionId(undefined)
                setDragOverIndex(undefined)
              }}
            >
              <span className="rank-position" aria-hidden="true">{index + 1}</span>
              <div
                className="rank-card"
                draggable
                tabIndex={0}
                aria-label={`Drag ${option.label}`}
                onDragStart={(event) => {
                  setDraggingOptionId(option.id)
                  event.dataTransfer?.setData('text/plain', option.id)
                }}
                onDragEnd={() => {
                  setDraggingOptionId(undefined)
                  setDragOverIndex(undefined)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                  event.preventDefault()
                  move(index, event.key === 'ArrowUp' ? -1 : 1)
                }}
              >
                <GripVerticalIcon aria-hidden="true" />
                <span>{option.label}</span>
              </div>
            </li>
          )
        })}
      </ol>
      <EscapeOptions
        options={question.escapeOptions}
        selectedOptionIds={escapeOptionId ? [escapeOptionId] : []}
        onSelect={(optionId) =>
          setEscapeOptionId((current) => {
            setDraftStatus('explicitly_accepted')
            return current === optionId ? undefined : optionId
          })
        }
      />
      <Button disabled={draftStatus === 'untouched'} onClick={() => onAnswer(question, { orderOptionIds: order, escapeOptionId })}>
        Submit answer
      </Button>
    </>
  )
}

function GroupingQuestion({
  question,
  onAnswer,
  onDraftChange,
}: {
  question: Extract<ClarificationQuestion, { type: 'grouping' }>
  onAnswer: ClarificationCardProps['onAnswer']
  onDraftChange: ClarificationCardProps['onDraftChange']
}) {
  const [groupNames, setGroupNames] = useState(question.initialGroups)
  const [assignments, setAssignments] = useState<Record<string, string>>({})
  const [escapeOptionId, setEscapeOptionId] = useState<string | undefined>()
  const remaining = question.options.filter((option) => !assignments[option.id]).length
  const selectedEscapeOption = question.escapeOptions.find(
    (option) => option.id === escapeOptionId,
  )
  const canSubmit = remaining === 0 || selectedEscapeOption?.kind === 'bad_question'
  const groups = useMemo(() => Object.fromEntries(
    groupNames.map((groupName) => [
      groupName,
      question.options
        .filter((option) => assignments[option.id] === groupName)
        .map((option) => option.id),
    ]),
  ), [assignments, groupNames, question.options])

  useEffect(() => {
    const hasAssignments = Object.keys(assignments).length > 0
    onDraftChange?.(
      question,
      hasAssignments || escapeOptionId
        ? { type: 'grouping', groups, ...(escapeOptionId ? { escapeOptionId } : {}), complete: canSubmit }
        : undefined,
    )
  }, [assignments, canSubmit, escapeOptionId, groups, onDraftChange, question])

  function renameGroup(index: number, name: string) {
    const previous = groupNames[index]
    setGroupNames((current) => current.map((item, itemIndex) => (itemIndex === index ? name : item)))
    setAssignments((current) =>
      Object.fromEntries(
        Object.entries(current).map(([optionId, group]) => [
          optionId,
          group === previous ? name : group,
        ]),
      ),
    )
  }

  function addGroup() {
    setGroupNames((current) => [...current, `Group ${String.fromCharCode(65 + current.length)}`])
  }

  function deleteEmptyGroup(groupName: string) {
    if (Object.values(assignments).includes(groupName)) return
    setGroupNames((current) => current.filter((item) => item !== groupName))
  }

  return (
    <>
      <div className="grouping-grid">
        <div className="group-column">
          <div className="section-heading">
            <strong>Groups</strong>
            <Button variant="outline" size="sm" onClick={addGroup}>
              <PlusIcon />
              Add
            </Button>
          </div>
          {groupNames.map((groupName, index) => {
            const isEmpty = !Object.values(assignments).includes(groupName)
            return (
              <div key={`${groupName}-${index}`} className="group-name-row">
                <input
                  aria-label={`Group ${index + 1} name`}
                  value={groupName}
                  onChange={(event) => renameGroup(index, event.target.value)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!isEmpty || groupNames.length <= 1}
                  onClick={() => deleteEmptyGroup(groupName)}
                >
                  <Trash2Icon />
                  <span className="sr-only">Delete group</span>
                </Button>
              </div>
            )
          })}
        </div>
        <div className="group-divider" role="separator" />
        <div className="group-column">
          <strong>{remaining} items ungrouped</strong>
          {question.options.map((option) => (
            <label key={option.id} className="assignment-row">
              <span>{option.label}</span>
              <select
                aria-label={`Group for ${option.label}`}
                value={assignments[option.id] ?? ''}
                onChange={(event) =>
                  setAssignments((current) => ({ ...current, [option.id]: event.target.value }))
                }
              >
                <option value="">Choose group</option>
                {groupNames.map((groupName) => (
                  <option key={groupName} value={groupName}>{groupName}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <EscapeOptions
        options={question.escapeOptions}
        selectedOptionIds={escapeOptionId ? [escapeOptionId] : []}
        onSelect={(optionId) =>
          setEscapeOptionId((current) => (current === optionId ? undefined : optionId))
        }
      />
      <Button disabled={!canSubmit} onClick={() => onAnswer(question, { groups, escapeOptionId })}>
        Submit answer
      </Button>
    </>
  )
}

function EscapeOptions({
  options,
  selectedOptionIds,
  onSelect,
}: {
  options: ClarificationOption[]
  selectedOptionIds: string[]
  onSelect: (optionId: string) => void
}) {
  if (options.length === 0) return null

  return (
    <div className="escape-group" role="group" aria-label="Escape options">
      <strong>Alternative / issue</strong>
      {options.map((option) => (
        <SelectableOption
          key={option.id}
          className="escape-option"
          label={option.label}
          selected={selectedOptionIds.includes(option.id)}
          onSelect={() => onSelect(option.id)}
        />
      ))}
    </div>
  )
}
