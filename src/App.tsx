import {
  CheckIcon,
  CopyIcon,
  DatabaseIcon,
  GripVerticalIcon,
  HelpCircleIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from 'lucide-react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  createInitialQueryState,
  queryReducer,
  serializeAnswer,
} from './app/query-reducer'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from './components/ui/field'
import { Skeleton } from './components/ui/skeleton'
import { IntentionTreeErrorBoundary } from './components/intention-tree/intention-tree-error-boundary'
import { IntentionTreePanel } from './components/intention-tree/intention-tree-panel'
import { createHttpNl2SqlService } from './services/nl2sql/http-service'
import { createMockNl2SqlService } from './services/nl2sql/mock-service'
import { isFillInValueValid } from './services/nl2sql/qa-protocol-adapter'
import type {
  ClarificationOption,
  ClarificationQuestion,
  DatabaseOption,
  ServiceError,
} from './services/nl2sql/types'

type AnswerPayload = Parameters<typeof serializeAnswer>[1]

function App() {
  const usesMockService = import.meta.env.VITE_API_MODE !== 'http'
  const service = useMemo(
    () =>
      usesMockService
        ? createMockNl2SqlService({ delayMs: 0 })
        : createHttpNl2SqlService(),
    [usesMockService],
  )
  const [state, dispatch] = useReducer(queryReducer, undefined, createInitialQueryState)
  const [databases, setDatabases] = useState<DatabaseOption[]>([])
  const [databaseId, setDatabaseId] = useState('sports_events_large')
  const [dialect, setDialect] = useState('PostgreSQL')
  const [query, setQuery] = useState('')
  const requestEpoch = useRef(0)

  const selectedDatabase =
    databases.find((database) => database.id === databaseId) ?? databases[0]
  const canEditQuery = state.status === 'idle'
  const canSubmitQuery = canEditQuery && query.trim().length > 0 && Boolean(selectedDatabase)

  useEffect(() => {
    service
      .listDatabases()
      .then((items) => {
        setDatabases(items)
        setDatabaseId(items[0]?.id ?? '')
        setDialect(items[0]?.dialects[0] ?? '')
      })
      .catch((error: ServiceError) => {
        dispatch({
          type: 'request_failed',
          stage: 'analyze',
          message: error.message,
          retryable: error.retryable,
        })
      })
  }, [service])

  useEffect(() => {
    if (state.status !== 'executing' || !state.sessionId || !state.sql) return
    let cancelled = false

    service
      .executeReadonly({ sessionId: state.sessionId, sql: state.sql })
      .then((execution) => {
        if (!cancelled) dispatch({ type: 'execute_success', execution })
      })
      .catch((error: ServiceError) => {
        if (cancelled) return
        if (error.code === 'READ_ONLY_VIOLATION') {
          dispatch({ type: 'execute_blocked', message: error.message })
          return
        }
        dispatch({
          type: 'request_failed',
          stage: 'execute',
          message: error.message,
          retryable: error.retryable,
        })
      })
    return () => {
      cancelled = true
    }
  }, [service, state.sessionId, state.sql, state.status])

  function handleDatabaseChange(nextDatabaseId: string) {
    const nextDatabase = databases.find((database) => database.id === nextDatabaseId)
    setDatabaseId(nextDatabaseId)
    setDialect(nextDatabase?.dialects[0] ?? '')
  }

  async function handleSubmitQuery() {
    if (!canSubmitQuery) return
    const requestId = ++requestEpoch.current

    const submittedQuery = query.trim()
    dispatch({
      type: 'submit_query',
      databaseId,
      dialect,
      query: submittedQuery,
    })

    try {
      const response = await service.analyze({
        databaseId,
        dialect,
        query: submittedQuery,
      })
      if (requestId !== requestEpoch.current) return
      dispatch({ type: 'analyze_success', response })
    } catch (error) {
      if (requestId !== requestEpoch.current) return
      const serviceError = error as ServiceError
      dispatch({
        type: 'request_failed',
        stage: 'analyze',
        message: serviceError.message,
        retryable: serviceError.retryable,
      })
    }
  }

  async function handleAnswer(question: ClarificationQuestion, payload: AnswerPayload) {
    if (!state.sessionId) return
    const requestId = ++requestEpoch.current

    const answer = serializeAnswer(question, payload)
    dispatch({ type: 'submit_answer', answer })

    try {
      const response = await service.resolve({
        sessionId: state.sessionId,
        answer,
      })
      if (requestId !== requestEpoch.current) return
      dispatch({ type: 'resolve_success', response })
    } catch (error) {
      if (requestId !== requestEpoch.current) return
      const serviceError = error as ServiceError
      dispatch({
        type: 'request_failed',
        stage: 'resolve',
        message: serviceError.message,
        retryable: serviceError.retryable,
      })
    }
  }

  function handleNewQuery() {
    requestEpoch.current += 1
    dispatch({ type: 'new_query' })
    setQuery('')
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Ambiguity-aware NL2SQL</p>
          <h1>Query clarification workspace</h1>
        </div>
        <div className="header-actions">
          <Button variant="outline" size="sm" onClick={handleNewQuery}>
            <RotateCcwIcon data-icon="inline-start" />
            New query
          </Button>
          <Button variant="ghost" size="sm">
            <HelpCircleIcon data-icon="inline-start" />
            Help
          </Button>
        </div>
      </header>

      <section className="context-bar" aria-label="Database context">
        <DatabaseIcon data-icon="inline-start" />
        <label>
          <span>Database</span>
          <select
            value={databaseId}
            disabled={!canEditQuery}
            onChange={(event) => handleDatabaseChange(event.target.value)}
          >
            {databases.map((database) => (
              <option key={database.id} value={database.id}>
                {database.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Dialect</span>
          <select
            value={dialect}
            disabled={!canEditQuery}
            onChange={(event) => setDialect(event.target.value)}
          >
            {(selectedDatabase?.dialects ?? []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        {usesMockService ? <Badge variant="outline">Fixed mock</Badge> : null}
        <Badge variant="secondary">{state.status}</Badge>
      </section>

      <div className="workspace-stack">
        {canEditQuery ? (
          <section className="task-panel" aria-live="polite">
            <QueryComposer
              disabled={!canEditQuery}
              query={query}
              canSubmit={canSubmitQuery}
              onQueryChange={setQuery}
              onSubmit={handleSubmitQuery}
            />
          </section>
        ) : state.submitted ? (
          <>
            <OriginalQuery query={state.submitted.query} />
            <div className="session-workspace">
              <section className="task-panel" aria-live="polite">
                <StepContent
                  status={state.status}
                  question={state.currentQuestion}
                  sql={state.sql}
                  execution={state.execution}
                  errorMessage={state.error?.message}
                  errorStage={state.error?.stage}
                  onAnswer={handleAnswer}
                />
              </section>
              {state.intentionTree ? (
                <IntentionTreeErrorBoundary>
                  <IntentionTreePanel
                    snapshot={state.intentionTree}
                    history={state.history}
                    currentQuestionId={state.currentQuestion?.id}
                    sessionKey={state.sessionId ?? 'pending-session'}
                    originalQuery={state.submitted.query}
                  />
                </IntentionTreeErrorBoundary>
              ) : (
                <section className="intention-tree-panel tree-loading" aria-label="Loading intention tree">
                  <p className="eyebrow">Answer progress</p>
                  <Skeleton />
                </section>
              )}
            </div>
          </>
        ) : null}
      </div>
    </main>
  )
}

interface QueryComposerProps {
  disabled: boolean
  query: string
  canSubmit: boolean
  onQueryChange: (query: string) => void
  onSubmit: () => void
}

function QueryComposer({
  disabled,
  query,
  canSubmit,
  onQueryChange,
  onSubmit,
}: QueryComposerProps) {
  return (
    <section className="composer">
      <FieldGroup>
        <Field data-invalid={!disabled && query.length === 0 ? true : undefined}>
          <FieldLabel htmlFor="natural-query">Natural language query</FieldLabel>
          <textarea
            id="natural-query"
            aria-invalid={!disabled && query.length === 0}
            disabled={disabled}
            value={query}
            placeholder="I need the pancreas waiting list, sorted correctly for all the pending matches.Show me the patient's ID, region, urgency status, the HLA mismatch number, and their rank."
            onChange={(event) => onQueryChange(event.target.value)}
          />
          <FieldDescription>
            Ask in everyday language. The system will ask one clarification at a time.
          </FieldDescription>
        </Field>
      </FieldGroup>
      <Button disabled={!canSubmit} onClick={onSubmit}>
        Analyze query
      </Button>
    </section>
  )
}

interface StepContentProps {
  status: string
  question?: ClarificationQuestion
  sql?: string
  execution?: {
    columns: Array<{ key: string; label: string }>
    rows: Array<Record<string, unknown>>
    rowCount: number
    executionMs?: number
    truncated: boolean
  }
  errorMessage?: string
  errorStage?: 'analyze' | 'resolve' | 'execute'
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
}

export function StepContent({
  status,
  question,
  sql,
  execution,
  errorMessage,
  errorStage,
  onAnswer,
}: StepContentProps) {
  if (status === 'analyzing' || status === 'executing') {
    return (
      <section className="step-card">
        <Skeleton />
        <Skeleton className="skeleton-short" />
      </section>
    )
  }

  if ((status === 'clarifying' || status === 'resolving') && question) {
    return (
      <>
        {errorStage === 'resolve' && errorMessage ? (
          <section className="alert" role="alert">
            <strong>Answer submission failed</strong>
            <p>{errorMessage}</p>
          </section>
        ) : null}
        <ClarificationCard
          key={question.id}
          question={question}
          disabled={status === 'resolving'}
          onAnswer={onAnswer}
        />
      </>
    )
  }

  if (status === 'success' && sql && execution) {
    return <ResultView sql={sql} execution={execution} />
  }

  if (status === 'blocked' || status === 'error') {
    return (
      <section className="alert" role="alert">
        <strong>{status === 'blocked' ? 'Read-only execution blocked' : 'Request failed'}</strong>
        <p>{errorMessage}</p>
      </section>
    )
  }

  return null
}

export function ClarificationCard({
  question,
  disabled = false,
  onAnswer,
}: {
  question: ClarificationQuestion
  disabled?: boolean
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
}) {
  return (
    <section className="step-card">
      <Badge variant="outline">{question.type.replace('_', ' ')}</Badge>
      <QuestionInstructions question={question} />
      <h2>{question.prompt}</h2>
      {question.description ? <p className="muted">{question.description}</p> : null}
      <fieldset className="clarification-response" disabled={disabled}>
        {question.type === 'single_choice' || question.type === 'multi_choice' ? (
          <ChoiceQuestion question={question} onAnswer={onAnswer} />
        ) : null}
        {question.type === 'text' ? <FillInQuestion question={question} onAnswer={onAnswer} /> : null}
        {question.type === 'ranking' ? <RankingQuestion question={question} onAnswer={onAnswer} /> : null}
        {question.type === 'grouping' ? <GroupingQuestion question={question} onAnswer={onAnswer} /> : null}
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
      {instructions.map((instruction) => (
        <li key={instruction}>{instruction}</li>
      ))}
    </ul>
  )
}

function ChoiceQuestion({
  question,
  onAnswer,
}: {
  question: Extract<ClarificationQuestion, { type: 'single_choice' | 'multi_choice' }>
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
}) {
  const [selected, setSelected] = useState<string[]>([])

  function toggle(optionId: string) {
    setSelected((current) => {
      if (question.type === 'single_choice') {
        return current.includes(optionId) ? [] : [optionId]
      }
      return current.includes(optionId)
        ? current.filter((item) => item !== optionId)
        : [...current, optionId]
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
}: {
  question: Extract<ClarificationQuestion, { type: 'text' }>
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
}) {
  const [text, setText] = useState('')
  const trimmed = text.trim()
  const hasText = trimmed.length > 0
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length
  const isValid = isFillInValueValid(text, question.maxWords)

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
}: {
  question: Extract<ClarificationQuestion, { type: 'ranking' }>
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
}) {
  const [order, setOrder] = useState(question.options.map((option) => option.id))
  const [escapeOptionId, setEscapeOptionId] = useState<string | undefined>()
  const [draggingOptionId, setDraggingOptionId] = useState<string | undefined>()
  const [dragOverIndex, setDragOverIndex] = useState<number | undefined>()

  function move(index: number, direction: -1 | 1) {
    setOrder((current) => {
      const next = [...current]
      const target = index + direction
      if (target < 0 || target >= next.length) return current
      ;[next[index], next[target]] = [next[target]!, next[index]!]
      return next
    })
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
  }

  return (
    <>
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
              <span className="rank-position" aria-hidden="true">
                {index + 1}
              </span>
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
          setEscapeOptionId((current) => (current === optionId ? undefined : optionId))
        }
      />
      <Button onClick={() => onAnswer(question, { orderOptionIds: order, escapeOptionId })}>
        Submit answer
      </Button>
    </>
  )
}

function GroupingQuestion({
  question,
  onAnswer,
}: {
  question: Extract<ClarificationQuestion, { type: 'grouping' }>
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
}) {
  const [groupNames, setGroupNames] = useState(question.initialGroups)
  const [assignments, setAssignments] = useState<Record<string, string>>({})
  const [escapeOptionId, setEscapeOptionId] = useState<string | undefined>()
  const remaining = question.options.filter((option) => !assignments[option.id]).length
  const selectedEscapeOption = question.escapeOptions.find(
    (option) => option.id === escapeOptionId,
  )
  const canSubmit = remaining === 0 || selectedEscapeOption?.kind === 'bad_question'
  const groups = Object.fromEntries(
    groupNames.map((groupName) => [
      groupName,
      question.options
        .filter((option) => assignments[option.id] === groupName)
        .map((option) => option.id),
    ]),
  )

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
                  setAssignments((current) => ({
                    ...current,
                    [option.id]: event.target.value,
                  }))
                }
              >
                <option value="">Choose group</option>
                {groupNames.map((groupName) => (
                  <option key={groupName} value={groupName}>
                    {groupName}
                  </option>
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
      <Button
        disabled={!canSubmit}
        onClick={() => onAnswer(question, { groups, escapeOptionId })}
      >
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

function OriginalQuery({ query }: { query: string }) {
  return (
    <section className="original-query" aria-label="Original query">
      <strong>Original query</strong>
      <p>{query}</p>
    </section>
  )
}

function ResultView({
  sql,
  execution,
}: {
  sql: string
  execution: NonNullable<StepContentProps['execution']>
}) {
  return (
    <section className="result-stack">
      <div className="result-header">
        <div>
          <Badge variant="secondary">Executed read-only</Badge>
          <h2>Final SQL</h2>
        </div>
        <Button variant="outline" size="sm" onClick={() => navigator.clipboard?.writeText(sql)}>
          <CopyIcon data-icon="inline-start" />
          Copy SQL
        </Button>
      </div>
      <pre className="sql-block">{sql}</pre>
      <div className="result-meta">
        <span>{execution.rowCount} rows</span>
        <span>{execution.executionMs ?? 0} ms</span>
        <span>{execution.truncated ? 'Truncated' : 'Complete result'}</span>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {execution.columns.map((column) => (
                <th key={column.key}>{column.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {execution.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {execution.columns.map((column) => (
                  <td key={column.key}>{String(row[column.key] ?? '')}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default App
