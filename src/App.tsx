import { CopyIcon, DatabaseIcon, HelpCircleIcon, RotateCcwIcon } from 'lucide-react'
import { useEffect, useMemo, useReducer, useState } from 'react'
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
import { createMockNl2SqlService } from './services/nl2sql/mock-service'
import type {
  ClarificationQuestion,
  DatabaseOption,
  ServiceError,
} from './services/nl2sql/types'

function App() {
  const service = useMemo(() => createMockNl2SqlService({ delayMs: 0 }), [])
  const [state, dispatch] = useReducer(queryReducer, undefined, createInitialQueryState)
  const [databases, setDatabases] = useState<DatabaseOption[]>([])
  const [databaseId, setDatabaseId] = useState('commerce')
  const [dialect, setDialect] = useState('PostgreSQL')
  const [query, setQuery] = useState('')

  const selectedDatabase =
    databases.find((database) => database.id === databaseId) ?? databases[0]
  const canEditQuery = state.status === 'idle'
  const canSubmitQuery = canEditQuery && query.trim().length > 0 && Boolean(selectedDatabase)

  useEffect(() => {
    service.listDatabases().then((items) => {
      setDatabases(items)
      setDatabaseId(items[0]?.id ?? '')
      setDialect(items[0]?.dialects[0] ?? '')
    })
  }, [service])

  useEffect(() => {
    if (state.status !== 'executing' || !state.sessionId || !state.sql) return

    service
      .executeReadonly({ sessionId: state.sessionId, sql: state.sql })
      .then((execution) => dispatch({ type: 'execute_success', execution }))
      .catch((error: ServiceError) => {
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
  }, [service, state.sessionId, state.sql, state.status])

  function handleDatabaseChange(nextDatabaseId: string) {
    const nextDatabase = databases.find((database) => database.id === nextDatabaseId)
    setDatabaseId(nextDatabaseId)
    setDialect(nextDatabase?.dialects[0] ?? '')
  }

  async function handleSubmitQuery() {
    if (!canSubmitQuery) return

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
      dispatch({ type: 'analyze_success', response })
    } catch (error) {
      const serviceError = error as ServiceError
      dispatch({
        type: 'request_failed',
        stage: 'analyze',
        message: serviceError.message,
        retryable: serviceError.retryable,
      })
    }
  }

  async function handleAnswer(question: ClarificationQuestion, selected: string, text: string) {
    if (!state.sessionId) return

    const answer = serializeAnswer(question, selected, text)
    dispatch({ type: 'submit_answer', answer })

    try {
      const response = await service.resolve({
        sessionId: state.sessionId,
        answer,
      })
      dispatch({ type: 'resolve_success', response })
    } catch (error) {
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
        <Badge variant="secondary">{state.status}</Badge>
      </section>

      <div className="workspace-grid">
        <section className="task-panel" aria-live="polite">
          <QueryComposer
            disabled={!canEditQuery}
            query={query}
            canSubmit={canSubmitQuery}
            onQueryChange={setQuery}
            onSubmit={handleSubmitQuery}
          />
          <StepContent
            status={state.status}
            question={state.currentQuestion}
            sql={state.sql}
            execution={state.execution}
            errorMessage={state.error?.message}
            onAnswer={handleAnswer}
          />
        </section>

        <aside className="context-panel">
          <details>
            <summary>Clarification history</summary>
            {state.history.length === 0 ? (
              <p className="muted">No clarification answers yet.</p>
            ) : (
              <ol className="history-list">
                {state.history.map((record) => (
                  <li key={`${record.question.id}-${record.answer.value}`}>
                    <strong>{record.question.prompt}</strong>
                    <span>{record.answer.value}</span>
                  </li>
                ))}
              </ol>
            )}
          </details>
          <details>
            <summary>Schema</summary>
            <SchemaBrowser database={selectedDatabase} />
          </details>
          <details>
            <summary>How this query was clarified</summary>
            <dl className="explain-list">
              <dt>Original query</dt>
              <dd>{state.submitted?.query ?? 'No query submitted.'}</dd>
              <dt>Rewritten query</dt>
              <dd>{state.rewrittenQuery ?? 'Not available yet.'}</dd>
            </dl>
          </details>
        </aside>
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
            placeholder="Example: Show revenue by region"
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
  onAnswer: (question: ClarificationQuestion, selected: string, text: string) => void
}

function StepContent({
  status,
  question,
  sql,
  execution,
  errorMessage,
  onAnswer,
}: StepContentProps) {
  if (status === 'analyzing' || status === 'resolving' || status === 'executing') {
    return (
      <section className="step-card">
        <Skeleton />
        <Skeleton className="skeleton-short" />
      </section>
    )
  }

  if (status === 'clarifying' && question) {
    return <ClarificationCard question={question} onAnswer={onAnswer} />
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

  return (
    <section className="empty-state">
      <h2>Start with a question</h2>
      <p>Submit a query to see clarification questions or a generated SQL result.</p>
    </section>
  )
}

function ClarificationCard({
  question,
  onAnswer,
}: {
  question: ClarificationQuestion
  onAnswer: (question: ClarificationQuestion, selected: string, text: string) => void
}) {
  const [selected, setSelected] = useState('')
  const [text, setText] = useState('')
  const needsText = question.type === 'text' || selected === '__other__'
  const canSubmit =
    question.type === 'text'
      ? !question.required || text.trim().length > 0
      : selected.length > 0 && (!needsText || text.trim().length > 0)

  return (
    <section className="step-card">
      <Badge variant="outline">Clarification needed</Badge>
      <h2>{question.prompt}</h2>
      {question.description ? <p className="muted">{question.description}</p> : null}

      {question.type === 'single_choice' ? (
        <div className="radio-group" role="radiogroup" aria-label={question.prompt}>
          {question.options.map((option) => (
            <label key={option.id} className="radio-option">
              <input
                type="radio"
                name={question.id}
                value={option.id}
                checked={selected === option.id}
                onChange={() => setSelected(option.id)}
              />
              <span>
                <strong>{option.label}</strong>
                {option.description ? <small>{option.description}</small> : null}
              </span>
            </label>
          ))}
          {question.allowOther ? (
            <label className="radio-option">
              <input
                type="radio"
                name={question.id}
                value="__other__"
                checked={selected === '__other__'}
                onChange={() => setSelected('__other__')}
              />
              <span>
                <strong>Other</strong>
                <small>Provide a custom clarification.</small>
              </span>
            </label>
          ) : null}
        </div>
      ) : null}

      {needsText ? (
        <Field>
          <FieldLabel htmlFor="clarification-text">Your clarification</FieldLabel>
          <textarea
            id="clarification-text"
            value={text}
            placeholder={question.type === 'text' ? question.placeholder : 'Describe the intended meaning'}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
      ) : null}

      <Button disabled={!canSubmit} onClick={() => onAnswer(question, selected, text)}>
        Submit answer
      </Button>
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
            {execution.rows.map((row) => (
              <tr key={String(row.region ?? JSON.stringify(row))}>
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

function SchemaBrowser({ database }: { database?: DatabaseOption }) {
  if (!database) return <p className="muted">No schema loaded.</p>

  return (
    <div className="schema-list">
      {database.schema.map((table) => (
        <section key={table.table}>
          <h3>{table.table}</h3>
          <ul>
            {table.columns.map((column) => (
              <li key={column.name}>
                <code>{column.name}</code>
                <span>{column.dataType}</span>
                <p>{column.description}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export default App
