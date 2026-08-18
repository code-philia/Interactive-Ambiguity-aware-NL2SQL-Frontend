import {
  EyeIcon,
  HelpCircleIcon,
  RotateCcwIcon,
  XIcon,
  DatabaseIcon,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import {
  createInitialQueryState,
  queryReducer,
  serializeAnswer,
} from './app/query-reducer'
import {
  ClarificationCard,
  type AnswerPayload,
} from './components/clarification/clarification-card'
import { IntentionTreeErrorBoundary } from './components/intention-tree/intention-tree-error-boundary'
import { IntentionTreePanel } from './components/intention-tree/intention-tree-panel'
import { ProjectionInspector } from './components/projection/projection-inspector'
import { QueryEvolutionBar } from './components/projection/query-evolution-bar'
import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from './components/ui/field'
import { Skeleton } from './components/ui/skeleton'
import { createHttpNl2SqlService } from './services/nl2sql/http-service'
import { createMockNl2SqlService } from './services/nl2sql/mock-service'
import type {
  ClarificationQuestion,
  DatabaseOption,
  ServiceError,
  SpeculationDraft,
} from './services/nl2sql/types'

export { ClarificationCard }

const PREVIEW_DEBOUNCE_MS = 320

interface ActiveDraft {
  questionId: string
  revision: number
  draft: SpeculationDraft
  fingerprint: string
}

function App() {
  const usesMockService = import.meta.env.VITE_API_MODE !== 'http'
  const service = useMemo(
    () => usesMockService
      ? createMockNl2SqlService({ delayMs: 80 })
      : createHttpNl2SqlService(),
    [usesMockService],
  )
  const [state, dispatch] = useReducer(queryReducer, undefined, createInitialQueryState)
  const [databases, setDatabases] = useState<DatabaseOption[]>([])
  const [databaseId, setDatabaseId] = useState('sports_events_large')
  const [dialect, setDialect] = useState('PostgreSQL')
  const [query, setQuery] = useState('')
  const [activeDraft, setActiveDraft] = useState<ActiveDraft>()
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const mutationEpoch = useRef(0)
  const previewSequence = useRef(0)
  const previewController = useRef<AbortController | undefined>(undefined)
  const mutationController = useRef<AbortController | undefined>(undefined)
  const inspectorButtonRef = useRef<HTMLButtonElement>(null)

  const selectableDatabases = databases.filter((database) => database.status === 'ready')
  const selectedDatabase = selectableDatabases.find((database) => database.id === databaseId)
    ?? selectableDatabases[0]
  const canEditQuery = state.status === 'idle'
  const canSubmitQuery = canEditQuery && query.trim().length > 0 && Boolean(selectedDatabase)
  const mutationPending = state.status === 'resolving' || state.status === 'undoing'
  const isReadyView = Boolean(state.intentionTree && !state.currentQuestion)
  const previewProjection = state.speculation?.status === 'success'
    ? state.speculation.projection
    : undefined
  const visibleProjection = previewProjection ?? state.committedProjection
  const projectionMode = isReadyView
    ? 'final'
    : previewProjection
      ? 'preview'
      : 'current'

  useEffect(() => {
    service.listDatabases()
      .then((items) => {
        setDatabases(items)
        const firstReadyDatabase = items.find((database) => database.status === 'ready')
        setDatabaseId(firstReadyDatabase?.id ?? '')
        setDialect(firstReadyDatabase?.dialects[0] ?? '')
      })
      .catch((error: ServiceError) => {
        dispatch({ type: 'request_failed', stage: 'analyze', error })
      })
  }, [service])

  useEffect(() => {
    if (!inspectorOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setInspectorOpen(false)
      inspectorButtonRef.current?.focus()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [inspectorOpen])

  useEffect(() => {
    previewController.current?.abort()
    if (
      !activeDraft
      || state.status !== 'clarifying'
      || !state.sessionId
      || state.revision === undefined
      || state.currentQuestion?.id !== activeDraft.questionId
      || state.revision !== activeDraft.revision
    ) {
      dispatch({ type: 'clear_speculation' })
      return
    }

    const requestId = ++previewSequence.current
    const clientRequestId = `preview-${requestId}`
    const correlation = {
      requestId,
      clientRequestId,
      sessionId: state.sessionId,
      baseRevision: state.revision,
      questionId: activeDraft.questionId,
      draftFingerprint: activeDraft.fingerprint,
    }
    dispatch({ type: 'speculate_debouncing', ...correlation })
    const timer = window.setTimeout(() => {
      const controller = new AbortController()
      previewController.current = controller
      dispatch({ type: 'speculate_started', ...correlation })
      service.speculate({
        sessionId: state.sessionId!,
        baseRevision: state.revision!,
        questionId: activeDraft.questionId,
        draft: activeDraft.draft,
        clientRequestId,
      }, controller.signal)
        .then((response) => {
          dispatch({
            type: 'speculate_success',
            requestId,
            draftFingerprint: activeDraft.fingerprint,
            response,
          })
        })
        .catch((caught: unknown) => {
          if (caught instanceof DOMException && caught.name === 'AbortError') return
          dispatch({
            type: 'speculate_failed',
            requestId,
            draftFingerprint: activeDraft.fingerprint,
            error: caught as ServiceError,
          })
        })
    }, PREVIEW_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
      previewController.current?.abort()
    }
  }, [activeDraft, service, state.currentQuestion?.id, state.revision, state.sessionId, state.status])

  function handleDatabaseChange(nextDatabaseId: string) {
    const nextDatabase = databases.find((database) => database.id === nextDatabaseId)
    setDatabaseId(nextDatabaseId)
    setDialect(nextDatabase?.dialects[0] ?? '')
  }

  async function handleSubmitQuery() {
    if (!canSubmitQuery) return
    const requestId = ++mutationEpoch.current
    mutationController.current?.abort()
    mutationController.current = new AbortController()
    const submittedQuery = query.trim()
    dispatch({ type: 'submit_query', databaseId, dialect, query: submittedQuery })

    try {
      const response = await service.analyze(
        { databaseId, dialect, query: submittedQuery },
        mutationController.current.signal,
      )
      if (requestId !== mutationEpoch.current) return
      dispatch({ type: 'analyze_success', response })
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') return
      if (requestId !== mutationEpoch.current) return
      dispatch({ type: 'request_failed', stage: 'analyze', error: caught as ServiceError })
    }
  }

  const handleDraftChange = useCallback((
    question: ClarificationQuestion,
    draft?: SpeculationDraft,
  ) => {
    if (!draft || state.revision === undefined || state.currentQuestion?.id !== question.id) {
      setActiveDraft(undefined)
      return
    }
    setActiveDraft({
      questionId: question.id,
      revision: state.revision,
      draft,
      fingerprint: fingerprintDraft(draft),
    })
  }, [state.currentQuestion?.id, state.revision])

  async function handleAnswer(question: ClarificationQuestion, payload: AnswerPayload) {
    if (!state.sessionId || state.revision === undefined || mutationPending) return
    const requestId = ++mutationEpoch.current
    previewController.current?.abort()
    mutationController.current?.abort()
    mutationController.current = new AbortController()
    const answer = serializeAnswer(question, payload)
    const basedOnSpeculationId = state.speculation?.status === 'success'
      ? state.speculation.speculationId
      : undefined
    dispatch({ type: 'submit_answer', answer })

    try {
      const response = await service.resolve({
        sessionId: state.sessionId,
        expectedRevision: state.revision,
        answer,
        ...(basedOnSpeculationId ? { basedOnSpeculationId } : {}),
      }, mutationController.current.signal)
      if (requestId !== mutationEpoch.current) return
      setActiveDraft(undefined)
      dispatch({ type: 'resolve_success', response })
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') return
      if (requestId !== mutationEpoch.current) return
      dispatch({ type: 'request_failed', stage: 'resolve', error: caught as ServiceError })
    }
  }

  async function handleUndo() {
    if (!state.sessionId || state.revision === undefined || !state.canUndo || mutationPending) return
    const requestId = ++mutationEpoch.current
    previewController.current?.abort()
    mutationController.current?.abort()
    mutationController.current = new AbortController()
    setActiveDraft(undefined)
    dispatch({ type: 'undo_started' })
    try {
      const response = await service.undoLast({
        sessionId: state.sessionId,
        expectedRevision: state.revision,
      }, mutationController.current.signal)
      if (requestId !== mutationEpoch.current) return
      dispatch({ type: 'undo_success', response })
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') return
      if (requestId !== mutationEpoch.current) return
      dispatch({ type: 'request_failed', stage: 'undo', error: caught as ServiceError })
    }
  }

  function handleNewQuery() {
    mutationEpoch.current += 1
    previewController.current?.abort()
    mutationController.current?.abort()
    setActiveDraft(undefined)
    setInspectorOpen(false)
    dispatch({ type: 'new_query' })
    setQuery('')
  }

  function closeInspector() {
    setInspectorOpen(false)
    inspectorButtonRef.current?.focus()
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
          <select value={databaseId} disabled={!canEditQuery} onChange={(event) => handleDatabaseChange(event.target.value)}>
            {selectableDatabases.map((database) => <option key={database.id} value={database.id}>{database.name}</option>)}
          </select>
        </label>
        <label>
          <span>Dialect</span>
          <select value={dialect} disabled={!canEditQuery} onChange={(event) => setDialect(event.target.value)}>
            {(selectedDatabase?.dialects ?? []).map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        {usesMockService ? <Badge variant="outline">Motivating example mock</Badge> : null}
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
        ) : null}

        {state.status === 'analyzing' ? (
          <section className="intention-tree-panel tree-loading" aria-label="Loading clarification workspace">
            <p className="eyebrow">Analyzing query</p><Skeleton /><Skeleton className="skeleton-short" />
          </section>
        ) : null}

        {state.error?.stage === 'analyze' ? <RequestAlert title="Analysis failed" message={state.error.message} /> : null}

        {state.committedProjection && state.sessionId ? (
          <>
            <QueryEvolutionBar
              committedQuery={state.committedProjection.queryText}
              speculation={state.speculation}
            />
            {isReadyView ? (
              <section className="final-result-region" aria-label="Final result">
                {state.error?.stage === 'undo' ? <RequestAlert title="Undo failed" message={state.error.message} /> : null}
                <ProjectionInspector
                  projection={state.committedProjection}
                  sessionId={state.sessionId}
                  service={service}
                  mode="final"
                />
              </section>
            ) : null}

            <div className="projection-workspace" data-ready={isReadyView ? true : undefined}>
              <div className="tree-workspace-column">
                {state.error?.stage === 'resolve' ? <RequestAlert title="Answer submission failed" message={state.error.message} /> : null}
                {state.error?.stage === 'undo' && !isReadyView ? <RequestAlert title="Undo failed" message={state.error.message} /> : null}
                {state.intentionTree ? (
                  <IntentionTreeErrorBoundary
                    key={`${state.sessionId}-${state.intentionTree.revision}`}
                    fallbackContent={state.currentQuestion ? (
                      <ClarificationCard
                        key={state.currentQuestion.id}
                        question={state.currentQuestion}
                        disabled={mutationPending}
                        onAnswer={handleAnswer}
                        onDraftChange={handleDraftChange}
                      />
                    ) : undefined}
                  >
                    <IntentionTreePanel
                      snapshot={state.intentionTree}
                      history={state.history}
                      currentQuestion={state.currentQuestion}
                      resolving={mutationPending}
                      sessionKey={state.sessionId}
                      canUndo={state.canUndo}
                      undoing={state.status === 'undoing'}
                      onAnswer={handleAnswer}
                      onDraftChange={handleDraftChange}
                      onUndo={handleUndo}
                    />
                  </IntentionTreeErrorBoundary>
                ) : null}
              </div>

              {!isReadyView && visibleProjection ? (
                <aside className="projection-inspector" data-open={inspectorOpen ? true : undefined}>
                  <div className="drawer-actions">
                    <strong>{projectionMode === 'preview' ? 'Preview' : 'Current result'}</strong>
                    <Button variant="ghost" size="sm" onClick={closeInspector}>
                      <XIcon /><span className="sr-only">Close result drawer</span>
                    </Button>
                  </div>
                  <ProjectionInspector
                    projection={visibleProjection}
                    sessionId={state.sessionId}
                    service={service}
                    mode={projectionMode}
                    updating={state.speculation?.status === 'loading' || state.speculation?.status === 'debouncing'}
                    previewError={state.speculation?.status === 'error' ? state.speculation.error : undefined}
                  />
                </aside>
              ) : null}
            </div>

            {!isReadyView && visibleProjection ? (
              <Button
                ref={inspectorButtonRef}
                className="mobile-inspector-trigger"
                onClick={() => setInspectorOpen(true)}
              >
                <EyeIcon />
                {projectionMode === 'preview' ? 'View preview' : 'View current result'}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  )
}

function RequestAlert({ title, message }: { title: string; message: string }) {
  return <section className="alert" role="alert"><strong>{title}</strong><p>{message}</p></section>
}

interface QueryComposerProps {
  disabled: boolean
  query: string
  canSubmit: boolean
  onQueryChange: (query: string) => void
  onSubmit: () => void
}

function QueryComposer({ disabled, query, canSubmit, onQueryChange, onSubmit }: QueryComposerProps) {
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
            placeholder="I need the pancreas waiting list, sorted correctly for all the pending matches. Show me the patient's ID, region, urgency status, the HLA mismatch number, and their rank."
            onChange={(event) => onQueryChange(event.target.value)}
          />
          <FieldDescription>Ask in everyday language. The system will show how each draft answer may change the result.</FieldDescription>
        </Field>
      </FieldGroup>
      <Button disabled={!canSubmit} onClick={onSubmit}>Analyze query</Button>
    </section>
  )
}

function fingerprintDraft(draft: SpeculationDraft) {
  return JSON.stringify(canonicalize(draft))
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, canonicalize(item)]),
  )
}

export function StepContent({
  status,
  question,
  errorMessage,
  errorStage,
  onAnswer,
}: {
  status: string
  question?: ClarificationQuestion
  errorMessage?: string
  errorStage?: 'analyze' | 'resolve' | 'undo'
  onAnswer: (question: ClarificationQuestion, payload: AnswerPayload) => void
}) {
  if (status === 'analyzing') return <section className="step-card"><Skeleton /></section>
  if ((status === 'clarifying' || status === 'resolving') && question) {
    return <>{errorStage === 'resolve' && errorMessage ? <RequestAlert title="Answer submission failed" message={errorMessage} /> : null}<ClarificationCard question={question} disabled={status === 'resolving'} onAnswer={onAnswer} /></>
  }
  return null
}

export default App
