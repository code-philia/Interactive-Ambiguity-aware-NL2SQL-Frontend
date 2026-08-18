import { describe, expect, it } from 'vitest'
import { buildCommittedProjection } from '../mocks/pancreas-projections'
import { mapQaProtocolQuestion } from '../services/nl2sql/qa-protocol-adapter'
import type { SessionTurnResponse } from '../services/nl2sql/types'
import { createInitialQueryState, queryReducer, serializeAnswer } from './query-reducer'

const question = mapQaProtocolQuestion({
  question_type: 'choice',
  text: 'Which revenue metric should be used?',
  options: ['Gross revenue', 'Net revenue'],
}, 'metric')

const answer = {
  questionId: 'metric',
  source: 'choice' as const,
  selectedOptionIds: ['option-0'],
  selectedIndices: [0],
  value: 'Gross revenue',
}

function snapshot(revision: number, state: 'answering' | 'answered') {
  return {
    revision,
    nodes: [
      { id: 'intent', kind: 'intention' as const, label: 'Choose metric', order: 1 },
      {
        id: 'tree-question',
        kind: 'question' as const,
        parentId: 'intent',
        questionId: 'metric',
        prompt: question.prompt,
        state,
        order: 1,
      },
    ],
    edges: [{ id: 'edge', source: 'intent', target: 'tree-question', order: 1 }],
  }
}

function clarificationResponse(revision = 0): SessionTurnResponse {
  return {
    sessionId: 's1',
    revision,
    status: 'needs_clarification',
    currentQuestion: question,
    history: [],
    intentionTree: snapshot(revision, 'answering'),
    committedProjection: buildCommittedProjection(`committed-${revision}`, 0).projection,
    canUndo: false,
  }
}

function readyResponse(revision = 1): SessionTurnResponse {
  return {
    sessionId: 's1',
    revision,
    status: 'ready',
    history: [{ question, answer }],
    intentionTree: snapshot(revision, 'answered'),
    committedProjection: buildCommittedProjection(`committed-${revision}`, 1).projection,
    canUndo: true,
  }
}

function reducerReadyState(revision = 1) {
  const analyzing = queryReducer(createInitialQueryState(), {
    type: 'submit_query', databaseId: 'd', dialect: 'PostgreSQL', query: 'q',
  })
  const clarifying = queryReducer(analyzing, {
    type: 'analyze_success', response: clarificationResponse(),
  })
  return queryReducer(
    queryReducer(clarifying, { type: 'submit_answer', answer }),
    { type: 'resolve_success', response: readyResponse(revision) },
  )
}

describe('queryReducer phase 5 session state', () => {
  it('stores an authoritative analyze view and keeps history pending until resolve succeeds', () => {
    const analyzing = queryReducer(createInitialQueryState(), {
      type: 'submit_query', databaseId: 'commerce', dialect: 'PostgreSQL', query: 'Show revenue',
    })
    const clarifying = queryReducer(analyzing, { type: 'analyze_success', response: clarificationResponse() })
    const resolving = queryReducer(clarifying, { type: 'submit_answer', answer })
    expect(clarifying).toMatchObject({ status: 'clarifying', revision: 0, canUndo: false })
    expect(resolving.history).toHaveLength(0)
    expect(resolving.pendingSubmission?.answer).toEqual(answer)

    const ready = queryReducer(resolving, { type: 'resolve_success', response: readyResponse() })
    expect(ready).toMatchObject({ status: 'ready', revision: 1, canUndo: true })
    expect(ready.history).toEqual([{ question, answer }])
    expect(ready.pendingSubmission).toBeUndefined()
  })

  it('accepts only a speculation correlated to the current session, revision, question, request, and draft', () => {
    const state = queryReducer(
      queryReducer(createInitialQueryState(), {
        type: 'submit_query', databaseId: 'commerce', dialect: 'PostgreSQL', query: 'Show revenue',
      }),
      { type: 'analyze_success', response: clarificationResponse() },
    )
    const loading = queryReducer(state, {
      type: 'speculate_started',
      requestId: 2,
      clientRequestId: 'preview-2',
      sessionId: 's1',
      baseRevision: 0,
      questionId: 'metric',
      draftFingerprint: 'draft-b',
    })
    const stale = queryReducer(loading, {
      type: 'speculate_success',
      requestId: 1,
      draftFingerprint: 'draft-a',
      response: {
        sessionId: 's1', baseRevision: 0, questionId: 'metric', clientRequestId: 'preview-1',
        speculationId: 'old', projection: buildCommittedProjection('old', 0).projection,
      },
    })
    expect(stale.speculation?.status).toBe('loading')

    const accepted = queryReducer(stale, {
      type: 'speculate_success',
      requestId: 2,
      draftFingerprint: 'draft-b',
      response: {
        sessionId: 's1', baseRevision: 0, questionId: 'metric', clientRequestId: 'preview-2',
        speculationId: 'new', projection: buildCommittedProjection('new', 1).projection,
      },
    })
    expect(accepted.speculation).toMatchObject({ status: 'success', speculationId: 'new' })
    expect(accepted.history).toEqual(state.history)
    expect(accepted.intentionTree).toEqual(state.intentionTree)
    expect(accepted.revision).toBe(0)
  })

  it('keeps the committed view and valid preview when resolve fails', () => {
    const clarifying = queryReducer(
      queryReducer(createInitialQueryState(), {
        type: 'submit_query', databaseId: 'commerce', dialect: 'PostgreSQL', query: 'Show revenue',
      }),
      { type: 'analyze_success', response: clarificationResponse() },
    )
    const resolving = queryReducer(clarifying, { type: 'submit_answer', answer })
    const failed = queryReducer(resolving, {
      type: 'request_failed',
      stage: 'resolve',
      error: { code: 'NETWORK_ERROR', message: 'Temporary failure', retryable: true },
    })
    expect(failed.status).toBe('clarifying')
    expect(failed.currentQuestion).toEqual(question)
    expect(failed.intentionTree).toEqual(clarifying.intentionTree)
    expect(failed.history).toHaveLength(0)
  })

  it('fully replaces state on Undo while revision increases and logical progress decreases', () => {
    const ready = reducerReadyState()
    const undoing = queryReducer(ready, { type: 'undo_started' })
    const restored = queryReducer(undoing, {
      type: 'undo_success',
      response: clarificationResponse(2),
    })
    expect(undoing.status).toBe('undoing')
    expect(restored).toMatchObject({ status: 'clarifying', revision: 2, canUndo: false })
    expect(restored.history).toHaveLength(0)
    expect(restored.currentQuestion?.id).toBe('metric')
  })

  it('rejects a mutation response whose revision did not advance', () => {
    const current = reducerReadyState(3)
    const stale = queryReducer(current, { type: 'undo_success', response: readyResponse(3) })
    expect(stale.revision).toBe(3)
    expect(stale.error).toMatchObject({ code: 'STALE_REVISION', stage: 'undo' })
  })
})

describe('serializeAnswer', () => {
  it('preserves backend indices for choice answers', () => {
    expect(serializeAnswer(question, { selectedOptionIds: ['option-1'] })).toMatchObject({
      source: 'choice', selectedOptionIds: ['option-1'], selectedIndices: [1], value: 'Net revenue',
    })
  })
})
