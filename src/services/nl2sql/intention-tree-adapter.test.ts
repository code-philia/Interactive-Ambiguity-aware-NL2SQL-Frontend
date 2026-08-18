import { describe, expect, it } from 'vitest'
import { normalizeIntentionTree } from './intention-tree-adapter'

const validSnapshot = {
  revision: 0,
  nodes: [
    { id: 'intention-1', kind: 'intention', label: 'Get pancreas waiting list', order: 1, agent: 'hidden' },
    {
      id: 'question-1',
      kind: 'question',
      parentId: 'intention-1',
      questionId: 'question-1',
      prompt: 'Which data source should identify pancreas?',
      state: 'answering',
      order: 1,
    },
  ],
  edges: [{ id: 'edge-1', source: 'intention-1', target: 'question-1', order: 1 }],
}

describe('normalizeIntentionTree', () => {
  it('normalizes a clarification snapshot without leaking agent data', () => {
    const snapshot = normalizeIntentionTree(
      validSnapshot,
      'needs_clarification',
      'question-1',
    )

    expect(snapshot).toEqual({
      revision: 0,
      nodes: [
        { id: 'intention-1', kind: 'intention', label: 'Get pancreas waiting list', order: 1 },
        {
          id: 'question-1',
          kind: 'question',
          parentId: 'intention-1',
          questionId: 'question-1',
          prompt: 'Which data source should identify pancreas?',
          state: 'answering',
          order: 1,
        },
      ],
      edges: [{ id: 'edge-1', source: 'intention-1', target: 'question-1', order: 1 }],
    })
    expect(snapshot.nodes[1]).not.toHaveProperty('agent')
    expect(snapshot.nodes[1]).not.toHaveProperty('sqlSnippet')
  })

  it.each([
    [
      'duplicate node ids',
      { ...validSnapshot, nodes: [validSnapshot.nodes[0], validSnapshot.nodes[0]] },
    ],
    [
      'broken edge references',
      { ...validSnapshot, edges: [{ id: 'edge-1', source: 'missing', target: 'question-1', order: 1 }] },
    ],
    [
      'multiple answering nodes',
      {
        ...validSnapshot,
        nodes: [
          ...validSnapshot.nodes,
          {
            id: 'question-2',
            kind: 'question',
            parentId: 'intention-1',
            questionId: 'question-2',
            prompt: 'Second question',
            state: 'answering',
            order: 2,
          },
        ],
      },
    ],
    [
      'duplicate question ids',
      {
        ...validSnapshot,
        nodes: [
          ...validSnapshot.nodes,
          {
            id: 'question-copy',
            kind: 'question',
            parentId: 'intention-1',
            questionId: 'question-1',
            prompt: 'Duplicate question identity',
            state: 'answered',
            order: 2,
          },
        ],
      },
    ],
    [
      'a parent cycle',
      {
        ...validSnapshot,
        nodes: [
          { ...validSnapshot.nodes[0], parentId: 'intention-child' },
          {
            id: 'intention-child',
            kind: 'intention',
            parentId: 'intention-1',
            label: 'Cycle child',
            order: 1,
          },
          validSnapshot.nodes[1],
        ],
      },
    ],
    [
      'a question used as a parent',
      {
        ...validSnapshot,
        nodes: [
          ...validSnapshot.nodes,
          {
            id: 'intention-child',
            kind: 'intention',
            parentId: 'question-1',
            label: 'Invalid child',
            order: 1,
          },
        ],
      },
    ],
  ])('rejects %s', (_name, raw) => {
    expect(() =>
      normalizeIntentionTree(raw, 'needs_clarification', 'question-1'),
    ).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }))
  })

  it('rejects a current question that does not match the answering node', () => {
    expect(() =>
      normalizeIntentionTree(validSnapshot, 'needs_clarification', 'question-2'),
    ).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }))
  })

  it('rejects an answering node in a ready snapshot', () => {
    expect(() => normalizeIntentionTree(validSnapshot, 'ready')).toThrow(
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    )
  })
})
