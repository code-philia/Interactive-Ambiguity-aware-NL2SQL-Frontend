import { describe, expect, it } from 'vitest'
import type { IntentionTreeSnapshot } from '../../services/nl2sql/types'
import { buildIndentedTree } from './build-indented-tree'

function activeFixture(): IntentionTreeSnapshot {
  return {
    revision: 3,
    nodes: [
      { id: 'root-late', kind: 'intention', label: 'Late sibling', order: 1 },
      { id: 'root-active', kind: 'intention', label: 'Active branch', order: 9 },
      { id: 'root-tie-a', kind: 'intention', label: 'Tie A', order: 3 },
      { id: 'root-tie-b', kind: 'intention', label: 'Tie B', order: 3 },
      {
        id: 'answered-before',
        kind: 'question',
        parentId: 'root-active',
        questionId: 'answered',
        prompt: 'Answered before active child',
        state: 'answered',
        order: 1,
      },
      {
        id: 'sub-active',
        kind: 'intention',
        parentId: 'root-active',
        label: 'Active sub-intention',
        order: 8,
      },
      {
        id: 'current-node',
        kind: 'question',
        parentId: 'sub-active',
        questionId: 'current-question',
        prompt: 'Current question',
        state: 'answering',
        order: 7,
      },
    ],
    edges: [],
  }
}

function preorderQuestionIds(snapshot: IntentionTreeSnapshot) {
  const model = buildIndentedTree(snapshot, 'current-question')
  const ids: string[] = []

  function visit(items: typeof model.items) {
    items.forEach((item) => {
      if (item.node.kind === 'question') ids.push(item.node.questionId)
      visit(item.children)
    })
  }

  visit(model.items)
  return ids
}

describe('buildIndentedTree', () => {
  it('places the active child first at every level while keeping other siblings stable', () => {
    const model = buildIndentedTree(activeFixture(), 'current-question')

    expect(model.activeQuestionNodeId).toBe('current-node')
    expect([...model.activePathIds]).toEqual(['root-active', 'sub-active', 'current-node'])
    expect(model.items.map((item) => item.node.id)).toEqual([
      'root-active',
      'root-late',
      'root-tie-a',
      'root-tie-b',
    ])
    expect(model.items[0]!.children.map((item) => item.node.id)).toEqual([
      'sub-active',
      'answered-before',
    ])
    expect(preorderQuestionIds(activeFixture())[0]).toBe('current-question')
  })

  it('does not mutate snapshot node order or objects', () => {
    const snapshot = activeFixture()
    const before = structuredClone(snapshot)

    buildIndentedTree(snapshot, 'current-question')

    expect(snapshot).toEqual(before)
  })

  it('builds a completed snapshot without an active question', () => {
    const snapshot = activeFixture()
    snapshot.nodes = snapshot.nodes.map((node) =>
      node.kind === 'question' && node.state === 'answering'
        ? { ...node, state: 'answered' as const }
        : node,
    )

    const model = buildIndentedTree(snapshot)

    expect(model.activeQuestionNodeId).toBeUndefined()
    expect(model.activePathIds.size).toBe(0)
    expect(model.items.map((item) => item.node.id)).toEqual([
      'root-late',
      'root-tie-a',
      'root-tie-b',
      'root-active',
    ])
  })

  it.each([
    {
      name: 'a missing parent',
      mutate(snapshot: IntentionTreeSnapshot) {
        const node = snapshot.nodes.find((item) => item.id === 'current-node')
        if (node?.kind === 'question') node.parentId = 'missing'
      },
      message: /missing parent/i,
    },
    {
      name: 'a duplicate question id',
      mutate(snapshot: IntentionTreeSnapshot) {
        snapshot.nodes.push({
          id: 'duplicate-question',
          kind: 'question',
          parentId: 'root-late',
          questionId: 'current-question',
          prompt: 'Duplicate',
          state: 'answered',
          order: 1,
        })
      },
      message: /duplicate question/i,
    },
    {
      name: 'a parent cycle',
      mutate(snapshot: IntentionTreeSnapshot) {
        const root = snapshot.nodes.find((item) => item.id === 'root-active')
        if (root?.kind === 'intention') root.parentId = 'sub-active'
      },
      message: /cycle/i,
    },
  ])('fails closed for $name', ({ mutate, message }) => {
    const snapshot = activeFixture()
    mutate(snapshot)

    expect(() => buildIndentedTree(snapshot, 'current-question')).toThrow(message)
  })
})
